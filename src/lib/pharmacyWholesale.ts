import api from "./api";
import { calculatePharmacyDocument, PHARMACY_CALCULATION_POLICY, type PharmacyTaxMode } from "./generated/pharmacyCalculation";
import type { PartyDrugLicence, PharmacyCustomerType } from "@/services/pharmacyPurchase.service";
import type { CollectionInput, CollectionReceipt } from "./pharmacyCollections";
import type { IssuedWholesaleInvoice } from "./pharmacyWholesaleInvoice";

export const UTGST_STATE_CODES = new Set(["04", "26", "31", "35", "38", "97"]);

export type WholesaleSupplyNature = "ordinary_delivery" | "third_party_bill_to_ship_to" | "counter_pickup";

export interface ThirdPartyShipToInput {
  legalName: string;
  gstin?: string;
  address: string;
  city?: string;
  pincode?: string;
  stateCode: string;
  licenceNumber: string;
  licenceFormType?: string;
  directionReference: string;
}

export type WholesalePriceBasis = "ptr" | "pts" | "wholesale_default" | "contract" | "manual";
export type ContractPriceBasis = "contract_rate" | "ptr" | "pts" | "wholesale_default";
export interface WholesaleRateContractSummary {
  contractId: string;
  priceBasis: ContractPriceBasis;
  unitRatePaise?: number;
  tradeDiscountBps: number;
  tenderReference?: string;
  validUntil?: string;
  maxBaseUnits?: number;
  suppliedBaseUnits: number;
  remainingUnits?: number;
}
export interface WholesaleRateContractRow {
  id: string;
  partyId: string;
  medicineId: string;
  medicineName: string;
  genericName: string;
  baseUnit: string;
  tenderReference: string;
  priceBasis: ContractPriceBasis;
  unitRatePaise?: number;
  tradeDiscountBps: number;
  validFrom: string;
  validUntil: string;
  maxBaseUnits?: number;
  suppliedBaseUnits: number;
  remainingUnits: number | null;
  active: boolean;
  revision: number;
}
export type WholesaleSchemeMode = "none" | "manual" | "preset" | "configured";

export interface WholesaleSchemeDefinition {
  label: string;
  buyQuantity: number;
  freeQuantity: number;
  unit: "base" | "pack";
  active?: boolean;
}

export interface WholesaleSchemeInput {
  mode: WholesaleSchemeMode;
  label?: string;
  buyQuantity?: number;
  freeQuantity?: number;
  unit?: "base" | "pack";
}

export const WHOLESALE_SCHEME_PRESETS = [
  { label: "10+1", buyQuantity: 10, freeQuantity: 1 },
  { label: "10+2", buyQuantity: 10, freeQuantity: 2 },
  { label: "20+5", buyQuantity: 20, freeQuantity: 5 },
] as const;

export interface WholesaleEligibleBatch {
  id: string;
  batchNumber: string;
  expiryValue: string;
  expiryPrecision: "day" | "month";
  expiryDate: string;
  quantity: number;
  mrpPaise?: number;
  ptrPaise?: number;
  ptsPaise?: number;
  hsnCode: string;
  gstRate: number;
  effectiveCostPaise?: number;
}

export interface WholesaleSpecialtyProfile {
  mode?: "standard" | "compounding" | "ltc_blister" | "veterinary" | "ayush" | "radiopharmacy";
  withdrawalPeriodDays?: number;
  species?: string;
  ayushSystem?: string;
  blisterCycleDays?: number;
  beyondUseHours?: number;
  isotopeHalfLifeHours?: number;
}

export interface WholesaleScheduleXControl {
  vaultCustodyVerified?: boolean;
  signedIndentRef?: string;
  consignmentNoteRef?: string;
  buyerLicenceNumber?: string;
}

export interface WholesaleProduct {
  id: string;
  name: string;
  genericName: string;
  composition?: string;
  strength?: string;
  manufacturer?: string;
  marketer?: string;
  rackLocation?: string;
  barcodes: string[];
  unitDefinition?: {
    version: number;
    baseUnit: string;
    packUnit: string;
    unitsPerPack: number;
    outerPackUnit?: string;
    packsPerOuter?: number;
  };
  stockQuantity: number;
  stockRevision?: number;
  hsnCode: string;
  gstRate: number;
  taxTreatment: string;
  scheduleType: string;
  requiresScheduleC?: boolean;
  specialtyProfile?: WholesaleSpecialtyProfile;
  retailPricePaise?: number;
  mrpPaise?: number;
  wholesalePricing: {
    defaultRatePaise?: number;
    ptrPaise?: number;
    ptsPaise?: number;
    schemes?: WholesaleSchemeDefinition[];
  };
  contractRate?: WholesaleRateContractSummary;
  eligibleBatches?: WholesaleEligibleBatch[];
  hasWholesaleRate: boolean;
  eligible: boolean;
  saleBlocked?: boolean;
  saleBlockReason?: string;
  effectiveCostPaise?: number;
}

export interface WholesaleCustomer {
  id: string;
  name: string;
  customerType: PharmacyCustomerType;
  address: string;
  city?: string;
  pincode?: string;
  stateCode?: string;
  shippingAddress?: string;
  shippingCity?: string;
  shippingPincode?: string;
  shippingStateCode?: string;
  phone?: string;
  email?: string;
  gstRegistration: "registered" | "composition" | "unregistered";
  gstin?: string;
  licence?: PartyDrugLicence;
  creditPolicy?: { limitPaise?: number; termsDays?: number; blockOverdue: boolean } | null;
  revision: number;
  wholesaleEligible: boolean;
  eligibilityReasons: string[];
}

export interface WholesaleTaxContext {
  sellerStateCode: string;
  buyerBillingStateCode: string;
  shippingStateCode?: string;
  placeOfSupplyStateCode: string;
  supplyNature?: WholesaleSupplyNature;
  placeOfSupplyRule?: "igst_sec_10_1_a" | "igst_sec_10_1_b" | "igst_sec_10_1_c";
  supplyBasis: "billing_state" | "shipping_state" | "seller_location";
  supplyType: "intra_state" | "intra_ut" | "inter_state";
  taxMode: "sgst" | "utgst" | "igst" | "none";
  sellerRegistration?: "regular" | "composition" | "unregistered";
}

export interface WholesaleBatchAllocationInput {
  batchId: string;
  quantity: number;
}

export interface WholesaleQuoteLineInput {
  lineId: string;
  medicineId: string;
  expectedUnitVersion: number;
  packs?: number;
  looseUnits?: number;
  quantity?: number;
  freePacks?: number;
  freeLooseUnits?: number;
  freeQuantity?: number;
  scheme?: WholesaleSchemeInput;
  batchAllocations?: WholesaleBatchAllocationInput[];
  priceBasis: WholesalePriceBasis;
  manualUnitPricePaise?: number;
  rateUnit?: "base" | "pack";
  overrideReason?: string;
  tradeDiscountBps?: number;
  discountPaise?: number;
}

export interface WholesaleQuoteInput {
  locationId: string;
  customerId: string;
  expectedInventoryMode?: "tracked" | "billing_only";
  supplyNature?: WholesaleSupplyNature;
  thirdPartyShipTo?: ThirdPartyShipToInput;
  shippingStateCode?: string;
  shippingAddress?: string;
  shippingCity?: string;
  shippingPinCode?: string;
  invoiceDiscountPaise: number;
  roundOffPaise: number;
  scheduleXControl?: WholesaleScheduleXControl;
  lines: WholesaleQuoteLineInput[];
}

export interface WholesalePdcInput {
  amountPaise: number;
  referenceNumber: string;
  chequeDate: string;
  bankName?: string;
  manualConfirmed: true;
}

export interface WholesaleIssueDispatchInput {
  mode?: "counter_pickup" | "delivery";
  shippingAddress?: string;
  shippingCity?: string;
  shippingStateCode?: string;
  shippingPinCode?: string;
  transporterName?: string;
  transporterId?: string;
  transportMode?: "road" | "rail" | "air" | "ship";
  vehicleNo?: string;
  vehicleType?: "regular" | "over_dimensional";
  consignmentRef?: string;
  consignmentDate?: string;
  distanceKm?: number;
  packageCount?: number;
  grossWeightKg?: number;
  packingNotes?: string;
}

export interface WholesaleIssueInput {
  locationId: string;
  customerId: string;
  expectedCustomerRevision: number;
  expectedProfileRevision: number;
  expectedInventoryMode?: "tracked" | "billing_only";
  expectedTotalPaise: number;
  expectedQuoteHash?: string;
  includeDocument?: true;
  creditOverrideReference?: string;
  creditOverrideReason?: string;
  paymentTermsDays?: number;
  advanceAppliedPaise?: number;
  postDatedCheque?: { referenceNumber: string; chequeDate: string; bankName?: string; amountPaise: number; manualConfirmed: true };
  payment?: CollectionInput;
  dispatch?: WholesaleIssueDispatchInput;
  scheduleXControl?: WholesaleScheduleXControl;
  supplyNature?: WholesaleSupplyNature;
  thirdPartyShipTo?: ThirdPartyShipToInput;
  shippingStateCode?: string;
  shippingAddress?: string;
  shippingCity?: string;
  shippingPinCode?: string;
  invoiceDiscountPaise: number;
  roundOffPaise: number;
  lines: Array<
    WholesaleQuoteLineInput & {
      expectedStockRevision: number;
      expectedLineTotalPaise?: number;
    }
  >;
}

export interface WholesaleQuotedLine {
  lineId: string;
  medicineId: string;
  description: string;
  manufacturer?: string;
  hsnCode: string;
  gstRateBps: number;
  taxTreatment: string;
  unitCode: string;
  unitSnapshot: { version: number; baseUnit: string; packUnit: string; unitsPerPack: number };
  packs: number;
  looseUnits: number;
  billedQuantity?: number;
  freePacks?: number;
  freeLooseUnits?: number;
  freeQuantity?: number;
  quantity: number;
  scheme?: WholesaleSchemeInput;
  priceBasis: WholesalePriceBasis;
  overrideReason?: string;
  billedRateNumeratorPaise?: number;
  billedRateDenominatorUnits?: number;
  unitRateNumeratorPaise: number;
  unitRateDenominatorUnits: number;
  tradeDiscountBps: number;
  flatDiscountPaise: number;
  lineDiscountPaise: number;
  amountBeforeDiscountPaise: number;
  invoiceDiscountAllocatedPaise: number;
  taxableAmountPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  utgstPaise: number;
  igstPaise: number;
  lineTotalPaise: number;
  mrpPaise?: number;
  batches: Array<{ batchId?: string; batchNumber: string; expiryValue: string; quantity: number; billedQuantity?: number; freeQuantity?: number; mrpPaise: number; unitRatePaise: number }>;
  effectiveCostPaise?: number;
  marginPaise?: number;
  marginBps?: number;
}

export interface WholesaleCompliancePreview {
  eInvoiceMode: "blocked" | "manual_portal" | "gsp_api";
  turnoverTier: "under_5cr" | "5cr_to_10cr" | "10cr_and_above";
  enforceIrnBeforeDispatch: boolean;
  eInvoiceApplicable: boolean;
  eWayBillEnabled: boolean;
  eWayBillApiEnabled?: boolean;
  eWayBillMode: "none" | "irp_integrated" | "gsp_api" | "manual_portal";
  eWayBillApplicable: boolean;
  eWayBillThresholdPaise: number;
  ewbConsignmentValuePaise: number;
  eWayBillReason?: string;
  enforceEwbBeforeDispatch: boolean;
  requireDispatchComplianceOnIssue: boolean;
}

export interface WholesaleQuoteResult {
  channel: "wholesale";
  locationId: string;
  currency: "INR";
  inventoryMode: "tracked" | "billing_only";
  quoteHash: string;
  issuanceEligible?: boolean;
  issuanceBlockers?: string[];
  compliancePreview?: WholesaleCompliancePreview;
  seller: {
    legalName: string;
    gstin: string;
    stateCode: string;
    city?: string;
    pincode?: string;
    wholesaleDrugLicenceNumbers: string[];
    authorisedSignatory: string;
    complianceConfig?: {
      eWayBillEnabled?: boolean;
      eWayBillMode?: string;
      eWayInterstateThresholdPaise?: number;
      eWayIntrastateThresholdPaise?: number;
      enforceEwbBeforeDispatch?: boolean;
      requireDispatchComplianceOnIssue?: boolean;
    };
    revision: number;
  };
  buyer: {
    id: string;
    name: string;
    customerType: PharmacyCustomerType;
    gstRegistration: string;
    gstin?: string;
    stateCode: string;
    address: string;
    city?: string;
    pincode?: string;
    shippingAddress: string;
    shippingCity?: string;
    shippingPincode?: string;
    shippingStateCode?: string;
    revision: number;
    creditSummary?: {
      limitPaise: number | null;
      termsDays: number | null;
      blockOverdue: boolean;
      branchOutstandingPaise: number;
      orgOutstandingPaise: number;
      availableCreditPaise: number | null;
      overduePaise: number;
      overdueInvoiceCount: number;
      orgOverduePaise: number;
      orgOverdueCount: number;
      advanceBalancePaise: number;
      unabsorbedCreditNotePaise: number;
      pendingPdcPaise: number;
      pendingPdcCount: number;
      bouncedPdcPaise: number;
      bouncedPdcCount: number;
    };
  };
  taxContext: WholesaleTaxContext;
  calculation: ReturnType<typeof calculatePharmacyDocument>;
  lines: WholesaleQuotedLine[];
  costVisibility: boolean;
  profitability?: {
    totalCostPaise: number;
    totalTaxablePaise: number;
    totalMarginPaise: number;
    totalMarginBps: number;
  };
}

export interface WholesaleIssueResult {
  channel: "wholesale";
  invoiceId: string;
  dispenseId: string;
  invoiceNumber: string;
  totalPaise: number;
  paidPaise: number;
  advanceAppliedPaise?: number;
  balanceDuePaise: number;
  creditDueAt?: string;
  creditOverride?: { reference: string; reason?: string };
  pdcEventId?: string;
  status: "paid" | "partially_paid" | "unpaid";
  eInvoice?: { applicable: boolean; status: string; irn?: string; providerMode?: string };
  eWayBill?: { applicable: boolean; status: string; ewbNo?: string; providerMode?: string; mandatoryReason?: string };
  dispatch?: { mode: string; status: string; revision: number };
  requestKey: string;
  replayed?: boolean;
  collection?: CollectionReceipt;
  document?: IssuedWholesaleInvoice;
}

export function resolveClientPlaceOfSupply(params: {
  sellerStateCode: string;
  buyerBillingStateCode: string;
  buyerShippingStateCode?: string;
  overrideShippingStateCode?: string;
  supplyNature?: WholesaleSupplyNature;
  thirdPartyShipStateCode?: string;
  sellerRegistration?: "regular" | "composition" | "unregistered";
}): WholesaleTaxContext | null {
  const valid = (v?: string) => Boolean(v && v.trim() !== "25" && /^(0[1-9]|[12][0-9]|3[0-8]|97)$/.test(v.trim()));
  if (!valid(params.sellerStateCode) || !valid(params.buyerBillingStateCode)) return null;
  const sellerStateCode = params.sellerStateCode.trim();
  const buyerBillingStateCode = params.buyerBillingStateCode.trim();
  const supplyNature: WholesaleSupplyNature = params.supplyNature || "ordinary_delivery";
  const override = params.overrideShippingStateCode?.trim();
  const partyShip = params.buyerShippingStateCode?.trim();
  const thirdPartyShip = params.thirdPartyShipStateCode?.trim();

  const shippingStateCode =
    supplyNature === "counter_pickup"
      ? undefined
      : supplyNature === "third_party_bill_to_ship_to"
        ? (thirdPartyShip && valid(thirdPartyShip) ? thirdPartyShip : override && valid(override) ? override : partyShip && valid(partyShip) ? partyShip : undefined)
        : (override && valid(override) ? override : partyShip && valid(partyShip) ? partyShip : undefined);

  const placeOfSupplyStateCode =
    supplyNature === "counter_pickup"
      ? sellerStateCode
      : supplyNature === "third_party_bill_to_ship_to"
        ? buyerBillingStateCode
        : shippingStateCode || buyerBillingStateCode;

  const supplyBasis: WholesaleTaxContext["supplyBasis"] =
    supplyNature === "counter_pickup"
      ? "seller_location"
      : supplyNature === "third_party_bill_to_ship_to"
        ? "billing_state"
        : shippingStateCode
          ? "shipping_state"
          : "billing_state";

  const placeOfSupplyRule: WholesaleTaxContext["placeOfSupplyRule"] =
    supplyNature === "counter_pickup"
      ? "igst_sec_10_1_c"
      : supplyNature === "third_party_bill_to_ship_to"
        ? "igst_sec_10_1_b"
        : "igst_sec_10_1_a";

  const supplyType: WholesaleTaxContext["supplyType"] =
    placeOfSupplyStateCode !== sellerStateCode
      ? "inter_state"
      : UTGST_STATE_CODES.has(sellerStateCode)
        ? "intra_ut"
        : "intra_state";

  const taxMode: WholesaleTaxContext["taxMode"] =
    params.sellerRegistration === "composition" || params.sellerRegistration === "unregistered"
      ? "none"
      : supplyType === "inter_state"
        ? "igst"
        : supplyType === "intra_ut"
          ? "utgst"
          : "sgst";

  return {
    sellerStateCode,
    buyerBillingStateCode,
    ...(shippingStateCode ? { shippingStateCode } : {}),
    placeOfSupplyStateCode,
    supplyNature,
    placeOfSupplyRule,
    supplyBasis,
    supplyType,
    taxMode,
    ...(params.sellerRegistration ? { sellerRegistration: params.sellerRegistration } : {}),
  };
}

export function resolveLocalWholesaleRatePaise(
  product: WholesaleProduct,
  priceBasis: WholesalePriceBasis,
  manualPaise?: number,
  batch?: WholesaleEligibleBatch,
): number | null {
  if (priceBasis === "manual") return manualPaise !== undefined && Number.isSafeInteger(manualPaise) ? manualPaise : null;
  if (priceBasis === "contract") {
    const c = product.contractRate;
    if (!c) return null;
    if (c.priceBasis === "contract_rate") return c.unitRatePaise ?? null;
    const basis: WholesalePriceBasis = c.priceBasis === "wholesale_default" ? "wholesale_default" : c.priceBasis;
    return resolveLocalWholesaleRatePaise(product, basis, undefined, batch);
  }
  if (priceBasis === "ptr") return batch?.ptrPaise ?? product.wholesalePricing.ptrPaise ?? null;
  if (priceBasis === "pts") return batch?.ptsPaise ?? product.wholesalePricing.ptsPaise ?? null;
  return product.wholesalePricing.defaultRatePaise ?? batch?.ptrPaise ?? product.wholesalePricing.ptrPaise ?? batch?.ptsPaise ?? product.wholesalePricing.ptsPaise ?? null;
}

export interface LocalWholesaleDraftLine {
  lineId: string;
  product: WholesaleProduct;
  packs: number;
  looseUnits: number;
  freePacks?: number;
  freeLooseUnits?: number;
  scheme?: WholesaleSchemeInput;
  batchAllocations?: WholesaleBatchAllocationInput[];
  priceBasis: WholesalePriceBasis;
  manualUnitPricePaise?: number;
  rateUnit: "base" | "pack";
  tradeDiscountBps: number;
  flatDiscountPaise: number;
}

function halfUpBig(numerator: bigint, denominator: bigint): bigint {
  return (numerator * BigInt(2) + denominator) / (denominator * BigInt(2));
}

function gcdBigInt(a: bigint, b: bigint): bigint {
  let x = a < BigInt(0) ? -a : a;
  let y = b < BigInt(0) ? -b : b;
  while (y !== BigInt(0)) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x === BigInt(0) ? BigInt(1) : x;
}

function reduceFraction(numerator: bigint, denominator: bigint): { numerator: number; denominator: number } {
  const divisor = gcdBigInt(numerator, denominator);
  const num = numerator / divisor;
  const den = denominator / divisor;
  if (num < BigInt(0) || den < BigInt(1) || num > BigInt(Number.MAX_SAFE_INTEGER) || den > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error("Wholesale unit price fraction exceeds supported bounds");
  }
  return { numerator: Number(num), denominator: Number(den) };
}

export interface ResolvedLineSupply {
  billedQuantity: number;
  freeQuantity: number;
  totalQuantity: number;
  freePacks: number;
  freeLooseUnits: number;
  schemeLabel?: string;
  valid: boolean;
  reason?: string;
}

export function resolveSchemeFreeUnits(
  line: Pick<LocalWholesaleDraftLine, "product" | "packs" | "looseUnits" | "freePacks" | "freeLooseUnits" | "scheme">,
): ResolvedLineSupply | null {
  const unit = line.product.unitDefinition;
  if (!unit) return null;
  const billedQuantity = line.packs * unit.unitsPerPack + line.looseUnits;
  if (!Number.isSafeInteger(billedQuantity) || billedQuantity < 1) {
    return {
      billedQuantity: Math.max(0, billedQuantity),
      freeQuantity: 0,
      totalQuantity: Math.max(0, billedQuantity),
      freePacks: 0,
      freeLooseUnits: 0,
      valid: false,
      reason: "Enter at least 1 billed unit",
    };
  }

  let freeQuantity = 0;
  let schemeLabel: string | undefined;
  const scheme = line.scheme;

  if (scheme?.mode === "configured") {
    const targetUnit = scheme.unit || "base";
    const configured = (line.product.wholesalePricing.schemes || []).find(
      s =>
        s.active !== false &&
        s.buyQuantity === scheme.buyQuantity &&
        s.freeQuantity === scheme.freeQuantity &&
        (s.unit || "base") === targetUnit &&
        (!scheme.label || s.label.toLowerCase() === scheme.label.toLowerCase()),
    );
    if (!configured) {
      return {
        billedQuantity,
        freeQuantity: 0,
        totalQuantity: billedQuantity,
        freePacks: 0,
        freeLooseUnits: 0,
        schemeLabel: scheme.label,
        valid: false,
        reason: "Selected scheme is unavailable",
      };
    }
    const triggerCount = targetUnit === "pack" ? line.packs : billedQuantity;
    const triggers = Math.floor(triggerCount / configured.buyQuantity);
    schemeLabel = configured.label;
    if (triggers < 1) {
      return {
        billedQuantity,
        freeQuantity: 0,
        totalQuantity: billedQuantity,
        freePacks: 0,
        freeLooseUnits: 0,
        schemeLabel,
        valid: false,
        reason: `Requires at least ${configured.buyQuantity} ${targetUnit === "pack" ? unit.packUnit : unit.baseUnit} billed for ${configured.label}`,
      };
    }
    freeQuantity = targetUnit === "pack" ? triggers * configured.freeQuantity * unit.unitsPerPack : triggers * configured.freeQuantity;
  } else if (scheme?.mode === "preset") {
    const targetUnit = scheme.unit || "base";
    const preset = WHOLESALE_SCHEME_PRESETS.find(p => p.buyQuantity === scheme.buyQuantity && p.freeQuantity === scheme.freeQuantity);
    if (!preset) {
      return { billedQuantity, freeQuantity: 0, totalQuantity: billedQuantity, freePacks: 0, freeLooseUnits: 0, valid: false, reason: "Invalid scheme preset" };
    }
    const triggerCount = targetUnit === "pack" ? line.packs : billedQuantity;
    const triggers = Math.floor(triggerCount / preset.buyQuantity);
    schemeLabel = scheme.label || preset.label;
    if (triggers < 1) {
      return {
        billedQuantity,
        freeQuantity: 0,
        totalQuantity: billedQuantity,
        freePacks: 0,
        freeLooseUnits: 0,
        schemeLabel,
        valid: false,
        reason: `Requires at least ${preset.buyQuantity} ${targetUnit === "pack" ? unit.packUnit : unit.baseUnit} billed for ${preset.label}`,
      };
    }
    freeQuantity = targetUnit === "pack" ? triggers * preset.freeQuantity * unit.unitsPerPack : triggers * preset.freeQuantity;
  } else if (scheme?.mode === "manual" || (line.freePacks ?? 0) > 0 || (line.freeLooseUnits ?? 0) > 0) {
    const rawFreePacks = line.freePacks ?? 0;
    const rawFreeLoose = line.freeLooseUnits ?? 0;
    if (!Number.isSafeInteger(rawFreePacks) || rawFreePacks < 0 || !Number.isSafeInteger(rawFreeLoose) || rawFreeLoose < 0 || rawFreeLoose >= unit.unitsPerPack) {
      return { billedQuantity, freeQuantity: 0, totalQuantity: billedQuantity, freePacks: 0, freeLooseUnits: 0, valid: false, reason: "Invalid free quantity" };
    }
    freeQuantity = rawFreePacks * unit.unitsPerPack + rawFreeLoose;
    schemeLabel = freeQuantity > 0 ? (scheme?.label || `Manual +${freeQuantity} free`) : undefined;
  }

  const totalQuantity = billedQuantity + freeQuantity;
  if (!Number.isSafeInteger(freeQuantity) || freeQuantity < 0 || !Number.isSafeInteger(totalQuantity) || totalQuantity < 1) {
    return { billedQuantity, freeQuantity: 0, totalQuantity: billedQuantity, freePacks: 0, freeLooseUnits: 0, valid: false, reason: "Quantity out of range" };
  }
  return {
    billedQuantity,
    freeQuantity,
    totalQuantity,
    freePacks: Math.floor(freeQuantity / unit.unitsPerPack),
    freeLooseUnits: freeQuantity % unit.unitsPerPack,
    ...(schemeLabel ? { schemeLabel } : {}),
    valid: true,
  };
}

function formatInrShort(paise: number): string {
  return `₹${(paise / 100).toFixed(2)}`;
}

function prepareLocalWholesaleCalcLine(line: LocalWholesaleDraftLine, costVisibility: boolean) {
  const unit = line.product.unitDefinition;
  if (!unit) throw new Error("Missing unit definition");
  const supply = resolveSchemeFreeUnits(line);
  if (!supply || !supply.valid || supply.billedQuantity < 1) {
    throw new Error(supply?.reason || "Invalid quantity");
  }
  const { billedQuantity, freeQuantity, totalQuantity } = supply;
  const gstRateBps = Math.round((line.product.gstRate || 0) * 100);

  const availableBatches = line.product.eligibleBatches;
  let billedRateNumeratorPaise: number;
  let billedRateDenominatorUnits: number;
  let mrpPaise = line.product.mrpPaise;
  let lineCostPaise: number | undefined;

  const assertWithinMrp = (ratePaise: number, denUnits: number, capMrpPaise: number | undefined) => {
    if (capMrpPaise === undefined) return;
    if (BigInt(ratePaise) * BigInt(10000 + gstRateBps) > BigInt(capMrpPaise) * BigInt(denUnits) * BigInt(10000)) {
      const inclPerBase = Math.round((ratePaise * (10000 + gstRateBps)) / (denUnits * 10000));
      throw new Error(
        `Rate incl. ${line.product.gstRate}% GST (${formatInrShort(inclPerBase)}/${unit.baseUnit}) exceeds batch MRP (${formatInrShort(capMrpPaise)}/${unit.baseUnit}).`,
      );
    }
  };

  if (line.batchAllocations?.length || availableBatches?.length) {
    const chosen: Array<{ batch?: WholesaleEligibleBatch; quantity: number }> = [];
    if (line.batchAllocations?.length) {
      const map = new Map((availableBatches || []).map(b => [b.id, b]));
      let sum = 0;
      for (const alloc of line.batchAllocations) {
        const batch = map.get(alloc.batchId);
        if (!batch || alloc.quantity <= 0 || alloc.quantity > batch.quantity) throw new Error("Invalid batch selection");
        chosen.push({ batch, quantity: alloc.quantity });
        sum += alloc.quantity;
      }
      if (sum !== totalQuantity) {
        throw new Error(`Allocated batch quantity (${sum}) must match total required (${totalQuantity} ${unit.baseUnit}).`);
      }
    } else {
      let rem = totalQuantity;
      for (const batch of availableBatches || []) {
        if (rem <= 0) break;
        const take = Math.min(rem, batch.quantity);
        if (take > 0) {
          chosen.push({ batch, quantity: take });
          rem -= take;
        }
      }
      if (rem > 0) {
        const availableTotal = (availableBatches || []).reduce((acc, b) => acc + b.quantity, 0);
        throw new Error(`Needs ${totalQuantity} ${unit.baseUnit}, but only ${availableTotal} ${unit.baseUnit} in eligible batch stock.`);
      }
    }

    let lowestMrp: number | undefined;
    let weightedBilledRate = BigInt(0);
    let costTotal = 0;
    let allCosts = costVisibility;
    let remainingBilledToAttribute = billedQuantity;

    for (const { batch, quantity } of chosen) {
      if (batch?.mrpPaise !== undefined) {
        lowestMrp = lowestMrp === undefined ? batch.mrpPaise : Math.min(lowestMrp, batch.mrpPaise);
      }
      const billedHere = Math.min(remainingBilledToAttribute, quantity);
      remainingBilledToAttribute -= billedHere;

      if (line.priceBasis === "manual") {
        const manualRate = resolveLocalWholesaleRatePaise(line.product, "manual", line.manualUnitPricePaise);
        if (manualRate === null) throw new Error("Missing manual wholesale rate");
        const rawDen = line.rateUnit === "pack" ? unit.unitsPerPack : 1;
        if (billedHere > 0) assertWithinMrp(manualRate, rawDen, batch?.mrpPaise);
      } else {
        const lotRate = resolveLocalWholesaleRatePaise(line.product, line.priceBasis, undefined, batch);
        if (lotRate === null) {
          if (billedHere > 0) throw new Error("Missing wholesale rate for selected rate basis");
        } else if (billedHere > 0) {
          assertWithinMrp(lotRate, 1, batch?.mrpPaise);
          weightedBilledRate += BigInt(lotRate) * BigInt(billedHere);
        }
      }

      if (allCosts) {
        if (batch?.effectiveCostPaise === undefined) allCosts = false;
        else costTotal += batch.effectiveCostPaise * quantity;
      }
    }
    if (lowestMrp !== undefined) mrpPaise = lowestMrp;
    if (allCosts) lineCostPaise = costTotal;

    if (line.priceBasis === "manual") {
      const manualRate = resolveLocalWholesaleRatePaise(line.product, "manual", line.manualUnitPricePaise);
      if (manualRate === null) throw new Error("Missing manual wholesale rate");
      const rawDen = line.rateUnit === "pack" ? unit.unitsPerPack : 1;
      assertWithinMrp(manualRate, rawDen, mrpPaise);
      const billedReduced = reduceFraction(BigInt(manualRate), BigInt(rawDen));
      billedRateNumeratorPaise = billedReduced.numerator;
      billedRateDenominatorUnits = billedReduced.denominator;
    } else {
      const billedReduced = reduceFraction(weightedBilledRate, BigInt(billedQuantity));
      billedRateNumeratorPaise = billedReduced.numerator;
      billedRateDenominatorUnits = billedReduced.denominator;
    }
  } else {
    const rawRate = resolveLocalWholesaleRatePaise(line.product, line.priceBasis, line.manualUnitPricePaise);
    if (rawRate === null) throw new Error("Missing wholesale rate for selected rate basis");
    const rawDen = line.priceBasis === "manual" && line.rateUnit === "pack" ? unit.unitsPerPack : 1;
    assertWithinMrp(rawRate, rawDen, mrpPaise);
    const billedReduced = reduceFraction(BigInt(rawRate), BigInt(rawDen));
    billedRateNumeratorPaise = billedReduced.numerator;
    billedRateDenominatorUnits = billedReduced.denominator;
    if (costVisibility && line.product.effectiveCostPaise !== undefined) {
      lineCostPaise = line.product.effectiveCostPaise * totalQuantity;
    }
  }

  const { numerator: numeratorPaise, denominator: denominatorUnits } = freeQuantity === 0
    ? { numerator: billedRateNumeratorPaise, denominator: billedRateDenominatorUnits }
    : reduceFraction(BigInt(billedRateNumeratorPaise) * BigInt(billedQuantity), BigInt(billedRateDenominatorUnits) * BigInt(totalQuantity));

  const before = Number(halfUpBig(BigInt(numeratorPaise) * BigInt(totalQuantity), BigInt(denominatorUnits)));
  const pctDiscount = line.tradeDiscountBps > 0 ? Number((BigInt(before) * BigInt(line.tradeDiscountBps) + BigInt(5000)) / BigInt(10000)) : 0;
  const lineDiscountPaise = pctDiscount + line.flatDiscountPaise;
  return {
    lineCostPaise,
    calcInputLine: {
      lineId: line.lineId,
      quantity: totalQuantity,
      unitPrice: { numeratorPaise, denominatorUnits },
      gstRateBps,
      lineDiscountPaise,
      ...(mrpPaise !== undefined ? { mrp: { numeratorPaise: mrpPaise, denominatorUnits: 1 } } : {}),
    },
  };
}

/** Return per-line validation/blocking messages so the billing grid explains missing previews inline. */
export function diagnoseLocalWholesaleLines(lines: LocalWholesaleDraftLine[]): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const line of lines) {
    try {
      prepareLocalWholesaleCalcLine(line, false);
    } catch (err) {
      errors[line.lineId] = err instanceof Error ? err.message : "Unable to calculate line";
    }
  }
  return errors;
}

/** Responsive client-side B2B quote & billing preview using the exact same shared tax engine as the backend. */
export function computeLocalWholesalePreview(params: {
  lines: LocalWholesaleDraftLine[];
  taxMode: PharmacyTaxMode;
  invoiceDiscountPaise: number;
  roundOffPaise: number;
  costVisibility: boolean;
}) {
  if (!params.lines.length) return null;
  try {
    const resolvedCosts: Array<number | undefined> = [];
    const calcInputLines = params.lines.map(line => {
      const prepared = prepareLocalWholesaleCalcLine(line, params.costVisibility);
      resolvedCosts.push(prepared.lineCostPaise);
      return {
        ...prepared.calcInputLine,
        ...(params.taxMode === "none" ? { gstRateBps: 0 } : {}),
      };
    });

    const calculation = calculatePharmacyDocument({
      policy: PHARMACY_CALCULATION_POLICY,
      currency: "INR",
      priceMode: "exclusive",
      taxMode: params.taxMode,
      lines: calcInputLines,
      invoiceDiscountPaise: params.invoiceDiscountPaise,
      roundOffPaise: params.roundOffPaise,
    });

    let totalCostPaise = 0;
    let allCostsKnown = params.costVisibility;
    const lineMargins = calculation.lines.map((calc, index) => {
      const lineCost = resolvedCosts[index];
      if (!params.costVisibility || lineCost === undefined) {
        allCostsKnown = false;
        return null;
      }
      totalCostPaise += lineCost;
      const marginPaise = calc.baseAmountPaise - lineCost;
      const marginBps = calc.baseAmountPaise > 0 ? Math.round((marginPaise * 10000) / calc.baseAmountPaise) : 0;
      return { effectiveCostPaise: lineCost, marginPaise, marginBps };
    });

    const profitability = allCostsKnown
      ? {
          totalCostPaise,
          totalTaxablePaise: calculation.totals.baseAmountPaise,
          totalMarginPaise: calculation.totals.baseAmountPaise - totalCostPaise,
          totalMarginBps: calculation.totals.baseAmountPaise > 0
            ? Math.round(((calculation.totals.baseAmountPaise - totalCostPaise) * 10000) / calculation.totals.baseAmountPaise)
            : 0,
        }
      : undefined;

    return { calculation, lineMargins, profitability };
  } catch {
    return null;
  }
}

export async function searchWholesaleProducts(
  locationId: string,
  search = "",
  signal?: AbortSignal,
  options: { barcode?: string; customerId?: string } = {},
) {
  const params = new URLSearchParams({
    locationId,
    ...(options.barcode ? { barcode: options.barcode.trim() } : search.trim() ? { search: search.trim() } : {}),
    ...(options.customerId ? { customerId: options.customerId } : {}),
  });
  const res = await api.get(`/pharmacy/wholesale/products?${params}`, { signal });
  return res.data?.data as { items: WholesaleProduct[]; nextCursor: string | null; costVisibility: boolean };
}

export async function listWholesaleRateContracts(
  locationId: string,
  partyId: string,
  signal?: AbortSignal,
): Promise<{ locationId: string; partyId: string; partyName: string; items: WholesaleRateContractRow[] }> {
  const params = new URLSearchParams({ locationId, partyId });
  const res = await api.get(`/pharmacy/wholesale/rate-contracts?${params}`, { signal });
  return res.data?.data as { locationId: string; partyId: string; partyName: string; items: WholesaleRateContractRow[] };
}

export async function upsertWholesaleRateContract(payload: {
  locationId: string;
  partyId: string;
  medicineId: string;
  expectedRevision?: number;
  tenderReference?: string;
  priceBasis: ContractPriceBasis;
  unitRatePaise?: number;
  tradeDiscountBps?: number;
  validFrom?: string;
  validUntil?: string;
  maxBaseUnits?: number | null;
  active?: boolean;
}): Promise<WholesaleRateContractRow> {
  const res = await api.put("/pharmacy/wholesale/rate-contracts", payload);
  return res.data?.data as WholesaleRateContractRow;
}

export async function searchWholesaleCustomers(locationId: string, search = "", signal?: AbortSignal) {
  const params = new URLSearchParams({ locationId, ...(search.trim() ? { search: search.trim() } : {}) });
  const res = await api.get(`/pharmacy/wholesale/customers?${params}`, { signal });
  return res.data?.data as { items: WholesaleCustomer[]; nextCursor: string | null };
}

export async function requestWholesaleQuote(input: WholesaleQuoteInput, signal?: AbortSignal): Promise<WholesaleQuoteResult> {
  const res = await api.post("/pharmacy/wholesale/quote", input, { signal });
  const q = res.data?.data as WholesaleQuoteResult;
  if (!q || q.channel !== "wholesale" || q.locationId !== input.locationId || !/^[a-f0-9]{64}$/.test(q.quoteHash)) {
    throw new Error("Authoritative wholesale quote could not be verified");
  }
  return q;
}

export async function submitWholesaleInvoice(input: WholesaleIssueInput, idempotencyKey: string): Promise<WholesaleIssueResult> {
  const res = await api.post("/pharmacy/wholesale/invoices", input, {
    headers: { "Idempotency-Key": idempotencyKey },
  });
  const result = res.data?.data as WholesaleIssueResult;
  if (!result || result.channel !== "wholesale" || !result.invoiceId || !result.invoiceNumber || result.requestKey !== idempotencyKey) {
    throw new Error("Wholesale invoice outcome could not be confirmed. Keep the same reference and check again.");
  }
  return result;
}

export async function recoverWholesaleInvoice(locationId: string, idempotencyKey: string): Promise<WholesaleIssueResult> {
  const res = await api.get(`/pharmacy/wholesale/operations/${encodeURIComponent(idempotencyKey)}?locationId=${encodeURIComponent(locationId)}`);
  const result = res.data?.data as WholesaleIssueResult;
  if (!result || result.channel !== "wholesale" || !result.invoiceId || result.requestKey !== idempotencyKey) {
    throw new Error("Recovered wholesale invoice outcome needs review.");
  }
  return result;
}

export function serializeWholesaleSchemeOption(line: LocalWholesaleDraftLine): string {
  const s = line.scheme;
  if (!s || s.mode === "none") return "";
  if (s.mode === "manual") return "manual";
  if (s.mode === "preset") return `preset:${s.buyQuantity}:${s.freeQuantity}`;
  if (s.mode === "configured") {
    const list = line.product.wholesalePricing.schemes || [];
    const idx = list.findIndex(
      item =>
        item.active !== false &&
        item.buyQuantity === s.buyQuantity &&
        item.freeQuantity === s.freeQuantity &&
        (item.unit || "base") === (s.unit || "base") &&
        (!s.label || item.label.toLowerCase() === s.label.toLowerCase()),
    );
    return idx >= 0 ? `configured:${idx}` : "";
  }
  return "";
}

export function applyWholesaleSchemeOption(
  line: LocalWholesaleDraftLine,
  value: string,
  options?: { clearBatchAllocations?: boolean },
): Partial<LocalWholesaleDraftLine> {
  const batchPatch = options?.clearBatchAllocations ? { batchAllocations: undefined } : {};
  if (!value) {
    return { scheme: undefined, freePacks: 0, freeLooseUnits: 0, ...batchPatch };
  }
  if (value === "manual") {
    return {
      scheme: { mode: "manual" },
      freePacks: line.freePacks ?? 0,
      freeLooseUnits: line.freeLooseUnits ?? 0,
      ...batchPatch,
    };
  }
  if (value.startsWith("preset:")) {
    const [, rawBuy, rawFree] = value.split(":");
    const buyQuantity = Number(rawBuy);
    const freeQuantity = Number(rawFree);
    return {
      scheme: {
        mode: "preset",
        label: `${buyQuantity}+${freeQuantity}`,
        buyQuantity,
        freeQuantity,
        unit: line.scheme?.mode === "preset" ? (line.scheme.unit || "base") : "base",
      },
      freePacks: undefined,
      freeLooseUnits: undefined,
      ...batchPatch,
    };
  }
  if (value.startsWith("configured:")) {
    const idx = Number(value.slice("configured:".length));
    const match = (line.product.wholesalePricing.schemes || [])[idx];
    if (!match) return { scheme: undefined, freePacks: 0, freeLooseUnits: 0, ...batchPatch };
    return {
      scheme: {
        mode: "configured",
        label: match.label,
        buyQuantity: match.buyQuantity,
        freeQuantity: match.freeQuantity,
        unit: match.unit || "base",
      },
      freePacks: undefined,
      freeLooseUnits: undefined,
      ...batchPatch,
    };
  }
  return {};
}

export function buildWholesaleSchemeFields(line: LocalWholesaleDraftLine): {
  freePacks?: number;
  freeLooseUnits?: number;
  scheme?: WholesaleSchemeInput;
} {
  if (line.scheme?.mode === "configured" || line.scheme?.mode === "preset") {
    return { scheme: line.scheme };
  }
  if (line.scheme?.mode === "manual" || (line.freePacks ?? 0) > 0 || (line.freeLooseUnits ?? 0) > 0) {
    return {
      freePacks: line.freePacks ?? 0,
      freeLooseUnits: line.freeLooseUnits ?? 0,
      scheme: { mode: "manual", ...(line.scheme?.label ? { label: line.scheme.label } : {}) },
    };
  }
  return {};
}

export interface PersistentWholesaleQuoteItem {
  id: string;
  quoteNumber: string;
  customerId: string;
  customerName: string;
  status: "open" | "converted" | "expired" | "cancelled";
  revision: number;
  expiresAt: string;
  supplyNature: string;
  convertedInvoiceId?: string;
  lines: Array<{
    lineId: string;
    medicineId: string;
    medicineName: string;
    requestedQuantity: number;
    quotedQuantity: number;
    shortageQuantity: number;
    lineTotalPaise: number;
  }>;
  totals: { baseAmountPaise: number; payablePaise: number };
  reservationsCount?: number;
  backordersCount?: number;
  createdAt: string;
}

export interface StockReservationItem {
  id: string;
  sourceKind: "wholesale_quote" | "partner_order";
  sourceId: string;
  sourceNumber: string;
  medicineId: string;
  batchId: string;
  quantity: number;
  expiresAt: string;
  status: "active" | "fulfilled" | "released";
}

export interface WholesaleBackorderItem {
  id: string;
  sourceKind: "wholesale_quote" | "partner_order";
  sourceId: string;
  sourceNumber: string;
  partyName: string;
  medicineName: string;
  requestedQuantity: number;
  fulfilledQuantity: number;
  shortageQuantity: number;
  status: "open" | "partially_fulfilled" | "fulfilled" | "cancelled";
  createdAt: string;
}

export interface CourierShipmentItem {
  _id: string;
  invoiceId?: string;
  challanId?: string;
  provider: "shiprocket" | "delhivery" | "dunzo" | "manual";
  awbNumber: string;
  waveCode?: string;
  recipientName: string;
  recipientPincode: string;
  status: string;
  stockDeducted?: boolean;
  returnRestocked?: boolean;
  pickLines: Array<{ medicineId: string; medicineName: string; binLocation: string; quantity: number; picked: boolean }>;
  createdAt: string;
}

export async function savePersistentWholesaleQuote(
  input: WholesaleQuoteInput & { validHours?: number; reserveStock?: boolean; allowBackorder?: boolean; notes?: string },
) {
  const res = await api.post("/pharmacy/wholesale/quotes", input);
  return res.data?.data as PersistentWholesaleQuoteItem;
}

export async function listWholesaleQuotes(locationId: string, status?: string) {
  const query = new URLSearchParams({ locationId, ...(status ? { status } : {}) });
  const res = await api.get(`/pharmacy/wholesale/quotes?${query}`);
  return (res.data?.data?.items || []) as PersistentWholesaleQuoteItem[];
}

export async function cancelWholesaleQuote(id: string, locationId: string, reason?: string) {
  const res = await api.post(`/pharmacy/wholesale/quotes/${encodeURIComponent(id)}/cancel`, {
    locationId,
    ...(reason ? { reason } : {}),
  });
  return res.data?.data as PersistentWholesaleQuoteItem;
}

export async function convertWholesaleQuote(id: string, locationId: string, idempotencyKey: string) {
  const res = await api.post(
    `/pharmacy/wholesale/quotes/${encodeURIComponent(id)}/convert`,
    { locationId },
    { headers: { "Idempotency-Key": idempotencyKey } },
  );
  return res.data?.data as WholesaleIssueResult;
}

export async function listStockReservations(locationId: string) {
  const res = await api.get(`/pharmacy/wholesale/reservations?locationId=${encodeURIComponent(locationId)}`);
  return (res.data?.data?.items || []) as StockReservationItem[];
}

export async function releaseStockReservation(id: string, locationId: string) {
  const res = await api.post(`/pharmacy/wholesale/reservations/${encodeURIComponent(id)}/release`, { locationId });
  return res.data?.data as { id: string; status: string };
}

export async function listWholesaleBackorders(locationId: string, status?: string) {
  const query = new URLSearchParams({ locationId, ...(status ? { status } : {}) });
  const res = await api.get(`/pharmacy/wholesale/backorders?${query}`);
  return (res.data?.data?.items || []) as WholesaleBackorderItem[];
}

export async function updateBackorderStatus(
  id: string,
  payload: { locationId: string; status: "open" | "partially_fulfilled" | "fulfilled" | "cancelled"; fulfilledQuantity?: number },
) {
  const res = await api.post(`/pharmacy/wholesale/backorders/${encodeURIComponent(id)}/status`, payload);
  return res.data?.data as WholesaleBackorderItem;
}

export async function listCourierShipments(locationId: string) {
  const res = await api.get(`/pharmacy/courier/shipments?locationId=${encodeURIComponent(locationId)}`);
  return (res.data?.data?.items || []) as CourierShipmentItem[];
}

export async function createCourierShipment(payload: {
  locationId: string;
  invoiceId?: string;
  challanId?: string;
  provider: "shiprocket" | "delhivery" | "dunzo" | "manual";
  awbNumber: string;
  recipientName: string;
  recipientPincode: string;
}) {
  const res = await api.post("/pharmacy/courier/shipments", payload);
  return res.data?.data as CourierShipmentItem;
}

export async function verifyPackCourierShipment(id: string, locationId: string) {
  const res = await api.post(`/pharmacy/courier/shipments/${encodeURIComponent(id)}/pack-verify`, { locationId });
  return res.data?.data as CourierShipmentItem;
}

export async function handoverCourierShipment(id: string, payload: { locationId: string; riderHandoverRef: string; provider?: string; awbNumber?: string }) {
  const res = await api.post(`/pharmacy/courier/shipments/${encodeURIComponent(id)}/handover`, payload);
  return res.data?.data as CourierShipmentItem;
}

export async function resolveCourierFailure(
  id: string,
  payload: { locationId: string; status: "failed" | "cancelled" | "rto"; remarks?: string; returnRestocked?: boolean; paymentReconciled?: boolean },
) {
  const res = await api.post(`/pharmacy/courier/shipments/${encodeURIComponent(id)}/resolve-failure`, payload);
  return res.data?.data as CourierShipmentItem;
}
