import api from "./api";
import { dailyDate } from "./pharmacyDailyOverview";
export type RegisterKind = "schedule_h1" | "schedule_h" | "schedule_x" | "narcotic";
export interface RegisterFilters { locationId: string; scheduleType: RegisterKind; startDate: string; endDate: string; search: string }
export interface RegisterEntry {
  _id: string; organizationId: string; locationId: string; medicineName: string; scheduleType: RegisterKind; batchNumber: string; quantityDispensed: number; dispensedAt: string;
  patientName?: string; patientAddress?: string; doctorName?: string; doctorAddress?: string; doctorRegNumber?: string; prescriberName?: string; prescriberRegNo?: string;
  dispensedByName?: string; pharmacistRegNumber?: string; buyerLicenceNumber?: string; sellerLicenceNumber?: string; sellerLicenceForm?: string; ndpsLicenceNumber?: string; ndpsAuthorityMode?: string; form3ERef?: string; consignmentNoteRef?: string; retentionUntil?: string;
  requiresReview: boolean; missingEvidence: string[]; [key: string]: unknown;
}
export interface RegisterPage { entries: RegisterEntry[]; pagination: { total: number; page: number; limit: number; totalPages: number } }
const whole = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const fail = (): never => { throw Error("Register response could not be verified. Reload the selected branch and filters."); };
function endpointBase(kind: RegisterKind): string {
  if (kind === "schedule_x") return "/pharmacy/schedule-x-register";
  if (kind === "narcotic") return "/pharmacy/ndps-register";
  return "/pharmacy/schedule-h1-register";
}
function query(filters: RegisterFilters) {
  if (!filters.locationId || !["schedule_h1", "schedule_h", "schedule_x", "narcotic"].includes(filters.scheduleType) || filters.search.length > 200 || Boolean(filters.startDate) !== Boolean(filters.endDate) || filters.startDate && (!dailyDate(filters.startDate) || !dailyDate(filters.endDate) || filters.startDate > filters.endDate)) throw Error("Select both valid dates in order, or leave both empty.");
  const params = new URLSearchParams({ locationId: filters.locationId });
  if (filters.scheduleType === "schedule_h1" || filters.scheduleType === "schedule_h") params.set("scheduleType", filters.scheduleType);
  if (filters.startDate) { params.set("startDate", filters.startDate); params.set("endDate", filters.endDate); } if (filters.search.trim()) params.set("search", filters.search.trim()); return params;
}
function entries(raw: unknown, filters: RegisterFilters, maximum: number): RegisterEntry[] {
  if (!Array.isArray(raw) || raw.length > maximum) return fail();
  const seen = new Set<string>();
  const isControlled = filters.scheduleType === "schedule_x" || filters.scheduleType === "narcotic";
  const normalized: RegisterEntry[] = [];
  for (const row of raw as Record<string, unknown>[]) {
    const recordSchedule = (row?.scheduleType as string | undefined) || (filters.scheduleType === "narcotic" ? "narcotic" : undefined);
    if (!row || typeof row._id !== "string" || !/^[a-f\d]{24}$/i.test(row._id) || seen.has(row._id) || row.locationId !== filters.locationId ||
        (!isControlled && recordSchedule !== filters.scheduleType) ||
        (filters.scheduleType === "schedule_x" && recordSchedule !== "schedule_x") ||
        !Number.isFinite(Date.parse(String(row.dispensedAt))) || !whole(row.quantityDispensed) || row.quantityDispensed < 1 || typeof row.medicineName !== "string" || typeof row.batchNumber !== "string") {
      return fail();
    }
    if (isControlled) {
      const missing: string[] = [];
      if (!row.vaultCustodyVerified) missing.push("vaultCustodyVerified");
      if (!row.pharmacistRegNumber) missing.push("pharmacistRegNumber");
      if (!row.pharmacistName && !row.dispensedByName) missing.push("pharmacistName");
      if (row.channel === "wholesale") {
        if (!row.buyerLicenceNumber) missing.push("buyerLicenceNumber");
        if (!row.signedIndentRef) missing.push("signedIndentRef");
        if (filters.scheduleType === "narcotic" && !row.consignmentNoteRef) missing.push("consignmentNoteRef");
      } else {
        if (!row.patientName) missing.push("patientName");
        if (!row.prescriberName && !row.doctorName) missing.push("prescriberName");
        if (!row.prescriberRegNo && !row.doctorRegNumber) missing.push("prescriberRegNo");
      }
      normalized.push({
        ...row,
        scheduleType: filters.scheduleType,
        requiresReview: typeof row.requiresReview === "boolean" ? row.requiresReview : missing.length > 0,
        missingEvidence: Array.isArray(row.missingEvidence) ? (row.missingEvidence as string[]) : missing,
      } as RegisterEntry);
    } else {
      if (typeof row.patientName !== "string" || typeof row.requiresReview !== "boolean" || !Array.isArray(row.missingEvidence) || row.missingEvidence.some(field => typeof field !== "string") || row.requiresReview !== Boolean(row.missingEvidence.length)) {
        return fail();
      }
      normalized.push(row as unknown as RegisterEntry);
    }
    seen.add(row._id);
  }
  return normalized;
}
export async function readRegister(filters: RegisterFilters, page: number, signal?: AbortSignal): Promise<RegisterPage> {
  const params = query(filters); params.set("page", String(page)); params.set("limit", "25");
  const response = await api.get(`${endpointBase(filters.scheduleType)}?${params}`, { signal }), body = response.data, pagination = body?.pagination;
  if (!pagination || ![pagination.total, pagination.page, pagination.limit, pagination.totalPages].every(whole) || pagination.page !== page || pagination.limit !== 25 || pagination.totalPages !== Math.ceil(pagination.total / 25)) return fail();
  const rows = entries(body.data, filters, 25); if (rows.length !== Math.min(25, Math.max(0, pagination.total - (page - 1) * 25))) return fail();
  return { entries: rows, pagination };
}
export async function exportRegister(filters: RegisterFilters, signal?: AbortSignal) {
  const response = await api.get(`${endpointBase(filters.scheduleType)}/export?${query(filters)}`, { signal }), data = response.data?.data;
  if (!data || data.locationId !== filters.locationId || data.scheduleType !== filters.scheduleType || !Number.isFinite(Date.parse(data.generatedAt)) || data.filters?.startDate !== (filters.startDate || null) || data.filters?.endDate !== (filters.endDate || null) || data.filters?.search !== filters.search.trim()) return fail();
  const records = entries(data.records, filters, 10000); if (data.totalRecords !== records.length) return fail(); return { generatedAt: data.generatedAt as string, records };
}
const columns = ["_id", "recordVersion", "dispensedAt", "scheduleType", "medicineName", "genericName", "manufacturer", "batchNumber", "expiryDate", "quantityDispensed", "patientName", "patientAddress", "patientPhone", "doctorName", "doctorAddress", "doctorRegNumber", "doctorCouncil", "doctorReviewReference", "doctorReviewRevision", "prescriberName", "prescriberRegNo", "prescriberCouncil", "dispensedByName", "pharmacistRegNumber", "pharmacistCouncil", "pharmacistReviewReference", "pharmacistReviewRevision", "sellerLicenceForm", "sellerLicenceNumber", "ndpsAuthorityMode", "ndpsLicenceForm", "ndpsLicenceNumber", "form3ERef", "consignmentNoteRef", "signedIndentRef", "buyerLicenceNumber", "retentionUntil", "classificationReviewReference", "signatureMode", "organizationId", "locationId", "medicineId", "batchId", "batchKey", "invoiceId", "dispenseId", "externalPrescriptionId", "externalPrescriptionRevision", "patientId", "doctorId", "prescriptionId", "encounterId", "clinicalNoteId", "dispensedBy", "requiresReview", "missingEvidence"];
function csvCell(value: unknown) { let text = Array.isArray(value) ? value.join("; ") : String(value ?? ""); if (/^[\s\u0000-\u001f]*[=+@-]/.test(text) || /^[\t\r\n]/.test(text)) text = `'${text}`; return `"${text.replaceAll('"', '""')}"`; }
export function registerCsv(records: RegisterEntry[]) { return "\uFEFF" + [columns.map(csvCell).join(","), ...records.map(row => columns.map(key => csvCell(row[key])).join(","))].join("\r\n"); }
