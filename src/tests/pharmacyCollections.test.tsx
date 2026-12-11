import { drawerFixture } from "./fixtures/pharmacyDrawer";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { PharmacyCollectionForm } from "@/components/pharmacy/PharmacyCollectionForm";
import { PharmacyCollections } from "@/components/pharmacy/PharmacyCollections";
import { ToastProvider } from "@/components/ui";
import { useAuthStore } from "@/store/authStore";
import { collectionInvoicePage, validateCollectionReceipt } from "@/lib/pharmacyCollections";
import { datePickerInput } from "./datePickerTestUtils";

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("@/lib/api", () => ({ default: api }));
const response = (data: unknown) => ({ data: { data } });
const summary = { id: "invoice", invoiceNumber: "I00012627/000001", status: "unpaid", totalAmount: 20, currency: "INR", customerSnapshot: { anonymous: false, partyId: "customer", name: "Recorded customer" } };
const invoice = { ...summary, kind: "pharmacy", documentVersion: 2, locationId: "branch", paymentRevision: 0, amountPaid: 0, balanceDue: 20, items: [] };
const receipt = { receiptId: "receipt", invoiceId: "invoice", invoiceNumber: summary.invoiceNumber, locationId: "branch", currency: "INR", actorId: "cashier", paidAt: "2026-10-20T08:00:00Z", creditedPaise: 0, collectedPaise: 2000, paidPaise: 2000, balancePaise: 0, revision: 1, cashTenderedPaise: 2500, cashChangePaise: 500, status: "paid", evidenceMode: "staff_confirmed_manual", shiftId: drawerFixture.id, drawerCode: drawerFixture.drawerCode, entries: [{ componentId: "component-1", amountPaise: 2000, paymentMethod: "cash" }] };
const mount = (canCollect = true, locationId = "branch") => render(<ToastProvider><PharmacyCollections locationId={locationId} canCollect={canCollect} /></ToastProvider>);
const open = async () => { fireEvent.click(await screen.findByRole("button", { name: `Open sale ${summary.invoiceNumber}` })); await screen.findByRole("dialog", { name: /Collect payment|Bill & receipts/ }); if (screen.queryByRole("button", { name: "Record payment" })) await screen.findByRole("button", { name: "Recheck open drawer" }); };
function change(label: string, value: string) {
  const control = screen.getByLabelText(label), input = control.getAttribute("role") === "combobox" ? document.getElementById(control.id.replace(/-trigger$/, ""))! : control;
  fireEvent.change(input, { target: { value } });
}
function confirm() { fireEvent.click(screen.getByRole("checkbox", { name: /I confirmed/ })); }
beforeEach(() => {
  useAuthStore.setState({ user: { id: "cashier", name: "Cashier", role: "cashier", email: "cashier@example.test", organization_id: "org", permissions: ["PHARMACY_COLLECT_PAYMENT"] } });
  sessionStorage.clear(); api.get.mockReset().mockImplementation(async (url: string) => url === "/pharmacy/till" ? response({ active: drawerFixture }) : url.includes("/collection-operations/") ? response({ ...receipt, requestKey: "pending-reference" }) : url.includes("/collections?") ? response({ items: [], nextCursor: null }) : url.includes("/invoices/invoice?") ? response(invoice) : response({ items: [summary], nextCursor: null }));
  api.post.mockReset().mockImplementation(async (_path: string, body: { entries: unknown[]; cashTenderedPaise: number }, config: { headers: { "Idempotency-Key": string } }) => response({ ...receipt, entries: body.entries, cashTenderedPaise: body.cashTenderedPaise, cashChangePaise: body.cashTenderedPaise - 2000, requestKey: config.headers["Idempotency-Key"] }));
  Object.defineProperty(Element.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
});
afterEach(() => { vi.restoreAllMocks(); });
it("opens sales with the overview's business day already applied", async () => {
  const date = "2026-10-20";
  api.get.mockResolvedValue(response({ items: [summary], nextCursor: null, period: { startDate: date, endDate: date, timezone: "Asia/Kolkata" } }));
  render(<ToastProvider><PharmacyCollections locationId="branch" canCollect={false} initialDate={date} /></ToastProvider>);
  await screen.findByRole("button", { name: `Open sale ${summary.invoiceNumber}` });
  expect(api.get.mock.calls[0][0]).toContain(`startDate=${date}&endDate=${date}`);
  expect(api.post).not.toHaveBeenCalled();
});
it("shows ten bills per table page with visible date controls and a top recovery action", async () => {
  api.get.mockResolvedValue(response({ items: Array.from({ length: 11 }, (_, index) => ({ ...summary, id: `invoice-${index}`, invoiceNumber: `BILL-${index + 1}` })), nextCursor: null }));
  mount(false);
  await screen.findByRole("button", { name: "Open sale BILL-1" });
  expect(screen.getByRole("button", { name: "Open sale BILL-10" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Open sale BILL-11" })).not.toBeInTheDocument();
  expect(screen.getByRole("form", { name: "Sales date filter" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Next page" }));
  expect(screen.getByRole("button", { name: "Open sale BILL-11" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Open sale BILL-1" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Recover sale" }));
  expect(screen.getByRole("dialog", { name: "Recover sale" })).toBeInTheDocument();
  expect(api.post).not.toHaveBeenCalled();
});
it("keeps recent-bill dialogs out of the counter layout while loading and after opening", async () => {
  const onClose = vi.fn();
  render(<ToastProvider><div data-testid="counter-dialog-host"><PharmacyCollections locationId="branch" canCollect={false} initialInvoiceId="invoice" focusOnly onInvoiceClose={onClose} /></div></ToastProvider>);
  const host = screen.getByTestId("counter-dialog-host");
  expect(host).toBeEmptyDOMElement();
  await screen.findByRole("dialog", { name: "Bill & receipts" });
  expect(host).toBeEmptyDOMElement();
  fireEvent.click(screen.getByRole("button", { name: "Close modal" }));
  expect(onClose).toHaveBeenCalledOnce();
});
it("keeps recent-bill failures in a dialog without shifting the counter layout", async () => {
  api.get.mockRejectedValue(Error("Bill could not be loaded"));
  render(<ToastProvider><div data-testid="counter-dialog-host"><PharmacyCollections locationId="branch" canCollect={false} initialInvoiceId="invoice" focusOnly /></div></ToastProvider>);
  await screen.findByRole("dialog", { name: "Bill unavailable" });
  expect(screen.getByTestId("counter-dialog-host")).toBeEmptyDOMElement();
});
it("requires actual receipt confirmation and records exact paise with a stable key", async () => {
  mount(); await open(); expect(screen.getByRole("button", { name: "Record payment" })).toBeDisabled(); expect(api.post).not.toHaveBeenCalled();
  change("Cash tendered (INR)", "25"); confirm(); fireEvent.click(screen.getByRole("button", { name: "Record payment" })); await screen.findByText("Collection confirmed");
  expect(api.post).toHaveBeenCalledWith("/pharmacy/invoices/invoice/collections", expect.objectContaining({ locationId: "branch", expectedPaymentRevision: 0, expectedBalancePaise: 2000, manualConfirmed: true, cashTenderedPaise: 2500, entries: [{ componentId: expect.any(String), amountPaise: 2000, paymentMethod: "cash" }] }), expect.objectContaining({ headers: { "Idempotency-Key": expect.any(String) } }));
  expect(screen.getByRole("region", { name: "Committed collection receipt" })).toHaveTextContent(/Change.*5/);
  expect(Object.keys(sessionStorage).filter(key => key.startsWith("pharmacy-")).length).toBe(1); expect(sessionStorage.getItem(sessionStorage.key(0)!)).not.toMatch(/amount|customer|cashTendered/);
  fireEvent.click(screen.getByRole("button", { name: "Done with collection" })); expect(Object.keys(sessionStorage).filter(key => key.startsWith("pharmacy-")).length).toBe(0);
});
it("resets receipt confirmation whenever the cash input or payment method changes", async () => {
  mount(); await open(); confirm(); expect(screen.getByRole("button", { name: "Record payment" })).toBeEnabled();
  change("Cash tendered (INR)", "50");
  expect(screen.getByRole("checkbox", { name: /I confirmed/ })).not.toBeChecked();
  expect(screen.getByRole("button", { name: "Record payment" })).toBeDisabled();
  confirm(); fireEvent.click(screen.getByRole("button", { name: "UPI", exact: true }));
  expect(screen.queryByLabelText("Cash tendered (INR)")).not.toBeInTheDocument();
  change("Actual payment reference 1", "VERIFIED-UPI");
  expect(screen.getByRole("button", { name: "Record payment" })).toBeDisabled(); confirm();
  expect(screen.getByRole("button", { name: "Record payment" })).toBeEnabled();
  expect(api.post).not.toHaveBeenCalled();
});
it("lets a recorded customer make an explicit partial payment", async () => {
  api.post.mockImplementation(async (_url, body, config) => response({ ...receipt, collectedPaise: 800, paidPaise: 800, balancePaise: 1200, status: "partially_paid", entries: body.entries, cashTenderedPaise: body.cashTenderedPaise, cashChangePaise: body.cashTenderedPaise - 800, requestKey: config.headers["Idempotency-Key"] }));
  mount(); await open(); fireEvent.click(screen.getByRole("button", { name: "Partial payment", exact: true }));
  change("Amount received 1 (INR)", "8"); change("Cash tendered (INR)", "10");
  expect(screen.getByText(/Due after this payment/)).toHaveTextContent("12.00");
  confirm(); fireEvent.click(screen.getByRole("button", { name: "Record payment" }));
  await screen.findByText("Collection confirmed");
  expect(screen.getByRole("region", { name: "Committed collection receipt" })).toHaveTextContent("Part payment recorded");
  expect(api.post.mock.calls[0][1]).toMatchObject({ cashTenderedPaise: 1000, entries: [expect.objectContaining({ amountPaise: 800 })] });
});
it("requires the full walk-in balance and fills the unallocated split amount", async () => {
  const get = api.get.getMockImplementation()!;
  api.get.mockImplementation(async (url, config) => url.includes("/invoices/invoice?") ? response({ ...invoice, customerSnapshot: { anonymous: true } }) : get(url, config));
  mount(); await open(); expect(screen.queryByRole("button", { name: "Partial payment", exact: true })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Add split payment" }));
  change("Amount received 1 (INR)", "8");
  fireEvent.click(screen.getByRole("button", { name: "Use remaining ₹12.00" }));
  expect(screen.getByLabelText("Amount received 2 (INR)")).toHaveValue(12);
  change("Actual payment reference 2", "UPI-VERIFIED"); confirm();
  expect(screen.getByRole("button", { name: "Record payment" })).toBeEnabled();
  change("Amount received 2 (INR)", "10");
  expect(screen.getByRole("button", { name: "Record payment" })).toBeDisabled();
  expect(api.post).not.toHaveBeenCalled();
});
it("records split UPI/card only with actual references and zero cash tender", async () => {
  api.post.mockImplementation(async (_path: string, body: { entries: unknown[] }, config: { headers: { "Idempotency-Key": string } }) => response({ ...receipt, cashTenderedPaise: 0, cashChangePaise: 0, entries: body.entries, requestKey: config.headers["Idempotency-Key"] }));
  mount(); await open(); fireEvent.click(screen.getByRole("button", { name: "UPI", exact: true }));
  fireEvent.click(screen.getByRole("button", { name: "Add split payment" })); change("Amount received 1 (INR)", "8"); change("Payment method 2", "card"); change("Amount received 2 (INR)", "12"); confirm();
  expect(screen.getByRole("button", { name: "Record payment" })).toBeDisabled(); expect(screen.getByText(/Enter the verified transaction reference/)).toBeInTheDocument(); expect(api.post).not.toHaveBeenCalled();
  change("Actual payment reference 1", "UPI-RECEIVED-123"); change("Actual payment reference 2", "TERMINAL-APPROVED-456"); confirm(); fireEvent.click(screen.getByRole("button", { name: "Record payment" })); await screen.findByText("Collection confirmed");
  expect(api.post.mock.calls[0][1].entries).toEqual([{ componentId: expect.any(String), amountPaise: 800, paymentMethod: "upi", referenceNumber: "UPI-RECEIVED-123" }, { componentId: expect.any(String), amountPaise: 1200, paymentMethod: "card", referenceNumber: "TERMINAL-APPROVED-456" }]);
});
it("freezes submitted money and retries the identical payload/reference after transport failure", async () => {
  api.post.mockRejectedValueOnce(new Error("response lost")); mount(); await open(); confirm(); fireEvent.click(screen.getByRole("button", { name: "Record payment" })); await screen.findByText("response lost");
  const first = api.post.mock.calls[0]; expect(screen.queryByRole("button", { name: "Record payment" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Retry same collection" })); await screen.findByText("Collection confirmed"); expect(api.post.mock.calls[1]).toEqual(first);
});
it("recovers a pending reference after reload without recording another payment", async () => {
  api.post.mockRejectedValueOnce(new Error("timeout")); const view = mount(); await open(); confirm(); fireEvent.click(screen.getByRole("button", { name: "Record payment" })); await screen.findByText("timeout");
  const requestKey = api.post.mock.calls[0][2].headers["Idempotency-Key"]; view.unmount();
  api.get.mockImplementation(async (url: string) => url.includes("/collection-operations/") ? response({ ...receipt, requestKey }) : response({ items: [summary], nextCursor: null }));
  mount(); fireEvent.click(screen.getByRole("button", { name: "Check collection result" })); await screen.findByText("Collection confirmed"); expect(api.post).toHaveBeenCalledTimes(1);
});
it("restores the submitted payment amounts after reload and retries the identical collection", async () => {
  const post = api.post.getMockImplementation()!;
  api.post.mockRejectedValueOnce(Error("response lost after payment")); const view = mount(); await open(); change("Cash tendered (INR)", "25"); confirm(); fireEvent.click(screen.getByRole("button", { name: "Record payment" })); await screen.findByText("response lost after payment");
  const first = api.post.mock.calls[0]; view.unmount(); api.post.mockImplementation(post); mount();
  fireEvent.click(await screen.findByRole("button", { name: "Retry same collection" })); await screen.findByText("Collection confirmed");
  expect(api.post.mock.calls[1]).toEqual(first);
});
it("reads immutable receipt history without collection authority and pages only when requested", async () => {
  api.get.mockImplementation(async (url: string) => url.includes("/collections?") ? response({ items: [receipt], nextCursor: "next-receipt" }) : url.includes("/invoices/invoice?") ? response(invoice) : response({ items: [summary], nextCursor: null }));
  mount(false); await open(); const history = await screen.findByRole("region", { name: "Saved collection receipts" }); await within(history).findByRole("button", { name: "Print receipt" });
  expect(within(history).queryByText("Receipt details")).not.toBeInTheDocument();
  expect(within(history).getByText("Cash tendered")).toBeVisible();
  expect(within(history).queryByText(receipt.receiptId, { exact: true })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Record payment" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Next receipt page" })); await waitFor(() => expect(api.get).toHaveBeenCalledWith(expect.stringContaining("cursor=next-receipt"), expect.any(Object))); expect(api.post).not.toHaveBeenCalled();
});
it("blocks dispatch when opaque recovery reference cannot be persisted", async () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("storage unavailable"); }); mount(); await open(); confirm(); fireEvent.click(screen.getByRole("button", { name: "Record payment" })); await screen.findByText("storage unavailable"); expect(api.post).not.toHaveBeenCalled();
});
it("clears the previous branch form and ignores its late payment result", async () => {
  let finish!: (value: unknown) => void; api.post.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  const view = mount(); await open(); confirm(); fireEvent.click(screen.getByRole("button", { name: "Record payment" })); await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
  const requestKey = api.post.mock.calls[0][2].headers["Idempotency-Key"]; api.get.mockResolvedValue(response({ items: [], nextCursor: null }));
  view.rerender(<ToastProvider><PharmacyCollections locationId="other-branch" canCollect /></ToastProvider>);
  await act(async () => { finish(response({ ...receipt, cashTenderedPaise: 2000, cashChangePaise: 0, requestKey })); });
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument(); expect(screen.queryByText("Collection confirmed")).not.toBeInTheDocument(); expect(Object.keys(sessionStorage).filter(key => key.startsWith("pharmacy-")).length).toBe(1);
});
it("refuses incomplete or inconsistent server receipts", () => {
  expect(validateCollectionReceipt(receipt)).toMatchObject({ collectedPaise: 2000 });
  for (const patch of [{ collectedPaise: "2000" }, { entries: [] }, { cashChangePaise: 499 }, { status: "partially_paid" }, { evidenceMode: "qr_displayed" }]) expect(() => validateCollectionReceipt({ ...receipt, ...patch })).toThrow(/could not be confirmed/);
});

it("previews exact change with cash shortcuts while still requiring receipt confirmation", async () => {
  mount(); await open();
  fireEvent.click(screen.getByRole("button", { name: "\u20b9100.00", exact: true }));
  expect(screen.getByLabelText("Cash tendered (INR)")).toHaveValue(100);
  expect(screen.getByText("Change to return").parentElement).toHaveTextContent("\u20b980.00");
  fireEvent.click(screen.getByRole("button", { name: "Exact", exact: true }));
  expect(screen.getByLabelText("Cash tendered (INR)")).toHaveValue(20);
  expect(screen.getByText("Change to return").parentElement).toHaveTextContent("\u20b90.00");
  expect(api.post).not.toHaveBeenCalled();
});
it("searches branch sales and payment status on the server without writing", async () => {
  const get = api.get.getMockImplementation()!;
  api.get.mockImplementation(async (url: string, config: unknown) => {
    if (!url.startsWith("/pharmacy/invoices?")) return get(url, config);
    const query = new URL(url, "https://test.invalid").searchParams;
    const rows = [summary, { ...summary, id: "paid", invoiceNumber: "PAID-002", status: "paid" }].filter(row => (!query.get("search") || row.invoiceNumber.includes(query.get("search")!)) && (query.get("status") !== "unpaid" || row.status !== "paid"));
    return response({ items: rows, nextCursor: null });
  });
  mount(); await screen.findByRole("button", { name: "Open sale PAID-002" });
  fireEvent.click(screen.getByRole("tab", { name: "Unpaid", exact: true }));
  expect(screen.queryByRole("button", { name: "Open sale PAID-002" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("tab", { name: "All", exact: true }));
  change("Search sales", "PAID-002");
  expect(await screen.findByRole("button", { name: "Open sale PAID-002" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Open sale " + summary.invoiceNumber })).not.toBeInTheDocument();
  expect(api.get.mock.calls.some(([url]) => String(url).includes("search=PAID-002"))).toBe(true);
  expect(api.get.mock.calls.some(([url]) => String(url).includes("status=unpaid"))).toBe(true);
  expect(api.post).not.toHaveBeenCalled();
});

function saleDate(label: string, value: string) {
  if (label === "From") fireEvent.click(screen.getByRole("button", { name: /Sale dates/ }));
  const target = new Date(`${value}T12:00:00`);
  const name = target.toLocaleDateString(undefined, { weekday: "long", year: "numeric", month: "long", day: "numeric" });
  const dialog = screen.getByRole("dialog", { name: "Choose Sale dates" });
  for (let attempt = 0; attempt < 36 && !within(dialog).queryByRole("button", { name, exact: true }); attempt++) {
    const day = within(dialog).getAllByRole("button").find(button => /^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),/.test(button.getAttribute("aria-label") || ""));
    const displayed = new Date(day!.getAttribute("aria-label")!);
    fireEvent.click(within(dialog).getByRole("button", { name: target < displayed ? "Previous Month" : "Next Month" }));
  }
  fireEvent.click(within(dialog).getByRole("button", { name, exact: true }));
}
it("applies sale dates explicitly, retains other filters and dates across pages, and clears them", async () => {
  api.get.mockImplementation(async (url: string) => {
    const params = new URL(url, "https://test.invalid").searchParams;
    return response({ items: [summary], nextCursor: params.has("cursor") ? null : "older-sale", ...(params.has("startDate") ? { period: { startDate: params.get("startDate"), endDate: params.get("endDate"), timezone: "Asia/Kolkata" } } : {}) });
  });
  mount(); await screen.findByRole("button", { name: "Next page" });
  fireEvent.click(screen.getByRole("button", { name: "Next page" }));
  await waitFor(() => expect(api.get.mock.lastCall![0]).toContain("cursor=older-sale"));
  const picker = screen.getByRole("button", { name: /Sale dates/ });
  const today = new Date();
  const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  expect(datePickerInput(picker)).toHaveValue(`${date} to ${date}`);
  const calls = api.get.mock.calls.length;
  saleDate("From", "2026-10-21");
  saleDate("To", "2026-10-20");
  expect(api.get).toHaveBeenCalledTimes(calls);
  fireEvent.click(screen.getByRole("button", { name: "Apply" }));
  await screen.findByText(/Both dates include.*Asia\/Kolkata/);
  expect(new URL(api.get.mock.lastCall![0], "https://test.invalid").searchParams.has("cursor")).toBe(false);
  fireEvent.click(screen.getByRole("tab", { name: "Unpaid", exact: true }));
  change("Search sales", "Dated");
  await waitFor(() => expect(api.get.mock.lastCall![0]).toContain("search=Dated"));
  await screen.findByRole("button", { name: "Next page" });
  fireEvent.click(screen.getByRole("button", { name: "Next page" }));
  await waitFor(() => expect(api.get.mock.lastCall![0]).toContain("cursor=older-sale"));
  const params = new URL(api.get.mock.lastCall![0], "https://test.invalid").searchParams;
  expect(Object.fromEntries(params)).toMatchObject({ locationId: "branch", cursor: "older-sale", search: "Dated", status: "unpaid", startDate: "2026-10-20", endDate: "2026-10-21" });
  fireEvent.click(screen.getByRole("button", { name: "Clear" }));
  await waitFor(() => expect(api.get.mock.lastCall![0]).not.toContain("startDate"));
  expect(api.get.mock.lastCall![0]).toContain("status=unpaid");
  expect(screen.getByText("Sales from all dates")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Today", exact: true }));
  await waitFor(() => expect(api.get.mock.lastCall![0]).toContain(`startDate=${date}&endDate=${date}`));
  expect(screen.getByText(`Sales on ${date}`)).toBeVisible();
  expect(screen.getByRole("form", { name: "Sales date filter" })).toBeInTheDocument(); expect(api.post).not.toHaveBeenCalled();
});
it("ignores a late previous date result and reports an unconfirmed server date filter", async () => {
  let finish!: (value: unknown) => void;
  api.get.mockImplementation(async (url: string) => {
    if (url.includes("startDate=2026-10-20")) return new Promise(resolve => { finish = resolve; });
    if (url.includes("startDate=2026-10-21")) return response({ items: [], nextCursor: null });
    return response({ items: [summary], nextCursor: null });
  });
  mount(); await screen.findByRole("button", { name: "Open sale " + summary.invoiceNumber });
  saleDate("From", "2026-10-20"); saleDate("To", "2026-10-20");
  fireEvent.click(screen.getByRole("button", { name: "Apply" }));
  await waitFor(() => expect(finish).toBeTypeOf("function"));
  saleDate("From", "2026-10-21"); saleDate("To", "2026-10-21");
  fireEvent.click(screen.getByRole("button", { name: "Apply" }));
  await screen.findByText("Sales unavailable");
  expect(screen.getByText(/Sales dates could not be confirmed/)).toBeInTheDocument();
  await act(async () => { finish(response({ items: [summary], nextCursor: null, period: { startDate: "2026-10-20", endDate: "2026-10-20", timezone: "Asia/Kolkata" } })); });
  expect(screen.queryByRole("button", { name: "Open sale " + summary.invoiceNumber })).not.toBeInTheDocument();
  expect(api.post).not.toHaveBeenCalled();
});
it("refuses a server response that confirms different sale dates", async () => {
  api.get.mockResolvedValue(response({ items: [], nextCursor: null, period: { startDate: "2026-10-19", endDate: "2026-10-20", timezone: "Asia/Kolkata" } }));
  await expect(collectionInvoicePage("branch", undefined, undefined, { startDate: "2026-10-20", endDate: "2026-10-20" })).rejects.toThrow("Sales dates could not be confirmed");
});
it("does not load sales history or show date filters during checkout", async () => {
  render(<ToastProvider><PharmacyCollections locationId="branch" canCollect checkoutOnly initialInvoiceId="invoice" /></ToastProvider>);
  await screen.findByRole("dialog", { name: /Collect payment/ });
  expect(screen.queryByRole("form", { name: "Sales date filter" })).not.toBeInTheDocument();
  expect(api.get.mock.calls.some(([url]) => String(url).startsWith("/pharmacy/invoices?"))).toBe(false);
  expect(api.post).not.toHaveBeenCalled();
});

it("keeps search and payment controls available after an empty result or failed read", async () => {
  const get = api.get.getMockImplementation()!;
  api.get.mockImplementation(async (url: string, config: unknown) => {
    if (!url.startsWith("/pharmacy/invoices?")) return get(url, config);
    if (url.includes("search=failed")) throw new Error("Connection lost");
    return response({ items: url.includes("search=missing") ? [] : [summary], nextCursor: null });
  });
  mount(); await screen.findByRole("button", { name: "Open sale " + summary.invoiceNumber });
  change("Search sales", "missing");
  await screen.findAllByText("No matching sales");
  expect(screen.getByRole("searchbox", { name: "Search sales" })).toHaveValue("missing");
  expect(screen.getByRole("tab", { name: "Unpaid", exact: true })).toBeEnabled();
  change("Search sales", "failed");
  await screen.findByText("Sales unavailable");
  expect(screen.getByRole("searchbox", { name: "Search sales" })).toHaveValue("failed");
  change("Search sales", "");
  expect(await screen.findByRole("button", { name: "Open sale " + summary.invoiceNumber })).toBeInTheDocument();
  expect(api.post).not.toHaveBeenCalled();
});
it("opens drawer setup inside collection and keeps collection blocked until the drawer exists", async () => {
  const get = api.get.getMockImplementation()!;
  api.get.mockImplementation(async (url: string, config: unknown) => url === "/pharmacy/till" ? response({ active: null }) : url === "/pharmacy/till/history" ? response({ items: [], nextCursor: null }) : get(url, config));
  render(<ToastProvider><PharmacyCollections locationId="branch" canCollect canOpenTill /></ToastProvider>);
  fireEvent.click(await screen.findByRole("button", { name: "Open sale " + summary.invoiceNumber }));
  fireEvent.click(await screen.findByRole("button", { name: "Open drawer", exact: true }));
  const drawer = await screen.findByRole("dialog", { name: "Cash drawer", exact: true });
  expect(await within(drawer).findByLabelText("Physical drawer code")).toBeEnabled();
  fireEvent.click(within(drawer).getByRole("button", { name: "Close modal", exact: true }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Record payment" })).toBeDisabled());
  expect(screen.getByLabelText("Cash tendered (INR)")).toHaveValue(20);
  expect(api.post).not.toHaveBeenCalled();
});

it("leads with the bill total for a paid invoice and keeps receipt references secondary", async () => {
  render(<ToastProvider><PharmacyCollectionForm invoice={{ ...invoice, status: "paid", amountPaid: 20, balanceDue: 0 }} canCollect busy={false} onClose={vi.fn()} onSubmit={vi.fn()} /></ToastProvider>);
  const summary = screen.getByRole("region", { name: "Bill payment summary" });
  expect(within(summary).getByText("Paid in full")).toBeInTheDocument();
  expect(within(summary).getByText("Bill total").nextElementSibling).toHaveTextContent("20.00");
  expect(screen.queryByRole("button", { name: "Record payment" })).not.toBeInTheDocument();
  expect(await screen.findByText("No payment receipts recorded for this bill.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Close collections" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Close modal" })).toBeInTheDocument();
  expect(api.post).not.toHaveBeenCalled();
});
it("distinguishes settled credit from cash received and confirmed refunds", async () => {
  render(<ToastProvider><PharmacyCollectionForm invoice={{ ...invoice, status: "paid", amountPaid: 15, balanceDue: 0, creditedPaise: 500, refundedPaise: 200 }} canCollect={false} busy={false} onClose={vi.fn()} onSubmit={vi.fn()} /></ToastProvider>);
  expect(screen.getByText("Settled")).toBeInTheDocument();
  expect(screen.getByText("Credits applied").nextElementSibling).toHaveTextContent("5.00");
  expect(screen.getByText("Confirmed refunds").nextElementSibling).toHaveTextContent("2.00");
  expect(screen.getByText("Received shows gross receipts before refunds.")).toBeInTheDocument();
  await screen.findByText("No payment receipts recorded for this bill.");
  expect(api.post).not.toHaveBeenCalled();
});
it("opens the bill collection drawer immediately with bill summary while invoice details load", async () => {
  let resolveInvoice!: (value: unknown) => void;
  const pendingInvoice = new Promise(resolve => { resolveInvoice = resolve; });
  const defaultGet = api.get.getMockImplementation()!;
  api.get.mockImplementation(async (url: string, config: unknown) =>
    url.includes("/invoices/invoice?") ? pendingInvoice : defaultGet(url, config));
  mount(true);
  fireEvent.click(await screen.findByRole("button", { name: `Open sale ${summary.invoiceNumber}` }));
  const loadingSheet = screen.getByRole("dialog", { name: summary.invoiceNumber });
  expect(within(loadingSheet).getByText("Recorded customer")).toBeInTheDocument();
  expect(within(loadingSheet).getByText("Loading bill details...")).toBeInTheDocument();
  await act(async () => { resolveInvoice(response(invoice)); });
  await screen.findByRole("dialog", { name: "Collect payment" });
});
