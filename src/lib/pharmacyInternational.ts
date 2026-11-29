import api from "@/lib/api";

export interface InternationalJurisdictionGates {
  statutoryFilingEnabled: boolean;
  pbmIntegrationEnabled: boolean;
  serializationEnabled: boolean;
  controlledSubstancesEnabled: boolean;
}

export interface InternationalSellableMedicine {
  id: string;
  name: string;
  stockQuantity: number;
  unitMinorUnits: number;
  taxRateBps: number;
}

export interface InternationalRecentInvoice {
  id: string;
  invoiceNumber: string;
  currency: string;
  grossMinorUnits: number;
  refundedMinorUnits: number;
  status: string;
  issuedAt: string;
}

export interface InternationalTaxSummaryReport {
  countryCode: string;
  currency: string;
  minorUnitExponent: number;
  regime: string;
  invoiceCount: number;
  totalNetMinorUnits: number;
  totalTaxMinorUnits: number;
  totalGrossMinorUnits: number;
  totalRefundedMinorUnits?: number;
  zeroRatedNetMinorUnits: number;
  standardRatedNetMinorUnits: number;
  gates: InternationalJurisdictionGates;
  sellableMedicines?: InternationalSellableMedicine[];
  recentInvoices?: InternationalRecentInvoice[];
}

export interface InternationalCheckoutResult {
  invoiceId: string;
  invoiceNumber: string;
  replayed: boolean;
  internationalTaxSnapshot: {
    countryCode: string;
    currency: string;
    minorUnitExponent: number;
    regime: string;
    netMinorUnits: number;
    taxMinorUnits: number;
    roundingAdjustmentMinor: number;
    grossMinorUnits: number;
  };
}

export function formatMinorCurrency(minorUnits: number, currency: string, exponent = 2): string {
  const factor = Math.pow(10, exponent);
  return `${currency} ${(minorUnits / factor).toFixed(exponent)}`;
}

export async function configureInternationalProfile(payload: {
  locationId: string;
  internationalTaxId: string;
  legalName?: string;
  address?: string;
}) {
  const res = await api.post("/pharmacy/international/profile", payload);
  return res.data?.data as {
    countryCode: string;
    currency: string;
    regime: string;
    taxIdLabel: string;
    internationalTaxId: string;
    minorUnitExponent: number;
    gates: InternationalJurisdictionGates;
  };
}

export async function quoteInternationalCheckout(payload: {
  locationId: string;
  cashRounding?: boolean;
  lines: Array<{ medicineId: string; quantity: number; unitMinorUnits?: number; taxRateBps?: number }>;
}) {
  const res = await api.post("/pharmacy/international/quote", payload);
  return res.data?.data;
}

export async function issueInternationalCheckout(payload: {
  locationId: string;
  idempotencyKey: string;
  paymentMethod: "cash" | "card" | "bank";
  paidMinorUnits?: number;
  cashRounding?: boolean;
  customerName?: string;
  lines: Array<{ medicineId: string; quantity: number; unitMinorUnits?: number; taxRateBps?: number }>;
}) {
  const res = await api.post("/pharmacy/international/checkout", payload);
  return res.data?.data as InternationalCheckoutResult;
}

export async function refundInternationalInvoice(payload: {
  locationId: string;
  invoiceId: string;
  refundMinorUnits: number;
  reason?: string;
}) {
  const res = await api.post("/pharmacy/international/refund", payload);
  return res.data?.data as {
    invoiceId: string;
    refundedMinorUnits: number;
    currency: string;
    status: string;
  };
}

export async function getInternationalTaxReport(locationId: string) {
  const res = await api.get(`/pharmacy/international/reports/tax-summary?locationId=${encodeURIComponent(locationId)}`);
  return res.data?.data as InternationalTaxSummaryReport;
}
