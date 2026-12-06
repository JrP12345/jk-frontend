"use client";

import { useRef, useState, type FormEvent } from "react";
import { Alert, Button, Input, Modal, Select, Toggle } from "@/components/ui";
import { apiErrorMessage } from "@/lib/apiError";
import { formatCurrency } from "@/lib/currency";
import { billingService, type SaaSPlan } from "@/services/billing.service";
import { initialProductPricing, ProductPlanFields, ProductRateField } from "./ProductPlanFields";

const defaultPlan: Partial<SaaSPlan> = {
  name: "", slug: "", description: "", monthlyPrice: 1999, annualPrice: 19990, trialDays: 15,
  status: "active", currency: "INR", isPopular: false,
  limits: { maxLocations: 1, maxDoctors: 2, maxStaff: 5, maxPatients: 500, maxAppointments: 1000, maxStorageMB: 2048 },
  features: { analytics: true, auditLogs: false, multiBranch: false, dataExport: false, apiAccess: false, aiFeatures: false },
};
const featureLabels = {
  analytics: "Advanced Analytics", auditLogs: "Audit Logging Trail",
  multiBranch: "Multi-Branch Support", aiFeatures: "Clinical AI Features",
} as const;

export function pharmacyTrialSummary(plan: Partial<SaaSPlan>) {
  const pricing = plan.commercialPricing;
  if (!pricing || !Number.isFinite(pricing.monthly.pharmacyPaise) || !Number.isFinite(pricing.taxRateBps)) return "";
  const base = pricing.monthly.pharmacyPaise;
  const total = pricing.taxMode === "inclusive" ? base : base + Math.round(base * pricing.taxRateBps / 10_000);
  return `1 pharmacy · ${plan.limits?.maxStaff ?? 0} staff · ${plan.trialDays || 0} days · ${formatCurrency(total / 100, "INR")}/month after trial`;
}

interface Props {
  initial?: SaaSPlan;
  onClose: () => void;
  onSaved: (name: string) => void;
}

const slugFrom = (name: string) => name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function AdminPlanEditor({ initial, onClose, onSaved }: Props) {
  const [plan, setPlan] = useState<Partial<SaaSPlan>>(initial || defaultPlan);
  const [kind, setKind] = useState(initial?.commercialFamily ? initial.standalonePharmacyOnly ? "pharmacy" : "location_products" : "flat");
  const [customSlug, setCustomSlug] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadingCurrent, setLoadingCurrent] = useState(false);
  const [serverError, setServerError] = useState("");
  const [stale, setStale] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const form = useRef<HTMLFormElement>(null);
  const pending = useRef(false);

  const availability = plan.rootOnlyPharmacy ? "root" : plan.selfServicePharmacy ? "public" : "none";
  const product = kind !== "flat";
  const pharmacyFirst = kind === "pharmacy";

  function changeKind(next: string) {
    setKind(next);
    setAdvanced(false);
    if (next === "flat") {
      setPlan({ ...plan, commercialFamily: undefined, commercialPricing: undefined,
        monthlyPrice: defaultPlan.monthlyPrice, annualPrice: defaultPlan.annualPrice,
        selfServicePharmacy: false, rootOnlyPharmacy: false, standalonePharmacyOnly: false, limits: { ...plan.limits!, maxDoctors: 2 } });
      return;
    }
    setPlan({ ...plan, currency: "INR", commercialFamily: "location_products", legacyTier: "starter",
      commercialPricing: plan.commercialPricing || initialProductPricing(), monthlyPrice: 0, annualPrice: 0,
      selfServicePharmacy: false, rootOnlyPharmacy: next === "pharmacy", standalonePharmacyOnly: next === "pharmacy",
      limits: { ...plan.limits!, ...(next === "pharmacy" ? { maxLocations: 1, maxDoctors: 0 } : { maxDoctors: 2 }) } });
  }

  function showErrors(next: Record<string, string>, message: string) {
    setErrors(next);
    setServerError(message);
    if (Object.keys(next).some(key => !["name", "slug", "description", "trialDays", "maxStaff"].includes(key))) setAdvanced(true);
    requestAnimationFrame(() => {
      const first = Object.keys(next)[0];
      const target = first ? form.current?.elements.namedItem(first) : form.current?.querySelector("[data-plan-error]");
      if (target instanceof HTMLElement) target.focus();
    });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || stale) return;
    const name = plan.name?.trim() || "";
    const slug = plan.slug?.trim() || "";
    const description = plan.description?.trim() || "";
    const next: Record<string, string> = {};
    if (!name) next.name = "Enter a plan name.";
    if (!slug) next.slug = "Enter a slug.";
    if (!description) next.description = "Enter a short plan description.";
    if (availability !== "none" && !plan.trialDays) next.trialDays = "Enter at least one day for a pharmacy trial.";
    if (availability !== "none" && !plan.limits?.maxStaff) next.maxStaff = "Allow at least one staff seat for a pharmacy trial.";
    if (availability !== "none" && !plan.limits?.maxLocations) next.maxLocations = "Allow at least one location for a pharmacy trial.";
    if (Object.keys(next).length) return showErrors(next, "Review the highlighted fields.");
    setErrors({});
    setServerError("");
    pending.current = true;
    setSaving(true);
    try {
      await billingService.adminUpsertPlan({ ...plan, name, slug, description });
      onSaved(name);
    } catch (error) {
      const data = (error as { response?: { data?: { details?: { fields?: Record<string, string>; code?: string } } } })?.response?.data;
      if (data?.details?.code === "PLAN_CHANGED") setStale(true);
      showErrors(data?.details?.fields ?? {}, apiErrorMessage(error, "The plan could not be saved. Check the plan list before trying again."));
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  async function reloadVersion() {
    if (loadingCurrent) return;
    setLoadingCurrent(true);
    try {
      const current = (await billingService.adminGetPlans()).find(item => item.id === plan.id);
      if (!current) {
        setServerError("This plan is no longer available. Close the editor to return to the plan list.");
        return;
      }
      setPlan(current);
      setStale(false);
      setErrors({});
      setServerError("");
    } catch (error) {
      setServerError(apiErrorMessage(error, "The saved plan could not be loaded."));
    } finally {
      setLoadingCurrent(false);
    }
  }

  const limits = ([
    ["maxLocations", "Max Locations", 100],
    ["maxDoctors", "Max Doctors", 10_000],
    ["maxPatients", "Max Patients", Number.MAX_SAFE_INTEGER],
  ] as const).filter(([key]) => !(pharmacyFirst && key === "maxDoctors")).map(([key, label, max]) => <Input key={key} label={label} name={key} type="number" min={0} max={max} step={1} required
    value={Number.isFinite(plan.limits?.[key]) ? plan.limits?.[key] : ""} error={errors[key]}
    onChange={event => setPlan({ ...plan, limits: { ...plan.limits!, [key]: event.target.valueAsNumber } })} />);

  return <Modal open onClose={onClose} title={initial ? "Edit plan" : "Create plan"} size="lg" busy={saving || loadingCurrent}
    closeOnOverlay={false}
    footer={<div className="flex flex-wrap items-center justify-end gap-2">
      <Button variant="outline" disabled={saving || loadingCurrent} onClick={onClose}>Cancel</Button>
      <Button type="submit" form="admin-plan-form" loading={saving} disabled={stale || loadingCurrent}>Save plan</Button>
    </div>}>
    <form id="admin-plan-form" ref={form} onSubmit={save} className="space-y-4">
      {serverError && <div data-plan-error tabIndex={-1}><Alert variant="error" title="Plan could not be saved"
        action={stale && <Button variant="outline" size="sm" loading={loadingCurrent} onClick={() => void reloadVersion()}>Discard draft and reload</Button>}>
        {serverError}
      </Alert></div>}
      <Select label="Plan pricing model" value={kind} disabled={Boolean(initial)}
        options={[{ value: "flat", label: "Flat subscription" }, { value: "pharmacy", label: "Standalone pharmacy" },
          { value: "location_products", label: "Clinic or mixed locations" }]}
        onChange={event => changeKind(event.target.value)} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Input name="name" label="Plan Name *" required maxLength={200} value={plan.name || ""} error={errors.name}
          onChange={event => setPlan({ ...plan, name: event.target.value, ...(!initial && !customSlug && { slug: slugFrom(event.target.value) }) })} />
        <Input name="slug" label="Slug Identifier *" required readOnly={Boolean(initial)} maxLength={100}
          pattern="[a-z0-9]+(?:-[a-z0-9]+)*" value={plan.slug || ""} error={errors.slug}
          hint={initial ? "Fixed after creation." : "Lowercase letters, numbers and hyphens."}
          onChange={event => { setCustomSlug(true); setPlan({ ...plan, slug: event.target.value.toLowerCase().replace(/\s+/g, "-") }); }} />
      </div>
      <Input name="description" label="Description" required value={plan.description || ""} error={errors.description}
        onChange={event => setPlan({ ...plan, description: event.target.value })} />
      <div className="grid gap-4 sm:grid-cols-2">
        {pharmacyFirst && <ProductRateField plan={plan} onChange={setPlan} period="monthly" rate={{ key: "pharmacyPaise", label: "Standalone pharmacy" }}
          error={errors["commercialPricing.monthly.pharmacyPaise"]} />}
        {!product && (["monthlyPrice", "annualPrice"] as const).map((key, index) => <Input key={key} name={key}
          label={index ? "Annual Price (INR) *" : "Monthly Price (INR) *"} type="number" min={0} step={0.01} required
          value={Number.isFinite(plan[key]) ? plan[key] : ""} error={errors[key]}
          onChange={event => setPlan({ ...plan, [key]: event.target.valueAsNumber })} />)}
        <Input name="trialDays" label="Default Trial Days" type="number" min={availability === "none" ? 0 : 1} max={365} step={1} required
          value={Number.isFinite(plan.trialDays) ? plan.trialDays : ""} error={errors.trialDays}
          onChange={event => setPlan({ ...plan, trialDays: event.target.valueAsNumber })} />
        <Input name="maxStaff" label="Max Staff" type="number" min={availability === "none" ? 0 : 1} max={10_000} step={1} required
          value={Number.isFinite(plan.limits?.maxStaff) ? plan.limits?.maxStaff : ""} error={errors.maxStaff}
          onChange={event => setPlan({ ...plan, limits: { ...plan.limits!, maxStaff: event.target.valueAsNumber } })} />
      </div>
      {product && <Select label="Pharmacy trial availability" value={availability}
        options={[{ value: "none", label: "Unavailable for new pharmacy trials" }, { value: "root", label: "Root-assisted only" }, { value: "public", label: "Public signup and Root-assisted" }]}
        hint={availability === "root" ? "Root can select this offer in Add organization. It is hidden from public signup and pricing." :
          availability === "public" ? "This offer appears in public pharmacy signup and in Root’s Add organization form." : "This plan will not appear in the pharmacy trial picker."}
        onChange={event => setPlan({ ...plan, rootOnlyPharmacy: event.target.value === "root", selfServicePharmacy: event.target.value === "public" })} />}
      {product && availability !== "none" && <p className="rounded-lg bg-surface-alt p-3 text-sm text-text-secondary" aria-live="polite">
        {pharmacyTrialSummary(plan)}
      </p>}
      {product && !pharmacyFirst && <ProductPlanFields plan={plan} onChange={setPlan} pharmacyFirst={false} errors={errors} />}
      <details open={advanced} onToggle={event => setAdvanced(event.currentTarget.open)} className="border-t border-border pt-2"
        onInvalidCapture={() => setAdvanced(true)}>
        <summary className="cursor-pointer rounded py-2 text-sm font-medium text-text">Advanced settings</summary>
        {pharmacyFirst && <ProductPlanFields plan={plan} onChange={setPlan} pharmacyFirst errors={errors} />}
        <div className="grid gap-4 py-3 sm:grid-cols-2">{limits}</div>
        <div className="grid gap-3 border-t border-border pt-3 sm:grid-cols-2">
          {(Object.keys(featureLabels) as Array<keyof typeof featureLabels>).map(key => <Toggle key={key} label={featureLabels[key]}
            checked={Boolean(plan.features?.[key])}
            onChange={checked => setPlan({ ...plan, features: { ...plan.features!, [key]: checked } })} />)}
        </div>
      </details>
    </form>
  </Modal>;
}
