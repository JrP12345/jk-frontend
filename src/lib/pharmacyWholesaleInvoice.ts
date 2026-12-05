import api from "./api";
import { validCapturedPharmacyNumber, type PharmacyNumberSnapshot } from "./pharmacyInvoiceNumberFormat";
import type { WholesaleDispatchDetails, WholesaleEinvoiceState, WholesaleEwayBillState } from "./pharmacyWholesaleCompliance";

export interface WholesaleB2BTaxDocument {
  version: 4;
  kind: "tax_invoice" | "bill_of_supply" | "invoice_cum_bill_of_supply" | "ordinary_bill";
  pricingPolicy: string;
  supplyMode: "wholesale_b2b";
  signatureMode: "manual_on_print";
  supplyType?: "intra_state" | "intra_ut" | "inter_state";
  supplyNature?: "ordinary_delivery" | "third_party_bill_to_ship_to" | "counter_pickup";
  placeOfSupplyRule?: "igst_sec_10_1_a" | "igst_sec_10_1_b" | "igst_sec_10_1_c";
  supplyBasis?: "billing_state" | "shipping_state" | "seller_location";
  thirdPartyShipTo?: {
    legalName?: string;
    gstin?: string;
    address?: string;
    city?: string;
    pincode?: string;
    stateCode?: string;
    licenceNumber?: string;
    licenceFormType?: string;
    directionReference?: string;
  };
  ewayBillAdvisory?: boolean;
  issuer: {
    legalName: string;
    address: string;
    city?: string;
    pincode?: string;
    stateCode: string;
    gstin: string;
    registration: string;
    drugLicenceNumbers?: string[];
    wholesaleDrugLicenceNumbers: string[];
    authorisedSignatory: string;
  };
  recipient: {
    name: string;
    address?: string;
    city?: string;
    pincode?: string;
    stateCode: string;
    deliveryAddress?: string;
    shippingCity?: string;
    shippingPincode?: string;
    shippingStateCode?: string;
    gstin?: string;
    gstRegistration?: string;
    customerType?: string;
    licenceNumber?: string;
    licenceFormType?: string;
    licenceValidUntil?: string;
  };
  placeOfSupply: string;
  reverseCharge: boolean;
  notice?: string;
  issuedAt: string;
}

export interface IssuedWholesaleInvoice {
  id?: string;
  kind?: "clinical" | "pharmacy";
  locationId?: string;
  createdBy?: string;
  invoiceType?: "B2B" | "B2C" | "SEZ" | "EXPORT";
  deliveryChallanId?: string;
  deliveryChallanNumber?: string;
  eInvoice?: WholesaleEinvoiceState;
  eWayBill?: WholesaleEwayBillState;
  dispatch?: WholesaleDispatchDetails;
  customerSnapshot?: { anonymous: boolean; partyId?: string; name?: string };
  customerGstin?: string;
  supplierGstin?: string;
  placeOfSupply?: string;
  isInterstate?: boolean;
  creditDueAt?: string;
  calculation?: {
    policy: string;
    priceMode: string;
    taxMode: "sgst" | "utgst" | "igst" | string;
    currency: string;
    totals: {
      amountBeforeDiscountPaise: number;
      lineDiscountPaise: number;
      invoiceDiscountPaise: number;
      baseAmountPaise: number;
      cgstPaise: number;
      sgstPaise: number;
      utgstPaise: number;
      igstPaise: number;
      grossAmountPaise: number;
      roundOffPaise: number;
      payablePaise: number;
    };
  };
  invoiceNumber: string;
  issuedAt: string;
  financialYear: string;
  documentVersion: number;
  numberingVersion?: number;
  numberingSnapshot?: PharmacyNumberSnapshot;
  invoiceSeries?: string;
  currency?: string;
  status: string;
  subtotal: number;
  tax: number;
  discount?: number;
  totalAmount: number;
  cgstTotal: number;
  sgstTotal: number;
  utgstTotal?: number;
  igstTotal?: number;
  amountPaid?: number;
  balanceDue?: number;
  taxDocument: WholesaleB2BTaxDocument;
  items: Array<{
    description: string;
    manufacturer?: string;
    priceBasis?: string;
    wholesalePriceBasis?: string;
    tradeDiscountBps?: number;
    flatDiscountPaise?: number;
    lineDiscountPaise?: number;
    amount: number;
    packs?: number;
    looseUnits?: number;
    billedQuantity?: number;
    freePacks?: number;
    freeLooseUnits?: number;
    freeQuantity?: number;
    quantity: number;
    billedRateNumeratorPaise?: number;
    billedRateDenominatorUnits?: number;
    scheme?: {
      mode?: string;
      label?: string;
      buyQuantity?: number;
      freeQuantity?: number;
      unit?: "base" | "pack";
    };
    hsnSacCode: string;
    unitCode: string;
    gstRate: number;
    baseAmountPaise: number;
    cgstPaise: number;
    sgstPaise: number;
    utgstPaise?: number;
    igstPaise?: number;
    grossAmountPaise: number;
    unitSnapshot?: { baseUnit: string; packUnit: string; unitsPerPack: number };
    batches?: Array<{
      batchId?: string;
      batchNumber: string;
      quantity: number;
      billedQuantity?: number;
      freeQuantity?: number;
      expiryValue: string;
      expiryPrecision: string;
      mrpPaise: number;
      sellingPricePaise: number;
    }>;
  }>;
}

export function isWholesaleB2BInvoice(value: unknown): value is IssuedWholesaleInvoice {
  const row = value as IssuedWholesaleInvoice | null;
  return Boolean(row && row.kind === "pharmacy" && row.documentVersion === 4);
}

export function canPrintWholesaleInvoice(value: unknown): value is IssuedWholesaleInvoice {
  const invoice = value as IssuedWholesaleInvoice | null;
  const doc = invoice?.taxDocument;
  if (
    !invoice ||
    invoice.kind !== "pharmacy" ||
    invoice.documentVersion !== 4 ||
    invoice.invoiceType !== "B2B" ||
    invoice.currency !== "INR" ||
    !invoice.createdBy ||
    !invoice.customerSnapshot ||
    invoice.customerSnapshot.anonymous !== false ||
    !invoice.customerSnapshot.partyId ||
    !doc ||
    doc.version !== 4 ||
    doc.supplyMode !== "wholesale_b2b" ||
    !["tax_invoice", "bill_of_supply", "invoice_cum_bill_of_supply", "ordinary_bill"].includes(doc.kind) ||
    !["regular", "composition", "unregistered"].includes(doc.issuer?.registration) ||
    !doc.issuer?.legalName ||
    !doc.issuer?.address ||
    (doc.issuer?.registration === "unregistered" ? Boolean(doc.issuer?.gstin) : !doc.issuer?.gstin) ||
    !doc.issuer?.authorisedSignatory ||
    !doc.issuer?.wholesaleDrugLicenceNumbers?.length ||
    !doc.recipient?.name ||
    !doc.recipient?.stateCode ||
    !doc.placeOfSupply ||
    !validCapturedPharmacyNumber(invoice) ||
    !Number.isFinite(new Date(invoice.issuedAt).getTime()) ||
    !invoice.items?.length
  ) {
    return false;
  }

  const calc = invoice.calculation;
  if (
    !calc ||
    calc.policy !== "pharmacy-paise-v2" ||
    calc.currency !== "INR" ||
    calc.priceMode !== "exclusive" ||
    !["sgst", "utgst", "igst", "none"].includes(calc.taxMode)
  ) {
    return false;
  }

  for (const item of invoice.items) {
    const utgst = item.utgstPaise ?? 0;
    const igst = item.igstPaise ?? 0;
    if (
      ![item.baseAmountPaise, item.cgstPaise, item.sgstPaise, utgst, igst, item.grossAmountPaise].every(
        v => Number.isSafeInteger(v) && v >= 0,
      ) ||
      item.baseAmountPaise + item.cgstPaise + item.sgstPaise + utgst + igst !== item.grossAmountPaise ||
      !item.description ||
      !/^\d{4}(\d{2})?(\d{2})?$/.test(item.hsnSacCode) ||
      !/^[A-Z]{3}$/.test(item.unitCode) ||
      !Number.isSafeInteger(item.quantity) ||
      item.quantity <= 0 ||
      !item.batches?.length ||
      item.batches.reduce((s, lot) => s + lot.quantity, 0) !== item.quantity ||
      ((item.billedQuantity !== undefined || item.freeQuantity !== undefined) &&
        (!Number.isSafeInteger(item.billedQuantity) ||
          (item.billedQuantity as number) < 1 ||
          !Number.isSafeInteger(item.freeQuantity ?? 0) ||
          (item.freeQuantity ?? 0) < 0 ||
          (item.billedQuantity as number) + (item.freeQuantity ?? 0) !== item.quantity)) ||
      item.batches.some(
        lot =>
          (lot.billedQuantity !== undefined || lot.freeQuantity !== undefined) &&
          (!Number.isSafeInteger(lot.billedQuantity ?? 0) ||
            (lot.billedQuantity ?? 0) < 0 ||
            !Number.isSafeInteger(lot.freeQuantity ?? 0) ||
            (lot.freeQuantity ?? 0) < 0 ||
            (lot.billedQuantity ?? 0) + (lot.freeQuantity ?? 0) !== lot.quantity),
      )
    ) {
      return false;
    }
  }

  const baseSum = invoice.items.reduce((s, item) => s + item.baseAmountPaise, 0);
  const grossSum = invoice.items.reduce((s, item) => s + item.grossAmountPaise, 0);
  const totals = calc.totals;
  if (
    !totals ||
    !Number.isSafeInteger(totals.roundOffPaise) ||
    Math.abs(totals.roundOffPaise) > 99 ||
    totals.grossAmountPaise !== grossSum ||
    totals.payablePaise !== totals.grossAmountPaise + totals.roundOffPaise ||
    baseSum / 100 !== invoice.subtotal ||
    totals.payablePaise / 100 !== invoice.totalAmount
  ) {
    return false;
  }

  return true;
}

export async function fetchWholesaleInvoicePdfBlob(invoiceId: string, locationId: string): Promise<{ blob: Blob; fileName: string }> {
  const response = await api.get(
    `/pharmacy/wholesale/invoices/${encodeURIComponent(invoiceId)}/pdf?locationId=${encodeURIComponent(locationId)}`,
    { responseType: "blob" },
  );
  const blob = response.data instanceof Blob ? response.data : new Blob([response.data], { type: "application/pdf" });
  const disposition = String((response.headers as Record<string, unknown> | undefined)?.["content-disposition"] || "");
  const matched = disposition.match(/filename="([^"]+)"/);
  const fileName = matched?.[1] || "wholesale-b2b-invoice.pdf";
  return { blob, fileName };
}

export function triggerBlobDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
