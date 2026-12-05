import api from "@/lib/api";
import { organizationPath } from "@/services/organization.service";

export interface PharmacyComplianceConfig {
  eInvoiceMode?: "blocked" | "manual_portal" | "gsp_api";
  turnoverTier?: "under_5cr" | "5cr_to_10cr" | "10cr_and_above";
  enforceIrnBeforeDispatch?: boolean;
  eWayBillEnabled?: boolean;
  eWayBillMode?: "none" | "irp_integrated" | "gsp_api" | "manual_portal";
  eWayInterstateThresholdPaise?: number;
  eWayIntrastateThresholdPaise?: number;
  enforceEwbBeforeDispatch?: boolean;
  requireDispatchComplianceOnIssue?: boolean;
}

export type PharmacyDispensaryMode = "licensed_pharmacy" | "schedule_k_practitioner";

export type DrugLicenceFormCode =
  | "20"
  | "21"
  | "20B"
  | "21B"
  | "20A"
  | "21A"
  | "20F"
  | "20G"
  | "ndps_chemist"
  | "ndps_dealer"
  | "ndps_rmi"
  | "other";

export interface SellerDrugLicenceRecord {
  formType: DrugLicenceFormCode;
  number: string;
  validUntil?: string;
  retentionPaidAt?: string;
  retentionReceiptRef?: string;
  nextRetentionDue?: string;
  continuationKind?: "retention_pending" | "renewal_pending";
  continuationRef?: string;
  continuationSubmittedOn?: string;
  stateCode?: string;
  locationId?: string;
  premisesAddress?: string;
  status?: "active" | "suspended" | "cancelled";
}

export interface PharmacyIssuerFields {
  registration: string; legalName: string; address: string; city?: string; pincode?: string; stateCode: string; gstin: string;
  dispensaryMode?: PharmacyDispensaryMode; medicalPractitionerRegNo?: string;
  drugLicenceNumbers: string[]; wholesaleDrugLicenceNumbers?: string[]; drugLicences?: SellerDrugLicenceRecord[]; wholesaleAuthorisedSignatory?: string; authorisedSignatory: string; reviewReference: string;
  pricesIncludeTax: boolean; electronicReportingRequired: boolean; minimumHsnDigits: number;
  effectiveFrom?: string; itc01ClaimReference?: string; openingStockValuePaise?: number;
  registrationHistory?: Array<{ previousRegistration: string; newRegistration: string; effectiveFrom: string; itc01ClaimReference?: string; openingStockValuePaise?: number }>;
  complianceConfig?: PharmacyComplianceConfig;
}
export interface PharmacyIssuerProfile extends PharmacyIssuerFields {
  organizationId: string;
  locationId: string;
  revision: number;
  issueSupported: boolean;
  retailSupported?: boolean;
  retailIssueSupported?: boolean;
  clinicalSupported?: boolean;
  wholesaleSupported?: boolean;
  wholesaleIssueSupported?: boolean;
}
export function parsePharmacyIssuer(value: unknown, locationId: string, organizationId: string): PharmacyIssuerProfile | null {
  if (value === null) return null;
  const row = value as PharmacyIssuerProfile;
  const isScheduleK = row?.dispensaryMode === "schedule_k_practitioner";
  if (!row || row.locationId !== locationId || row.organizationId !== organizationId || !Number.isSafeInteger(row.revision) || row.revision < 1 ||
      !["regular", "composition", "unregistered"].includes(row.registration) ||
      (row.dispensaryMode !== undefined && !["licensed_pharmacy", "schedule_k_practitioner"].includes(row.dispensaryMode)) ||
      ![row.legalName, row.address, row.stateCode, row.authorisedSignatory, row.reviewReference].every(item => typeof item === "string" && item.length > 0 && item.length <= 500) ||
      row.gstin !== undefined && typeof row.gstin !== "string" || !Array.isArray(row.drugLicenceNumbers) ||
      (!isScheduleK && (row.drugLicenceNumbers.length < 1 || row.drugLicenceNumbers.length > 10 || row.drugLicenceNumbers.some(item => typeof item !== "string" || item.length < 3 || item.length > 500))) ||
      (isScheduleK && (!row.medicalPractitionerRegNo || typeof row.medicalPractitionerRegNo !== "string" || row.medicalPractitionerRegNo.trim().length < 3)) ||
      typeof row.pricesIncludeTax !== "boolean" || typeof row.electronicReportingRequired !== "boolean" || ![4, 6, 8].includes(row.minimumHsnDigits) ||
      typeof row.issueSupported !== "boolean" ||
      (row.retailSupported !== undefined && typeof row.retailSupported !== "boolean") ||
      (row.clinicalSupported !== undefined && typeof row.clinicalSupported !== "boolean") ||
      (row.retailSupported !== undefined && row.clinicalSupported !== undefined
        ? row.issueSupported !== (row.pricesIncludeTax && !row.electronicReportingRequired && Boolean(row.retailSupported || row.clinicalSupported))
        : row.issueSupported !== (row.pricesIncludeTax && !row.electronicReportingRequired))) {
    throw new Error("Issuer response does not match this organization and branch");
  }
  return row;
}
const path = (locationId: string, organizationId: string) => organizationPath(`/pharmacy/locations/${encodeURIComponent(locationId)}/tax-profile`, organizationId);
export async function readPharmacyIssuer(locationId: string, organizationId: string, signal: AbortSignal) {
  return parsePharmacyIssuer((await api.get(path(locationId, organizationId), { signal })).data?.data, locationId, organizationId);
}
export async function savePharmacyIssuer(locationId: string, organizationId: string, expectedRevision: number, fields: PharmacyIssuerFields) {
  const payload = { expectedRevision, registration: fields.registration, legalName: fields.legalName.trim(), address: fields.address.trim(),
    ...(fields.city?.trim() ? { city: fields.city.trim() } : {}),
    ...(fields.pincode?.trim() ? { pincode: fields.pincode.trim() } : {}),
    stateCode: fields.stateCode.trim(),
    gstin: fields.registration === "unregistered" ? "" : fields.gstin.trim(),
    ...(fields.dispensaryMode ? { dispensaryMode: fields.dispensaryMode } : {}),
    ...(fields.medicalPractitionerRegNo?.trim() ? { medicalPractitionerRegNo: fields.medicalPractitionerRegNo.trim() } : {}),
    drugLicenceNumbers: fields.drugLicenceNumbers,
    ...(fields.drugLicences !== undefined ? { drugLicences: fields.drugLicences } : {}),
    ...(fields.wholesaleDrugLicenceNumbers !== undefined ? { wholesaleDrugLicenceNumbers: fields.wholesaleDrugLicenceNumbers } : {}),
    ...(fields.wholesaleAuthorisedSignatory?.trim() ? { wholesaleAuthorisedSignatory: fields.wholesaleAuthorisedSignatory.trim() } : {}),
    authorisedSignatory: fields.authorisedSignatory.trim(), reviewReference: fields.reviewReference.trim(), pricesIncludeTax: fields.pricesIncludeTax,
    electronicReportingRequired: fields.electronicReportingRequired, minimumHsnDigits: fields.minimumHsnDigits,
    ...(fields.effectiveFrom ? { effectiveFrom: fields.effectiveFrom } : {}),
    ...(fields.itc01ClaimReference?.trim() ? { itc01ClaimReference: fields.itc01ClaimReference.trim() } : {}),
    ...(typeof fields.openingStockValuePaise === "number" ? { openingStockValuePaise: fields.openingStockValuePaise } : {}),
    ...(fields.complianceConfig ? { complianceConfig: fields.complianceConfig } : {}),
  };
  return parsePharmacyIssuer((await api.put(path(locationId, organizationId), payload)).data?.data, locationId, organizationId);
}
