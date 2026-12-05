import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import api from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { PharmacyIssuerSettings } from "@/components/pharmacy/PharmacyIssuerSettings";
import { PharmacyProductStockTools } from "@/components/pharmacy/PharmacyProductStockTools";
import { PharmacyProductReview } from "@/components/pharmacy/PharmacyProductReview";
import { PharmacyInternationalPanel } from "@/components/pharmacy/PharmacyInternationalPanel";
import { PharmacyCounter } from "@/components/pharmacy/PharmacyCounter";
import { PharmacyFileCustody } from "@/components/pharmacy/PharmacyFileCustody";
import { PharmacyDpcoPanel } from "@/components/pharmacy/PharmacyDpcoPanel";
import { datePickerInput } from "./datePickerTestUtils";

vi.mock("@/lib/api", () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn() } }));

const wrap = (data: unknown) => ({ data: { data }, headers: {} });

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  Object.defineProperty(Element.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
  useAuthStore.setState({
    user: {
      id: "owner-1",
      name: "Pharmacy Admin",
      role: "admin",
      email: "admin@ekavyu.test",
      organization_id: "org-1",
      permissions: [
        "MANAGE_ORGANIZATION",
        "PHARMACY_ADJUST_STOCK",
        "PHARMACY_SELL",
        "PHARMACY_COLLECT_PAYMENT",
        "PHARMACY_DISPENSE_RESTRICTED",
        "PHARMACY_VIEW_REPORTS",
      ],
    },
  });
});

it("configures structured drug licences (Form 20F/20G/Rule 62A) in PharmacyIssuerSettings", async () => {
  const baseProfile = {
    organizationId: "org-1",
    locationId: "loc-1",
    revision: 1,
    registration: "regular",
    legalName: "Ekavyu Pharmacy",
    address: "100 Ring Road",
    stateCode: "24",
    gstin: "24AABCU9603R1ZM",
    drugLicenceNumbers: ["GJ-20-100"],
    authorisedSignatory: "Pharmacist",
    reviewReference: "REV-100",
    pricesIncludeTax: true,
    electronicReportingRequired: false,
    minimumHsnDigits: 6,
    issueSupported: true,
  };
  vi.mocked(api.get).mockResolvedValue(wrap(baseProfile));
  vi.mocked(api.put).mockImplementation(async (_url, body) => wrap({ ...baseProfile, ...(body as object), revision: 2 }));

  render(<PharmacyIssuerSettings locationId="loc-1" organizationId="org-1" onBusyChange={() => {}} />);
  await screen.findByDisplayValue("Ekavyu Pharmacy");

  fireEvent.click(screen.getByRole("button", { name: "Add form licence" }));
  fireEvent.click(screen.getByLabelText("Form type"));
  fireEvent.click(screen.getByRole("option", { name: "Form 20F (Retail Sch X)" }));
  fireEvent.change(screen.getByLabelText("Licence number"), { target: { value: "GJ-20F-77" } });
  fireEvent.change(datePickerInput(screen.getByLabelText("Valid until")), { target: { value: "2030-12-31" } });
  fireEvent.click(screen.getByRole("checkbox", { name: "I confirm these branch details and the actual review reference" }));
  fireEvent.click(screen.getByRole("button", { name: "Save branch issuer details" }));

  await screen.findByText(/Reviewed branch issuer details saved/);
  expect(vi.mocked(api.put)).toHaveBeenCalledWith(
    "/pharmacy/locations/loc-1/tax-profile?organizationId=org-1",
    expect.objectContaining({
      drugLicences: [{ formType: "20F", number: "GJ-20F-77", validUntil: "2030-12-31", stateCode: "24", status: "active" }],
    }),
  );
});

it("displays statutory minimum retention floor on PharmacyFileCustody records", async () => {
  vi.mocked(api.get).mockResolvedValue(
    wrap({
      fileId: "2".repeat(24),
      locationId: "1".repeat(24),
      revision: 1,
      state: "retained",
      retainUntil: "2029-12-04T00:00:00.000Z",
      legalHold: false,
      pendingUploads: 0,
      purgedAt: null,
      policyReference: "Statutory H1",
      reviewReference: "Review 1",
      holdReason: "",
      statutoryMinimumYears: 3,
      statutoryMinimumRetainUntil: "2029-12-04T00:00:00.000Z",
    }),
  );
  render(<PharmacyFileCustody locationId={"1".repeat(24)} fileId={"2".repeat(24)} onChanged={() => {}} />);
  fireEvent.click(screen.getByText("Retention, legal hold and file removal"));
  fireEvent.click(screen.getByRole("button", { name: "Load file custody" }));
  await screen.findByText(/Statutory floor: retain until at least 2029-12-04 \(3 yr\)\./);
});

it("logs a batch cold-chain excursion from PharmacyProductStockTools and refreshes status", async () => {
  vi.mocked(api.get).mockResolvedValue(
    wrap({
      medicineId: "med-1",
      locationId: "loc-1",
      name: "Insulin Pen",
      stockQuantity: 10,
      stockRevision: 1,
      unitDefinition: { baseUnit: "pen" },
      totals: { saleable: 10, quarantined: 0, expired: 0, held: 0 },
      review: "",
      batches: [{ id: "batch-1", batchNumber: "CC-01", quantity: 10, status: "active", expiryDate: "2028-12-31", sellingPrice: 200, mrp: 220, saleBlocked: false }],
      nextCursor: null,
    }),
  );
  vi.mocked(api.post).mockResolvedValue(wrap({ batchId: "batch-1", status: "quarantined", outOfRange: true, excursionsCount: 1 }));

  render(
    <PharmacyProductStockTools
      medicineId="med-1"
      locationId="loc-1"
      canAdjust={true}
      canReadMovements={true}
      onClose={() => {}}
      onChanged={() => {}}
    />,
  );

  await screen.findByText("CC-01");
  fireEvent.click(screen.getByRole("button", { name: "Cold-chain" }));
  fireEvent.change(screen.getByLabelText("Temp (°C)"), { target: { value: "14.5" } });
  fireEvent.change(screen.getByLabelText("Notes"), { target: { value: "Door open" } });
  fireEvent.click(screen.getByRole("button", { name: "Log check" }));

  await screen.findByText(/Out-of-range temperature \(14.5°C\): batch quarantined/);
  expect(vi.mocked(api.post)).toHaveBeenCalledWith("/pharmacy/batches/batch-1/cold-chain-excursion", {
    locationId: "loc-1",
    temperatureCelsius: 14.5,
    minAllowedCelsius: 2,
    maxAllowedCelsius: 8,
    notes: "Door open",
  });
});

it("configures veterinary specialty metadata inside PharmacyProductReview", async () => {
  const med = {
    id: "med-v1",
    locationId: "loc-1",
    name: "Vet Bolus",
    scheduleType: "general",
    hsnCode: "300490",
    gstRate: 12,
    unitDefinition: { version: 1, baseUnit: "tablet", packUnit: "strip", unitsPerPack: 10 },
    dispensingRevision: 1,
    taxRevision: 1,
    dispensingReview: { scheduleType: "general", reviewReference: "REV-S", confirmedBy: "admin", confirmedAt: "2026-11-29T00:00:00.000Z" },
    taxClassification: { hsnCode: "300490", unitCode: "TAB", gstRate: 12, treatment: "taxable", reviewReference: "REV-T", confirmedBy: "admin", confirmedAt: "2026-11-29T00:00:00.000Z" },
  };
  vi.mocked(api.get).mockResolvedValue(wrap([med]));
  vi.mocked(api.post).mockResolvedValue(wrap({ ...med, specialtyProfile: { mode: "veterinary", species: "Cattle", withdrawalPeriodDays: 14 } }));

  render(<PharmacyProductReview medicineId="med-v1" locationId="loc-1" onClose={() => {}} onReviewed={() => {}} />);
  await screen.findByText("Specialty & regulatory mode");

  fireEvent.click(screen.getByLabelText("Specialty dispensing mode"));
  fireEvent.click(screen.getByRole("option", { name: "Veterinary & Livestock Product" }));
  fireEvent.change(screen.getByLabelText("Target species"), { target: { value: "Cattle" } });
  fireEvent.change(screen.getByLabelText("Food-animal withdrawal (days)"), { target: { value: "14" } });
  fireEvent.click(screen.getByRole("button", { name: "Save specialty profile" }));

  await screen.findByText("Specialty profile saved.");
  expect(vi.mocked(api.post)).toHaveBeenCalledWith(
    "/pharmacy/specialty/medicines/med-v1/profile",
    expect.objectContaining({ locationId: "loc-1", mode: "veterinary", species: "Cattle", withdrawalPeriodDays: 14 }),
  );
});

it("renders non-IN multi-currency checkout, quote and refund table in PharmacyInternationalPanel", async () => {
  vi.mocked(api.get).mockResolvedValue(
    wrap({
      countryCode: "AE",
      currency: "AED",
      minorUnitExponent: 2,
      regime: "GCC_VAT",
      invoiceCount: 1,
      totalNetMinorUnits: 4000,
      totalTaxMinorUnits: 200,
      totalGrossMinorUnits: 4200,
      zeroRatedNetMinorUnits: 0,
      standardRatedNetMinorUnits: 4000,
      gates: { statutoryFilingEnabled: false, pbmIntegrationEnabled: false, serializationEnabled: false, controlledSubstancesEnabled: false },
      sellableMedicines: [{ id: "med-ae", name: "Panadol Extra", stockQuantity: 8, unitMinorUnits: 2000, taxRateBps: 500 }],
      recentInvoices: [{ id: "inv-ae-1", invoiceNumber: "INTL-AE-1001", currency: "AED", grossMinorUnits: 4200, refundedMinorUnits: 0, status: "paid", issuedAt: "2026-11-29T10:00:00.000Z" }],
    }),
  );
  vi.mocked(api.post).mockImplementation(async url => {
    if (String(url).includes("/checkout")) {
      return wrap({
        invoiceId: "inv-ae-2",
        invoiceNumber: "INTL-AE-1002",
        replayed: false,
        internationalTaxSnapshot: { countryCode: "AE", currency: "AED", minorUnitExponent: 2, regime: "GCC_VAT", netMinorUnits: 2000, taxMinorUnits: 100, roundingAdjustmentMinor: 0, grossMinorUnits: 2100 },
      });
    }
    if (String(url).includes("/refund")) {
      return wrap({ invoiceId: "inv-ae-1", refundedMinorUnits: 4200, currency: "AED", status: "refunded" });
    }
    return wrap({ netMinorUnits: 2000, taxMinorUnits: 100, grossMinorUnits: 2100 });
  });

  render(<PharmacyInternationalPanel locationId="loc-ae" canManage={true} />);
  await screen.findByText(/International Branch \(AE · AED · GCC_VAT\)/);
  await screen.findAllByText("INTL-AE-1001");

  fireEvent.click(screen.getByRole("button", { name: "Quote" }));
  await screen.findByText(/Quote: Net AED 20.00/);

  fireEvent.click(screen.getByRole("button", { name: "Pay & Issue" }));
  await waitFor(() => expect(screen.getByText(/Issued INTL-AE-1002/)).toBeInTheDocument());

  fireEvent.click(screen.getAllByRole("button", { name: "Refund" })[0]);
  await screen.findByText(/Refund recorded \(refunded\)/);
});

it("displays veterinary withdrawal warnings and blocks walk-in Schedule X dispensing in PharmacyCounter", async () => {
  const sxProd = {
    id: "med-sx-1",
    name: "Ketamine Vet 50mg",
    genericName: "Ketamine",
    scheduleType: "schedule_x",
    specialtyProfile: { mode: "veterinary", species: "Canine", withdrawalPeriodDays: 7 },
    stockQuantity: 10,
    retailPricePaise: 10000,
    eligible: true,
    barcodes: [],
    unitDefinition: { version: 1, baseUnit: "ml", packUnit: "vial", unitsPerPack: 5 },
  };
  vi.mocked(api.get).mockImplementation(async url => {
    const s = String(url);
    if (s.includes("/counter-availability")) return wrap({ blocked: false, reason: null, mode: "cloud", status: "cloud", online: true });
    if (s.includes("/sales/products")) return wrap({ items: [sxProd], nextCursor: null });
    if (s.includes("/sales/catalogue")) return wrap({ items: [sxProd], nextCursor: null });
    if (s.includes("/till/current") || s.includes("/drawer")) {
      return wrap({ drawer: { id: "drw-1", drawerCode: "DRW1", openingFloatPaise: 0, status: "active" }, totals: null });
    }
    return wrap({ items: [], nextCursor: null });
  });
  vi.mocked(api.post).mockImplementation(async (url, body) => {
    if (String(url).includes("/sales/quote")) {
      return wrap({
        locationId: "loc-sx",
        currency: "INR",
        quoteHash: "a".repeat(64),
        customer: null,
        calculation: { policy: "pharmacy-paise-v2", lines: [{ lineId: (body as { lines: Array<{ lineId: string }> }).lines[0].lineId, quantity: 1, grossAmountPaise: 10000, gstRateBps: 1200 }], totals: { payablePaise: 10000, baseAmountPaise: 8929, cgstPaise: 536, sgstPaise: 535, lineDiscountPaise: 0, invoiceDiscountPaise: 0, roundOffPaise: 0 } },
        lines: [{ lineId: (body as { lines: Array<{ lineId: string }> }).lines[0].lineId, medicineId: "med-sx-1", description: "Ketamine Vet 50mg", quantity: 1, unitSnapshot: { baseUnit: "ml" }, batches: [{ batchNumber: "LX-1", quantity: 1, expiryValue: "2029-12-31", mrpPaise: 12000, sellingPricePaise: 10000 }] }],
        issueInput: { ...(body as object), expectedInventoryMode: "tracked", expectedProfileRevision: 1, expectedTotalPaise: 10000, expectedQuoteHash: "a".repeat(64) },
      });
    }
    return wrap({});
  });

  render(<PharmacyCounter locationId="loc-sx" canCollect={true} canOpenTill={true} />);
  await screen.findByRole("button", { name: /Add Ketamine Vet 50mg/ });
  expect(screen.getByText("Sch X")).toBeInTheDocument();
  expect(screen.getByText(/Vet · Withdrawal 7d/)).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: /Add Ketamine Vet 50mg/ }));
  await screen.findByText("Schedule X / NDPS blocked in walk-in POS");
  expect(screen.getByText(/Vet withdrawal advisory: 7 days \(Canine\)/)).toBeInTheDocument();
  expect(screen.queryByRole("checkbox", { name: "Double-lock vault custody verified" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Save counter bill" })).toBeDisabled();
  expect(vi.mocked(api.post)).not.toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({ scheduleXControl: expect.anything() }),
    expect.anything(),
  );
});

it("renders separate Schedule X and NDPS registers in PharmacyDpcoPanel", async () => {
  vi.mocked(api.get).mockImplementation(async url => {
    const s = String(url);
    if (s.includes("/dpco-ceilings")) return wrap({ items: [] });
    if (s.includes("/schedule-x-register")) {
      return wrap({
        items: [
          {
            _id: "sx-1",
            channel: "retail",
            medicineName: "Ketamine HCl 50mg",
            scheduleType: "schedule_x",
            batchNumber: "SX-B1",
            quantityDispensed: 2,
            sellerLicenceForm: "20F",
            sellerLicenceNumber: "GJ-20F-01",
            retentionUntil: "2028-12-04T00:00:00.000Z",
            dispensedAt: "2026-12-04T10:00:00.000Z",
            createdAt: "2026-12-04T10:00:00.000Z",
          },
        ],
      });
    }
    if (s.includes("/ndps-register")) {
      return wrap({
        items: [
          {
            _id: "nd-1",
            channel: "clinical",
            medicineName: "Morphine Sulphate 10mg",
            batchNumber: "ND-B1",
            quantityDispensed: 4,
            ndpsAuthorityMode: "recognized_medical_institution",
            ndpsLicenceForm: "ndps_rmi",
            ndpsLicenceNumber: "GJ-RMI-01",
            form3ERef: "3E-77",
            consignmentNoteRef: "52D-77",
            retentionUntil: "2028-12-04T00:00:00.000Z",
            dispensedAt: "2026-12-04T10:00:00.000Z",
            createdAt: "2026-12-04T10:00:00.000Z",
          },
        ],
      });
    }
    return wrap({ items: [] });
  });

  render(<PharmacyDpcoPanel locationId="loc-1" canManage={true} />);
  await screen.findByText("Schedule X Register (Form 20F/20G · Rule 65(9) · 2-Year Retention)");
  expect(screen.getByText("NDPS Register (Form 3E / Rule 52D / Form 3F · 2-Year Retention)")).toBeInTheDocument();
  expect(screen.getAllByText("Ketamine HCl 50mg").length).toBeGreaterThan(0);
  expect(screen.getAllByText("Morphine Sulphate 10mg").length).toBeGreaterThan(0);
  expect(screen.getAllByText("52D-77").length).toBeGreaterThan(0);
});

it("keeps NPPA DPCO ceilings visible when the user lacks register read permission", async () => {
  vi.mocked(api.get).mockImplementation(async url => {
    const s = String(url);
    if (s.includes("/dpco-ceilings")) {
      return wrap({ items: [{ id: "dpco-1", genericName: "Amoxicillin 500", ceilingPricePaise: 900, gstRatePercent: 12, notificationRef: "S.O. 111" }] });
    }
    const err = Object.assign(new Error("Forbidden"), { response: { status: 403 } });
    throw err;
  });

  render(<PharmacyDpcoPanel locationId="loc-1" canManage={true} canReadRegister={false} />);
  expect((await screen.findAllByText("Amoxicillin 500")).length).toBeGreaterThan(0);
  expect(screen.queryByText(/Schedule X Register/)).not.toBeInTheDocument();
});
