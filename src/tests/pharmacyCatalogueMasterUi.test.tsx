import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import api from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { cleanCatalogueProduct, createPharmacyCatalogue } from "@/lib/pharmacyCatalogue";
import type { CounterProduct } from "@/lib/pharmacyCounter";
import { PharmacyDpcoPanel } from "@/components/pharmacy/PharmacyDpcoPanel";
import { PharmacyProductReview } from "@/components/pharmacy/PharmacyProductReview";
import { PharmacyQuickProductModal } from "@/components/pharmacy/PharmacyQuickProductModal";
import { PharmacyInwardChallanPanel } from "@/components/pharmacy/PharmacyInwardChallanPanel";
import { PharmacySaleControls } from "@/components/pharmacy/PharmacySaleControls";
import { ToastProvider } from "@/components/ui";
import { clearPharmacyDrafts } from "@/lib/pharmacyDrafts";

const locationId = "a".repeat(24);
const medicineId = "b".repeat(24);

beforeEach(async () => {
  vi.restoreAllMocks();
  sessionStorage.clear();
  vi.stubGlobal("indexedDB", undefined);
  await clearPharmacyDrafts();
  Object.defineProperty(Element.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
  useAuthStore.setState({
    user: {
      id: "owner-1",
      name: "Owner",
      email: "owner@example.test",
      role: "admin",
      organization_id: "org-1",
      permissions: ["MANAGE_ORGANIZATION", "MANAGE_MEDICINES", "PHARMACY_VIEW_STOCK"],
    },
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  cleanup();
});

describe("Pharmacy master catalogue, DPCO, barcode, challan, and review UI fixes", () => {
  it("formats DPCO ceiling prices in INR (/100), shows incl-GST ceiling, defaults GST to 5%, and deactivates org ceilings", async () => {
    const getSpy = vi.spyOn(api, "get").mockImplementation(async url => {
      if (String(url).includes("/dpco-ceilings")) {
        return {
          data: {
            data: {
              items: [
                {
                  id: "dpco-org",
                  organizationScoped: true,
                  genericName: "Metformin HCl",
                  strength: "500mg",
                  dosageForm: "tablet",
                  ceilingPricePaise: 400,
                  maxWithGstPaise: 420,
                  gstRatePercent: 5,
                  notificationRef: "S.O. 2001(E)",
                  effectiveFrom: "2025-10-01",
                },
                {
                  id: "dpco-global",
                  organizationScoped: false,
                  genericName: "Paracetamol Global",
                  ceilingPricePaise: 100,
                  gstRatePercent: 5,
                  notificationRef: "S.O. 1001(E)",
                  effectiveFrom: "2025-10-01",
                },
              ],
              nextCursor: null,
            },
          },
        } as any;
      }
      return { data: { data: { items: [] } } } as any;
    });
    const delSpy = vi.spyOn(api, "delete").mockResolvedValueOnce({ data: { success: true } } as any);

    render(<PharmacyDpcoPanel locationId={locationId} canManage canReadRegister={false} />);
    await screen.findAllByText("Metformin HCl");

    // Verifies 400 paise formats as ₹4.00 and not ₹400.00, plus 4.20 incl GST
    expect(screen.getAllByText(/4\.00/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/4\.20/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/400\.00/)).not.toBeInTheDocument();
    expect(screen.getAllByText("NPPA Global").length).toBeGreaterThan(0);

    fireEvent.click(screen.getAllByRole("button", { name: "Deactivate" })[0]);
    await waitFor(() => expect(delSpy).toHaveBeenCalledWith(`/pharmacy/dpco-ceilings/dpco-org?locationId=${locationId}`));

    fireEvent.click(screen.getByRole("button", { name: "Add DPCO ceiling" }));
    const dialog = within(screen.getByRole("dialog", { name: "Add NPPA DPCO ceiling price" }));
    expect(dialog.getByLabelText("GST rate (%)")).toHaveValue(5);
    expect(dialog.getByLabelText("Strength (optional)")).toBeInTheDocument();
    expect(dialog.getByLabelText("Dosage form (optional)")).toBeInTheDocument();
    void getSpy;
  });

  it("supports future-dated Section 14 tax reviews, Notification 9/2025 warning, reference drift alert, and excludes yoga from AYUSH", async () => {
    const productRow = {
      id: medicineId,
      locationId,
      name: "Dolo 650",
      genericName: "Paracetamol",
      composition: "Paracetamol IP 650 mg",
      manufacturer: "Micro Labs",
      marketer: "Micro Labs Marketing",
      scheduleType: "otc",
      hsnCode: "30049099",
      gstRate: 5,
      dispensingRevision: 1,
      taxRevision: 1,
      referenceStatus: "reference_updated",
      globalProductRevision: 1,
      latestGlobalRevision: 2,
      unitDefinition: { version: 1, baseUnit: "tablet", packUnit: "strip", unitsPerPack: 15 },
      dispensingReview: { scheduleType: "otc", reviewReference: "OTC-REF", confirmedBy: "owner-1", confirmedAt: "2026-10-01T10:00:00Z" },
      taxClassification: { hsnCode: "30049099", unitCode: "TAB", gstRate: 5, treatment: "taxable", reviewReference: "TAX-1", confirmedBy: "owner-1", confirmedAt: "2026-10-01T10:00:00Z" },
      specialtyProfile: { mode: "ayush", ayushSystem: "ayurveda" },
    };
    vi.spyOn(api, "get").mockResolvedValue({ data: { data: [productRow] } } as any);
    const putSpy = vi.spyOn(api, "put").mockResolvedValue({
      data: {
        data: {
          ...productRow,
          taxRevision: 2,
          taxClassification: {
            ...productRow.taxClassification,
            taxRateHistory: [
              {
                hsnCode: "30049099",
                unitCode: "TAB",
                gstRate: 12,
                treatment: "taxable",
                effectiveFrom: "2099-01-01",
                reviewReference: "FUTURE-12",
                confirmedBy: "owner-1",
                confirmedAt: "2026-10-02T10:00:00Z",
              },
            ],
          },
        },
      },
    } as any);

    render(<PharmacyProductReview medicineId={medicineId} locationId={locationId} onClose={vi.fn()} onReviewed={vi.fn()} />);
    await screen.findByText(/Shared catalogue source updated/);
    expect(screen.getByText(/Mkt: Micro Labs Marketing/)).toBeInTheDocument();

    // Non-drug "yoga" must not be an AYUSH medicine option
    const ayushTrigger = screen.getByRole("combobox", { name: "AYUSH system" });
    fireEvent.click(ayushTrigger);
    expect(screen.queryByRole("option", { name: /Yoga/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("option", { name: "Ayurveda" }));

    // Entering 12% GST on HSN 3004 displays Notification 9/2025 warning and confirms via taxRateHistory for future dates
    fireEvent.change(screen.getByLabelText("Reviewed GST rate (%) *"), { target: { value: "12" } });
    expect(await screen.findByText("Notification 9/2025 check")).toBeInTheDocument();
    const effInput = document.querySelector('input[value=""]') as HTMLInputElement;
    void effInput;
    fireEvent.change(screen.getByLabelText("Tax review reference *"), { target: { value: "FUTURE-12" } });
    const taxForm = screen.getByRole("form", { name: "Tax classification review" });
    const dateBtn = within(taxForm).getByRole("button", { name: /Effective from/ });
    const hiddenDate = document.getElementById(dateBtn.getAttribute("aria-controls") || "") as HTMLInputElement | null;
    if (hiddenDate) fireEvent.change(hiddenDate, { target: { value: "2099-01-01" } });
    else fireEvent.change(dateBtn.parentElement!.querySelector("input")!, { target: { value: "2099-01-01" } });
    fireEvent.click(screen.getByLabelText("I confirm the tax classification and review reference"));
    fireEvent.submit(taxForm);
    await waitFor(() => expect(putSpy).toHaveBeenCalled());
  });

  it("allocates store barcodes via server suggest mode in PharmacyQuickProductModal", async () => {
    const postSpy = vi.spyOn(api, "post").mockResolvedValueOnce({
      data: { data: { barcode: "EKV87654321" } },
    } as any);

    render(
      <ToastProvider>
        <PharmacyQuickProductModal
          open
          locationId={locationId}
          inventoryMode="tracked"
          canReceiveStock={false}
          canViewCost={false}
          canReviewProducts={false}
          onClose={vi.fn()}
          onCreated={vi.fn()}
        />
      </ToastProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    await waitFor(() =>
      expect(postSpy).toHaveBeenCalledWith("/pharmacy/barcodes/assign", { locationId, mode: "suggest" }),
    );
    expect(screen.getByLabelText("Barcode / SKU")).toHaveValue("EKV87654321");
  });

  it("shows human-readable invoiceNumber instead of ObjectId in PharmacySaleControls recall trace", async () => {
    vi.spyOn(api, "get").mockImplementation(async url => {
      if (String(url).includes("/recall-impact")) {
        return {
          data: {
            data: {
              medicineId,
              locationId,
              batchNumber: null,
              coverage: "Accessible active branches",
              canTraceBills: true,
              products: [],
              nextCursor: null,
              supplies: [
                {
                  id: "s-1",
                  invoiceId: "f".repeat(24),
                  invoiceNumber: "PHARM-2026-0091",
                  locationId,
                  suppliedAt: "2026-11-20T10:00:00Z",
                  lines: [{ medicineId, quantity: 5, batchNumber: null }],
                },
              ],
              nextSupplyCursor: null,
            },
          },
        } as any;
      }
      return {
        data: { data: { medicineId, locationId, name: "Aspirin", saleControl: null, batches: [], nextCursor: null } },
      } as any;
    });

    render(<PharmacySaleControls medicineId={medicineId} locationId={locationId} onClose={vi.fn()} onChanged={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Review recall impact across branches" }));
    expect(await screen.findByText("PHARM-2026-0091")).toBeInTheDocument();
    expect(screen.queryByText("f".repeat(24))).not.toBeInTheDocument();
  });

  it("preserves composition, marketer, scheduleType, specialtyProfile, and packBarcodes in encrypted counter catalogue", async () => {
    const sample: CounterProduct = {
      id: "med-1",
      name: "Dolo 650",
      genericName: "Paracetamol",
      composition: "Paracetamol IP 650mg",
      strength: "650mg",
      manufacturer: "Micro Labs",
      marketer: "Micro Marketing Div",
      scheduleType: "schedule_g",
      requiresScheduleC: false,
      specialtyProfile: { mode: "ltc_blister", blisterCycleDays: 28 },
      packBarcodes: { baseBarcode: "111", packBarcode: "222", outerPackBarcode: "333" },
      barcodes: ["111", "222", "333"],
      stockQuantity: 50,
      eligible: true,
      unitDefinition: { version: 1, baseUnit: "tablet", packUnit: "strip", unitsPerPack: 15 },
    };

    const cleaned = cleanCatalogueProduct(sample);
    expect(cleaned).toMatchObject({
      composition: "Paracetamol IP 650mg",
      marketer: "Micro Marketing Div",
      scheduleType: "schedule_g",
      specialtyProfile: { mode: "ltc_blister", blisterCycleDays: 28 },
      packBarcodes: { baseBarcode: "111", packBarcode: "222", outerPackBarcode: "333" },
    });

    const cat = createPharmacyCatalogue("u1", locationId);
    await cat.load();
    cat.remember([sample], "", false, null);
    expect(cat.find("marketing div").items).toHaveLength(1);
    expect(cat.find("paracetamol ip").items).toHaveLength(1);
  });

  it("formats statedTotalPaise / 100 in Inward Challan reconcile modal and blocks wrong GS1 GTIN", async () => {
    vi.spyOn(api, "get").mockImplementation(async url => {
      const s = String(url);
      if (s.startsWith("/pharmacy/inward-challans")) {
        return {
          data: {
            data: {
              items: [
                {
                  id: "ch-1",
                  challanNumber: "DC-500",
                  challanDate: "2026-11-30",
                  supplierId: "sup-1",
                  supplierName: "Sup A",
                  status: "open",
                  lines: [],
                },
              ],
            },
          },
        } as any;
      }
      if (s.startsWith("/pharmacy/purchases")) {
        return {
          data: {
            data: {
              items: [
                {
                  id: "pur-1",
                  supplierId: "sup-1",
                  supplierInvoiceNumber: "SINV-100",
                  statedTotalPaise: 12550,
                  status: "posted",
                },
              ],
              nextCursor: null,
            },
          },
        } as any;
      }
      if (s.startsWith("/pharmacy/parties")) {
        return { data: { data: { items: [{ id: "sup-1", name: "Sup A", kinds: ["supplier"] }], nextCursor: null } } } as any;
      }
      if (s.startsWith("/pharmacy/purchase-products")) {
        return {
          data: {
            data: {
              items: [
                {
                  id: "m-1",
                  name: "Coded Tab",
                  barcodes: ["8901112223334"],
                  unitDefinition: { version: 1, baseUnit: "tablet", packUnit: "strip", unitsPerPack: 10 },
                },
              ],
              nextCursor: null,
            },
          },
        } as any;
      }
      return { data: { data: { items: [], nextCursor: null } } } as any;
    });

    render(<PharmacyInwardChallanPanel locationId={locationId} canManage canReceive />);
    fireEvent.click((await screen.findAllByRole("button", { name: /Reconcile/ }))[0]);
    expect(await screen.findByText(/SINV-100 · ₹125\.50/)).toBeInTheDocument();
    expect(screen.queryByText(/12,550\.00/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    fireEvent.click(screen.getByRole("button", { name: "Receive challan" }));
    const recDialog = within(screen.getByRole("dialog", { name: "Receive supplier delivery challan" }));
    await recDialog.findByText("Coded Tab", { selector: "option" });
    const medSel = recDialog.getByLabelText("Medicine");
    fireEvent.change(document.getElementById(medSel.id.replace(/-trigger$/, ""))!, { target: { value: "m-1" } });
    fireEvent.change(recDialog.getByLabelText("Challan number"), { target: { value: "DC-501" } });
    fireEvent.change(recDialog.getByLabelText("GS1 / CDSCO QR"), { target: { value: "(01)08909999999999(10)LOT1(17)281231" } });
    fireEvent.click(recDialog.getByRole("button", { name: "Receive challan stock" }));
    expect(await recDialog.findByText(/GS1 GTIN .* does not match barcodes recorded for Coded Tab/)).toBeInTheDocument();
  });
});
