"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import api from "@/lib/api";
import { facilityTypeOptions } from "@/lib/facility";
import { Alert, Button, ImageUpload, Input, Modal, Select, Checkbox } from "@/components/ui";
import { saveWithBranding } from "@/services/organization.service";
import { COUNTRIES, countryOptions, type CountryCode } from "@/lib/countries";
import { readAssistedPharmacyTrials, type PharmacyTrialOption } from "@/lib/pharmacyOnboarding";
import { formatCurrency } from "@/lib/currency";
import { billingService, type SaaSPlan } from "@/services/billing.service";
import styles from "./OrganizationManagement.module.css";

export function CreateOrganization({ open, onClose, onCreated, preferredPharmacyPlanId, setupRequestId }: { open: boolean; onClose: () => void; onCreated: (id: string, branchId?: string) => void; preferredPharmacyPlanId?: string; setupRequestId?: string }) {
  const [step, setStep] = useState(1);
  const [form, setForm] = useState({ org_name: "", city: "", address: "", phone: "", countryCode: "IN", timezone: "Asia/Kolkata", plan: "starter", trial: "default", customDays: "", admin_name: "", admin_email: "", admin_password: "", location_name: "", facilityType: preferredPharmacyPlanId ? "pharmacy" : "clinic", sendWelcomeEmail: true });
  const [logo, setLogo] = useState<File | string | null>(null);
  const [cover, setCover] = useState<File | string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [published, setPublished] = useState(false);
  const [requestState, setRequestState] = useState<"loading" | "ready" | "unavailable">(setupRequestId ? "loading" : "ready");
  const [linked, setLinked] = useState("");
  const [requestedPlanSlug, setRequestedPlanSlug] = useState("");
  const [flatPlans, setFlatPlans] = useState<SaaSPlan[] | null>(null);
  const [flatPlanId, setFlatPlanId] = useState("");
  const [flatError, setFlatError] = useState(false);
  const [flatRetry, setFlatRetry] = useState(0);
  const pharmacy = form.facilityType === "pharmacy";
  const [trials, setTrials] = useState<PharmacyTrialOption[]>([]);
  const [trialId, setTrialId] = useState("");
  const [trialsLoading, setTrialsLoading] = useState(true);
  const [trialsError, setTrialsError] = useState("");
  const [trialRead, setTrialRead] = useState(0);
  const selectedTrial = trials.find(trial => trial.id === trialId);
  const reviewedFlatPlan = flatPlans?.find(plan => plan.id === (flatPlanId || (requestedPlanSlug
    ? flatPlans.find(item => item.slug === requestedPlanSlug)?.id
    : flatPlans.length === 1 ? flatPlans[0].id : undefined)));
  useEffect(() => {
    if (!open || pharmacy) return;
    let current = true;
    void billingService.adminGetPlans().then(rows => {
      if (!current) return;
      if (!Array.isArray(rows)) throw new Error("Invalid plan list");
      setFlatPlans(rows.filter(plan => plan.status === "active" && !plan.commercialFamily));
      setFlatError(false);
    }).catch(() => { if (current) setFlatError(true); });
    return () => { current = false; };
  }, [open, pharmacy, flatRetry]);
  useEffect(() => {
    if (!setupRequestId) return;
    const controller = new AbortController();
    void api.get(`/admin/setup-requests/${encodeURIComponent(setupRequestId)}`, { signal: controller.signal }).then(response => {
      if (controller.signal.aborted) return;
      const request = response.data?.data;
      if (request?.id !== setupRequestId || typeof request.organization !== "string" || typeof request.city !== "string" ||
        typeof request.name !== "string" || typeof request.email !== "string") throw new Error("Setup request is unavailable");
      setLinked(request.organizationId || "");
      setRequestState(request.status === "closed" && !request.organizationId ? "unavailable" : "ready");
      setRequestedPlanSlug(request.planSlug || "");
      setForm(current => ({ ...current, org_name: request.organization, city: request.city, admin_name: request.name, admin_email: request.email }));
    }).catch(() => { if (!controller.signal.aborted) setRequestState("unavailable"); });
    return () => controller.abort();
  }, [setupRequestId]);
  useEffect(() => {
    if (!pharmacy) return;
    const controller = new AbortController();
    readAssistedPharmacyTrials(controller.signal, preferredPharmacyPlanId).then(rows => {
      if (controller.signal.aborted) return;
      setTrials(rows);
      const preferred = rows.find(row => row.id === preferredPharmacyPlanId);
      setTrialId(preferredPharmacyPlanId ? preferred?.id || "" : rows.length === 1 ? rows[0].id : "");
    }).catch(() => { if (!controller.signal.aborted) setTrialsError("Pharmacy trial terms could not be loaded."); })
      .finally(() => { if (!controller.signal.aborted) setTrialsLoading(false); });
    return () => controller.abort();
  }, [pharmacy, preferredPharmacyPlanId, trialRead]);
  const change = (key: keyof typeof form, value: string) => setForm((prev) => ({ ...prev, [key]: value }));
  function reloadTrials() {
    setTrials([]);
    setTrialId("");
    setTrialsError("");
    setTrialsLoading(true);
    setTrialRead(value => value + 1);
  }
  function next() {
    if (!form.org_name.trim() || !form.city.trim() || /^[0-9+\s-]{6,}$/.test(form.city.trim())) { setError("Enter an organization name and a valid city."); return; }
    if (pharmacy && (!selectedTrial || form.address.trim().length < 5 || form.phone.trim().length < 7)) { setError("Select a pharmacy trial and enter the full branch address and contact number."); return; }
    if (!pharmacy && !reviewedFlatPlan) { setError("Select an available subscription plan."); return; }
    const days = form.trial === "custom" ? Number(form.customDays) : Number(form.trial);
    if (!pharmacy && form.trial !== "default" && (!Number.isInteger(days) || days < 1 || days > 365)) { setError("Trial duration must be between 1 and 365 whole days."); return; }
    setError(""); setStep(2);
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || requestState !== "ready" || linked || (pharmacy ? !selectedTrial : !reviewedFlatPlan)) return;
    if (step === 1) { next(); return; }
    setBusy(true); setError("");
    try {
      const response = await saveWithBranding([logo, cover], undefined, ([logo_url, image_url]) => api.post("/onboarding/organization", {
        org_name: form.org_name.trim(), city: form.city.trim(), countryCode: form.countryCode,
        currency: COUNTRIES[form.countryCode as CountryCode].currency, timezone: form.timezone,
        ...(pharmacy ? { pharmacyPlanId: selectedTrial?.id, pharmacyPlanFingerprint: selectedTrial?.fingerprint } : { flatPlanId: reviewedFlatPlan?.id, trialDays: form.trial === "default" ? undefined : Number(form.trial === "custom" ? form.customDays : form.trial) }),
        address: form.address.trim() || undefined, org_phone: form.phone.trim() || undefined,
        admin_name: form.admin_name.trim(), admin_email: form.admin_email.trim().toLowerCase(), admin_password: form.admin_password,
        location_name: form.location_name.trim() || undefined, facilityType: form.facilityType, sendWelcomeEmail: form.sendWelcomeEmail,
        isPublished: published, ...(setupRequestId && { setupRequestId }),
        logo_url: logo_url || undefined, image_url: image_url || undefined,
      }, { timeout: 60000 }));
      const id = response.data?.data?.organization?.id;
      if (!id) throw new Error("Organization creation response is incomplete. Refresh the list before retrying.");
      onCreated(id, response.data?.data?.location?.id);
    } catch (err: unknown) { setError((err as { response?: { data?: { message?: string } } }).response?.data?.message || (err as Error).message || "Could not create organization"); }
    finally { setBusy(false); }
  }
  return <Modal open={open} onClose={() => { if (!busy) onClose(); }} title="Add organization" size="lg" busy={busy} closeOnOverlay={!busy} description="Create the organization, primary location and administrator." footer={<div className="grid w-full grid-cols-[auto_minmax(0,1fr)] gap-2 sm:flex sm:items-center sm:justify-between"><Button variant="outline" disabled={busy} onClick={() => step === 2 ? setStep(1) : onClose()}>{step === 2 ? "Back" : "Cancel"}</Button>{linked ? <Button onClick={() => onCreated(linked)}>Open organization</Button> : <Button type="submit" form="create-organization-form" loading={busy} disabled={busy || requestState !== "ready" || (pharmacy ? !selectedTrial : !reviewedFlatPlan)}>{step === 1 ? "Configure administrator" : "Create organization"}</Button>}</div>}>
    <ol className="mb-4 grid grid-cols-2 gap-2 text-sm" aria-label="Creation steps">{["Organization & tier", "Administrator"].map((label, index) => <li key={label} aria-current={step === index + 1 ? "step" : undefined} className={`flex min-w-0 items-center gap-2 rounded-xl border px-3 py-2 ${step === index + 1 ? "border-primary-500/30 bg-accent-subtle font-medium text-accent" : "border-border text-text-secondary"}`}><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface text-xs font-semibold" aria-hidden="true">{index + 1}</span><span className="min-w-0 [overflow-wrap:anywhere]">{label}</span></li>)}</ol>
    {error && <div className="mb-4"><Alert variant="error" title="Check organization setup">{error}</Alert></div>}
    {setupRequestId && requestState === "loading" && <p role="status">Loading setup request…</p>}
    {requestState === "unavailable" && <Alert variant="error" title="Setup request unavailable">Return to Setup requests and check its status.</Alert>}
    {linked && <Alert title="Organization already exists">This request has already been completed.</Alert>}
    <form id="create-organization-form" onSubmit={submit} className={`${styles.formContainer} space-y-4`} autoComplete="off">
      <fieldset disabled={busy || requestState !== "ready" || Boolean(linked)} className="min-w-0 space-y-4">
        {step === 1 ? <>
          <Input label="Organization name" required value={form.org_name} onChange={(e) => change("org_name", e.target.value)} />
          <Select label="Primary location type" value={form.facilityType} options={[...facilityTypeOptions]} onChange={(e) => {
            const type = e.target.value;
            if (type === "pharmacy") { setTrials([]); setTrialId(""); setTrialsError(""); setTrialsLoading(true); }
            setForm(previous => ({ ...previous, facilityType: type, ...(type === "pharmacy" ? { countryCode: "IN", timezone: "Asia/Kolkata" } : {}) }));
          }} />
          {!pharmacy && form.facilityType !== "clinic" && <p className="text-sm text-text-secondary">This location uses the clinical workspace. Review the modules for its services after creation.</p>}
          <div className={styles.fieldGrid}><Input label="City" required value={form.city} onChange={(e) => change("city", e.target.value)} /><Select label="Country" value={form.countryCode} options={pharmacy ? countryOptions.filter(option => option.value === "IN") : countryOptions} onChange={(e) => setForm({ ...form, countryCode: e.target.value, timezone: COUNTRIES[e.target.value as CountryCode].timezone })} /></div>
          <Input label="Branch address" required={pharmacy} minLength={pharmacy ? 5 : undefined} value={form.address} onChange={e => change("address", e.target.value)} />
          <Input label="Branch contact number" type="tel" required={pharmacy} minLength={pharmacy ? 7 : undefined} maxLength={30} value={form.phone} onChange={e => change("phone", e.target.value)} />
          {pharmacy ? <div className="space-y-3">
            {trialsLoading ? <p role="status">Loading pharmacy trials…</p> : trialsError ? <Alert variant="error" title="Pharmacy trials unavailable" action={<Button type="button" size="sm" variant="outline" onClick={reloadTrials}>Reload trials</Button>}>{trialsError}</Alert> : !trials.length ? <Alert variant="warning" title="No pharmacy trial is available" action={<Button type="button" size="sm" variant="outline" onClick={reloadTrials}>Reload trials</Button>}>Make an active pharmacy trial available for Root-assisted setup in <Link href="/dashboard/admin/billing" className="underline">Plans &amp; subscriptions</Link>.</Alert> : <>
              {preferredPharmacyPlanId && !trials.some(trial => trial.id === preferredPharmacyPlanId) && <Alert variant="warning" title="The linked pharmacy trial is unavailable">Review and select an available trial below.</Alert>}
              <Select label="Pharmacy product trial" value={trialId} options={[{ value: "", label: "Select a reviewed trial" }, ...trials.map(trial => ({ value: trial.id, label: trial.name }))]} onChange={e => setTrialId(e.target.value)} />
              {selectedTrial && <p className="text-sm leading-relaxed text-text-secondary">{selectedTrial.trialDays}-day trial · {formatCurrency(selectedTrial.monthlyTotalPaise / 100, selectedTrial.currency)} per month after trial · one pharmacy branch · {selectedTrial.maxStaff} staff · no doctor seats. Paid activation is separate.</p>}
              <Button type="button" variant="outline" size="sm" onClick={reloadTrials}>Reload trials</Button>
            </>}
            <p className="text-sm text-text-secondary">Review issuer details, enable the branch and add stock after creation. The administrator can configure MFA from Account security.</p>
          </div> : <>{flatError ? <Alert variant="error" title="Subscription plans unavailable" action={<Button size="sm" onClick={() => setFlatRetry(value => value + 1)}>Retry</Button>}>Reload the catalogue before selecting a plan.</Alert> : !flatPlans ? <p role="status">Loading subscription plans…</p> : !flatPlans.length && <Alert title="No active flat subscription plans">Create one in Plans &amp; subscriptions first.</Alert>}
          {requestedPlanSlug && flatPlans && !flatPlans.some(plan => plan.slug === requestedPlanSlug) && <Alert title="Requested plan unavailable">Choose an available plan to continue.</Alert>}
          <div className={styles.fieldGrid}>
          <Select label="Subscription plan" value={reviewedFlatPlan?.id || ""} options={[{ value: "", label: "Choose a plan" }, ...(flatPlans || []).map(plan => ({ value: plan.id, label: plan.name }))]} onChange={(e) => setFlatPlanId(e.target.value)} />
          <Select label="Free trial duration" value={form.trial} options={[{ value: "default", label: "Use plan default" }, { value: "7", label: "7 days" }, { value: "15", label: "15 days" }, { value: "30", label: "30 days" }, { value: "custom", label: "Custom duration" }]} onChange={(e) => change("trial", e.target.value)} />
          </div>
          {form.trial === "custom" && <Input label="Custom trial days" type="number" required min={1} max={365} step={1} value={form.customDays} onChange={(e) => change("customDays", e.target.value)} />}
          {reviewedFlatPlan && <p className="text-sm text-text-secondary">{formatCurrency(reviewedFlatPlan.monthlyPrice, reviewedFlatPlan.currency)} per month. {reviewedFlatPlan.trialDays} days by default.</p>}</>}
          <Checkbox checked={published} onChange={event => setPublished(event.target.checked)} label="Publish the primary branch on the public directory" />
          <details className="border-t border-border pt-2"><summary className="min-h-11 cursor-pointer py-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring rounded-lg">Branding and location options</summary><div className="space-y-4 pt-3"><div className={styles.fieldGrid}><ImageUpload label="Organization logo" value={logo} onChange={setLogo} /><ImageUpload label="Cover photo" value={cover} onChange={setCover} /></div><Input label="Primary location name" hint="Uses the organization name when left blank." value={form.location_name} onChange={(e) => change("location_name", e.target.value)} /><Input label="Operating timezone" required value={form.timezone} onChange={(e) => change("timezone", e.target.value)} /></div></details>
        </> : <>
          <p className="rounded-xl bg-surface-alt p-3 text-sm leading-relaxed text-text-secondary [overflow-wrap:anywhere]"><strong className="text-text">{form.org_name}</strong> · {form.city} · {pharmacy ? selectedTrial?.name : reviewedFlatPlan?.name}</p>
          <Input label="Administrator name" required value={form.admin_name} onChange={(e) => change("admin_name", e.target.value)} />
          <Input label="Administrator email" required type="email" value={form.admin_email} onChange={(e) => change("admin_email", e.target.value)} />
          <Input label="Administrator password" required type="password" autoComplete="new-password" minLength={8} hint="Use uppercase, lowercase, a number and a symbol." value={form.admin_password} onChange={(e) => change("admin_password", e.target.value)} />
          <Checkbox checked={form.sendWelcomeEmail} onChange={(e) => setForm({ ...form, sendWelcomeEmail: e.target.checked })} label="Send a welcome email with the login link. Share the chosen password with the administrator separately." />
          <p className="text-sm text-text-muted">Default roles, modules, a primary location and the selected subscription are created automatically. The administrator configures MFA from their own account.</p>
        </>}
      </fieldset>
    </form>
  </Modal>;
}
