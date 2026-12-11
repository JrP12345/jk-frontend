import api from "./api";
import { readMedicinePage } from "@/components/pharmacy/pharmacyWorkspace";

export const saleClassifications = ["general", "otc", "schedule_g", "schedule_h", "schedule_h1", "schedule_x", "narcotic"] as const;
export type SaleClassification = typeof saleClassifications[number];
export type TaxTreatment = "taxable" | "exempt" | "nil_rated" | "zero_rated" | "non_gst";
interface Evidence { reviewReference: string; confirmedBy: string; confirmedAt: string }
export interface SaleReview extends Evidence { scheduleType: SaleClassification; requiresScheduleC?: boolean }
export interface TaxRateHistoryItem extends Evidence { hsnCode: string; unitCode: string; gstRate: number; treatment: TaxTreatment; effectiveFrom: string }
export interface TaxReview extends Evidence {
  hsnCode: string; unitCode: string; gstRate: number; treatment: TaxTreatment; effectiveFrom?: string;
  taxRateHistory?: TaxRateHistoryItem[];
}
export type SpecialtyMode = "standard" | "compounding" | "ltc_blister" | "veterinary" | "ayush" | "radiopharmacy";
export interface SpecialtyProfileData {
  mode: SpecialtyMode;
  beyondUseHours?: number;
  blisterCycleDays?: number;
  withdrawalPeriodDays?: number;
  species?: string;
  ayushSystem?: string;
  isotopeHalfLifeHours?: number;
  initialActivityMbq?: number;
  professionalValidation?: { validated?: boolean; validatedByRef?: string };
}
export type ReferenceStatus = "current" | "reference_updated" | "reference_withdrawn" | "reference_discontinued" | "reference_unavailable";
export interface ProductReview {
  id: string; locationId: string; name: string; genericName?: string; composition?: string; manufacturer?: string; marketer?: string;
  scheduleType: SaleClassification | ""; requiresScheduleC?: boolean;
  hsnCode: string; gstRate: number | undefined; hasUnits: boolean;
  dispensingRevision: number; taxRevision: number; saleReview: SaleReview | null; taxReview: TaxReview | null;
  specialtyProfile?: SpecialtyProfileData;
  referenceStatus?: ReferenceStatus; latestGlobalRevision?: number; globalProductRevision?: number;
}
export interface SaleReviewInput { scheduleType: SaleClassification; requiresScheduleC?: boolean; reviewReference: string }
export interface TaxReviewInput { hsnCode: string; unitCode: string; gstRate: number; treatment: TaxTreatment; effectiveFrom?: string; reviewReference: string }
export function optionalProductReviewNote(product: ProductReview, nextSchedule = product.scheduleType, requiresScheduleC = Boolean(product.requiresScheduleC)) {
  return ["general", "otc"].includes(product.scheduleType) && ["general", "otc"].includes(nextSchedule) && !product.requiresScheduleC && !requiresScheduleC && (!product.specialtyProfile?.mode || product.specialtyProfile.mode === "standard");
}
const text = (value: unknown): value is string => typeof value === "string" && value.trim().length >= 1 && value.length <= 500;
const revision = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0 && (value as number) < Number.MAX_SAFE_INTEGER;
const evidence = (value: Partial<Evidence> | null | undefined): value is Evidence => Boolean(value && text(value.reviewReference) && typeof value.confirmedBy === "string" && value.confirmedBy && typeof value.confirmedAt === "string" && Number.isFinite(Date.parse(value.confirmedAt)));
const taxFields = (value: Partial<TaxReviewInput>): value is TaxReviewInput => typeof value.hsnCode === "string" && /^\d{4}(\d{2})?(\d{2})?$/.test(value.hsnCode) &&
  typeof value.unitCode === "string" && /^[A-Z]{3}$/.test(value.unitCode) && typeof value.gstRate === "number" && Number.isFinite(value.gstRate) && value.gstRate >= 0 && value.gstRate <= 100 &&
  ["taxable", "exempt", "nil_rated", "zero_rated", "non_gst"].includes(value.treatment || "") && (value.treatment === "taxable" ? value.gstRate > 0 : value.gstRate === 0) && (!value.effectiveFrom || /^\d{4}-\d{2}-\d{2}$/.test(value.effectiveFrom)) && text(value.reviewReference);

export function parseProductReview(value: unknown, medicineId: string, locationId: string): ProductReview {
  const row = value as Record<string, unknown> | null;
  const dispensingRevision = row?.dispensingRevision === undefined ? 0 : row.dispensingRevision;
  const taxRevision = row?.taxRevision === undefined ? 0 : row.taxRevision;
  if (!row || row.id !== medicineId || row.locationId !== locationId || typeof row.name !== "string" || !row.name.trim() ||
      !revision(dispensingRevision) || !revision(taxRevision) ||
      row.scheduleType !== undefined && !saleClassifications.includes(row.scheduleType as SaleClassification)) throw new Error("Product review details could not be confirmed. Reload the product.");
  const sale = row.dispensingReview as SaleReview | undefined, tax = row.taxClassification as TaxReview | undefined;
  const units = row.unitDefinition as { version?: number; baseUnit?: string; packUnit?: string; unitsPerPack?: number } | undefined;
  return { id: medicineId, locationId, name: row.name,
    ...(typeof row.genericName === "string" && row.genericName.trim() ? { genericName: row.genericName.trim() } : {}),
    ...(typeof row.composition === "string" && row.composition.trim() ? { composition: row.composition.trim() } : {}),
    ...(typeof row.manufacturer === "string" && row.manufacturer.trim() ? { manufacturer: row.manufacturer.trim() } : {}),
    ...(typeof row.marketer === "string" && row.marketer.trim() ? { marketer: row.marketer.trim() } : {}),
    scheduleType: row.scheduleType as SaleClassification || "",
    ...(typeof row.requiresScheduleC === "boolean" ? { requiresScheduleC: row.requiresScheduleC } : {}),
    hsnCode: typeof row.hsnCode === "string" ? row.hsnCode : "", gstRate: typeof row.gstRate === "number" && Number.isFinite(row.gstRate) ? row.gstRate : undefined,
    hasUnits: Boolean(units && Number.isSafeInteger(units.version) && units.version! >= 1 && units.baseUnit && units.packUnit && Number.isSafeInteger(units.unitsPerPack) && units.unitsPerPack! > 0),
    dispensingRevision, taxRevision,
    saleReview: evidence(sale) && saleClassifications.includes(sale.scheduleType) ? sale : null,
    taxReview: evidence(tax) && taxFields(tax) ? tax : null,
    ...(typeof row.referenceStatus === "string" ? { referenceStatus: row.referenceStatus as ReferenceStatus } : {}),
    ...(typeof row.latestGlobalRevision === "number" ? { latestGlobalRevision: row.latestGlobalRevision } : {}),
    ...(typeof row.globalProductRevision === "number" ? { globalProductRevision: row.globalProductRevision } : {}),
    ...(row.specialtyProfile && typeof row.specialtyProfile === "object" ? { specialtyProfile: row.specialtyProfile as SpecialtyProfileData } : {}) };
}
export async function readProductReview(medicineId: string, locationId: string, signal?: AbortSignal): Promise<ProductReview> {
  const page = await readMedicinePage(locationId, signal || new AbortController().signal, { medicineIds: [medicineId] });
  if (page.items.length !== 1) throw new Error("This product is unavailable at the selected branch. Reload the product list.");
  return parseProductReview(page.items[0], medicineId, locationId);
}
export async function saveSaleReview(product: ProductReview, input: SaleReviewInput) {
  const payload = {
    expectedRevision: product.dispensingRevision,
    scheduleType: input.scheduleType,
    ...(input.requiresScheduleC !== undefined ? { requiresScheduleC: input.requiresScheduleC } : {}),
    reviewReference: input.reviewReference.trim() || (optionalProductReviewNote(product, input.scheduleType, input.requiresScheduleC) ? "Product classification reviewed" : ""),
  };
  if (!revision(payload.expectedRevision) || !saleClassifications.includes(payload.scheduleType) || !text(payload.reviewReference) || !optionalProductReviewNote(product, input.scheduleType, input.requiresScheduleC) && payload.reviewReference.length < 3) throw new Error("Choose the sale classification and supply the required source reference for restricted products.");
  const response = await api.put(`/pharmacy/medicines/${encodeURIComponent(product.id)}/dispensing-classification`, payload);
  const saved = response.data?.data;
  if (saved?.id !== product.id || saved.dispensingRevision !== product.dispensingRevision + 1 || saved.scheduleType !== payload.scheduleType || !evidence(saved.dispensingReview) ||
      saved.dispensingReview.scheduleType !== payload.scheduleType || saved.dispensingReview.reviewReference !== payload.reviewReference) throw new Error("Sale review save could not be confirmed.");
}
export async function saveTaxReview(product: ProductReview, input: TaxReviewInput): Promise<{ gstRateAdvisory?: string }> {
  const payload = { expectedRevision: product.taxRevision, hsnCode: input.hsnCode.trim(), unitCode: input.unitCode.trim().toUpperCase(), gstRate: input.gstRate, treatment: input.treatment, ...(input.effectiveFrom?.trim() ? { effectiveFrom: input.effectiveFrom.trim() } : {}), reviewReference: input.reviewReference.trim() || (optionalProductReviewNote(product) ? "Product tax classification reviewed" : "") };
  if (!revision(payload.expectedRevision) || !taxFields(payload) || !optionalProductReviewNote(product) && payload.reviewReference.length < 3) throw new Error("Check the HSN, three-letter unit code, tax treatment, rate, effective date (YYYY-MM-DD) and required source reference. Taxable products need a positive rate; exempt, nil-rated, zero-rated or non-GST products need zero.");
  const response = await api.put(`/pharmacy/medicines/${encodeURIComponent(product.id)}/tax-classification`, payload);
  const saved = response.data?.data;
  const todayKey = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const isFutureEffective = Boolean(payload.effectiveFrom && payload.effectiveFrom > todayKey);
  const matchedHistory = isFutureEffective && Array.isArray(saved?.taxClassification?.taxRateHistory)
    ? saved.taxClassification.taxRateHistory.some((h: Partial<TaxRateHistoryItem>) =>
        h.hsnCode === payload.hsnCode && h.unitCode === payload.unitCode && h.gstRate === payload.gstRate &&
        h.treatment === payload.treatment && h.effectiveFrom === payload.effectiveFrom && h.reviewReference === payload.reviewReference)
    : false;
  if (saved?.id !== product.id || saved.taxRevision !== product.taxRevision + 1 || !evidence(saved.taxClassification) || !taxFields(saved.taxClassification) ||
      (!isFutureEffective && (saved.hsnCode !== payload.hsnCode || saved.gstRate !== payload.gstRate || (["hsnCode", "unitCode", "gstRate", "treatment", "reviewReference"] as const).some(key => saved.taxClassification[key] !== payload[key]))) ||
      (isFutureEffective && !matchedHistory)) {
    throw new Error("Tax review save could not be confirmed.");
  }
  return { gstRateAdvisory: typeof saved?.gstRateAdvisory === "string" ? saved.gstRateAdvisory : undefined };
}
