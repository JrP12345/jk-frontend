"use client";

import { useEffect, useId, useRef, useState } from "react";
import api from "@/lib/api";
import { authScopeKey } from "@/lib/authScope";
import { hasAnyPermission } from "@/lib/permissions";
import { hasPharmacySettingsAccess, parsePharmacyCapabilities, type PharmacyCapabilities } from "@/lib/pharmacyCapabilities";
import { organizationPath } from "@/services/organization.service";
import { useAuthStore } from "@/store/authStore";
import { Alert, Button, Checkbox, Input, Select } from "@/components/ui";
import Modal from "@/components/queue/QueueDialog";
import { PharmacyIssuerSettings } from "./PharmacyIssuerSettings";
import { PharmacyInvoiceNumberingSettings } from "./PharmacyInvoiceNumberingSettings";
import { PharmacyOfflineDeviceSettings } from "./PharmacyOfflineDeviceSettings";
import { PharmacyStockReconciliation } from "./PharmacyStockReconciliation";
import { PharmacyStorefrontSettings } from "./PharmacyStorefrontSettings";
import { PharmacyProfessionalReview } from "./PharmacyProfessionalReview";
import { stockCountStorageKey } from "@/lib/pharmacyStockReconciliation";

interface Props {
  location: { id: string; name: string; organizationId?: string };
  organizationId?: string;
  setupAction?: "issuer" | "retail";
  setupIssuerDefaults?: { legalName: string; address: string; city: string };
  onClose: () => void;
  onSaved: () => void;
}

export function PharmacyCapabilitySettings(props: Props) {
  const user = useAuthStore(state => state.user);
  return <CapabilitySettingsSession key={`${authScopeKey(user)}:${props.organizationId || props.location.organizationId || "session"}:${props.location.id}`} {...props} />;
}
function CapabilitySettingsSession({ location, organizationId, onClose, onSaved, setupAction, setupIssuerDefaults }: Props) {
  const user = useAuthStore(state => state.user);
  const scope = authScopeKey(user);
  const [settings, setSettings] = useState<PharmacyCapabilities | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [retailEnabled, setRetailEnabled] = useState(true);
  const [wholesaleEnabled, setWholesaleEnabled] = useState(false);
  const [stockOnly, setStockOnly] = useState(false);
  const [inventoryMode, setInventoryMode] = useState<"tracked" | "billing_only">("tracked");
  const [generalMerchandiseWithoutBatch, setGeneralMerchandiseWithoutBatch] = useState(false);
  const [reference, setReference] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [issuerOpen, setIssuerOpen] = useState(setupAction === "issuer"), [issuerBusy, setIssuerBusy] = useState(false);
  const [numberingOpen, setNumberingOpen] = useState(false);
  const [deviceOpen, setDeviceOpen] = useState(false);
  const [countOpen, setCountOpen] = useState(false);
  const [pharmacistsOpen, setPharmacistsOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const advancedId = useId();
  const alive = useRef(true);
  const saveLock = useRef(false);
  const path = organizationPath(`/pharmacy/locations/${encodeURIComponent(location.id)}/settings`, organizationId || location.organizationId);
  const canManage = hasPharmacySettingsAccess(user);
  const issuerOrganizationId = organizationId || location.organizationId || user?.organization_id;
  const canManageIssuer = hasPharmacySettingsAccess(user);
  const canCount = canManage && ["PHARMACY_ADJUST_STOCK", "PHARMACY_RECEIVE_STOCK", "PHARMACY_VIEW_COST"].every(code => hasAnyPermission(user, code, "MANAGE_MEDICINES"));
  let hasPendingCount = false;
  try { hasPendingCount = Boolean(sessionStorage.getItem(stockCountStorageKey(scope, location.id))); } catch { /* The count dialog reports unavailable recovery storage. */ }
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setSettings(null); setError(""); setReference("");
    api.get(path, { signal: controller.signal }).then(response => {
      const current = parsePharmacyCapabilities(response.data?.data, location.id);
      if (!controller.signal.aborted && authScopeKey(useAuthStore.getState().user) === scope) {
        setSettings(current); setEnabled(setupAction === "retail" || current.enabled); setRetailEnabled(setupAction === "retail" || current.retailEnabled !== false); setWholesaleEnabled(Boolean(current.wholesaleEnabled)); setInventoryMode(current.inventoryMode || "tracked");
        setStockOnly(setupAction !== "retail" && current.retailEnabled === false && !current.wholesaleEnabled && current.inventoryMode !== "billing_only");
        setGeneralMerchandiseWithoutBatch(Boolean(current.generalMerchandiseWithoutBatch));
      }
    }).catch(() => {
      if (!controller.signal.aborted) setError("Pharmacy settings could not be loaded. Reload before changing access.");
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [path, location.id, scope, reload, setupAction]);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (saveLock.current || issuerBusy || !settings || !canManage || authScopeKey(useAuthStore.getState().user) !== scope) return;
    if (enabled && !stockOnly && !retailEnabled && !wholesaleEnabled) {
      setError("Keep either retail counter/clinical dispensing or outbound wholesale enabled when pharmacy is active.");
      return;
    }
    saveLock.current = true; setSaving(true); setError("");
    try {
      const response = await api.patch(path, {
        enabled,
        ...(stockOnly ? { stockOnly: true } : {}),
        ...(retailEnabled !== (settings.retailEnabled !== false) ? { retailEnabled } : {}),
        ...(wholesaleEnabled !== Boolean(settings.wholesaleEnabled) ? { wholesaleEnabled } : {}),
        inventoryMode,
        ...(generalMerchandiseWithoutBatch || settings.generalMerchandiseWithoutBatch ? { generalMerchandiseWithoutBatch: inventoryMode === "billing_only" && generalMerchandiseWithoutBatch } : {}),
        expectedRevision: settings.revision,
        reviewReference: reference.trim(),
      });
      parsePharmacyCapabilities(response.data?.data, location.id);
      if (alive.current && authScopeKey(useAuthStore.getState().user) === scope) { onSaved(); onClose(); }
    } catch (failure) {
      if (alive.current && authScopeKey(useAuthStore.getState().user) === scope) {
        const res = (failure as { response?: { status?: number; data?: { message?: string } } }).response;
        const msg = res?.data?.message || "The save outcome could not be confirmed. Reload settings before trying again.";
        const needsIssuerUpdate = [400, 409, 422].includes(res?.status || 0) && /gst|wholesale|licence|issuer|regular/i.test(msg);
        if (!needsIssuerUpdate) setSettings(null);
        setError(msg);
      }
    } finally { saveLock.current = false; if (alive.current) setSaving(false); }
  }

  async function beginCount() {
    if (!settings || !canCount || saveLock.current || issuerBusy || !canManage || authScopeKey(useAuthStore.getState().user) !== scope) return;
    if (hasPendingCount || !settings.enabled) { setCountOpen(true); return; }
    saveLock.current = true; setSaving(true); setError("");
    try {
      const response = await api.patch(path, { enabled: false, inventoryMode: "billing_only", expectedRevision: settings.revision, reviewReference: reference.trim() });
      const current = parsePharmacyCapabilities(response.data?.data, location.id);
      if (alive.current && authScopeKey(useAuthStore.getState().user) === scope) { setSettings(current); setEnabled(false); setInventoryMode("billing_only"); setCountOpen(true); onSaved(); }
    } catch (failure) {
      if (alive.current && authScopeKey(useAuthStore.getState().user) === scope) { setSettings(null); setError((failure as { response?: { data?: { message?: string } } }).response?.data?.message || "Branch pause could not be confirmed. Reload settings."); }
    } finally { saveLock.current = false; if (alive.current) setSaving(false); }
  }

  if (countOpen) return <PharmacyStockReconciliation locationId={location.id} organizationId={issuerOrganizationId} onClose={() => { setCountOpen(false); setReload(n => n + 1); }} onCompleted={() => { onSaved(); onClose(); }} />;
  if (pharmacistsOpen && issuerOrganizationId) return <PharmacyProfessionalReview organizationId={issuerOrganizationId} locationId={location.id} onClose={() => setPharmacistsOpen(false)} />;

  const needsIssuerSetup = Boolean(settings && error && /gst|wholesale|licence|issuer|regular/i.test(error));
  const guidedRetail = setupAction === "retail";
  const showAdvanced = !guidedRetail || advancedOpen || issuerOpen;

  if (setupAction === "issuer" && canManageIssuer && issuerOrganizationId) {
    return <Modal open presentation="sheet" onClose={onClose} busy={issuerBusy} title="Review branch issuer" description={location.name} size="xl">
      <PharmacyIssuerSettings locationId={location.id} organizationId={issuerOrganizationId} onBusyChange={setIssuerBusy} onReviewed={onClose} defaults={setupIssuerDefaults} />
    </Modal>;
  }
  return <Modal fitContent open presentation="sheet" onClose={onClose} busy={saving || issuerBusy} title={setupAction === "retail" ? "Enable retail counter" : "Pharmacy settings"} description={location.name} size={issuerOpen || numberingOpen || deviceOpen ? "lg" : "md"} footer={<>
    <Button size="sm" variant="outline" disabled={saving || issuerBusy} onClick={onClose}>Cancel</Button>
    <Button size="sm" type="submit" form="pharmacy-capability-settings" loading={saving} disabled={issuerBusy || loading || !settings || !settings.actions.manageSettings || !canManage}>Save pharmacy settings</Button>
  </>}>
    <form id="pharmacy-capability-settings" onSubmit={save} className="space-y-4">
      {loading && <p role="status" className="text-xs text-text-secondary">Loading pharmacy settings...</p>}
      {error && (
        <Alert
          variant="error"
          title={needsIssuerSetup ? "Branch issuer update required" : "Settings unavailable"}
          action={
            needsIssuerSetup && canManageIssuer ? (
              <Button size="sm" variant="outline" disabled={saving} onClick={() => { setError(""); setIssuerOpen(true); }}>
                Open issuer and licence details
              </Button>
            ) : (
              <Button size="sm" variant="outline" disabled={saving} onClick={() => setReload(value => value + 1)}>Reload settings</Button>
            )
          }
        >
          {error}
        </Alert>
      )}
      {settings && <>
        <div className="space-y-3 rounded-xl border border-border/70 bg-surface-alt/30 p-3.5">
          {guidedRetail ? <p className="text-sm text-text">Saving enables pharmacy and retail counter access at this branch.</p> :
            <Checkbox label="Enable pharmacy at this location" checked={enabled} disabled={!canManage || saving || issuerBusy || !settings.actions.manageSettings} onChange={event => { setEnabled(event.target.checked); if (!event.target.checked) setWholesaleEnabled(false); }} />}
          {enabled && setupAction !== "retail" && <Checkbox label="Stock-only warehouse" checked={stockOnly} disabled={!canManage || saving || issuerBusy || !settings.actions.manageSettings} onChange={event => {
            setStockOnly(event.target.checked);
            setRetailEnabled(!event.target.checked);
            setWholesaleEnabled(false);
            if (event.target.checked) { setInventoryMode("tracked"); setGeneralMerchandiseWithoutBatch(false); }
            setError("");
          }} />}
          {!stockOnly && <>
          {!guidedRetail && <div className="space-y-1">
            <Checkbox label="Enable retail counter & clinical dispensing (B2C)" checked={retailEnabled} disabled={!enabled || !canManage || saving || issuerBusy || !settings.actions.manageSettings} onChange={event => { setRetailEnabled(event.target.checked); if (error) setError(""); }} />
            {enabled && !retailEnabled && (
              <p className="pl-6 text-xs text-text-secondary">Distributor-only branch: retail POS counter, outside prescriptions and dispensing queue are disabled while B2B wholesale billing remains active.</p>
            )}
          </div>}
          {setupAction !== "retail" && <div className="space-y-1">
            <Checkbox label="Enable outbound wholesale / B2B billing" checked={wholesaleEnabled} disabled={!enabled || !canManage || saving || issuerBusy || !settings.actions.manageSettings} onChange={event => { setWholesaleEnabled(event.target.checked); if (error) setError(""); }} />
            {wholesaleEnabled && (
              <p className="pl-6 text-xs text-text-secondary">Requires Regular GST registration and Form 20B/21B wholesale drug licence numbers in Review issuer and licence details below.</p>
            )}
          </div>}
          <Select label="Branch inventory mode" value={inventoryMode === "billing_only" && generalMerchandiseWithoutBatch ? "simple" : inventoryMode} disabled={!canManage || saving || issuerBusy || !settings.actions.manageSettings} onChange={event => { setInventoryMode(event.target.value === "tracked" ? "tracked" : "billing_only"); setGeneralMerchandiseWithoutBatch(event.target.value === "simple"); }} options={[{ value: "simple", label: "Simple catalogue & billing" }, { value: "billing_only", label: "Billing with batch details" }, { value: "tracked", label: "Full inventory" }]}
            hint={inventoryMode === "tracked" ? "Receive batches and record stock movements as you sell." : generalMerchandiseWithoutBatch ? "Eligible general products use no stock, batch or expiry tracking. Sale and tax reviews still apply." : "Record batch, expiry and MRP without tracking stock quantities."} />
          {generalMerchandiseWithoutBatch && <p className="text-xs text-text-secondary">Saving also enables batch-free billing for existing eligible general products with zero stock and no recorded batch. Products with batch details keep them.</p>}
          {settings.generalMerchandiseWithoutBatch && !generalMerchandiseWithoutBatch && <p className="text-xs text-text-secondary">Existing batch-free products keep their classification. This choice changes the default for new products.</p>}
          {(!guidedRetail || showAdvanced) && <div className="space-y-1 rounded-lg border border-border/60 bg-surface/60 px-2.5 py-2 text-xs text-text-secondary">
            <p className="font-medium text-text">Controlled medicines (Schedule X &amp; NDPS)</p>
            <p>Schedule X (Form 20F/20G): <strong className="text-text">{settings.scheduleXEnabled ? "Verified enabled" : "Disabled pending statutory & pharmacist qualification"}</strong></p>
            <p>NDPS Essential Narcotics (Ch. VA / Form 3E / 3F): <strong className="text-text">{settings.ndpsEnabled ? "Verified enabled" : "Disabled pending NDPS licensing & qualification"}</strong></p>
          </div>}
          </>}
        </div>
        {!guidedRetail && <p className="text-xs leading-relaxed text-text-secondary">This applies to the whole branch. Existing stock and invoices are preserved. Use physical reconciliation to return to stock tracking after billing-only sales.</p>}
        {(settings.inventoryMode === "billing_only" || hasPendingCount) && <section className="space-y-2 rounded-xl border border-border/70 bg-surface-alt/25 p-3" aria-label="Return to stock tracking">
          <p className="text-xs text-text-secondary">Reconciliation pauses new branch sales while you count actual batches. Closing the count leaves the branch paused. Confirming records stock adjustments and enables tracking.</p>
          <Button type="button" size="sm" variant="outline" disabled={saving || issuerBusy || !canCount} onClick={() => { void beginCount(); }}>{hasPendingCount ? "Check earlier physical count" : settings.enabled ? "Pause branch & count stock" : "Count stock & enable tracking"}</Button>
          {!canCount && <p className="text-xs text-text-secondary">Stock adjustment, receiving and acquisition-cost permissions are also required.</p>}
        </section>}
        {settings.commercialEntitlement && <p className="text-xs text-text-secondary">Branch commercial access: <strong className="font-medium text-text">{settings.commercialEntitlement === "active" ? "active product" : settings.commercialEntitlement === "plan_included" ? "included in current plan" : "unavailable for new business"}</strong>. Staff branch permissions are managed separately.</p>}
        {settings.mode === "legacy_included" && <p className="text-xs text-text-secondary">This location currently uses included pharmacy access. Saving records an explicit location setting.</p>}
        {!settings.moduleEnabled && <Alert variant="warning" title="Organization pharmacy module disabled">The organization module must also be enabled for staff operations.</Alert>}
        <Input label="Change note (optional)" value={reference} maxLength={500} disabled={saving || !canManage} onChange={event => setReference(event.target.value)} hint="Who changed the settings and when are recorded automatically." />
        {!guidedRetail && <p className="text-xs text-text-secondary">Disabling stops new stock changes and prescription supply. Authorized history and recovery of committed operations stay available.</p>}
      </>}
    </form>
    {settings?.actions.manageSettings && settings.enabled && settings.moduleEnabled && settings.retailEnabled !== false && canManage && <div className="mt-4 border-t border-border/60 pt-4"><PharmacyStorefrontSettings locationId={location.id} organizationId={issuerOrganizationId} /></div>}
    {settings && canManageIssuer && issuerOrganizationId && <section className="mt-4 space-y-3 border-t border-border/60 pt-4" aria-label="Branch issuer administration">
      {guidedRetail && <Button type="button" size="sm" variant="outline" aria-expanded={showAdvanced} aria-controls={advancedId} disabled={saving || issuerBusy} onClick={() => {
        if (showAdvanced) setIssuerOpen(false);
        setAdvancedOpen(!showAdvanced);
      }}>{showAdvanced ? "Hide advanced settings" : "Advanced settings"}</Button>}
      <div id={advancedId} hidden={!showAdvanced} className="space-y-3">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Button type="button" size="sm" variant={issuerOpen ? "primary" : "outline"} disabled={saving || issuerBusy || !settings.moduleEnabled} onClick={() => setIssuerOpen(value => !value)}>{issuerOpen ? "Hide issuer details" : "Review issuer and licence details"}</Button>
        <Button type="button" size="sm" variant={numberingOpen ? "primary" : "outline"} disabled={saving || issuerBusy || !settings.moduleEnabled} onClick={() => setNumberingOpen(value => !value)}>{numberingOpen ? "Hide invoice numbering" : "Configure invoice numbering"}</Button>
        <Button type="button" size="sm" variant={deviceOpen ? "primary" : "outline"} disabled={saving || issuerBusy || !settings.moduleEnabled} onClick={() => setDeviceOpen(value => !value)}>{deviceOpen ? "Hide billing PC" : "Designated billing PC"}</Button>
        <Button type="button" size="sm" variant="outline" disabled={saving || issuerBusy || !settings.moduleEnabled} onClick={() => setPharmacistsOpen(true)}>Pharmacist registrations</Button>
      </div>
      {issuerOpen && <div className="rounded-xl border border-border/70 p-3.5"><PharmacyIssuerSettings locationId={location.id} organizationId={issuerOrganizationId} disabled={saving || issuerBusy} onBusyChange={setIssuerBusy} /></div>}
      {numberingOpen && <div className="rounded-xl border border-border/70 p-3.5"><PharmacyInvoiceNumberingSettings locationId={location.id} organizationId={issuerOrganizationId} disabled={saving || issuerBusy} onBusyChange={setIssuerBusy} /></div>}
      {deviceOpen && <div className="rounded-xl border border-border/70 p-3.5"><PharmacyOfflineDeviceSettings locationId={location.id} organizationId={issuerOrganizationId} disabled={saving || issuerBusy} onBusyChange={setIssuerBusy} /></div>}
      </div>
    </section>}
  </Modal>;
}
