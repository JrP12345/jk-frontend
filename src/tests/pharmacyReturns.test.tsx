import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { PharmacyReturns } from "@/components/pharmacy/PharmacyReturns";
import { ToastProvider } from "@/components/ui";
import { useAuthStore } from "@/store/authStore";
import { printElement } from "@/lib/printBrand";
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("@/lib/api", () => ({ default: api }));
vi.mock("@/lib/printBrand", async () => ({ ...await vi.importActual("@/lib/printBrand"), printElement: vi.fn() }));
const response = (data: unknown) => ({ data: { data } });
const source = { invoiceId: "invoice", invoiceNumber: "I00012627/000001", locationId: "branch", currency: "INR", customerName: "Walk-in customer", returnRevision: 0, paymentRevision: 0, totalPaise: 2000, paidPaise: 0, creditedPaise: 0, balancePaise: 2000, refundPayablePaise: 0,
  lines: [{ sourceLineId: "source-line", sourceBatchId: "source-batch", medicineId: "medicine", description: "Original product", batchNumber: "ACTUAL-BATCH", soldQuantity: 2, returnedQuantity: 0, remainingQuantity: 2, unitSnapshot: { baseUnit: "tablet" }, expiryValue: "2099-12" }], credits: [] };
const result = { returnId: "return", invoiceId: "invoice", locationId: "branch", invoiceNumber: source.invoiceNumber, creditNoteId: "credit", creditNoteNumber: "C00012627/000001", creditedPaise: 1000, totalCreditedPaise: 1000, balancePaise: 1000, refundPayablePaise: 0, disposition: "quarantined", taxAdjustment: "professional_review_required", revision: 1 };
const mount = (canApprove = true, locationId = "branch", canProcess = true) => render(<ToastProvider><PharmacyReturns locationId={locationId} canProcess={canProcess} canApprove={canApprove} /></ToastProvider>);
async function open() { await screen.findAllByRole("button", { name: `Review return ${source.invoiceNumber}` }); fireEvent.click(within(screen.getByRole("table", { name: "Return invoices" })).getByRole("button", { name: `Review return ${source.invoiceNumber}` })); await screen.findByRole("region", { name: "Original return source" }); }
function fill() { fireEvent.change(screen.getByLabelText("Return quantity ACTUAL-BATCH"), { target: { value: "1" } }); fireEvent.change(screen.getByLabelText("Actual return reason"), { target: { value: "Actual goods returned" } }); fireEvent.change(screen.getByLabelText("Actual approval/review reference"), { target: { value: "Actual approval reference" } }); fireEvent.click(screen.getByRole("checkbox", { name: /physical quarantine/ })); }
async function review() { fireEvent.click(screen.getByRole("button", { name: "Review source credit" })); await screen.findByRole("region", { name: "Reviewed return credit" }); }
beforeEach(() => {
  Object.defineProperty(Element.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
  vi.mocked(printElement).mockReset().mockResolvedValue();
  sessionStorage.clear(); useAuthStore.setState({ user: { id: "operator", name: "Operator", role: "cashier", email: "operator@example.test", organization_id: "org", permissions: ["PHARMACY_RETURN", "PHARMACY_APPROVE_REFUND"] } });
  api.get.mockReset().mockImplementation(async (url: string) => url.includes("/return-source?") ? response(source) : response({ items: [{ id: "invoice", invoiceNumber: source.invoiceNumber, totalAmount: 20, currency: "INR" }], nextCursor: null }));
  api.post.mockReset().mockImplementation(async (url: string, body: any, config: any) => url.endsWith("/quote") ? response({ invoiceId: "invoice", locationId: "branch", currency: "INR", disposition: "quarantined", totals: { payablePaise: 1000, baseAmountPaise: 1000, cgstPaise: 0, sgstPaise: 0 }, issueInput: { ...body, expectedReturnRevision: 0, expectedPaymentRevision: 0, expectedCreditPaise: 1000 } }) : response({ ...result, requestKey: config.headers["Idempotency-Key"] }));
});
afterEach(() => { vi.restoreAllMocks(); });
it("requires source quantities, approval evidence and actual quarantine before credit review and posting", async () => {
  mount(); await open(); fireEvent.click(screen.getByRole("button", { name: "Review source credit" })); await screen.findByText(/Select returned quantities/); expect(api.post).not.toHaveBeenCalled(); fill(); await review(); fireEvent.click(screen.getByRole("button", { name: "Approve and post return" })); await screen.findByText("Return committed");
  expect(api.post.mock.calls[1][1]).toMatchObject({ expectedReturnRevision: 0, expectedPaymentRevision: 0, expectedCreditPaise: 1000, confirmedQuarantine: true, lines: [{ sourceLineId: "source-line", sourceBatchId: "source-batch", quantity: 1, condition: "unknown" }] }); expect(screen.getByText(/Refund payouts are recorded separately/)).toBeInTheDocument(); expect(sessionStorage.length).toBe(1); expect(sessionStorage.getItem(sessionStorage.key(0)!)).not.toMatch(/quantity|reason|reviewReference|customer/);
  fireEvent.click(screen.getByRole("button", { name: "Done with return" })); expect(sessionStorage.length).toBe(0);
});
it("invalidates credit review when returned quantities change, and rejects over-return locally", async () => {
  mount(); await open(); fill(); await review(); fireEvent.change(screen.getByLabelText("Return quantity ACTUAL-BATCH"), { target: { value: "3" } }); expect(screen.queryByRole("region", { name: "Reviewed return credit" })).not.toBeInTheDocument(); fireEvent.click(screen.getByRole("button", { name: "Review source credit" })); await screen.findByText(/within the remaining sold lots/); expect(api.post).toHaveBeenCalledTimes(1);
});
it("retains and retries the same immutable return command after a lost response", async () => {
  mount(); await open(); fill(); await review(); api.post.mockRejectedValueOnce(new Error("response lost")); fireEvent.click(screen.getByRole("button", { name: "Approve and post return" })); await screen.findByText("response lost"); const first = api.post.mock.calls[1]; fireEvent.click(screen.getByRole("button", { name: "Retry same return" })); await screen.findByText("Return committed"); expect(api.post.mock.calls[2]).toEqual(first);
});
it("recovers a committed return after reload without another stock or money command", async () => {
  const view = mount(); await open(); fill(); await review(); api.post.mockRejectedValueOnce(new Error("timeout")); fireEvent.click(screen.getByRole("button", { name: "Approve and post return" })); await screen.findByText("timeout"); const requestKey = api.post.mock.calls[1][2].headers["Idempotency-Key"]; view.unmount(); const original = api.get.getMockImplementation()!; api.get.mockImplementation(async (url: string, config: unknown) => url.includes("/return-operations/") ? response({ ...result, requestKey }) : original(url, config)); mount(); fireEvent.click(screen.getByRole("button", { name: "Check return result" })); await screen.findByText("Return committed"); expect(api.post).toHaveBeenCalledTimes(2);
});
it("allows source review without financial approval and prevents posting", async () => {
  mount(false); await open(); fill(); await review(); expect(screen.getByRole("button", { name: "Approve and post return" })).toBeDisabled(); expect(api.post.mock.calls.every(([url]) => url.endsWith("/quote"))).toBe(true);
});
it("blocks dispatch if opaque recovery storage cannot be written", async () => {
  mount(); await open(); fill(); await review(); vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("storage unavailable"); }); fireEvent.click(screen.getByRole("button", { name: "Approve and post return" })); await screen.findByText("storage unavailable"); expect(api.post).toHaveBeenCalledTimes(1);
});
it("clears branch-local return details and ignores a late posting result", async () => {
  let finish!: (value: unknown) => void; const view = mount(); await open(); fill(); await review(); api.post.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; })); fireEvent.click(screen.getByRole("button", { name: "Approve and post return" })); await waitFor(() => expect(api.post).toHaveBeenCalledTimes(2)); const requestKey = api.post.mock.calls[1][2].headers["Idempotency-Key"];
  api.get.mockResolvedValue(response({ items: [], nextCursor: null })); view.rerender(<ToastProvider><PharmacyReturns locationId="foreign-branch" canProcess canApprove /></ToastProvider>); await act(async () => { finish(response({ ...result, requestKey })); }); expect(screen.queryByText("Return committed")).not.toBeInTheDocument(); expect(screen.queryByRole("region", { name: "Original return source" })).not.toBeInTheDocument(); expect(sessionStorage.length).toBe(1);
});
it("loads and reprints the committed credit note without another return or refund command", async () => {
  mount(); await open(); fill(); await review(); fireEvent.click(screen.getByRole("button", { name: "Approve and post return" })); await screen.findByText("Return committed");
  const document = { id: "return", invoiceId: "invoice", invoiceNumber: source.invoiceNumber, locationId: "branch", actorId: "actual-operator", approvedBy: "actual-approver", createdAt: "2026-10-20T06:30:00Z", reason: "Actual returned goods", reviewReference: "Actual review",
    lines: [{ description: "Original product", batchNumber: "ACTUAL-BATCH", quantity: 1, condition: "unopened", payablePaise: 1000 }],
    creditNote: { id: "credit", returnId: "return", locationId: "branch", invoiceId: "invoice", sourceInvoiceNumber: source.invoiceNumber, sourceIssuedAt: "2026-10-19T06:30:00Z", issuedAt: "2026-10-20T06:30:00Z", creditNoteNumber: result.creditNoteNumber, currency: "INR", taxAdjustment: "professional_review_required", baseAmountPaise: 1000, cgstPaise: 0, sgstPaise: 0, grossAmountPaise: 1000, roundOffPaise: 0, payablePaise: 1000,
      issuerSnapshot: { issuer: { legalName: "Captured Pharmacy", address: "Captured branch", drugLicenceNumbers: ["CAPTURED-LICENCE"] }, recipient: { name: "Actual customer" } } } };
  api.get.mockResolvedValue(response(document)); fireEvent.click(screen.getByRole("button", { name: `View credit note ${result.creditNoteNumber}` })); const paper = await screen.findByRole("article", { name: "Saved sales return credit note" }); expect(paper).toHaveTextContent("Captured Pharmacy"); expect(paper).not.toHaveTextContent("actual-approver"); expect(paper).not.toHaveTextContent("actual-operator"); expect(paper).toHaveTextContent("ACTUAL-BATCH"); expect(paper).toHaveTextContent("Actual review");
  fireEvent.click(screen.getByRole("button", { name: "Print return credit note" })); await waitFor(() => expect(printElement).toHaveBeenCalledOnce()); expect(vi.mocked(printElement).mock.lastCall![1]).toMatchObject({ title: result.creditNoteNumber, paper: "A4" }); expect(api.post).toHaveBeenCalledTimes(2);
});

it("shows ten bills at a time and retains the applied search when fetching the next source batch", async () => {
  const first = Array.from({ length: 25 }, (_, index) => ({ id: `invoice-${index + 1}`, invoiceNumber: `INV-${index + 1}`, totalAmount: 20, status: "paid", currency: "INR" }));
  api.get.mockImplementation(async (url: string) => response(url.includes("cursor=next-batch") ? { items: [{ ...first[0], id: "invoice-26", invoiceNumber: "INV-26" }], nextCursor: null } : { items: first, nextCursor: "next-batch" }));
  mount(); await screen.findAllByText("INV-1");
  expect(within(screen.getByRole("table", { name: "Return invoices" })).getAllByRole("row")).toHaveLength(11);
  expect(screen.queryByText("INV-11")).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole("textbox", { name: "Find return invoice number" }), { target: { value: "INV" } });
  fireEvent.click(screen.getByRole("button", { name: "Find return invoice" }));
  await screen.findAllByText("INV-1");
  fireEvent.change(screen.getByRole("textbox", { name: "Find return invoice number" }), { target: { value: "UNAPPLIED" } });
  fireEvent.click(screen.getByRole("button", { name: "Next page" })); await screen.findAllByText("INV-11");
  fireEvent.click(screen.getByRole("button", { name: "Next page" })); await screen.findAllByText("INV-26");
  const lastUrl = api.get.mock.calls.at(-1)![0];
  expect(lastUrl).toContain("cursor=next-batch"); expect(lastUrl).toContain("invoiceNumber=INV"); expect(lastUrl).not.toContain("UNAPPLIED");
  expect(api.post).not.toHaveBeenCalled();
});

it("opens the mobile bill action in a read-only return sheet without granting posting access", async () => {
  mount(false, "branch", false);
  const buttons = await screen.findAllByRole("button", { name: `Review return ${source.invoiceNumber}` });
  fireEvent.click(buttons.find(button => !button.closest("table"))!);
  const dialog = await screen.findByRole("dialog", { name: `Return ${source.invoiceNumber}` });
  expect(within(dialog).getByLabelText("Return quantity ACTUAL-BATCH")).toBeDisabled();
  expect(within(dialog).getByRole("checkbox", { name: /physical quarantine/ })).toBeDisabled();
  expect(within(dialog).queryByRole("button", { name: "Review source credit" })).not.toBeInTheDocument();
  expect(within(dialog).queryByRole("button", { name: "Approve and post return" })).not.toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole("button", { name: "Close modal", exact: true }));
  await waitFor(() => expect(screen.queryByRole("region", { name: "Original return source" })).not.toBeInTheDocument());
  expect(api.post).not.toHaveBeenCalled();
});

it("ignores a credit preview that finishes after the return sheet closes", async () => {
  mount(); await open(); fill();
  let finish!: () => Promise<void>; const quote = api.post.getMockImplementation()!;
  api.post.mockImplementationOnce((url, body, config) => new Promise(resolve => { finish = async () => resolve(await quote(url, body, config)); }));
  fireEvent.click(screen.getByRole("button", { name: "Review source credit" }));
  await waitFor(() => expect(api.post).toHaveBeenCalledOnce());
  fireEvent.click(screen.getByRole("button", { name: "Close modal", exact: true }));
  await act(async () => { await finish(); });
  expect(screen.queryByRole("region", { name: "Reviewed return credit" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Approve and post return" })).not.toBeInTheDocument();
  expect(api.post).toHaveBeenCalledOnce();
});

it("keeps the chosen returned condition in the reviewed credit and committed return", async () => {
  mount(); await open(); fill();
  fireEvent.click(screen.getByRole("combobox", { name: "Returned condition ACTUAL-BATCH" }));
  fireEvent.click(await screen.findByRole("option", { name: "Unopened", exact: true }));
  await review();
  fireEvent.click(screen.getByRole("button", { name: "Approve and post return" }));
  await screen.findByText("Return committed");
  expect(api.post.mock.calls[0][1].lines[0].condition).toBe("unopened");
  expect(api.post.mock.calls[1][1].lines[0].condition).toBe("unopened");
});

it("supports B2B billed+free split returns, blocks unproportional billed-only return locally, and prints B2B credit note", async () => {
  const b2bSource = {
    invoiceId: "b2b-inv",
    invoiceNumber: "B2B/26-27/000005",
    invoiceType: "B2B",
    documentVersion: 4,
    locationId: "branch",
    currency: "INR",
    customerName: "Deccan Distributors",
    returnRevision: 0,
    paymentRevision: 0,
    totalPaise: 112000,
    paidPaise: 0,
    creditedPaise: 0,
    balancePaise: 112000,
    refundPayablePaise: 0,
    lines: [{
      sourceLineId: "sch-line",
      sourceBatchId: "sch-batch-1",
      medicineId: "med1",
      description: "Scheme Med",
      batchNumber: "SCH-LOT-01",
      soldQuantity: 12,
      soldBilledQuantity: 10,
      soldFreeQuantity: 2,
      returnedQuantity: 0,
      returnedBilledQuantity: 0,
      returnedFreeQuantity: 0,
      remainingQuantity: 12,
      remainingBilledQuantity: 10,
      remainingFreeQuantity: 2,
      scheme: { mode: "configured", label: "10+2", buyQuantity: 10, freeQuantity: 2, unit: "base" },
      unitSnapshot: { baseUnit: "tablet" },
      expiryValue: "2028-12-31",
    }],
    credits: [],
  };

  api.get.mockReset().mockImplementation(async (url: string) =>
    url.includes("/return-source?")
      ? response(b2bSource)
      : url.includes("/pharmacy/returns/")
        ? response({
            id: "b2b-ret",
            invoiceId: "b2b-inv",
            invoiceNumber: b2bSource.invoiceNumber,
            locationId: "branch",
            actorId: "operator",
            approvedBy: "approver",
            createdAt: "2026-11-28T10:00:00Z",
            reason: "Damaged 5+1 scheme goods",
            reviewReference: "B2B-REV-1",
            lines: [{ description: "Scheme Med", batchNumber: "SCH-LOT-01", quantity: 6, billedQuantity: 5, freeQuantity: 1, condition: "damaged", payablePaise: 56000 }],
            creditNote: {
              id: "b2b-cn",
              returnId: "b2b-ret",
              locationId: "branch",
              invoiceId: "b2b-inv",
              sourceInvoiceNumber: b2bSource.invoiceNumber,
              sourceIssuedAt: "2026-11-27T10:00:00Z",
              issuedAt: "2026-11-28T10:00:00Z",
              creditNoteNumber: "C00012627/000010",
              currency: "INR",
              taxAdjustment: "professional_review_required",
              baseAmountPaise: 50000,
              cgstPaise: 0,
              sgstPaise: 0,
              utgstPaise: 0,
              igstPaise: 6000,
              grossAmountPaise: 56000,
              roundOffPaise: 0,
              payablePaise: 56000,
              issuerSnapshot: {
                issuer: { legalName: "Ekavyu Depot", address: "Ahmedabad", wholesaleDrugLicenceNumbers: ["GJ-20B-880"], gstin: "24AAACE1234F1Z5" },
                recipient: { name: "Deccan Distributors" },
              },
            },
          })
        : response({ items: [{ id: "b2b-inv", invoiceNumber: b2bSource.invoiceNumber, totalAmount: 1120, currency: "INR" }], nextCursor: null }),
  );
  api.post.mockReset().mockImplementation(async (url: string, body: any, config: any) =>
    url.endsWith("/quote")
      ? response({
          invoiceId: "b2b-inv",
          locationId: "branch",
          currency: "INR",
          disposition: "quarantined",
          totals: { payablePaise: 56000, baseAmountPaise: 50000, cgstPaise: 0, sgstPaise: 0, igstPaise: 6000 },
          issueInput: { ...body, expectedReturnRevision: 0, expectedPaymentRevision: 0, expectedCreditPaise: 56000 },
        })
      : response({
          returnId: "b2b-ret",
          invoiceId: "b2b-inv",
          locationId: "branch",
          invoiceNumber: b2bSource.invoiceNumber,
          creditNoteId: "b2b-cn",
          creditNoteNumber: "C00012627/000010",
          creditedPaise: 56000,
          totalCreditedPaise: 56000,
          balancePaise: 56000,
          refundPayablePaise: 0,
          disposition: "quarantined",
          taxAdjustment: "professional_review_required",
          revision: 1,
          requestKey: config.headers["Idempotency-Key"],
        }),
  );

  mount();
  await screen.findAllByRole("button", { name: `Review return ${b2bSource.invoiceNumber}` });
  fireEvent.click(within(screen.getByRole("table", { name: "Return invoices" })).getByRole("button", { name: `Review return ${b2bSource.invoiceNumber}` }));
  await screen.findByRole("region", { name: "Original return source" });
  expect(screen.getByText(/Sold 10\+2/)).toBeInTheDocument();

  // Attempt anti-gaming 5 billed + 0 free -> rejected locally before API call
  fireEvent.change(screen.getByLabelText("Return billed quantity SCH-LOT-01"), { target: { value: "5" } });
  fireEvent.change(screen.getByLabelText("Actual return reason"), { target: { value: "Damaged 5+1 scheme goods" } });
  fireEvent.change(screen.getByLabelText("Actual approval/review reference"), { target: { value: "B2B-REV-1" } });
  fireEvent.click(screen.getByRole("checkbox", { name: /physical quarantine/ }));
  fireEvent.click(screen.getByRole("button", { name: "Review source credit" }));
  await screen.findByText(/Return proportion must include corresponding free scheme units/);
  expect(api.post).not.toHaveBeenCalled();

  // Proportional 5+1 return succeeds and shows IGST & B2B credit note with wholesale drug licence + 6 (5+1) qty
  fireEvent.change(screen.getByLabelText("Return free quantity SCH-LOT-01"), { target: { value: "1" } });
  fireEvent.click(screen.getByRole("button", { name: "Review source credit" }));
  await screen.findByRole("region", { name: "Reviewed return credit" });
  expect(screen.getByText("IGST")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Approve and post return" }));
  await screen.findByText("Return committed");

  fireEvent.click(screen.getByRole("button", { name: "View credit note C00012627/000010" }));
  const paper = await screen.findByRole("article", { name: "Saved sales return credit note" });
  expect(paper).toHaveTextContent("GJ-20B-880");
  expect(paper).toHaveTextContent("6 (5+1)");
  expect(paper).toHaveTextContent(/IGST ₹60\.00/);
});

it("supports B2B unopened restock inspection and commercial credit note without GST while locking damaged lots to quarantine", async () => {
  const mixedSource = {
    ...source,
    invoiceId: "b2b-inv-2",
    invoiceNumber: "B2B/26-27/000009",
    invoiceType: "B2B",
    documentVersion: 4,
    isTaxableDocument: true,
    lines: [{ ...source.lines[0], eligibleForRestock: true, stockStatus: "active" }],
  };
  api.get.mockReset().mockImplementation(async (url: string) =>
    url.includes("/return-source?")
      ? response(mixedSource)
      : response({ items: [{ id: mixedSource.invoiceId, invoiceNumber: mixedSource.invoiceNumber, totalAmount: 20, currency: "INR" }], nextCursor: null }),
  );
  api.post.mockReset().mockImplementation(async (url: string, body: any, config: any) =>
    url.endsWith("/quote")
      ? response({
          invoiceId: mixedSource.invoiceId,
          locationId: "branch",
          currency: "INR",
          disposition: "restocked",
          noteKind: body.noteKind,
          totals: { payablePaise: 900, baseAmountPaise: 900, cgstPaise: 0, sgstPaise: 0 },
          issueInput: { ...body, expectedReturnRevision: 0, expectedPaymentRevision: 0, expectedCreditPaise: 900 },
        })
      : response({
          returnId: "ret-restock",
          invoiceId: mixedSource.invoiceId,
          locationId: "branch",
          invoiceNumber: mixedSource.invoiceNumber,
          creditNoteId: "cn-comm",
          creditNoteNumber: "C00012627/000099",
          noteKind: body.noteKind,
          creditedPaise: 900,
          totalCreditedPaise: 900,
          balancePaise: 1100,
          refundPayablePaise: 0,
          disposition: "restocked",
          taxAdjustment: "commercial_no_gst_adjustment",
          revision: 1,
          requestKey: config.headers["Idempotency-Key"],
        }),
  );

  mount();
  await screen.findAllByRole("button", { name: `Review return ${mixedSource.invoiceNumber}` });
  fireEvent.click(within(screen.getByRole("table", { name: "Return invoices" })).getByRole("button", { name: `Review return ${mixedSource.invoiceNumber}` }));
  await screen.findByRole("region", { name: "Original return source" });

  // While condition is "unknown", restock is disabled; switching to "unopened" enables Restock
  expect(screen.getByRole("combobox", { name: "Return disposition ACTUAL-BATCH" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Return quantity ACTUAL-BATCH"), { target: { value: "1" } });
  fireEvent.click(screen.getByRole("combobox", { name: "Returned condition ACTUAL-BATCH" }));
  fireEvent.click(await screen.findByRole("option", { name: "Unopened", exact: true }));
  expect(screen.getByRole("combobox", { name: "Return disposition ACTUAL-BATCH" })).toBeEnabled();

  fireEvent.click(screen.getByRole("combobox", { name: "Return disposition ACTUAL-BATCH" }));
  fireEvent.click(await screen.findByRole("option", { name: "Restock", exact: true }));
  fireEvent.click(screen.getByRole("combobox", { name: "Credit note kind" }));
  fireEvent.click(await screen.findByRole("option", { name: /Commercial Credit Note/ }));
  fireEvent.change(screen.getByLabelText("Actual return reason"), { target: { value: "Sealed strip returned within inspection" } });
  fireEvent.change(screen.getByLabelText("Actual approval/review reference"), { target: { value: "QC-PASS-1" } });

  fireEvent.click(screen.getByRole("button", { name: "Review source credit" }));
  await screen.findByText(/Confirm quality inspection of unopened unexpired items before restocking/);
  fireEvent.click(screen.getByRole("checkbox", { name: /verified unexpired saleable condition for restocking/ }));

  await review();
  expect(screen.getByText(/Commercial note/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Approve and post return" }));
  await screen.findByText("Return committed");
  expect(api.post.mock.calls[1][1]).toMatchObject({
    noteKind: "commercial_credit_note",
    confirmedInspection: true,
    lines: [{ condition: "unopened", disposition: "restock", quantity: 1 }],
  });
});

it("hides wholesale CRN IRN controls on retail B2C credit notes and enforces Sec 34(2) commercial note notice when expired", async () => {
  const retailDoc = {
    id: "ret-b2c",
    invoiceId: "invoice",
    invoiceNumber: source.invoiceNumber,
    locationId: "branch",
    actorId: "op",
    approvedBy: "app",
    createdAt: "2026-10-20T06:30:00Z",
    reason: "Retail return",
    reviewReference: "RET-REV-1",
    lines: [{ description: "Original product", batchNumber: "ACTUAL-BATCH", quantity: 1, condition: "unopened", payablePaise: 1000 }],
    creditNote: {
      id: "cn-b2c",
      returnId: "ret-b2c",
      locationId: "branch",
      invoiceId: "invoice",
      sourceInvoiceNumber: source.invoiceNumber,
      sourceIssuedAt: "2026-10-19T06:30:00Z",
      issuedAt: "2026-10-20T06:30:00Z",
      creditNoteNumber: "C00012627/000077",
      currency: "INR",
      taxAdjustment: "professional_review_required",
      baseAmountPaise: 1000,
      cgstPaise: 0,
      sgstPaise: 0,
      grossAmountPaise: 1000,
      roundOffPaise: 0,
      payablePaise: 1000,
      issuerSnapshot: { issuer: { legalName: "Captured Pharmacy", address: "Captured branch", drugLicenceNumbers: ["CAPTURED-LICENCE"] }, recipient: { name: "Walk-in customer" } },
    },
  };
  const expiredB2bSource = {
    ...source,
    invoiceId: "inv-exp",
    invoiceNumber: "B2B/24-25/000012",
    documentVersion: 4,
    isTaxableDocument: true,
    sec34GstDeadline: "2025-11-30",
    sec34GstExpired: true,
  };
  api.get.mockReset().mockImplementation(async (url: string) =>
    url.includes("/return-source?")
      ? response(expiredB2bSource)
      : url.includes("/pharmacy/returns/ret-b2c")
        ? response(retailDoc)
        : response({ items: [{ id: "inv-exp", invoiceNumber: expiredB2bSource.invoiceNumber, totalAmount: 20, currency: "INR" }], nextCursor: null }),
  );
  mount();
  await screen.findAllByRole("button", { name: `Review return ${expiredB2bSource.invoiceNumber}` });
  fireEvent.click(within(screen.getByRole("table", { name: "Return invoices" })).getByRole("button", { name: `Review return ${expiredB2bSource.invoiceNumber}` }));
  await screen.findByText(/CGST Sec 34\(2\) GST credit deadline passed/);
  expect(screen.getByRole("combobox", { name: "Credit note kind" })).toBeDisabled();

  // Commit path verified elsewhere; also confirm retail B2C credit button hides NIC CRN JSON / Generate CRN IRN
  api.get.mockResolvedValueOnce(response(retailDoc));
  const { PharmacyReturnDocumentButton } = await import("@/components/pharmacy/PharmacyReturnDocumentButton");
  render(<ToastProvider><PharmacyReturnDocumentButton returnId="ret-b2c" locationId="branch" creditNoteNumber="C00012627/000077" canApprove /></ToastProvider>);
  fireEvent.click(screen.getByRole("button", { name: /View credit note C00012627\/000077/ }));
  await screen.findByRole("article", { name: "Saved sales return credit note" });
  expect(screen.queryByRole("button", { name: "NIC CRN JSON" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Generate CRN IRN" })).not.toBeInTheDocument();
});

it("posts an unlinked/multi-bill customer expiry return into physical quarantine with a Commercial Credit Note", async () => {
  api.get.mockImplementation(async (url: string) => {
    if (url.includes("/medicines?")) {
      return { data: { data: [{ id: "med-1", name: "Amoxycillin 500", stockRevision: 2, unitDefinition: { version: 1, baseUnit: "tablet", packUnit: "strip", unitsPerPack: 10 } }] }, headers: { "x-total-pages": "1", "x-total-count": "1" } };
    }
    return response({ items: [], nextCursor: null });
  });
  api.post.mockResolvedValueOnce(
    response({
      returnId: "ret-unlinked-1",
      returnKind: "unlinked_expiry",
      disposition: "quarantined",
      financialNoteNumber: "FC00012627/00088",
      approvedCreditPaise: 30000,
    }),
  );

  mount();
  fireEvent.click(screen.getByRole("button", { name: "Unlinked Expiry" }));
  await screen.findByText("Expired items to quarantine");

  const medCombobox = screen.getByRole("combobox", { name: "Medicine *" });
  await waitFor(() => expect(document.getElementById(medCombobox.id.replace(/-trigger$/, ""))).toHaveTextContent(/Amoxycillin 500/));
  fireEvent.click(medCombobox);
  fireEvent.click(await screen.findByRole("option", { name: /Amoxycillin 500/ }));

  fireEvent.change(screen.getByLabelText("Reference bill numbers (comma-separated)"), { target: { value: "INV-101, INV-102" } });
  fireEvent.change(screen.getByLabelText("Batch No *"), { target: { value: "AMX-EXP-01" } });
  fireEvent.change(screen.getByLabelText("Value *"), { target: { value: "2026-10" } });
  fireEvent.change(screen.getByLabelText("Qty (base) *"), { target: { value: "3" } });
  fireEvent.change(screen.getByLabelText("Credit (INR)"), { target: { value: "300" } });
  fireEvent.change(screen.getByLabelText("Expiry return reason *"), { target: { value: "Customer returned expired multi-bill stock" } });
  fireEvent.change(screen.getByLabelText("Approval reference *"), { target: { value: "UNLINK-EXP-01" } });
  fireEvent.click(screen.getByRole("checkbox", { name: "I placed these expired goods in physical quarantine (excluded from restocking)" }));
  fireEvent.click(screen.getByRole("button", { name: "Quarantine & Issue Credit" }));

  await screen.findByText("Unlinked expiry return quarantined");
  expect(api.post).toHaveBeenCalledWith(
    "/pharmacy/returns/unlinked-expiry",
    expect.objectContaining({
      locationId: "branch",
      referenceInvoiceNumbers: ["INV-101", "INV-102"],
      confirmedQuarantine: true,
      lines: [
        expect.objectContaining({
          medicineId: "med-1",
          batchNumber: "AMX-EXP-01",
          expiry: { precision: "month", value: "2026-10" },
          quantity: 3,
          creditPaise: 30000,
          expectedStockRevision: 2,
        }),
      ],
    }),
    expect.anything(),
  );
});
