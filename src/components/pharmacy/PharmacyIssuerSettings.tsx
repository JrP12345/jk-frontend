"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, Button, Checkbox, DatePicker, Input, Select, Textarea } from "@/components/ui";
import { authScopeKey } from "@/lib/authScope";
import { hasPharmacySettingsAccess } from "@/lib/pharmacyCapabilities";
import { userFacingError } from "@/lib/userFacingError";
import { readPharmacyIssuer, savePharmacyIssuer, type DrugLicenceFormCode, type PharmacyDispensaryMode, type PharmacyIssuerFields, type SellerDrugLicenceRecord } from "@/lib/pharmacyIssuer";
import { useAuthStore } from "@/store/authStore";
import { PharmacyComplianceGatewaySettings } from "./PharmacyComplianceGatewaySettings";
import { PharmacyGatewaySettings } from "./PharmacyGatewaySettings";

const empty = (): PharmacyIssuerFields => ({
  registration: "",
  dispensaryMode: "licensed_pharmacy",
  medicalPractitionerRegNo: "",
  legalName: "",
  address: "",
  city: "",
  pincode: "",
  stateCode: "",
  gstin: "",
  drugLicenceNumbers: [],
  authorisedSignatory: "",
  reviewReference: "",
  pricesIncludeTax: false,
  electronicReportingRequired: false,
  minimumHsnDigits: 4,
  complianceConfig: {
    eInvoiceMode: "blocked",
    turnoverTier: "under_5cr",
    enforceIrnBeforeDispatch: true,
    eWayBillEnabled: false,
    eWayBillMode: "none",
    eWayInterstateThresholdPaise: 5000000,
    eWayIntrastateThresholdPaise: 5000000,
    enforceEwbBeforeDispatch: true,
    requireDispatchComplianceOnIssue: false,
  },
});
const wholesaleForms = new Set<DrugLicenceFormCode>(["20B", "21B", "20G", "ndps_dealer"]);
const licenceLines = (text: string) => text.split(/\r?\n/).map(value => value.trim()).filter(Boolean);
const recordedNumbers = (rows: SellerDrugLicenceRecord[]) => rows.map(row => row.number.trim()).filter(number => number.length >= 3);
const additionalNumbers = (numbers: string[], rows: SellerDrugLicenceRecord[]) => {
  const represented = new Set(recordedNumbers(rows));
  return numbers.filter(number => !represented.has(number.trim())).join("\n");
};
interface Props { locationId: string; organizationId: string; disabled?: boolean; onBusyChange: (busy: boolean) => void; onReviewed?: () => void;
  defaults?: { legalName: string; address: string; city: string } }
export function PharmacyIssuerSettings(props: Props) {
  const user = useAuthStore(state => state.user);
  const [loadVersion, setLoadVersion] = useState(0);
  return (
    <>
      <IssuerForm key={`${authScopeKey(user)}:${props.organizationId}:${props.locationId}:${loadVersion}`} {...props} onReload={() => setLoadVersion(value => value + 1)} />
    </>
  );
}
function IssuerForm({ locationId, organizationId, disabled, onBusyChange, onReload, onReviewed, defaults }: Props & { onReload: () => void }) {
  const user = useAuthStore(state => state.user), scope = authScopeKey(user);
  const [fields, setFields] = useState(empty), [printedLicences, setPrintedLicences] = useState("");
  const [structuredLicences, setStructuredLicences] = useState<SellerDrugLicenceRecord[]>([]);
  const [printedWholesaleLicences, setPrintedWholesaleLicences] = useState("");
  const [clinicNotes, setClinicNotes] = useState("");
  const [wholesaleSupported, setWholesaleSupported] = useState(false);
  const [initialRegistration, setInitialRegistration] = useState("");
  const [effectiveFrom, setEffectiveFrom] = useState(() => new Date().toISOString().slice(0, 10));
  const [itc01Ref, setItc01Ref] = useState("");
  const [openingStockInr, setOpeningStockInr] = useState("");
  const [revision, setRevision] = useState<number | null>(null), [loading, setLoading] = useState(true), [saving, setSaving] = useState(false);
  const [error, setError] = useState(""), [notice, setNotice] = useState(""), [confirmed, setConfirmed] = useState(false);
  const [activeSection, setActiveSection] = useState<"issuer" | "licences" | "compliance" | "integrations" | "payments">("issuer");
  const alive = useRef(true), lock = useRef(false);
  const current = () => alive.current && authScopeKey(useAuthStore.getState().user) === scope;
  const canManage = hasPharmacySettingsAccess(user);
  const legalName = defaults?.legalName, address = defaults?.address, city = defaults?.city;
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    const controller = new AbortController();
    if (!canManage || !organizationId) return () => controller.abort();
    readPharmacyIssuer(locationId, organizationId, controller.signal).then(profile => {
      if (controller.signal.aborted) return;
      const licences = profile?.drugLicences || [];
      const clinic = profile?.dispensaryMode === "schedule_k_practitioner";
      setRevision(profile?.revision || 0);
      setInitialRegistration(profile?.registration || "");
      setFields(profile ? { ...profile, gstin: profile.gstin || "" } : { ...empty(), legalName: legalName || "", address: address || "", city: city || "" });
      setStructuredLicences(licences);
      setPrintedLicences(clinic ? "" : additionalNumbers(profile?.drugLicenceNumbers || [], licences));
      setPrintedWholesaleLicences(additionalNumbers(profile?.wholesaleDrugLicenceNumbers || [], licences.filter(row => wholesaleForms.has(row.formType))));
      setClinicNotes(clinic ? profile.drugLicenceNumbers.join("\n") : "");
      setWholesaleSupported(Boolean(profile?.wholesaleSupported));
    }).catch(() => { if (!controller.signal.aborted) setError("Issuer details could not be confirmed. Reload before saving."); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [locationId, organizationId, canManage, legalName, address, city]);
  const set = <K extends keyof PharmacyIssuerFields>(key: K, value: PharmacyIssuerFields[K]) => { setFields(previous => ({ ...previous, [key]: value })); setConfirmed(false); setNotice(""); };
  const isScheduleK = fields.dispensaryMode === "schedule_k_practitioner";
  const licenceNumbers = isScheduleK
    ? licenceLines(clinicNotes)
    : [...new Set([...recordedNumbers(structuredLicences), ...licenceLines(printedLicences)])];
  const wholesaleNumbers = isScheduleK ? [] : [...new Set([
    ...recordedNumbers(structuredLicences.filter(row => wholesaleForms.has(row.formType))),
    ...licenceLines(printedWholesaleLicences),
  ])];
  const savedLicences = fields.drugLicences || [];
  const hasAdditionalNumbers = Boolean(
    additionalNumbers(fields.drugLicenceNumbers, savedLicences) ||
    additionalNumbers(fields.wholesaleDrugLicenceNumbers || [], savedLicences.filter(row => wholesaleForms.has(row.formType))),
  );
  const licenceBlockers = isScheduleK ? [] : [
    !structuredLicences.length ? "Add a form licence" : !licenceNumbers.length && "Enter a printed licence number with at least three characters",
    structuredLicences.length > 10 && "Keep the branch to ten form licences",
    structuredLicences.some(row => row.number.trim().length < 2) && "Enter a licence number for each form",
    structuredLicences.some(row => row.status !== "cancelled" && row.status !== "suspended" && !row.validUntil && !row.nextRetentionDue) &&
      "Enter a validity or retention due date for each active form",
    structuredLicences.some(row => row.stateCode?.trim() && row.stateCode.trim() !== fields.stateCode.trim()) && "Match each licence state to the issuer state",
    (licenceNumbers.length > 10 || wholesaleNumbers.length > 10) && "Keep each list of printed licence numbers to ten entries",
  ].filter(Boolean);

  async function save(event: React.FormEvent) {
    event.preventDefault(); if (lock.current || disabled || !confirmed || revision === null || !canManage || !current()) return;
    if (licenceBlockers.length) {
      setActiveSection("licences");
      return;
    }
    if (!["regular", "composition", "unregistered"].includes(fields.registration)) {
      setError("Choose a valid GST registration status.");
      return;
    }
    if (fields.stateCode.trim() === "25" || !/^(0[1-9]|[12][0-9]|3[0-8]|97)$/.test(fields.stateCode.trim())) {
      setError("Enter a valid 2-digit Indian GST state code (01–38 or 97; 25 merged into 26).");
      return;
    }
    if (isScheduleK) {
      if (!fields.medicalPractitionerRegNo?.trim() || fields.medicalPractitionerRegNo.trim().length < 3) {
        setError("Enter a valid Registered Medical Practitioner (RMP) registration number for Schedule K Item 5 clinic dispensing.");
        return;
      }
    }
    lock.current = true; setSaving(true); onBusyChange(true); setError(""); setNotice("");
    try {
      const effectiveLicences =
        isScheduleK && licenceNumbers.length === 0
          ? [`Schedule K Item 5 - RMP Reg ${fields.medicalPractitionerRegNo!.trim()}`]
          : licenceNumbers;
      const validStructured = isScheduleK ? [] : structuredLicences
        .map(item => ({
          formType: item.formType,
          number: item.number.trim(),
          ...(item.validUntil ? { validUntil: item.validUntil } : {}),
          stateCode: item.stateCode?.trim() || fields.stateCode.trim(),
          ...(item.locationId ? { locationId: item.locationId } : {}),
          ...(item.premisesAddress?.trim() ? { premisesAddress: item.premisesAddress.trim() } : {}),
          ...(item.status ? { status: item.status } : {}),
          ...(item.retentionPaidAt ? { retentionPaidAt: item.retentionPaidAt } : {}),
          ...(item.retentionReceiptRef?.trim() ? { retentionReceiptRef: item.retentionReceiptRef.trim() } : {}),
          ...(item.nextRetentionDue ? { nextRetentionDue: item.nextRetentionDue } : {}),
          ...(item.continuationKind ? { continuationKind: item.continuationKind } : {}),
          ...(item.continuationRef?.trim() ? { continuationRef: item.continuationRef.trim() } : {}),
          ...(item.continuationSubmittedOn ? { continuationSubmittedOn: item.continuationSubmittedOn } : {}),
        }));
      const result = await savePharmacyIssuer(locationId, organizationId, revision, {
        ...fields,
        drugLicenceNumbers: effectiveLicences,
        drugLicences: validStructured,
        ...(initialRegistration && initialRegistration !== fields.registration
          ? {
              effectiveFrom,
              ...(itc01Ref.trim() ? { itc01ClaimReference: itc01Ref.trim() } : {}),
              ...(openingStockInr.trim() && Number.isFinite(Number(openingStockInr))
                ? { openingStockValuePaise: Math.max(0, Math.round(Number(openingStockInr) * 100)) }
                : {}),
            }
          : {}),
        ...(wholesaleNumbers.length > 0 || (fields.wholesaleDrugLicenceNumbers?.length ?? 0) > 0 ? { wholesaleDrugLicenceNumbers: wholesaleNumbers } : {}),
      });
      if (!result) throw new Error("Issuer save could not be confirmed");
      if (current()) {
        const licences = result.drugLicences || [];
        setRevision(result.revision);
        setInitialRegistration(result.registration);
        setFields({ ...result, gstin: result.gstin || "", dispensaryMode: result.dispensaryMode || "licensed_pharmacy", medicalPractitionerRegNo: result.medicalPractitionerRegNo || "" });
        setStructuredLicences(licences);
        setPrintedLicences(isScheduleK ? "" : additionalNumbers(result.drugLicenceNumbers, licences));
        setPrintedWholesaleLicences(additionalNumbers(result.wholesaleDrugLicenceNumbers || [], licences.filter(row => wholesaleForms.has(row.formType))));
        setClinicNotes(isScheduleK ? result.drugLicenceNumbers.join("\n") : "");
        setWholesaleSupported(Boolean(result.wholesaleSupported));
        setConfirmed(false);
        setNotice(result.issueSupported ? "Reviewed branch issuer details saved. Pharmacy access is configured separately." : "Details saved. Document issue is blocked by the declared pricing or electronic-reporting requirements.");
        if (result.retailIssueSupported ?? result.issueSupported) onReviewed?.();
      }
    } catch (failure) {
      if (current()) {
        const response = (failure as { response?: { status?: number; data?: { message?: string } } }).response;
        const status = response?.status;
        const reason = typeof response?.data?.message === "string" ? response.data.message : "";
        setConfirmed(false);
        if (status === 409 && /profile changed|expectedRevision/i.test(reason)) {
          setRevision(null);
          setError("The issuer details changed since you opened this dialog. Reload issuer details before saving again.");
        } else if (status && status >= 400 && status < 500 && status !== 408) {
          if (/drug licence|retention due/i.test(reason)) setActiveSection("licences");
          const plainReason = reason.replace(/structured seller drug licence \(formType, number, stateCode, and validity date\)/i, "licence entry with a form type, licence number, state code and validity date")
            .replace(/stateCode/g, "state code")
            .replace(/validUntil/g, "valid-until date")
            .replace(/locationId/g, "branch");
          const fallback = status === 401 ? "Your session expired. Sign in again before saving." :
            status === 403 ? "Your account does not have permission to save issuer details for this branch." :
            status === 429 ? "Too many requests. Wait a moment before trying again." :
            `The server rejected the issuer details (HTTP ${status}). Check the branch details and licences, then try again.`;
          setError(userFacingError(plainReason, fallback));
        } else {
          setRevision(null);
          setError("Save outcome is uncertain. Reload the branch details before another save.");
        }
      }
    }
    finally { lock.current = false; if (alive.current) { setSaving(false); onBusyChange(false); } }
  }
  const sections = [
    { id: "issuer" as const, label: "Issuer & GST" },
    { id: "licences" as const, label: "Licences" },
    { id: "compliance" as const, label: "E-invoice & E-way Bill" },
    { id: "integrations" as const, label: "Integrations" },
    { id: "payments" as const, label: "Payments" },
  ];
  const missing = [
    !fields.registration && "GST registration",
    !fields.legalName.trim() && "legal issuer name",
    !fields.address.trim() && "issuer address",
    !fields.stateCode.trim() && "state code",
    !fields.authorisedSignatory.trim() && "authorised signatory",
    !fields.reviewReference.trim() && "review reference",
    ["regular", "composition"].includes(fields.registration) && !fields.gstin.trim() && "GSTIN",
    isScheduleK && !fields.medicalPractitionerRegNo?.trim() && "practitioner registration",
  ].filter(Boolean);
  const editingIssuer = activeSection !== "integrations" && activeSection !== "payments";
  return <div className="space-y-4"><form onSubmit={save} onInvalidCapture={event => {
    if (event.target instanceof HTMLElement && event.target.closest("section[hidden]")) {
      setActiveSection(event.target.closest("[data-licence-section]") ? "licences" : "issuer");
      setError("Complete the required branch details before saving.");
    }
  }} aria-label="Branch issuer and licence details" className="space-y-3">
    {loading && canManage && <p role="status">Loading branch issuer details...</p>}
    {error && <Alert variant="error" title={revision === null ? "Issuer details need to be reloaded" : "Issuer details could not be saved"}>{error}</Alert>}
    {notice && <Alert variant="info" title="Branch issuer saved">{notice}</Alert>}
    <div className="flex justify-end"><Button type="button" size="sm" variant="outline" disabled={saving || loading || disabled || !canManage} onClick={onReload}>Reload issuer details</Button></div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[10rem_minmax(0,1fr)]">
        <nav aria-label="Issuer setup sections" className="flex flex-wrap items-start gap-1 lg:sticky lg:top-0 lg:self-start lg:flex-col">
          {sections.map(section => <Button key={section.id} type="button" size="sm" variant={activeSection === section.id ? "outline" : "ghost"} aria-current={activeSection === section.id ? "true" : undefined} onClick={() => setActiveSection(section.id)}>{section.label}</Button>)}
        </nav>
        <fieldset disabled={loading || saving || disabled || !canManage || revision === null} className="min-w-0 space-y-3">
      {editingIssuer && !loading && revision !== null && (missing.length > 0 || licenceBlockers.length > 0) && <Alert variant="warning" title="Required before saving"
        action={activeSection !== "licences" && licenceBlockers.length > 0 ? <Button size="sm" variant="outline" type="button" onClick={() => setActiveSection("licences")}>Open licences</Button> : undefined}>
        <ul className="list-disc space-y-0.5 pl-4">{[...missing, ...licenceBlockers].map(item => <li key={String(item)}>{item}</li>)}</ul>
      </Alert>}
      <section hidden={activeSection !== "issuer"}><div className="space-y-3 rounded-xl border border-border bg-surface p-4">
      <div><h3 className="font-semibold">Legal issuer</h3><p className="text-sm text-text-secondary">Business details printed on this branch’s pharmacy bills.</p></div>
      <Select
        label="Dispensary licensing mode"
        value={fields.dispensaryMode || "licensed_pharmacy"}
        onChange={event => set("dispensaryMode", event.target.value as PharmacyDispensaryMode)}
        options={[
          { value: "licensed_pharmacy", label: "Licensed Pharmacy (Form 20 / 21 / 20B / 21B)" },
          { value: "schedule_k_practitioner", label: "Clinic RMP Dispensary (Schedule K Item 5 exempt)" },
        ]}
      />
      {fields.dispensaryMode === "schedule_k_practitioner" && (
        <Input
          label="Medical Practitioner Reg No (NMC / State Council) *"
          value={fields.medicalPractitionerRegNo || ""}
          maxLength={120}
          placeholder="e.g. KMC-45821 (no open retail shop; own-patient dispensing only)"
          required
          onChange={event => set("medicalPractitionerRegNo", event.target.value)}
        />
      )}
      <Select label="GST registration *" value={fields.registration} onChange={event => set("registration", event.target.value)} options={[{ value: "", label: "Choose registration" }, { value: "regular", label: "Regular" }, { value: "composition", label: "Composition" }, { value: "unregistered", label: "Unregistered" }]} />
    {initialRegistration && initialRegistration !== fields.registration && (
      <div className="grid grid-cols-1 gap-2 rounded-lg border border-border/70 bg-surface-alt/40 p-2.5 sm:grid-cols-3">
        <DatePicker size="sm" label="Transition effective date" value={effectiveFrom} onChange={setEffectiveFrom} />
        <Input size="sm" label="GST ITC-01 claim ref (if Composition → Regular)" value={itc01Ref} maxLength={100} onChange={e => setItc01Ref(e.target.value)} />
        <Input size="sm" label="Opening stock value (INR)" type="number" min="0" step="0.01" value={openingStockInr} onChange={e => setOpeningStockInr(e.target.value)} />
      </div>
    )}
      {([ ["legalName", "Legal issuer name *"], ["address", "Issuer address *"], ["stateCode", "Issuer state code *"], ["authorisedSignatory", "Authorised signatory *"], ["reviewReference", "Issuer review reference *"] ] as const).map(([key, label]) => <Input key={key} label={label} value={String(fields[key] || "")} minLength={key === "stateCode" ? 2 : 3} maxLength={key === "stateCode" ? 2 : 500} required onChange={event => set(key, event.target.value)} />)}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Input label="Issuer city (for NIC e-Invoice)" value={fields.city || ""} maxLength={100} onChange={event => set("city", event.target.value)} />
        <Input label="Issuer 6-digit PIN code" value={fields.pincode || ""} maxLength={6} placeholder="e.g. 560001" onChange={event => set("pincode", event.target.value.replace(/\D/g, "").slice(0, 6))} />
      </div>
      {fields.registration !== "unregistered" && <Input label="GSTIN *" value={fields.gstin} minLength={15} maxLength={15} required onChange={event => set("gstin", event.target.value.toUpperCase())} />}
      <Select label="Minimum HSN digits" value={String(fields.minimumHsnDigits)} onChange={event => set("minimumHsnDigits", Number(event.target.value))} options={[4, 6, 8].map(value => ({ value: String(value), label: String(value) }))} />
      <Checkbox label="Counter prices include tax" checked={fields.pricesIncludeTax} onChange={event => set("pricesIncludeTax", event.target.checked)} />
      <Checkbox label="This issuer requires electronic invoice reporting" checked={fields.electronicReportingRequired} onChange={event => set("electronicReportingRequired", event.target.checked)} />
      {(!fields.pricesIncludeTax || fields.electronicReportingRequired) && <p className="text-sm">These declared requirements block this pharmacy document path. Saving retains the actual requirements.</p>}
      </div></section>
      <section data-licence-section hidden={activeSection !== "licences"}><div className="space-y-3 rounded-xl border border-border bg-surface p-4">
      <h3 className="font-semibold">Drug licences</h3>
      {isScheduleK ? <Textarea
        label="Schedule K / clinic notes (auto-filled from RMP Reg if empty)"
        value={clinicNotes}
        maxLength={5010}
        onChange={event => { setClinicNotes(event.target.value); setConfirmed(false); }}
      /> : (
        <div className="space-y-2 rounded-xl border border-border/70 bg-surface-alt/30 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-text">Licence forms and NDPS authorizations</p>
            <Button
              type="button"
              size="xs"
              variant="outline"
              disabled={structuredLicences.length >= 10}
              onClick={() => {
                setStructuredLicences(prev => [...prev, { formType: "20", number: "", status: "active" }]);
                setConfirmed(false);
              }}
            >
              Add form licence
            </Button>
          </div>
          <p className="text-xs text-text-secondary">Enter each licence once. The numbers on these forms are used on branch documents.</p>
          {structuredLicences.map((row, idx) => (
            <div key={idx} className="space-y-2 rounded-lg border border-border/60 bg-surface/60 p-2.5">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3 sm:items-end">
                <Select
                  size="sm"
                  label="Form type"
                  value={row.formType}
                  onChange={e => {
                    const formType = e.target.value as DrugLicenceFormCode;
                    setStructuredLicences(prev => prev.map((r, i) => (i === idx ? { ...r, formType } : r)));
                    setConfirmed(false);
                  }}
                  options={[
                    { value: "20", label: "Form 20 (Retail General)" },
                    { value: "21", label: "Form 21 (Retail Bio/Sch C)" },
                    { value: "20B", label: "Form 20B (Wholesale General)" },
                    { value: "21B", label: "Form 21B (Wholesale Bio/Sch C)" },
                    { value: "20A", label: "Form 20A (Rule 62A Restricted)" },
                    { value: "21A", label: "Form 21A (Rule 62A Restricted Bio)" },
                    { value: "20F", label: "Form 20F (Retail Sch X)" },
                    { value: "20G", label: "Form 20G (Wholesale Sch X)" },
                    { value: "ndps_chemist", label: "NDPS Licensed Chemist (Retail)" },
                    { value: "ndps_dealer", label: "NDPS Licensed Dealer (Wholesale)" },
                    { value: "ndps_rmi", label: "NDPS RMI (Form 3F Clinical/IPD)" },
                    { value: "other", label: "Other Licence (Non-dispensing)" },
                  ]}
                />
                <Input
                  size="sm"
                  label="Licence number"
                  value={row.number}
                  maxLength={80}
                  onChange={e => {
                    const number = e.target.value;
                    setStructuredLicences(prev => prev.map((r, i) => (i === idx ? { ...r, number } : r)));
                    setConfirmed(false);
                  }}
                />
                <DatePicker
                  size="sm"
                  label="Valid until"
                  value={row.validUntil || ""}
                  onChange={validUntil => {
                    setStructuredLicences(prev => prev.map((r, i) => (i === idx ? { ...r, validUntil } : r)));
                    setConfirmed(false);
                  }}
                />
                <Input
                  size="sm"
                  label="State"
                  maxLength={2}
                  value={row.stateCode || fields.stateCode}
                  onChange={e => {
                    const stateCode = e.target.value.replace(/\D/g, "").slice(0, 2);
                    setStructuredLicences(prev => prev.map((r, i) => (i === idx ? { ...r, stateCode } : r)));
                    setConfirmed(false);
                  }}
                />
                <div className="flex items-end gap-1.5">
                  <Select
                    size="sm"
                    label="Status"
                    value={row.status || "active"}
                    onChange={e => {
                      const status = e.target.value as "active" | "suspended" | "cancelled";
                      setStructuredLicences(prev => prev.map((r, i) => (i === idx ? { ...r, status } : r)));
                      setConfirmed(false);
                    }}
                    options={[
                      { value: "active", label: "Active" },
                      { value: "suspended", label: "Suspended" },
                      { value: "cancelled", label: "Cancelled" },
                    ]}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setStructuredLicences(prev => prev.filter((_, i) => i !== idx));
                      setConfirmed(false);
                    }}
                  >
                    Remove
                  </Button>
                </div>
              </div>
              <details className="text-[11px] text-text-secondary">
                <summary className="cursor-pointer select-none font-medium">Rule 63 retention fee / 6-month continuation evidence</summary>
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <DatePicker size="sm" label="Retention paid date" value={row.retentionPaidAt || ""} onChange={retentionPaidAt => { setStructuredLicences(prev => prev.map((r, i) => (i === idx ? { ...r, retentionPaidAt } : r))); setConfirmed(false); }} />
                  <Input size="sm" label="Retention challan ref" maxLength={80} value={row.retentionReceiptRef || ""} onChange={e => { const retentionReceiptRef = e.target.value; setStructuredLicences(prev => prev.map((r, i) => (i === idx ? { ...r, retentionReceiptRef } : r))); setConfirmed(false); }} />
                  <DatePicker size="sm" label="Next 5-yr retention due" value={row.nextRetentionDue || ""} onChange={nextRetentionDue => { setStructuredLicences(prev => prev.map((r, i) => (i === idx ? { ...r, nextRetentionDue } : r))); setConfirmed(false); }} />
                  <Select size="sm" label="Rule 63(3) grace type" value={row.continuationKind || ""} onChange={e => { const v = e.target.value as "" | "retention_pending" | "renewal_pending"; setStructuredLicences(prev => prev.map((r, i) => (i === idx ? { ...r, continuationKind: v || undefined } : r))); setConfirmed(false); }} options={[{ value: "", label: "None" }, { value: "retention_pending", label: "Retention pending (<=6m)" }, { value: "renewal_pending", label: "Renewal pending (<=6m)" }]} />
                  <Input size="sm" label="Continuation app ref" maxLength={80} value={row.continuationRef || ""} onChange={e => { const continuationRef = e.target.value; setStructuredLicences(prev => prev.map((r, i) => (i === idx ? { ...r, continuationRef } : r))); setConfirmed(false); }} />
                  <DatePicker size="sm" label="Submitted on" value={row.continuationSubmittedOn || ""} onChange={continuationSubmittedOn => { setStructuredLicences(prev => prev.map((r, i) => (i === idx ? { ...r, continuationSubmittedOn } : r))); setConfirmed(false); }} />
                </div>
              </details>
            </div>
          ))}
        </div>
      )}
      {!isScheduleK && hasAdditionalNumbers && (
        <details className="space-y-2 rounded-lg border border-border px-3 py-2">
          <summary className="cursor-pointer text-sm font-medium">Additional numbers already on file</summary>
          <p className="text-xs text-text-secondary">These numbers appear on branch documents. Check them against the new form entries before saving.</p>
          <Textarea label="Additional printed licence numbers" value={printedLicences} maxLength={5010} onChange={event => { setPrintedLicences(event.target.value); setConfirmed(false); }} />
          <Textarea label="Additional printed wholesale licence numbers" value={printedWholesaleLicences} maxLength={5010} onChange={event => { setPrintedWholesaleLicences(event.target.value); setConfirmed(false); }} />
        </details>
      )}
      <p className="text-xs text-text-secondary">Outbound B2B / wholesale status: {wholesaleSupported ? "Eligible (Regular GST + wholesale drug licence recorded)." : "Not yet eligible (requires Regular GST registration and Form 20B/21B wholesale licence numbers)."}</p>
      </div></section>
      <section hidden={activeSection !== "compliance"}>
      <div className="space-y-2.5 rounded-xl border border-border/70 bg-surface-alt/30 p-3">
        <p className="text-xs font-semibold text-text">E-invoice and E-Way Bill rules</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Select
            label="Aggregate annual turnover tier"
            value={fields.complianceConfig?.turnoverTier || "under_5cr"}
            onChange={event =>
              set("complianceConfig", {
                ...fields.complianceConfig,
                turnoverTier: event.target.value as "under_5cr" | "5cr_to_10cr" | "10cr_and_above",
              })
            }
            options={[
              { value: "under_5cr", label: "Below ₹5 crore" },
              { value: "5cr_to_10cr", label: "Rs 5 Cr to 10 Cr (E-Invoice mandatory)" },
              { value: "10cr_and_above", label: "Rs 10 Cr+ (Mandatory + 30-day IRP limit)" },
            ]}
          />
          <Select
            label="E-Invoice transmission mode"
            value={fields.complianceConfig?.eInvoiceMode || "blocked"}
            onChange={event =>
              set("complianceConfig", {
                ...fields.complianceConfig,
                eInvoiceMode: event.target.value as "blocked" | "manual_portal" | "gsp_api",
              })
            }
            options={[
              { value: "blocked", label: "Block if reporting is required" },
              { value: "manual_portal", label: "Manual NIC Portal JSON & IRN entry" },
              { value: "gsp_api", label: "Automated GSP / IRP API gateway" },
            ]}
          />
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Checkbox
            label="Enforce IRN before B2B dispatch"
            checked={fields.complianceConfig?.enforceIrnBeforeDispatch ?? true}
            onChange={event =>
              set("complianceConfig", { ...fields.complianceConfig, enforceIrnBeforeDispatch: event.target.checked })
            }
          />
          <Checkbox
            label="Enable GST E-Way Bill API automation (IRP / GSP)"
            checked={Boolean(fields.complianceConfig?.eWayBillEnabled)}
            onChange={event =>
              set("complianceConfig", {
                ...fields.complianceConfig,
                eWayBillEnabled: event.target.checked,
                eWayBillMode: event.target.checked
                  ? (fields.complianceConfig?.eWayBillMode &&
                    fields.complianceConfig.eWayBillMode !== "none" &&
                    fields.complianceConfig.eWayBillMode !== "manual_portal"
                      ? fields.complianceConfig.eWayBillMode
                      : "gsp_api")
                  : "manual_portal",
              })
            }
          />
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {fields.complianceConfig?.eWayBillEnabled ? (
            <Select
              label="E-Way Bill workflow"
              value={fields.complianceConfig.eWayBillMode && fields.complianceConfig.eWayBillMode !== "none" ? fields.complianceConfig.eWayBillMode : "gsp_api"}
              onChange={event =>
                set("complianceConfig", {
                  ...fields.complianceConfig,
                  eWayBillMode: event.target.value as "irp_integrated" | "gsp_api" | "manual_portal",
                })
              }
              options={[
                { value: "irp_integrated", label: "IRP integrated (IRN + EWB)" },
                { value: "gsp_api", label: "Direct GSP EWB API" },
                { value: "manual_portal", label: "Manual NIC EWB Portal JSON" },
              ]}
            />
          ) : (
            <div className="rounded-lg bg-surface-alt/40 px-3 py-2 sm:col-span-2 text-xs text-text-secondary">
              <p className="font-medium text-text">API integration disabled</p>
              <p>Use the manual portal for shipments that require an E-Way Bill.</p>
            </div>
          )}
          <Input
            label="Inter-state threshold (INR)"
            type="number"
            min={0}
            value={String(Math.round((fields.complianceConfig?.eWayInterstateThresholdPaise ?? 5000000) / 100))}
            onChange={event =>
              set("complianceConfig", {
                ...fields.complianceConfig,
                eWayInterstateThresholdPaise: Math.max(0, Math.round(Number(event.target.value || 0) * 100)),
              })
            }
          />
          <Input
            label="Intra-state threshold (INR)"
            type="number"
            min={0}
            value={String(Math.round((fields.complianceConfig?.eWayIntrastateThresholdPaise ?? (["07", "10", "19", "27", "33"].includes(fields.stateCode) ? 10000000 : 5000000)) / 100))}
            onChange={event =>
              set("complianceConfig", {
                ...fields.complianceConfig,
                eWayIntrastateThresholdPaise: Math.max(0, Math.round(Number(event.target.value || 0) * 100)),
              })
            }
          />
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Checkbox
            label="Enforce E-Way Bill + Part B before dispatch"
            checked={fields.complianceConfig?.enforceEwbBeforeDispatch ?? true}
            onChange={event =>
              set("complianceConfig", { ...fields.complianceConfig, enforceEwbBeforeDispatch: event.target.checked })
            }
          />
          <Checkbox
            label="Require transport Part B on delivery issue"
            checked={Boolean(fields.complianceConfig?.requireDispatchComplianceOnIssue)}
            onChange={event =>
              set("complianceConfig", { ...fields.complianceConfig, requireDispatchComplianceOnIssue: event.target.checked })
            }
          />
        </div>
      </div>
      </section>
      {editingIssuer &&
        <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 border-t border-border bg-surface p-3">
          <Checkbox label="I confirm these branch details and the actual review reference" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
          <Button type="submit" size="sm" loading={saving} disabled={!confirmed || missing.length > 0 || licenceBlockers.length > 0}>Save branch issuer details</Button>
        </div>}
    </fieldset>
      </div>
  </form>
    {canManage && <div hidden={activeSection !== "integrations"}><PharmacyComplianceGatewaySettings locationId={locationId} /></div>}
    {canManage && <div hidden={activeSection !== "payments"}><PharmacyGatewaySettings locationId={locationId} /></div>}
  </div>;
}
