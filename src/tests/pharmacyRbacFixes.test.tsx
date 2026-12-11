import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import api from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { hasRoutePermission } from "@/lib/routePermissions";
import { pharmacyActions } from "@/lib/pharmacyCapabilities";
import { PharmacyHome } from "@/components/pharmacy/PharmacyHome";
import { PharmacyCapabilitySettings } from "@/components/pharmacy/PharmacyCapabilitySettings";
import { PharmacySaleControls } from "@/components/pharmacy/PharmacySaleControls";
import { PharmacyInvoiceNumberingSettings } from "@/components/pharmacy/PharmacyInvoiceNumberingSettings";
import { PharmacyGstFilingWorkspace } from "@/components/pharmacy/PharmacyGstFilingWorkspace";
import { PharmacyProfessionalReview } from "@/components/pharmacy/PharmacyProfessionalReview";

vi.mock("@/lib/api", () => ({ default: { get: vi.fn(), patch: vi.fn(), put: vi.fn(), post: vi.fn() } }));

const response = (data: unknown) => ({ data: { data } });
const allCaps = (overrides: Record<string, boolean> = {}) => ({
  locationId: "branch-1",
  organizationId: "org-1",
  enabled: true,
  retailEnabled: true,
  wholesaleEnabled: false,
  moduleEnabled: true,
  mode: "configured" as const,
  inventoryMode: "tracked" as const,
  revision: 1,
  actions: {
    ...Object.fromEntries(pharmacyActions.map(action => [action, false])),
    manageSettings: true,
    ...overrides,
  },
});

beforeEach(() => {
  Object.defineProperty(Element.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
  vi.clearAllMocks();
});

it("blocks clinical VIEW_EHR roles from entering the pharmacy workspace while preserving clinical access", () => {
  const ehrPerms = ["VIEW_PATIENTS", "VIEW_EHR", "MANAGE_CLINICAL_NOTES", "MANAGE_ORDERS"];
  for (const role of ["doctor", "nurse", "lab_tech", "custom_ehr"]) {
    expect(hasRoutePermission("/dashboard/pharmacy", role, ehrPerms)).toBe(false);
  }
  expect(hasRoutePermission("/dashboard/consultations", "doctor", ehrPerms)).toBe(true);
  expect(hasRoutePermission("/dashboard/pharmacy", "pharmacist", ["PHARMACY_VIEW_STOCK", "PHARMACY_SELL"])).toBe(true);
  expect(hasRoutePermission("/dashboard/pharmacy", "cashier", ["PHARMACY_VIEW_STOCK", "PHARMACY_SELL", "PHARMACY_CLOSE_TILL"])).toBe(true);
});

it("unlocks pharmacy owner home, issuer/PC administration, invoice numbering, and sale controls via PHARMACY_MANAGE_SETTINGS without MANAGE_ORGANIZATION", async () => {
  const ownerPerms = ["VIEW_LOCATIONS", "PHARMACY_MANAGE_SETTINGS", "PHARMACY_VIEW_STOCK", "PHARMACY_SELL"];
  useAuthStore.setState({
    user: {
      id: "owner-1",
      name: "Pharmacy Owner",
      email: "owner@example.test",
      role: "pharmacy_owner",
      workspaceProfile: "pharmacy",
      organization_id: "org-1",
      permissions: ownerPerms,
    },
  });

  render(<PharmacyHome />);
  expect(screen.getByText(/In Locations, review the issuer and licences for each branch/)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Review branch issuer, licences and pharmacy access" })).toBeInTheDocument();

  vi.mocked(api.get).mockImplementation(async (url: string) => {
    if (url.includes("/invoice-numbering")) {
      return response({ organizationId: "org-1", locationId: "branch-1", revision: 0, financialYear: "2026-27", configuration: null, nextNumber: null, preview: null });
    }
    if (url.includes("/sale-controls")) {
      return response({
        medicineId: "med-1",
        locationId: "branch-1",
        name: "Paracetamol",
        saleControl: null,
        batches: [],
        nextCursor: null,
      });
    }
    return response(allCaps());
  });

  render(<PharmacyCapabilitySettings location={{ id: "branch-1", name: "Main Medical Store" }} organizationId="org-1" onSaved={vi.fn()} onClose={vi.fn()} />);
  expect(await screen.findByRole("button", { name: "Review issuer and licence details" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Configure invoice numbering" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Designated billing PC" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Pharmacist registrations" })).toBeEnabled();
  cleanup();

  render(<PharmacyInvoiceNumberingSettings locationId="branch-1" organizationId="org-1" onBusyChange={vi.fn()} />);
  expect(await screen.findByText("This branch currently uses system numbering.")).toBeInTheDocument();
  await waitFor(() => expect(screen.getByLabelText("Invoice prefix *")).toBeEnabled());
  cleanup();

  render(<PharmacySaleControls medicineId="med-1" locationId="branch-1" onClose={vi.fn()} onChanged={vi.fn()} />);
  fireEvent.click(await screen.findByRole("checkbox", { name: /I verified the exact selection/ }));
  expect(screen.queryByText(/An organization administrator must change sale holds/)).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Closed-loop recalls" })).toBeInTheDocument();
});

it("keeps non-owner cashier and pharmacist roles out of owner issuer, numbering, and sale-control forms", async () => {
  useAuthStore.setState({
    user: {
      id: "cashier-1",
      name: "Counter Cashier",
      email: "cashier@example.test",
      role: "cashier",
      organization_id: "org-1",
      permissions: ["VIEW_LOCATIONS", "PHARMACY_VIEW_STOCK", "PHARMACY_SELL", "PHARMACY_COLLECT_PAYMENT", "PHARMACY_CLOSE_TILL"],
    },
  });

  vi.mocked(api.get).mockResolvedValue(response(allCaps({ manageSettings: false })));

  render(<PharmacyCapabilitySettings location={{ id: "branch-1", name: "Main Medical Store" }} organizationId="org-1" onSaved={vi.fn()} onClose={vi.fn()} />);
  await waitFor(() => expect(api.get).toHaveBeenCalled());
  expect(screen.queryByRole("button", { name: "Review issuer and licence details" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Designated billing PC" })).not.toBeInTheDocument();
});

it("gates GST period locking and FY closing controls by manageSettings and queries branch-scoped members for professional review", async () => {
  const zero = { taxablePaise: 0, igstPaise: 0, cgstPaise: 0, sgstPaise: 0, utgstPaise: 0 };
  vi.mocked(api.get).mockImplementation(async (url: string) => {
    if (url.includes("/gst/gstr3b")) {
      return response({
        financialYear: "2026-27",
        periodKey: "2026-12",
        disclaimer: "Worksheet only",
        openingCreditSource: "ledger",
        openingCreditLedger: { ...zero },
        gstr3b: {
          warnings: [],
          table3_1: {
            a_outwardTaxable: zero,
            b_outwardZeroRated: zero,
            c_outwardNilExempt: zero,
            d_inwardRcm: zero,
            e_nonGstOutward: zero,
          },
          table4: {
            a_itcAvailable: { a3_inwardRcm: zero, a5_allOtherItc: zero },
            b_itcReversed: { b1_permanentSec17_5_Rule42_43: zero, b2_temporaryRule37_Mismatch: zero },
            c_netItcAvailable: zero,
            d_otherDetails: { d1_reclaimedRule37: zero },
          },
          table6_1: {
            setOffPolicyNote: "Standard Section 49(5) cross-utilization",
            forwardLiability: zero,
            itcUtilized: { totalItcUtilizedPaise: 0 },
            cashPayableTotal: zero,
            closingCreditLedger: zero,
          },
        },
      });
    }
    if (url.includes("/gst/reconciliation")) {
      return response({
        startDate: "2026-12-01",
        endDate: "2026-12-31",
        financialYear: "2026-27",
        periodStatus: "open",
        statutoryFilingStatus: "pending",
        readinessIssues: [],
        outwardCrossCheck: {
          activeInvoicesCount: 0,
          cancelledInvoicesCount: 0,
          optionAReturnSuppliesCount: 0,
          netBookOutwardTaxablePaise: 0,
          gstr1Summary: { totalOutwardTaxablePaise: 0 },
          commercialNotesCount: 0,
          commercialNotesTotalPaise: 0,
        },
        inwardCrossCheck: {
          postedPurchasesCount: 0,
          itcEntriesCount: 0,
          purchaseTaxablePaise: 0,
          purchaseTaxPaise: 0,
          rule37AtRiskCount: 0,
          rule37AtRiskPayablePaise: 0,
        },
        collectionsAndTillCheck: {
          counterCollectedPaise: 0,
          tenderTotals: { upi: 0, card: 0, cash: 0 },
          openPeriodDrawersCount: 0,
          unresolvedVarianceDrawersCount: 0,
          pendingGatewayIntentsCount: 0,
        },
      });
    }
    if (url.includes("/accounting/periods")) {
      return response({ items: [] });
    }
    if (url.includes("/pharmacy/locations/branch-1/members")) {
      return response({ members: [{ id: "staff-1", name: "Branch Pharmacist", role: "pharmacist", isActive: true, source: "org_member" }] });
    }
    return response(null);
  });

  useAuthStore.setState({
    user: {
      id: "stock-1",
      name: "Stock Reader",
      email: "stock@example.test",
      role: "pharmacy_stock_manager",
      organization_id: "org-1",
      permissions: ["VIEW_LOCATIONS", "PHARMACY_VIEW_REPORTS"],
    },
  });
  render(<PharmacyGstFilingWorkspace locationId="branch-1" />);
  expect(await screen.findByRole("button", { name: "Export 3B JSON" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Record GSTN ARN" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Close month" })).not.toBeInTheDocument();
  cleanup();

  useAuthStore.setState({
    user: {
      id: "owner-1",
      name: "Pharmacy Owner",
      email: "owner@example.test",
      role: "pharmacy_owner",
      workspaceProfile: "pharmacy",
      organization_id: "org-1",
      permissions: ["VIEW_LOCATIONS", "PHARMACY_VIEW_REPORTS", "PHARMACY_MANAGE_SETTINGS"],
    },
  });
  render(<PharmacyGstFilingWorkspace locationId="branch-1" />);
  expect(await screen.findByRole("button", { name: "Record GSTN ARN" })).toBeInTheDocument();
  cleanup();

  render(<PharmacyProfessionalReview organizationId="org-1" locationId="branch-1" onClose={vi.fn()} />);
  await waitFor(() => expect(api.get).toHaveBeenCalledWith(expect.stringContaining("/pharmacy/locations/branch-1/members?organizationId=org-1"), expect.anything()));
});
