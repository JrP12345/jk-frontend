"use client";

import { Input, Select, Toggle } from "@/components/ui";
import type { CommercialPricing, ProductRates, SaaSPlan } from "@/services/billing.service";

const emptyRates = (): ProductRates => ({ clinicPaise: 0, pharmacyPaise: 0, pharmacyAddonPaise: 0, extraDoctorPaise: 0, additionalPharmacyPaise: null });
export const initialProductPricing = (): CommercialPricing => ({ revision: 1, monthly: emptyRates(), taxMode: "inclusive", taxRateBps: 0, includedDoctors: 0, doctorsPerAdditionalClinic: 0 });
const rates: Array<{ key: keyof ProductRates; label: string }> = [
  { key: "clinicPaise", label: "Clinic location" }, { key: "pharmacyPaise", label: "Standalone pharmacy" },
  { key: "pharmacyAddonPaise", label: "Pharmacy at a clinic" }, { key: "extraDoctorPaise", label: "Additional doctor seat" }, { key: "additionalPharmacyPaise", label: "Additional pharmacy branch" },
];
export function ProductRateField({ plan, onChange, period, rate, error }: {
  plan: Partial<SaaSPlan>;
  onChange: (plan: Partial<SaaSPlan>) => void;
  period: "monthly" | "annual";
  rate: typeof rates[number];
  error?: string;
}) {
  const pricing = plan.commercialPricing;
  const current = pricing?.[period];
  if (!pricing || !current) return null;
  const optional = rate.key === "additionalPharmacyPaise";
  const value = current[rate.key];
  return <Input name={`commercialPricing.${period}.${rate.key}`}
    label={`${period === "monthly" ? "Monthly" : "Annual"} ${rate.label.toLowerCase()} (INR)`}
    type="number" min="0" max="1000000000" step="0.01" required={!optional}
    value={value == null || !Number.isFinite(value) ? "" : value / 100}
    error={error}
    hint={optional ? "Blank makes additional pharmacy branches unavailable. Enter 0 to offer them free." : undefined}
    onChange={event => {
      const amount = optional && !event.target.value ? null : Math.round(event.target.valueAsNumber * 100);
      onChange({ ...plan, commercialPricing: { ...pricing, [period]: { ...current, [rate.key]: amount } } });
    }} />;
}

export function ProductPlanFields({ plan, onChange, pharmacyFirst, errors }: {
  plan: Partial<SaaSPlan>;
  onChange: (plan: Partial<SaaSPlan>) => void;
  pharmacyFirst: boolean;
  errors: Record<string, string>;
}) {
  const pricing = plan.commercialPricing || initialProductPricing();
  const update = (changes: Partial<CommercialPricing>) => onChange({ ...plan, commercialPricing: { ...pricing, ...changes }, currency: "INR" });
  return <div className="space-y-4 border-t border-border pt-4">
    <p className="text-sm leading-relaxed text-text-secondary">A rate of ₹0 offers that product free. Paid activation takes place separately from the trial.</p>
    <Select label="Base tier for product capacity" value={plan.legacyTier || "starter"} options={[{ value: "starter", label: "Starter" }, { value: "professional", label: "Pro" }, { value: "enterprise", label: "Enterprise" }]} onChange={event => onChange({ ...plan, legacyTier: event.target.value as SaaSPlan["legacyTier"] })} />
    {(["monthly", ...(pricing.annual ? ["annual"] as const : [])] as const).map(period => <fieldset key={period} className="space-y-3">
      <legend className="text-sm font-medium">{period === "monthly" ? "Monthly prices" : "Annual prices"}</legend>
      <div className="grid gap-4 sm:grid-cols-2">{rates.filter(rate => !pharmacyFirst ||
        rate.key === "additionalPharmacyPaise" || period === "annual" && rate.key === "pharmacyPaise").map(rate =>
        <ProductRateField key={rate.key} plan={plan} onChange={onChange} period={period} rate={rate} error={errors[`commercialPricing.${period}.${rate.key}`]} />
      )}</div>
    </fieldset>)}
    <Toggle label="Configure annual product prices" checked={Boolean(pricing.annual)} onChange={checked => update({ annual: checked ? emptyRates() : null })} />
    <div className="grid gap-4 sm:grid-cols-2">
      <Select label="Product tax treatment" value={pricing.taxMode} options={[{ value: "inclusive", label: "Prices include tax" }, { value: "exclusive", label: "Tax added to prices" }]} onChange={event => update({ taxMode: event.target.value as CommercialPricing["taxMode"] })} />
      <Input name="commercialPricing.taxRateBps" error={errors["commercialPricing.taxRateBps"]} label="Product tax rate (%)" type="number" min="0" max="100" step="0.01" required value={Number.isFinite(pricing.taxRateBps) ? pricing.taxRateBps / 100 : ""} onChange={event => update({ taxRateBps: Math.round(event.target.valueAsNumber * 100) })} />
      {!pharmacyFirst && <>
        <Input name="commercialPricing.includedDoctors" error={errors["commercialPricing.includedDoctors"]} label="Doctors included per first clinic" type="number" min="0" max="1000" step="1" required value={Number.isFinite(pricing.includedDoctors) ? pricing.includedDoctors : ""} onChange={event => update({ includedDoctors: event.target.valueAsNumber })} />
        <Input name="commercialPricing.doctorsPerAdditionalClinic" error={errors["commercialPricing.doctorsPerAdditionalClinic"]} label="Doctors included per additional clinic" type="number" min="0" max="1000" step="1" required value={Number.isFinite(pricing.doctorsPerAdditionalClinic) ? pricing.doctorsPerAdditionalClinic : ""} onChange={event => update({ doctorsPerAdditionalClinic: event.target.valueAsNumber })} />
      </>}
    </div>
  </div>;
}
