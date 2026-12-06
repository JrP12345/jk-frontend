import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import { PharmacyPurchaseOperations } from "@/components/pharmacy/PharmacyPurchaseOperations";
import { PharmacySaleControls } from "@/components/pharmacy/PharmacySaleControls";
import { PharmacySupplierRates } from "@/components/pharmacy/PharmacySupplierRates";
import type { PurchaseDraft } from "@/services/pharmacyPurchase.service";
import { useAuthStore } from "@/store/authStore";

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn() }));
vi.mock("@/lib/api", () => ({ default: api }));

const locationId = "1".repeat(24);
const medicineId = "2".repeat(24);
const supplierId = "3".repeat(24);
const batchId = "4".repeat(24);
const recallId = "5".repeat(24);
const response = (data: unknown) => ({ data: { data } });

function makeDraft(overrides: Partial<PurchaseDraft> = {}): PurchaseDraft {
  return {
    id: "draft-1",
    locationId,
    supplierId,
    supplierSnapshot: { name: "Acme Pharma", address: "Pune", revision: 0 },
    supplierInvoiceNumber: "INV-VAR-1",
    invoiceDate: "2026-10-20",
    invoiceFY: "2026-2027",
    statedTotalPaise: 649,
    revision: 0,
    status: "draft",
    notes: "",
    lines: [
      {
        lineId: "source-line-0001",
        medicineId,
        expectedUnitVersion: 1,
        packs: 1,
        looseUnits: 0,
        freePacks: 0,
        freeLooseUnits: 0,
        billedBaseUnits: 10,
        freeBaseUnits: 0,
        baseAmountPaise: 5500,
        discountPaise: 0,
        gstRateBps: 1800,
        hsnCode: "300490",
        sellingPricePaise: 700,
        unitSnapshot: { version: 1, baseUnit: "tablet", packUnit: "strip", unitsPerPack: 10 },
        medicineSnapshot: { name: "RecallTab 500", genericName: "Paracetamol" },
        varianceSnapshot: {
          source: "contract_branch",
          expectedUnitRatePaise: 500,
          effectiveUnitRatePaise: 550,
          toleranceBps: 200,
          tolerancePaise: 0,
          variancePerUnitPaise: 50,
          totalVariancePaise: 500,
          varianceBps: 1000,
          exceeded: true,
        },
      } as PurchaseDraft["lines"][number],
    ],
    varianceApproval: {
      status: "pending_approval",
      exceededCount: 1,
      totalOverchargePaise: 500,
    },
    ...overrides,
  };
}

beforeEach(() => {
  sessionStorage.clear();
  api.get.mockReset();
  api.post.mockReset();
  api.put.mockReset();
  Object.defineProperty(Element.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
});

afterEach(() => {
  vi.restoreAllMocks();
});

it("manages supplier rate contracts without disturbing initial comparison queries", async () => {
  useAuthStore.setState({
    user: {
      id: "buyer",
      name: "Buyer",
      email: "buyer@example.test",
      role: "buyer",
      organization_id: "org",
      permissions: ["PHARMACY_VIEW_PURCHASES", "PHARMACY_VIEW_COST", "PHARMACY_PURCHASE"],
    },
  });
  api.get.mockImplementation(async (url: string) => {
    if (url.includes("purchase-products")) {
      return response({
        items: [{ id: medicineId, name: "RecallTab 500", unitDefinition: { version: 1, baseUnit: "tablet", packUnit: "strip", unitsPerPack: 10 } }],
        nextCursor: null,
      });
    }
    if (url.includes("supplier-contracts")) {
      return response({
        items: [
          {
            id: "c1",
            scope: "branch",
            locationId,
            supplierId,
            supplierName: "Acme Pharma",
            medicineId,
            medicineName: "RecallTab 500",
            baseUnit: "tablet",
            contractReference: "RC-2026-1",
            priceBasis: "contract_rate",
            unitRatePaise: 500,
            unitVersion: 1,
            toleranceBps: 200,
            tolerancePaise: 0,
            blockOverTolerance: true,
            validFrom: "2026-01-01",
            validUntil: null,
            active: true,
            revision: 0,
          },
        ],
      });
    }
    if (url.includes("/parties")) {
      return response({
        items: [{ id: supplierId, name: "Acme Pharma", kinds: ["supplier"], archived: false, revision: 0, address: "Pune", locationIds: [locationId], gstRegistration: "unregistered" }],
        nextCursor: null,
      });
    }
    return response({ items: [], nextCursor: null });
  });
  api.put.mockResolvedValue(
    response({
      id: "c1",
      scope: "branch",
      locationId,
      supplierId,
      supplierName: "Acme Pharma",
      medicineId,
      medicineName: "RecallTab 500",
      baseUnit: "tablet",
      contractReference: "RC-2026-2",
      priceBasis: "contract_rate",
      unitRatePaise: 525,
      unitVersion: 1,
      toleranceBps: 200,
      tolerancePaise: 0,
      blockOverTolerance: true,
      validFrom: "2026-01-01",
      validUntil: null,
      active: true,
      revision: 1,
    }),
  );

  render(
    <ToastProvider>
      <PharmacySupplierRates locationId={locationId} onInvoice={vi.fn()} />
    </ToastProvider>,
  );

  fireEvent.click(screen.getByRole("button", { name: "Find medicine" }));
  fireEvent.click(await screen.findByRole("button", { name: "Compare RecallTab 500" }));
  expect(api.get).toHaveBeenCalledTimes(1);

  fireEvent.click(screen.getByRole("button", { name: "Manage supplier contracts" }));
  await screen.findByText(/Rate ₹5\.00 \/ tablet/);

  fireEvent.change(screen.getByLabelText("Contract unit rate (₹ per tablet)"), { target: { value: "5.25" } });
  fireEvent.change(screen.getByLabelText("Contract reference"), { target: { value: "RC-2026-2" } });
  fireEvent.click(screen.getByRole("button", { name: "Save supplier contract" }));

  await screen.findByText("Saved supplier rate contract for Acme Pharma.");
  expect(api.put).toHaveBeenCalledWith(
    "/pharmacy/supplier-contracts",
    expect.objectContaining({
      locationId,
      supplierId,
      medicineId,
      unitRatePaise: 525,
      toleranceBps: 200,
      contractReference: "RC-2026-2",
    }),
  );
});

it("blocks posting on pending variance and unlocks after supervisor approval", async () => {
  const onChanged = vi.fn();
  useAuthStore.setState({
    user: {
      id: "clerk",
      name: "Clerk",
      email: "clerk@example.test",
      role: "clerk",
      organization_id: "org",
      permissions: ["PHARMACY_PURCHASE"],
    },
  });
  api.get.mockResolvedValue(response({ id: supplierId, revision: 0 }));

  const draft = makeDraft();
  const view = render(
    <ToastProvider>
      <PharmacyPurchaseOperations purchase={draft} canManage canReceive onClose={vi.fn()} onChanged={onChanged} />
    </ToastProvider>,
  );

  await screen.findByText(/A supervisor with rate-variance approval permission/);
  expect(screen.getByRole("button", { name: "Post saved supplier invoice" })).toBeDisabled();
  expect(screen.queryByRole("button", { name: "Approve variance" })).not.toBeInTheDocument();

  useAuthStore.setState({
    user: {
      id: "sup",
      name: "Supervisor",
      email: "sup@example.test",
      role: "supervisor",
      organization_id: "org",
      permissions: ["PHARMACY_PURCHASE", "PHARMACY_APPROVE_RATE_VARIANCE"],
    },
  });
  view.rerender(
    <ToastProvider>
      <PharmacyPurchaseOperations purchase={draft} canManage canReceive onClose={vi.fn()} onChanged={onChanged} />
    </ToastProvider>,
  );

  api.post.mockResolvedValueOnce(
    response({
      ...draft,
      varianceApproval: {
        status: "approved",
        exceededCount: 1,
        totalOverchargePaise: 500,
        reviewReference: "SUP-AUTH-1",
        reviewNote: "Approved per market rate",
      },
    }),
  );

  fireEvent.change(screen.getByLabelText("Variance review reference"), { target: { value: "SUP-AUTH-1" } });
  fireEvent.change(screen.getByLabelText("Variance review note"), { target: { value: "Approved per market rate" } });
  fireEvent.click(screen.getByRole("button", { name: "Approve variance" }));

  await screen.findByText("Supplier rate variance approved");
  expect(api.post).toHaveBeenCalledWith("/pharmacy/purchases/draft-1/variance-decision", {
    locationId,
    expectedRevision: 0,
    decision: "approved",
    reviewReference: "SUP-AUTH-1",
    reviewNote: "Approved per market rate",
  });
  await waitFor(() => expect(screen.getByRole("button", { name: "Post saved supplier invoice" })).not.toBeDisabled());
  expect(onChanged).toHaveBeenCalledOnce();
});

it("orchestrates closed-loop recall initiation, notify, quarantine disposal, and closure", async () => {
  useAuthStore.setState({
    user: {
      id: "owner",
      name: "Owner",
      email: "owner@example.test",
      role: "admin",
      organization_id: "org",
      permissions: ["MANAGE_ORGANIZATION"],
    },
  });

  const recallBase = {
    id: recallId,
    recallNumber: "RCL-2026-A1B2C3",
    medicineId,
    productName: "RecallTab 500",
    batchNumber: "BAD-99",
    severity: "class_i",
    reason: "Manufacturer contamination alert",
    noticeReference: "CDSCO-88",
    status: "holds_applied",
    revision: 1,
    summary: { totalStockUnits: 10, quarantinedUnits: 10, disposedUnits: 0, supplierReturnedUnits: 0, customerReturnedUnits: 0, notifiedCount: 0 },
    branchScopes: [{ locationId, branchName: "Main Branch", medicineId, batchIds: [batchId], physicalUnitsAtStart: 10, quarantinedUnits: 10, disposedUnits: 0, supplierReturnedUnits: 0, customerReturnedUnits: 0, holdApplied: true }],
    affectedSupplies: [{ id: "sup-1", supplyType: "retail_invoice", documentNumber: "INV-1", locationId, suppliedAt: "2026-10-20T10:00:00Z", quantity: 2, returnedQuantity: 0, recipientName: "Rahul", recipientPhoneMasked: "******6655", notificationStatus: "not_sent" }],
  };

  api.get.mockImplementation(async (url: string) => {
    if (String(url).includes("/recalls")) return response({ items: [] });
    return response({
      medicineId,
      locationId,
      name: "RecallTab 500",
      saleControl: null,
      batches: [{ id: batchId, batchNumber: "BAD-99", status: "quarantined", quantity: 10, saleControl: null }],
      nextCursor: null,
    });
  });

  api.post
    .mockResolvedValueOnce(response(recallBase))
    .mockResolvedValueOnce(response({ ...recallBase, status: "notified", revision: 2, summary: { ...recallBase.summary, notifiedCount: 1 } }))
    .mockResolvedValueOnce(response({ ...recallBase, status: "recovering", revision: 3, summary: { ...recallBase.summary, quarantinedUnits: 0, disposedUnits: 10, notifiedCount: 1 } }))
    .mockResolvedValueOnce(response({ ...recallBase, status: "closed", revision: 4, summary: { ...recallBase.summary, quarantinedUnits: 0, disposedUnits: 10, notifiedCount: 1 }, closure: { closedAt: "2026-10-21T10:00:00Z", closureReference: "QA-CLOSE-1", dispositionSummary: "10 disposed" } }));

  render(<PharmacySaleControls medicineId={medicineId} locationId={locationId} onClose={vi.fn()} onChanged={vi.fn()} />);

  fireEvent.click(await screen.findByRole("button", { name: "Closed-loop recalls" }));
  await screen.findByText(/Initiate new cross-branch recall/);

  fireEvent.change(screen.getByLabelText("Authority / notice reference"), { target: { value: "CDSCO-88" } });
  fireEvent.change(screen.getByLabelText("Recall reason"), { target: { value: "Manufacturer contamination alert" } });
  fireEvent.click(screen.getByLabelText("Confirm cross-branch quarantine hold and staff alert creation"));
  fireEvent.click(screen.getByRole("button", { name: "Initiate recall & quarantine" }));

  await screen.findByText(/RCL-2026-A1B2C3 initiated and quarantine holds applied/);

  fireEvent.click(screen.getByRole("button", { name: "Notify affected contacts" }));
  await screen.findByText(/Dispatched recall alerts \(1 notified\)/);

  const batchSelect = screen.getByLabelText("Quarantined batch");
  const selectInput = batchSelect.getAttribute("role") === "combobox" ? document.getElementById(batchSelect.id.replace(/-trigger$/, ""))! : batchSelect;
  fireEvent.change(selectInput, { target: { value: batchId } });
  fireEvent.change(screen.getByLabelText("Dispose units"), { target: { value: "10" } });
  fireEvent.change(screen.getByLabelText("Destruction / disposal certificate ref"), { target: { value: "CERT-001" } });
  fireEvent.click(screen.getByRole("button", { name: "Record quarantine disposal" }));
  await screen.findByText("Recorded quarantine disposal of 10 unit(s).");

  fireEvent.change(screen.getByLabelText("Closure reference"), { target: { value: "QA-CLOSE-1" } });
  fireEvent.change(screen.getByLabelText("Disposition summary"), { target: { value: "10 disposed" } });
  fireEvent.click(screen.getByLabelText("Confirm zero remaining recalled units across branches"));
  fireEvent.click(screen.getByRole("button", { name: "Close recall" }));

  await screen.findByText("Recall RCL-2026-A1B2C3 closed.");
  expect(api.post).toHaveBeenCalledTimes(4);
});
