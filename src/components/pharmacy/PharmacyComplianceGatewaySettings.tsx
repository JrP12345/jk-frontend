"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, Button, Checkbox, Input, Select } from "@/components/ui";
import api from "@/lib/api";
import { authScopeKey } from "@/lib/authScope";
import { useAuthStore } from "@/store/authStore";

interface ComplianceGatewayState {
  locationId: string;
  configured: boolean;
  providerType: "generic_gsp_rest" | "nic_irp_v1" | "cleartax_compatible";
  environment: "sandbox" | "production";
  baseUrl: string;
  gstin: string;
  clientId: string;
  username: string;
  enabled: boolean;
  revision: number;
  lastVerifiedAt?: string | null;
  lastAuthError?: string | null;
  lastAuthFailedAt?: string | null;
  authFailureCount?: number;
}

const ENDPOINT_SUGGESTIONS: Record<
  ComplianceGatewayState["providerType"],
  Record<ComplianceGatewayState["environment"], string[]>
> = {
  nic_irp_v1: {
    sandbox: ["https://einv-apisandbox.nic.in", "https://einvoice1-trial.nic.in"],
    production: ["https://einvoice1.gst.gov.in", "https://einvoice2.gst.gov.in"],
  },
  cleartax_compatible: {
    sandbox: ["https://api-sandbox.clear.in"],
    production: ["https://api.clear.in"],
  },
  generic_gsp_rest: {
    sandbox: ["https://gstsandbox.charteredinfo.com", "https://einv-apisandbox.nic.in"],
    production: ["https://einvapi.charteredinfo.com", "https://einvapimum1.charteredinfo.com"],
  },
};

const msg = (error: unknown, fallback: string) =>
  (error as { response?: { data?: { message?: string } } }).response?.data?.message || fallback;

export function PharmacyComplianceGatewaySettings({ locationId }: { locationId: string }) {
  const user = useAuthStore(state => state.user);
  const scope = authScopeKey(user);
  const [settings, setSettings] = useState<ComplianceGatewayState | null>(null);
  const [providerType, setProviderType] = useState<ComplianceGatewayState["providerType"]>("generic_gsp_rest");
  const [environment, setEnvironment] = useState<ComplianceGatewayState["environment"]>("sandbox");
  const [baseUrl, setBaseUrl] = useState("");
  const [gstin, setGstin] = useState("");
  const [clientId, setClientId] = useState("");
  const [username, setUsername] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [password, setPassword] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [retry, setRetry] = useState(0);
  const alive = useRef(true);
  const lock = useRef(false);

  const current = () => alive.current && authScopeKey(useAuthStore.getState().user) === scope;

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    api
      .get(`/pharmacy/compliance-gateway?locationId=${encodeURIComponent(locationId)}`, { signal: controller.signal })
      .then(response => {
        const data = response.data?.data as ComplianceGatewayState;
        if (!data || data.locationId !== locationId || controller.signal.aborted) return;
        setError("");
        setSettings(data);
        setProviderType(data.providerType || "generic_gsp_rest");
        setEnvironment(data.environment || "sandbox");
        setBaseUrl(data.baseUrl || "");
        setGstin(data.gstin || "");
        setClientId(data.clientId || "");
        setUsername(data.username || "");
        setEnabled(data.enabled);
      })
      .catch(failure => {
        if (!controller.signal.aborted) setError(msg(failure, "Compliance IRP/GSP gateway details could not be loaded."));
      });
    return () => controller.abort();
  }, [locationId, retry]);

  async function save() {
    const needsSecrets = !settings?.configured;
    if (
      !settings ||
      lock.current ||
      !confirmed ||
      !baseUrl.trim() ||
      !gstin.trim() ||
      !clientId.trim() ||
      !username.trim() ||
      (needsSecrets && (!clientSecret.trim() || !password.trim())) ||
      !current()
    ) {
      return;
    }
    lock.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await api.put("/pharmacy/compliance-gateway", {
        locationId,
        expectedRevision: settings.revision,
        providerType,
        environment,
        baseUrl: baseUrl.trim(),
        gstin: gstin.trim().toUpperCase(),
        clientId: clientId.trim(),
        username: username.trim(),
        ...(clientSecret.trim() ? { clientSecret: clientSecret.trim() } : {}),
        ...(password.trim() ? { password: password.trim() } : {}),
        enabled,
        confirmed: true,
      });
      const updated = response.data?.data as ComplianceGatewayState;
      if (current()) {
        setSettings(updated);
        setClientSecret("");
        setPassword("");
        setConfirmed(false);
        setNotice(updated.enabled ? "IRP / GSP compliance credentials encrypted and enabled." : "IRP / GSP credentials saved (currently disabled).");
      }
    } catch (failure) {
      if (current()) setError(msg(failure, "Could not save IRP / GSP gateway credentials. Reload before retrying."));
    } finally {
      lock.current = false;
      if (alive.current) setBusy(false);
    }
  }

  return (
    <section className="space-y-3 rounded-xl border border-border/70 bg-surface-alt/30 p-3" aria-label="GST IRP and E-Way Bill gateway credentials">
      <div>
        <h4 className="text-sm font-semibold text-text">GST IRP / GSP API Credentials (Optional)</h4>
        <p className="text-xs text-text-secondary">
          Configure branch NIC/GSP sandbox or production API credentials when using Automated API mode. Secrets are encrypted at rest and never re-displayed.
        </p>
      </div>
      {error && (
        <Alert variant="error" title="Compliance gateway needs attention">
          {error}{" "}
          <Button size="xs" variant="outline" onClick={() => setRetry(v => v + 1)}>
            Reload credentials status
          </Button>
        </Alert>
      )}
      {notice && <Alert variant="info" title="Compliance gateway updated">{notice}</Alert>}
      {settings?.lastAuthError && (
        <Alert variant="warning" title={`Last IRP authentication error (${settings.authFailureCount || 1})`}>
          {settings.lastAuthError}
          {settings.lastAuthFailedAt ? ` (${new Date(settings.lastAuthFailedAt).toLocaleString("en-IN")})` : ""}
        </Alert>
      )}
      {settings && (
        <fieldset disabled={busy} className="space-y-2.5">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Select
              size="sm"
              label="IRP / GSP Adapter"
              value={providerType}
              onChange={e => { setProviderType(e.target.value as ComplianceGatewayState["providerType"]); setConfirmed(false); }}
              options={[
                { value: "generic_gsp_rest", label: "Generic GSP REST v1.03" },
                { value: "nic_irp_v1", label: "NIC IRP Direct Schema" },
                { value: "cleartax_compatible", label: "ClearTax Compatible GSP" },
              ]}
            />
            <Select
              size="sm"
              label="Environment"
              value={environment}
              onChange={e => { setEnvironment(e.target.value as ComplianceGatewayState["environment"]); setConfirmed(false); }}
              options={[
                { value: "sandbox", label: "Sandbox / Testing" },
                { value: "production", label: "Production / Live Portal" },
              ]}
            />
          </div>
          <div className="space-y-1">
            {(() => {
              const hints = ENDPOINT_SUGGESTIONS[providerType]?.[environment] || ENDPOINT_SUGGESTIONS.generic_gsp_rest.sandbox;
              return (
                <Input
                  size="sm"
                  label="GSP / IRP HTTPS Base URL *"
                  value={baseUrl}
                  placeholder={hints[0]}
                  onChange={e => { setBaseUrl(e.target.value); setConfirmed(false); }}
                  hint={`Approved hosts (${environment}): ${hints.join(", ")}`}
                />
              );
            })()}
            {settings.lastVerifiedAt && (
              <p className="text-[11px] text-text-secondary">
                Last verified IRP session: {new Date(settings.lastVerifiedAt).toLocaleString("en-IN")}
              </p>
            )}
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <Input size="sm" label="Branch GSTIN *" value={gstin} maxLength={15} onChange={e => { setGstin(e.target.value.toUpperCase()); setConfirmed(false); }} />
            <Input size="sm" label="API Client ID *" value={clientId} autoComplete="off" onChange={e => { setClientId(e.target.value); setConfirmed(false); }} />
            <Input size="sm" label="IRP Username *" value={username} autoComplete="off" onChange={e => { setUsername(e.target.value); setConfirmed(false); }} />
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Input
              size="sm"
              type="password"
              label={settings.configured ? "New Client Secret (optional)" : "Client Secret *"}
              placeholder={settings.configured ? "Leave blank to keep stored secret" : ""}
              autoComplete="new-password"
              value={clientSecret}
              onChange={e => { setClientSecret(e.target.value); setConfirmed(false); }}
            />
            <Input
              size="sm"
              type="password"
              label={settings.configured ? "New IRP Portal Password (optional)" : "IRP Portal Password *"}
              placeholder={settings.configured ? "Leave blank to keep stored password" : ""}
              autoComplete="new-password"
              value={password}
              onChange={e => { setPassword(e.target.value); setConfirmed(false); }}
            />
          </div>
          <Checkbox label="Enable automated IRP / GSP API calls for this branch" checked={enabled} onChange={e => { setEnabled(e.target.checked); setConfirmed(false); }} />
          <Checkbox label="I confirm these API credentials match this GSTIN and selected sandbox/production mode" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />
          <Button
            size="sm"
            disabled={
              !confirmed ||
              !baseUrl.trim() ||
              !gstin.trim() ||
              !clientId.trim() ||
              !username.trim() ||
              (!settings.configured && (!clientSecret.trim() || !password.trim()))
            }
            loading={busy}
            onClick={() => { void save(); }}
          >
            Save compliance credentials
          </Button>
        </fieldset>
      )}
    </section>
  );
}
