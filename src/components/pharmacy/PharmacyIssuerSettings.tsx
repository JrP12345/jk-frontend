"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, Button, Checkbox, DatePicker, Input, Select, Textarea } from "@/components/ui";
import { authScopeKey } from "@/lib/authScope";
import { hasAnyPermission } from "@/lib/permissions";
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
interface Props { locationId: string; organizationId: string; disabled?: boolean; onBusyChange: (busy: boolean) => void }
export function PharmacyIssuerSettings(props: Props) {
  const user = useAuthStore(state => state.user);
  const [loadVersion, setLoadVersion] = useState(0);
  return (
    <>
      <IssuerForm key={`${authScopeKey(user)}:${props.organizationId}:${props.locationId}:${loadVersion}`} {...props} onReload={() => setLoadVersion(value => value + 1)} />
      {hasAnyPermission(user, "MANAGE_ORGANIZATION") && (
        <div className="space-y-4">
          <PharmacyComplianceGatewaySettings key={`compliance:${authScopeKey(user)}:${props.locationId}`} locationId={props.locationId} />
          <PharmacyGatewaySettings key={`${authScopeKey(user)}:${props.locationId}`} locationId={props.locationId} />
        </div>
      )}
    </>
  );
}
function IssuerForm({ locationId, organizationId, disabled, onBusyChange, onReload }: Props & { onReload: () => void }) {
  const user = useAuthStore(state => state.user), scope = authScopeKey(user);
  const [fields, setFields] = useState(empty), [licences, setLicences] = useState("");
  const [structuredLicences, setStructuredLicences] = useState<SellerDrugLicenceRecord[]>([]);
  const [wholesaleLicences, setWholesaleLicences] = useState("");
  const [wholesaleSupported, setWholesaleSupported] = useState(false);
  const [initialRegistration, setInitialRegistration] = useState("");
  const [effectiveFrom, setEffectiveFrom] = useState(() => new Date().toISOString().slice(0, 10));
  const [itc01Ref, setItc01Ref] = useState("");
  const [openingStockInr, setOpeningStockInr] = useState("");
  const [revision, setRevision] = useState<number | null>(null), [loading, setLoading] = useState(true), [saving, setSaving] = useState(false);
  const [error, setError] = useState(""), [notice, setNotice] = useState(""), [confirmed, setConfirmed] = useState(false);
  const alive = useRef(true), lock = useRef(false);
  const current = () => alive.current && authScopeKey(useAuthStore.getState().user) === scope;
  const canManage = hasAnyPermission(user, "MANAGE_ORGANIZATION");
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    const controller = new AbortController();
    if (!canManage || !organizationId) return () => controller.abort();
    readPharmacyIssuer(locationId, organizationId, controller.signal).then(profile => {
      if (!controller.signal.aborted) { setRevision(profile?.revision || 0); setInitialRegistration(profile?.registration || ""); setFields(profile ? { ...profile, gstin: profile.gstin || "" } : empty()); setLicences(profile?.drugLicenceNumbers.join("\n") || ""); setStructuredLicences(profile?.drugLicences || []); setWholesaleLicences(profile?.wholesaleDrugLicenceNumbers?.join("\n") || ""); setWholesaleSupported(Boolean(profile?.wholesaleSupported)); }
    }).catch(() => { if (!controller.signal.aborted) setError("Issuer details could not be confirmed. Reload before saving."); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [locationId, organizationId, canManage]);
  const set = <K extends keyof PharmacyIssuerFields>(key: K, value: PharmacyIssuerFields[K]) => { setFields(previous => ({ ...previous, [key]: value })); setConfirmed(false); setNotice(""); };
  async function save(event: React.FormEvent) {
    event.preventDefault(); if (lock.current || disabled || !confirmed || revision === null || !canManage || !current()) return;
    const numbers = licences.split(/\r?\n/).map(value => value.trim()).filter(Boolean);
    const wholesaleNumbers = wholesaleLicences.split(/\r?\n/).map(value => value.trim()).filter(Boolean);
    const isScheduleK = fields.dispensaryMode === "schedule_k_practitioner";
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
      if (wholesaleNumbers.length > 0) {
        setError("Schedule K clinic dispensaries cannot hold wholesale drug licences (Form 20B/21B).");
        return;
      }
    } else if (numbers.length < 1 || numbers.length > 10 || new Set(numbers).size !== numbers.length) {
      setError("Choose the registration and enter 1–10 distinct licence numbers, one per line.");
      return;
    }
    if (wholesaleNumbers.length > 10 || new Set(wholesaleNumbers).size !== wholesaleNumbers.length) { setError("Enter 0–10 distinct wholesale drug licence numbers, one per line."); return; }
    lock.current = true; setSaving(true); onBusyChange(true); setError(""); setNotice("");
    try {
      const effectiveLicences =
        isScheduleK && numbers.length === 0
          ? [`Schedule K Item 5 - RMP Reg ${fields.medicalPractitionerRegNo!.trim()}`]
          : numbers;
      const validStructured = structuredLicences
        .filter(item => item.number.trim().length >= 2)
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
      const { drugLicences: _staleDrugLicences, ...cleanFields } = fields;
      const shouldSendClearedStructured = isScheduleK || (fields.drugLicences?.length ?? 0) > 0;
      const result = await savePharmacyIssuer(locationId, organizationId, revision, {
        ...cleanFields,
        drugLicenceNumbers: effectiveLicences,
        ...(isScheduleK
          ? { drugLicences: [] }
          : validStructured.length > 0
            ? { drugLicences: validStructured }
            : shouldSendClearedStructured
              ? { drugLicences: [] }
              : {}),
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
      if (current()) { setRevision(result.revision); setFields({ ...result, gstin: result.gstin || "", dispensaryMode: result.dispensaryMode || "licensed_pharmacy", medicalPractitionerRegNo: result.medicalPractitionerRegNo || "" }); setLicences(result.drugLicenceNumbers.join("\n")); setStructuredLicences(result.drugLicences || []); setWholesaleLicences(result.wholesaleDrugLicenceNumbers?.join("\n") || ""); setWholesaleSupported(Boolean(result.wholesaleSupported)); setConfirmed(false); setNotice(result.issueSupported ? "Reviewed branch issuer details saved. Pharmacy access is configured separately." : "Details saved. Document issue is blocked by the declared pricing or electronic-reporting requirements."); }
    } catch (failure) { if (current()) { setRevision(null); setConfirmed(false); setError((failure as { response?: { data?: { message?: string } } }).response?.data?.message || "Save outcome is uncertain. Reload the branch details before another save."); } }
    finally { lock.current = false; if (alive.current) { setSaving(false); onBusyChange(false); } }
  }
  return <form onSubmit={save} aria-label="Branch issuer and licence details" className="space-y-3">
    {loading && canManage && <p role="status">Loading branch issuer details...</p>}
    {error && <Alert variant="error" title="Issuer details unavailable">{error}</Alert>}
    {notice && <Alert variant="info" title="Branch issuer saved">{notice}</Alert>}
    <Button type="button" size="sm" variant="outline" disabled={saving || loading || disabled || !canManage} onClick={onReload}>Reload issuer details</Button>
    <fieldset disabled={loading || saving || disabled || !canManage || revision === null} className="space-y-3">
      <p className="text-sm text-text-secondary">Record the actual legal issuer, branch licences and professional review. These details do not grant staff access or activate a paid product.</p>
      <Select
        label="Dispensary licensing mode"
        value={fields.dispensaryMode || "licensed_pharmacy"}
        onChange={event => {
          const mode = event.target.value as PharmacyDispensaryMode;
          set("dispensaryMode", mode);
          if (mode === "schedule_k_practitioner") setWholesaleLicences("");
        }}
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
      <Textarea
        label={fields.dispensaryMode === "schedule_k_practitioner" ? "Schedule K / clinic notes (auto-filled from RMP Reg if empty)" : "Drug licence numbers (one per line) *"}
        value={licences}
        maxLength={5010}
        required={fields.dispensaryMode !== "schedule_k_practitioner"}
        onChange={event => { setLicences(event.target.value); setConfirmed(false); }}
      />
      {fields.dispensaryMode !== "schedule_k_practitioner" && (
        <Textarea label="Wholesale drug licence numbers (Form 20B / 21B, one per line)" value={wholesaleLicences} maxLength={5010} onChange={event => { setWholesaleLicences(event.target.value); setConfirmed(false); }} />
      )}
      {fields.dispensaryMode !== "schedule_k_practitioner" && (
        <div className="space-y-2 rounded-xl border border-border/70 bg-surface-alt/30 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-text">Structured Drug Licences & NDPS Authorities (Premises State {fields.stateCode || "--"})</p>
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() => {
                setStructuredLicences(prev => [...prev, { formType: "20", number: "", validUntil: "", stateCode: fields.stateCode.trim(), status: "active" }]);
                setConfirmed(false);
              }}
            >
              Add form licence
            </Button>
          </div>
          {structuredLicences.map((row, idx) => (
            <div key={idx} className="space-y-2 rounded-lg border border-border/60 bg-surface/60 p-2.5">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-5 sm:items-end">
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
                  value={row.stateCode ?? fields.stateCode ?? ""}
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
      <p className="text-xs text-text-secondary">Outbound B2B / wholesale status: {wholesaleSupported ? "Eligible (Regular GST + wholesale drug licence recorded)." : "Not yet eligible (requires Regular GST registration and Form 20B/21B wholesale licence numbers)."}</p>
      <div className="space-y-2.5 rounded-xl border border-border/70 bg-surface-alt/30 p-3">
        <p className="text-xs font-semibold text-text">B2B GST E-Invoice &amp; E-Way Bill Compliance Policy</p>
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
              { value: "under_5cr", label: "Below Rs 5 Cr (E-Invoice exempt)" },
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
              { value: "blocked", label: "Blocked when reporting required" },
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
            label="Enable GST E-Way Bill rules (Rule 138)"
            checked={Boolean(fields.complianceConfig?.eWayBillEnabled)}
            onChange={event =>
              set("complianceConfig", {
                ...fields.complianceConfig,
                eWayBillEnabled: event.target.checked,
                eWayBillMode: event.target.checked
                  ? (fields.complianceConfig?.eWayBillMode && fields.complianceConfig.eWayBillMode !== "none"
                      ? fields.complianceConfig.eWayBillMode
                      : "manual_portal")
                  : "none",
              })
            }
          />
        </div>
        {fields.complianceConfig?.eWayBillEnabled && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <Select
              label="E-Way Bill workflow"
              value={fields.complianceConfig.eWayBillMode || "manual_portal"}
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
            <Input
              label="Inter-state threshold (INR)"
              type="number"
              min={0}
              value={String(Math.round((fields.complianceConfig.eWayInterstateThresholdPaise ?? 5000000) / 100))}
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
              value={String(Math.round((fields.complianceConfig.eWayIntrastateThresholdPaise ?? 5000000) / 100))}
              onChange={event =>
                set("complianceConfig", {
                  ...fields.complianceConfig,
                  eWayIntrastateThresholdPaise: Math.max(0, Math.round(Number(event.target.value || 0) * 100)),
                })
              }
            />
          </div>
        )}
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
      <Select label="Minimum HSN digits" value={String(fields.minimumHsnDigits)} onChange={event => set("minimumHsnDigits", Number(event.target.value))} options={[4, 6, 8].map(value => ({ value: String(value), label: String(value) }))} />
      <Checkbox label="Counter prices include tax" checked={fields.pricesIncludeTax} onChange={event => set("pricesIncludeTax", event.target.checked)} />
      <Checkbox label="This issuer requires electronic invoice reporting" checked={fields.electronicReportingRequired} onChange={event => set("electronicReportingRequired", event.target.checked)} />
      {(!fields.pricesIncludeTax || fields.electronicReportingRequired) && <p className="text-sm">These declared requirements block this pharmacy document path. Saving retains the actual requirements.</p>}
      <Checkbox label="I confirm these branch details and the actual review reference" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
      <Button type="submit" size="sm" loading={saving} disabled={!confirmed || !fields.registration}>Save branch issuer details</Button>
    </fieldset>
  </form>;
}
