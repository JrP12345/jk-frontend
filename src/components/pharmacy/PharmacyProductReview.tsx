"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, Badge, Button, Card, CardDescription, CardTitle, Checkbox, DatePicker, Input, Select, Spinner } from "@/components/ui";
import Modal from "@/components/queue/QueueDialog";
import { apiErrorMessage } from "@/lib/apiError";
import { authScopeKey } from "@/lib/authScope";
import { hasPharmacySettingsAccess } from "@/lib/pharmacyCapabilities";
import { readProductReview, saleClassifications, saveSaleReview, saveTaxReview, type ProductReview, type SaleClassification, type SaleReviewInput, type SpecialtyMode, type TaxReviewInput, type TaxTreatment } from "@/lib/pharmacyProductReview";
import { configureMedicineSpecialtyProfile } from "@/lib/pharmacyPhase7";
import { optionalProductReviewNote } from "@/lib/pharmacyProductReview";
import { useAuthStore } from "@/store/authStore";

interface Props { medicineId: string; locationId: string; onClose: () => void; onReviewed: () => void }
export function PharmacyProductReview(props: Props) {
  const scope = authScopeKey(useAuthStore(state => state.user));
  const [reload, setReload] = useState(0);
  return <ReviewSession key={`${scope}:${props.locationId}:${props.medicineId}:${reload}`} {...props} onReload={() => setReload(value => value + 1)} />;
}

function ReviewSession({ medicineId, locationId, onClose, onReviewed, onReload }: Props & { onReload: () => void }) {
  const user = useAuthStore(state => state.user), scope = authScopeKey(user);
  const canReview = hasPharmacySettingsAccess(user);
  const [product, setProduct] = useState<ProductReview | null>(null), [loading, setLoading] = useState(canReview);
  const [saving, setSaving] = useState<"sale" | "tax" | "specialty" | null>(null), [error, setError] = useState(""), [notice, setNotice] = useState(""), [advisory, setAdvisory] = useState("");
  const alive = useRef(true), lock = useRef(false), followupRead = useRef<AbortController | null>(null);
  const current = () => alive.current && authScopeKey(useAuthStore.getState().user) === scope && hasPharmacySettingsAccess(useAuthStore.getState().user);
  useEffect(() => {
    alive.current = true;
    const controller = new AbortController();
    if (canReview) readProductReview(medicineId, locationId, controller.signal).then(result => {
      if (alive.current && !controller.signal.aborted && authScopeKey(useAuthStore.getState().user) === scope) setProduct(result);
    }).catch(failure => {
      if (alive.current && !controller.signal.aborted && authScopeKey(useAuthStore.getState().user) === scope) setError(apiErrorMessage(failure, "Product details could not be loaded. Reload before reviewing."));
    }).finally(() => { if (alive.current && !controller.signal.aborted && authScopeKey(useAuthStore.getState().user) === scope) setLoading(false); });
    return () => { alive.current = false; controller.abort(); followupRead.current?.abort(); };
  }, [medicineId, locationId, canReview, scope]);

  async function save(kind: "sale" | "tax", input: SaleReviewInput | TaxReviewInput) {
    if (lock.current || !product || !current()) return;
    lock.current = true; setSaving(kind); setError(""); setNotice(""); setAdvisory("");
    try {
      let nextAdvisory = "";
      if (kind === "sale") await saveSaleReview(product, input as SaleReviewInput);
      else {
        const res = await saveTaxReview(product, input as TaxReviewInput);
        nextAdvisory = res.gstRateAdvisory || "";
      }
      if (!current()) return;
      const controller = new AbortController(); followupRead.current = controller;
      const updated = await readProductReview(medicineId, locationId, controller.signal);
      if (current()) { setProduct(updated); setNotice(`${kind === "sale" ? "Sale classification" : "Tax classification"} review saved.`); setAdvisory(nextAdvisory); onReviewed(); }
    } catch (failure) {
      if (current()) {
        setProduct(null);
        setError(`${apiErrorMessage(failure, "The review save could not be confirmed.")} Reload product details to check the saved result before submitting another review.`);
      }
    } finally { lock.current = false; if (current()) setSaving(null); }
  }
  const saleReviewed = Boolean(product && product.dispensingRevision > 0 && product.saleReview?.scheduleType === product.scheduleType);
  const taxReviewed = Boolean(product && product.taxRevision > 0 && product.taxReview?.hsnCode === product.hsnCode && product.taxReview?.gstRate === product.gstRate);
  const isOrdinaryCounter = Boolean(product && ["general", "otc", "schedule_g"].includes(product.scheduleType));
  const referenceAlert = product?.referenceStatus && product.referenceStatus !== "current"
    ? product.referenceStatus === "reference_updated"
      ? `Shared catalogue source updated (v${product.latestGlobalRevision ?? "?"} vs adopted v${product.globalProductRevision ?? "?"}). Verify composition, pack and classification against the current source.`
      : `Shared catalogue source status is "${product.referenceStatus.replaceAll("_", " ")}". Confirm continued dispensing and regulatory compliance.`
    : "";
  return <Modal fitContent open presentation="sheet" title="Review product" description={product?.name || "Sale and tax classification"} onClose={onClose} busy={Boolean(saving)} size="lg" footer={<Button size="sm" variant="outline" disabled={Boolean(saving)} onClick={onClose}>Close product review</Button>}>
    <div className="space-y-4">
      {!canReview && <Alert variant="warning" title="Administrator review required">An organization administrator must review this product. No changes have been made.</Alert>}
      {loading && <div role="status" className="flex items-center gap-2 py-2 text-sm text-text-secondary"><Spinner size="sm" /><span>Loading product review details...</span></div>}
      {error && <Alert variant="error" title="Product review needs attention" action={canReview ? <Button size="xs" variant="outline" disabled={loading || Boolean(saving)} onClick={onReload}>Reload product details</Button> : undefined}>{error}</Alert>}
      {notice && <Alert variant="success" title="Review saved">{notice}</Alert>}
      {advisory && <Alert variant="warning" title="GST Notification 9/2025 advisory">{advisory}</Alert>}
      {referenceAlert && <Alert variant="warning" title="Shared catalogue reference check">{referenceAlert}</Alert>}
      {product && <>
        {(product.composition || product.genericName || product.marketer || product.manufacturer) && (
          <div className="rounded-lg border border-border/60 bg-surface-alt/30 px-3 py-2 text-xs text-text-secondary">
            <div><strong className="text-text">{product.composition || product.genericName}</strong></div>
            {(product.manufacturer || product.marketer) && (
              <div>{[product.manufacturer ? `Mfr: ${product.manufacturer}` : "", product.marketer ? `Mkt: ${product.marketer}` : ""].filter(Boolean).join(" · ")}</div>
            )}
          </div>
        )}
        {!product.hasUnits && <Alert variant="warning" title="Product units are missing">In Inventory, use Edit medicine → Units & codes to configure units. Classification review does not configure product units.</Alert>}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-surface-alt/40 px-3 py-2.5">
          <p className="min-w-0 flex-1 text-xs leading-relaxed text-text-secondary">Review each classification against your source information. Saving one review does not complete the other or change stock quantities.</p>
          {canReview && <Button size="xs" variant="outline" disabled={loading || Boolean(saving)} onClick={onReload}>Reload product details</Button>}
        </div>
        <Card contentClassName="gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><CardTitle>Sale classification</CardTitle><Badge variant={saleReviewed ? "success" : "warning"}>{saleReviewed ? "Reviewed" : "Review required"}</Badge></div>
          <CardDescription>Only reviewed General, OTC, or Schedule G products can use ordinary counter checkout. Restricted classifications require their authorized supply workflow.</CardDescription>
          <SaleForm key={`${product.id}:${product.dispensingRevision}`} product={product} disabled={Boolean(saving)} saving={saving === "sale"} onSave={input => save("sale", input)} />
        </Card>
        <Card contentClassName="gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><CardTitle>Tax classification</CardTitle><Badge variant={taxReviewed ? "success" : "warning"}>{taxReviewed ? "Reviewed" : "Review required"}</Badge></div>
          <CardDescription>Confirm the HSN, document unit code and tax treatment. Existing batches retain their saved tax details; this review does not rewrite them.</CardDescription>
          <TaxForm key={`${product.id}:${product.taxRevision}`} product={product} disabled={Boolean(saving)} saving={saving === "tax"} onSave={input => save("tax", input)} />
        </Card>
        <Card contentClassName="gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><CardTitle>Specialty &amp; regulatory mode</CardTitle><Badge variant={product.specialtyProfile?.mode && product.specialtyProfile.mode !== "standard" ? "info" : "neutral"}>{product.specialtyProfile?.mode || "standard"}</Badge></div>
          <CardDescription>Configure veterinary withdrawal warnings, AYUSH systems, LTC blister cycles, compounding BUD, or nuclear/radiopharmacy validation.</CardDescription>
          <SpecialtyForm
            key={`${product.id}:${product.specialtyProfile?.mode || "standard"}`}
            product={product}
            disabled={Boolean(saving)}
            saving={saving === "specialty"}
            onSave={async payload => {
              if (lock.current || !current()) return;
              lock.current = true; setSaving("specialty"); setError(""); setNotice("");
              try {
                await configureMedicineSpecialtyProfile(product.id, { locationId, ...payload });
                const controller = new AbortController(); followupRead.current = controller;
                const updated = await readProductReview(medicineId, locationId, controller.signal);
                if (current()) { setProduct(updated); setNotice("Specialty profile saved."); onReviewed(); }
              } catch (failure) {
                if (current()) setError(apiErrorMessage(failure, "Specialty profile save could not be confirmed."));
              } finally { lock.current = false; if (current()) setSaving(null); }
            }}
          />
        </Card>
        {saleReviewed && !isOrdinaryCounter && <Alert variant="info" title="Restricted product">The sale review is recorded. This classification remains unavailable in ordinary Counter sale.</Alert>}
        {saleReviewed && taxReviewed && isOrdinaryCounter && product.hasUnits && <p role="status" className="text-sm text-text-secondary">Both product reviews are recorded. Counter checkout will recheck branch access, issuer settings, batch classification and available stock.</p>}
      </>}
    </div>
  </Modal>;
}

const saleLabel = (value: SaleClassification) => {
  if (value === "general") return "General — ordinary counter sale";
  if (value === "otc") return "OTC — ordinary counter sale";
  if (value === "schedule_g") return "Schedule g — medical supervision";
  return value.replaceAll("_", " ").replace(/^./, char => char.toUpperCase());
};

function SaleForm({ product, disabled, saving, onSave }: { product: ProductReview; disabled: boolean; saving: boolean; onSave: (input: SaleReviewInput) => Promise<void> }) {
  const [classification, setClassification] = useState(product.scheduleType);
  const [requiresScheduleC, setRequiresScheduleC] = useState(Boolean(product.requiresScheduleC));
  const [scheduleCEdited, setScheduleCEdited] = useState(false);
  const noteOptional = optionalProductReviewNote(product, classification, requiresScheduleC);
  const [reference, setReference] = useState(""), [confirmed, setConfirmed] = useState(false);
  return <form aria-label="Sale classification review" onSubmit={event => { event.preventDefault(); if (!disabled && confirmed && classification && (noteOptional || reference.trim().length >= 3)) void onSave({ scheduleType: classification, ...(scheduleCEdited ? { requiresScheduleC } : {}), reviewReference: reference }); }}>
    <fieldset disabled={disabled} className="space-y-4">
      <Select label="Sale classification *" required value={classification} onChange={event => { setClassification(event.target.value as SaleClassification); setConfirmed(false); }} options={[{ value: "", label: "Choose classification" }, ...saleClassifications.map(value => ({ value, label: saleLabel(value) }))]} />
      <Checkbox label="Requires Schedule C / C1 biologicals endorsement (Form 21 / 21B)" checked={requiresScheduleC} onChange={event => { setRequiresScheduleC(event.target.checked); setScheduleCEdited(true); setConfirmed(false); }} />
      <Input label={noteOptional ? "Sale review note (optional)" : "Sale review reference *"} required={!noteOptional} minLength={noteOptional ? undefined : 3} maxLength={500} value={reference} onChange={event => setReference(event.target.value)} />
      {product.saleReview && <p className="break-words text-xs text-text-secondary">Previous reference: {product.saleReview.reviewReference}</p>}
      <Checkbox label="I confirm the sale classification" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
      <Button type="submit" loading={saving} disabled={!confirmed || !classification || !noteOptional && reference.trim().length < 3}>Save sale review</Button>
    </fieldset>
  </form>;
}

function TaxForm({ product, disabled, saving, onSave }: { product: ProductReview; disabled: boolean; saving: boolean; onSave: (input: TaxReviewInput) => Promise<void> }) {
  const noteOptional = optionalProductReviewNote(product);
  const [hsn, setHsn] = useState(product.taxReview?.hsnCode || product.hsnCode), [unit, setUnit] = useState(product.taxReview?.unitCode || "");
  const [rate, setRate] = useState(String(product.taxReview?.gstRate ?? product.gstRate ?? "")), [treatment, setTreatment] = useState<TaxTreatment | "">(product.taxReview?.treatment || "");
  const [effectiveFrom, setEffectiveFrom] = useState(product.taxReview?.effectiveFrom || "");
  const [reference, setReference] = useState(""), [confirmed, setConfirmed] = useState(false), [error, setError] = useState("");
  const edit = (update: () => void) => { update(); setConfirmed(false); setError(""); };
  const gstNumCheck = Number(rate);
  const showCbicWarning = /^300[34]/.test(hsn.trim()) && treatment === "taxable" && gstNumCheck === 12 && (!effectiveFrom.trim() || effectiveFrom.trim() >= "2025-09-22");
  return <form aria-label="Tax classification review" onSubmit={event => {
    event.preventDefault();
    if (disabled || !confirmed || !treatment || !rate.trim() || !noteOptional && reference.trim().length < 3) return;
    const gstRate = Number(rate);
    if (!Number.isFinite(gstRate) || gstRate < 0 || gstRate > 100 || (treatment === "taxable" ? gstRate <= 0 : gstRate !== 0)) { setError("Use a positive rate for taxable products, or zero for exempt, nil-rated, zero-rated or non-GST products."); return; }
    if (effectiveFrom.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(effectiveFrom.trim())) { setError("Effective date must use YYYY-MM-DD format."); return; }
    void onSave({ hsnCode: hsn, unitCode: unit, gstRate, treatment, ...(effectiveFrom.trim() ? { effectiveFrom: effectiveFrom.trim() } : {}), reviewReference: reference });
  }}>
    <fieldset disabled={disabled} className="space-y-4">
      {error && <Alert variant="error" title="Check tax rate">{error}</Alert>}
      {showCbicWarning && <Alert variant="warning" title="Notification 9/2025 check">Chapter 30 formulations (HSN 3003/3004) moved from 12% to 5% GST w.e.f. 2025-09-22 (or 0% for exempted life-saving drugs). Confirm before saving 12%.</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Reviewed HSN code *" required pattern="[0-9]{4}([0-9]{2})?([0-9]{2})?" minLength={4} maxLength={8} inputMode="numeric" value={hsn} onChange={event => edit(() => setHsn(event.target.value))} hint="Use 4, 6 or 8 digits and meet your issuer's minimum." />
        <Input label="Document unit code *" required pattern="[A-Z]{3}" minLength={3} maxLength={3} value={unit} onChange={event => edit(() => setUnit(event.target.value.toUpperCase()))} hint="Three-letter document unit code from your source." />
        <Select label="Tax treatment *" required value={treatment} onChange={event => edit(() => setTreatment(event.target.value as TaxTreatment))} options={[{ value: "", label: "Choose tax treatment" }, { value: "taxable", label: "Taxable" }, { value: "exempt", label: "Exempt" }, { value: "nil_rated", label: "Nil rated" }, { value: "zero_rated", label: "Zero rated (Export / SEZ)" }, { value: "non_gst", label: "Non-GST supply" }]} />
        <Input label="Reviewed GST rate (%) *" type="number" required min={0} max={100} step="0.01" value={rate} onChange={event => edit(() => setRate(event.target.value))} hint="Positive for taxable; zero for exempt, nil-rated, zero-rated or non-GST." />
      </div>
      <DatePicker label="Effective from (optional, YYYY-MM-DD)" value={effectiveFrom} onChange={value => edit(() => setEffectiveFrom(value))} hint="Leave blank for immediate effect; set future/notification date for Sec 14 rate transitions." />
      <Input label={noteOptional ? "Tax review note (optional)" : "Tax review reference *"} required={!noteOptional} minLength={noteOptional ? undefined : 3} maxLength={500} value={reference} onChange={event => setReference(event.target.value)} />
      {product.taxReview && <p className="break-words text-xs text-text-secondary">Previous reference: {product.taxReview.reviewReference}</p>}
      {product.taxReview?.taxRateHistory?.length ? (
        <div className="rounded-lg border border-border/60 bg-surface-alt/30 p-2.5 text-xs">
          <div className="font-medium text-text">Recorded rate history</div>
          <ul className="mt-1 space-y-1 text-text-secondary">
            {product.taxReview.taxRateHistory.slice(-5).reverse().map((h, idx) => (
              <li key={`${h.effectiveFrom}:${idx}`}>w.e.f. {h.effectiveFrom}: HSN {h.hsnCode} · {h.gstRate}% ({h.treatment}) · {h.reviewReference}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <Checkbox label="I confirm the tax classification" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
      <Button type="submit" loading={saving} disabled={!confirmed || !treatment || !rate.trim() || !noteOptional && reference.trim().length < 3}>Save tax review</Button>
    </fieldset>
  </form>;
}

function SpecialtyForm({ product, disabled, saving, onSave }: { product: ProductReview; disabled: boolean; saving: boolean; onSave: (payload: Record<string, unknown>) => Promise<void> }) {
  const existing = product.specialtyProfile;
  const [mode, setMode] = useState<SpecialtyMode>(existing?.mode || "standard");
  const [species, setSpecies] = useState(existing?.species || "");
  const [withdrawalDays, setWithdrawalDays] = useState(existing?.withdrawalPeriodDays !== undefined ? String(existing.withdrawalPeriodDays) : "");
  const [ayushSystem, setAyushSystem] = useState(existing?.ayushSystem || "ayurveda");
  const [cycleDays, setCycleDays] = useState(existing?.blisterCycleDays !== undefined ? String(existing.blisterCycleDays) : "28");
  const [budHours, setBudHours] = useState(existing?.beyondUseHours !== undefined ? String(existing.beyondUseHours) : "72");
  const [halfLifeHours, setHalfLifeHours] = useState(existing?.isotopeHalfLifeHours !== undefined ? String(existing.isotopeHalfLifeHours) : "");
  const [initialMbq, setInitialMbq] = useState(existing?.initialActivityMbq !== undefined ? String(existing.initialActivityMbq) : "");
  const [validated, setValidated] = useState(Boolean(existing?.professionalValidation?.validated));
  const [validatedRef, setValidatedRef] = useState(existing?.professionalValidation?.validatedByRef || "");

  return (
    <form
      aria-label="Specialty profile configuration"
      onSubmit={event => {
        event.preventDefault();
        if (disabled) return;
        void onSave({
          mode,
          ...(mode === "veterinary" ? { species: species.trim(), withdrawalPeriodDays: Number(withdrawalDays || 0) } : {}),
          ...(mode === "ayush" ? { ayushSystem } : {}),
          ...(mode === "ltc_blister" ? { blisterCycleDays: Number(cycleDays || 28) } : {}),
          ...(mode === "compounding" ? { beyondUseHours: Number(budHours || 72) } : {}),
          ...(mode === "radiopharmacy" ? { isotopeHalfLifeHours: Number(halfLifeHours || 0), initialActivityMbq: Number(initialMbq || 0) } : {}),
          validated,
          ...(validatedRef.trim() ? { validatedByRef: validatedRef.trim() } : {}),
        });
      }}
    >
      <fieldset disabled={disabled} className="space-y-3">
        <Select
          size="sm"
          label="Specialty dispensing mode"
          value={mode}
          onChange={e => setMode(e.target.value as SpecialtyMode)}
          options={[
            { value: "standard", label: "Standard Allopathic Medicine" },
            { value: "veterinary", label: "Veterinary & Livestock Product" },
            { value: "ayush", label: "AYUSH / Herbal / Homeopathy" },
            { value: "ltc_blister", label: "Long-Term Care (LTC) Blister Cycle" },
            { value: "compounding", label: "Compounding (503A/503B)" },
            { value: "radiopharmacy", label: "Radiopharmacy / Nuclear Medicine" },
          ]}
        />
        {mode === "veterinary" && (
          <div className="grid gap-2 sm:grid-cols-2">
            <Input size="sm" label="Target species" value={species} placeholder="e.g. Cattle / Canine" onChange={e => setSpecies(e.target.value)} />
            <Input size="sm" label="Food-animal withdrawal (days)" type="number" min={0} value={withdrawalDays} onChange={e => setWithdrawalDays(e.target.value)} />
          </div>
        )}
        {mode === "ayush" && (
          <Select
            size="sm"
            label="AYUSH system"
            value={ayushSystem}
            onChange={e => setAyushSystem(e.target.value)}
            options={[
              { value: "ayurveda", label: "Ayurveda" },
              { value: "unani", label: "Unani" },
              { value: "siddha", label: "Siddha" },
              { value: "homeopathy", label: "Homeopathy" },
            ]}
          />
        )}
        {mode === "ltc_blister" && (
          <Input size="sm" label="Blister pack cycle (days)" type="number" min={1} max={90} value={cycleDays} onChange={e => setCycleDays(e.target.value)} />
        )}
        {mode === "compounding" && (
          <Input size="sm" label="Beyond-Use Date (hours)" type="number" min={1} max={4320} value={budHours} onChange={e => setBudHours(e.target.value)} />
        )}
        {mode === "radiopharmacy" && (
          <div className="grid gap-2 sm:grid-cols-2">
            <Input size="sm" label="Isotope half-life (hours)" type="number" step="0.01" min={0.01} value={halfLifeHours} onChange={e => setHalfLifeHours(e.target.value)} />
            <Input size="sm" label="Calibrated activity (MBq)" type="number" step="0.1" min={0.1} value={initialMbq} onChange={e => setInitialMbq(e.target.value)} />
          </div>
        )}
        {["compounding", "radiopharmacy"].includes(mode) && (
          <div className="space-y-2 rounded-lg border border-border/70 p-2.5">
            <Checkbox label="Professional specialist validation completed" checked={validated} onChange={e => setValidated(e.target.checked)} />
            <Input size="sm" label="Specialist / RPh / AERB licence ref" value={validatedRef} onChange={e => setValidatedRef(e.target.value)} />
          </div>
        )}
        <Button type="submit" size="sm" loading={saving} disabled={validated && validatedRef.trim().length < 3}>
          Save specialty profile
        </Button>
      </fieldset>
    </form>
  );
}
