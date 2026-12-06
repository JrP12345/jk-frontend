"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, RefreshCw, ShieldCheck, Wrench } from "lucide-react";
import { Alert, Badge, Button, Card, CardTitle, Checkbox, Input, Select, Table, Tabs, type Column } from "@/components/ui";
import type { Tab } from "@/components/ui/Tabs";
import { apiErrorMessage } from "@/lib/apiError";
import {
  fetchComplianceGateway,
  fetchComplianceGatewayCapabilities,
  fetchComplianceGatewayStatus,
  resetComplianceGatewaySession,
  saveComplianceGateway,
  testComplianceGatewayConnection,
  type ComplianceCallLogItem,
  type ComplianceGatewayCapabilitiesResponse,
  type ComplianceGatewayConnectionTestResult,
  type ComplianceGatewayProviderType,
  type ComplianceGatewayState,
  type ComplianceGatewayStatusResponse,
  type ComplianceProviderCapability,
} from "@/lib/pharmacyWholesaleCompliance";

const DEFAULT_PROVIDER_URLS: Record<
  ComplianceGatewayProviderType,
  Record<"sandbox" | "production", { baseUrl: string; ewbBaseUrl?: string }>
> = {
  taxpro_gsp: {
    sandbox: { baseUrl: "https://gstsandbox.charteredinfo.com" },
    production: { baseUrl: "https://einvapi.charteredinfo.com", ewbBaseUrl: "https://einvapi.charteredinfo.com" },
  },
  sandbox_co_in: {
    sandbox: { baseUrl: "https://test-api.sandbox.co.in" },
    production: { baseUrl: "https://api.sandbox.co.in" },
  },
  cleartax_compatible: {
    sandbox: { baseUrl: "https://api-sandbox.clear.in" },
    production: { baseUrl: "https://api.clear.in" },
  },
  nic_irp_v1: {
    sandbox: { baseUrl: "https://einv-apisandbox.nic.in", ewbBaseUrl: "https://einv-apisandbox.nic.in" },
    production: { baseUrl: "https://einvoice1.gst.gov.in", ewbBaseUrl: "https://ewaybillgst.gov.in" },
  },
  generic_gsp_rest: {
    sandbox: { baseUrl: "https://einv-apisandbox.nic.in" },
    production: { baseUrl: "https://einvoice1.gst.gov.in" },
  },
};

const KNOWN_DEFAULT_URLS = new Set(
  Object.values(DEFAULT_PROVIDER_URLS).flatMap(envs =>
    [envs.sandbox.baseUrl, envs.sandbox.ewbBaseUrl, envs.production.baseUrl, envs.production.ewbBaseUrl].filter(
      (v): v is string => Boolean(v),
    ),
  ),
);

const PROVIDER_OPTIONS: Array<{ value: ComplianceGatewayProviderType; label: string }> = [
  { value: "taxpro_gsp", label: "TaxPro / Chartered Info GSP (Recommended < ₹100 Cr)" },
  { value: "sandbox_co_in", label: "Sandbox.co.in (Quicko Self-Serve GSP)" },
  { value: "cleartax_compatible", label: "ClearTax / Clear GSP (Enterprise SaaS)" },
  { value: "nic_irp_v1", label: "NIC IRP v1 Direct (>= ₹100 Cr & Static IP)" },
  { value: "generic_gsp_rest", label: "Generic GSP REST Adapter (Custom Bridge)" },
];

const ENV_OPTIONS: Array<{ value: "sandbox" | "production"; label: string }> = [
  { value: "sandbox", label: "Sandbox / Trial (Non-Statutory)" },
  { value: "production", label: "Production / Live" },
];

const IRP_PREF_OPTIONS: Array<{ value: "auto" | "1" | "2"; label: string }> = [
  { value: "auto", label: "Auto-select IRP" },
  { value: "1", label: "NIC IRP 1 (einvoice1)" },
  { value: "2", label: "NIC IRP 2 (einvoice2)" },
];

const CALL_OUTCOME_VARIANTS: Record<ComplianceCallLogItem["outcome"], "success" | "warning" | "danger" | "neutral"> = {
  success: "success",
  duplicate_recovered: "success",
  not_found: "neutral",
  reconciliation_required: "warning",
  rate_limited: "warning",
  validation_failed: "danger",
  auth_failed: "danger",
  upstream_error: "danger",
};

export function PharmacyComplianceGatewaySettings({ locationId }: { locationId: string }) {
  const [settings, setSettings] = useState<ComplianceGatewayState | null>(null);
  const [capabilities, setCapabilities] = useState<ComplianceGatewayCapabilitiesResponse | null>(null);
  const [statusData, setStatusData] = useState<ComplianceGatewayStatusResponse | null>(null);

  const [providerType, setProviderType] = useState<ComplianceGatewayProviderType>("taxpro_gsp");
  const [environment, setEnvironment] = useState<"sandbox" | "production">("sandbox");
  const [baseUrl, setBaseUrl] = useState("");
  const [ewbBaseUrl, setEwbBaseUrl] = useState("");
  const [irpPreference, setIrpPreference] = useState<"auto" | "1" | "2">("auto");
  const [gstin, setGstin] = useState("");
  const [clientId, setClientId] = useState("");
  const [username, setUsername] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [password, setPassword] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [confirmed, setConfirmed] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [resettingSession, setResettingSession] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [testResult, setTestResult] = useState<ComplianceGatewayConnectionTestResult | null>(null);

  const hydrateGatewayForm = useCallback((data: Partial<ComplianceGatewayState> | null | undefined) => {
    if (!data || (!data.providerType && data.configured === undefined && data.gstin === undefined)) {
      return;
    }
    const safeProvider =
      data.providerType && data.providerType in DEFAULT_PROVIDER_URLS ? data.providerType : "taxpro_gsp";
    const safeEnv = data.environment === "production" ? "production" : "sandbox";
    setSettings({
      locationId: data.locationId || locationId,
      configured: Boolean(data.configured),
      providerType: safeProvider,
      environment: safeEnv,
      baseUrl: data.baseUrl || "",
      ewbBaseUrl: data.ewbBaseUrl || "",
      irpPreference: data.irpPreference || "auto",
      gstin: data.gstin || "",
      clientId: data.clientId || "",
      username: data.username || "",
      enabled: Boolean(data.enabled),
      revision: data.revision || 0,
      lastVerifiedAt: data.lastVerifiedAt || null,
      lastAuthError: data.lastAuthError || null,
      lastAuthFailedAt: data.lastAuthFailedAt || null,
      authFailureCount: data.authFailureCount || 0,
      lastConnectionTest: data.lastConnectionTest || null,
    });
    setProviderType(safeProvider);
    setEnvironment(safeEnv);
    setBaseUrl(data.baseUrl || "");
    setEwbBaseUrl(data.ewbBaseUrl || "");
    setIrpPreference(data.irpPreference || "auto");
    setGstin(data.gstin || "");
    setClientId(data.clientId || "");
    setUsername(data.username || "");
    setEnabled(Boolean(data.enabled));
    setClientSecret("");
    setPassword("");
    setConfirmed(false);
  }, [locationId]);

  const refreshDiagnostics = useCallback(async (signal?: AbortSignal) => {
    const [capRes, statusRes] = await Promise.all([
      fetchComplianceGatewayCapabilities(locationId, signal).catch(() => null),
      fetchComplianceGatewayStatus(locationId, signal).catch(() => null),
    ]);
    if (signal?.aborted) return;
    if (capRes && Array.isArray(capRes.providers)) setCapabilities(capRes);
    if (
      statusRes &&
      statusRes.queueSummary &&
      Array.isArray(statusRes.readinessChecks) &&
      Array.isArray(statusRes.recentCallLogs)
    ) {
      setStatusData(statusRes);
    }
  }, [locationId]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    async function load() {
      setLoading(true);
      setError("");
      setNotice("");
      setTestResult(null);
      try {
        const data = await fetchComplianceGateway(locationId, controller.signal);
        if (!active) return;
        hydrateGatewayForm(data);
        await refreshDiagnostics(controller.signal);
      } catch (err: unknown) {
        if (!active || controller.signal.aborted) return;
        setError(apiErrorMessage(err, "Unable to load GST compliance gateway configuration."));
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [locationId, hydrateGatewayForm, refreshDiagnostics]);

  const selectedCapability: ComplianceProviderCapability | undefined = useMemo(
    () => (capabilities?.providers || []).find(p => p.providerType === providerType),
    [capabilities, providerType],
  );

  function handleProviderOrEnvChange(
    nextProvider: ComplianceGatewayProviderType,
    nextEnv: "sandbox" | "production",
  ) {
    setProviderType(nextProvider);
    setEnvironment(nextEnv);
    setConfirmed(false);
    setTestResult(null);
    const trimmedUrl = baseUrl.trim();
    if (!trimmedUrl || KNOWN_DEFAULT_URLS.has(trimmedUrl)) {
      setBaseUrl(DEFAULT_PROVIDER_URLS[nextProvider][nextEnv].baseUrl);
    }
    const trimmedEwb = ewbBaseUrl.trim();
    if (!trimmedEwb || KNOWN_DEFAULT_URLS.has(trimmedEwb)) {
      setEwbBaseUrl(DEFAULT_PROVIDER_URLS[nextProvider][nextEnv].ewbBaseUrl || "");
    }
  }

  async function handleSave() {
    if (saving || !confirmed) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const updated = await saveComplianceGateway({
        locationId,
        expectedRevision: settings?.revision || 0,
        providerType,
        environment,
        baseUrl: baseUrl.trim(),
        ...(ewbBaseUrl.trim() ? { ewbBaseUrl: ewbBaseUrl.trim() } : {}),
        ...(irpPreference !== "auto" ? { irpPreference } : {}),
        gstin: gstin.trim().toUpperCase(),
        clientId: clientId.trim(),
        username: username.trim(),
        clientSecret: clientSecret.trim() || undefined,
        password: password.trim() || undefined,
        enabled,
        confirmed: true,
      });
      hydrateGatewayForm(updated);
      await refreshDiagnostics();
      setNotice("Encrypted IRP / GSP compliance gateway settings saved for this branch.");
    } catch (err: unknown) {
      setError(apiErrorMessage(err, "Unable to save GST compliance gateway settings."));
    } finally {
      setSaving(false);
    }
  }

  async function handleTestConnection() {
    if (testing) return;
    setTesting(true);
    setError("");
    setNotice("");
    setTestResult(null);
    try {
      const res = await testComplianceGatewayConnection({
        locationId,
        providerType,
        environment,
        baseUrl: baseUrl.trim(),
        ...(ewbBaseUrl.trim() ? { ewbBaseUrl: ewbBaseUrl.trim() } : {}),
        ...(irpPreference !== "auto" ? { irpPreference } : {}),
        gstin: gstin.trim().toUpperCase(),
        clientId: clientId.trim(),
        username: username.trim(),
        ...(clientSecret.trim() ? { clientSecret: clientSecret.trim() } : {}),
        ...(password.trim() ? { password: password.trim() } : {}),
      });
      setTestResult(res);
      await refreshDiagnostics();
      setNotice(`Connection test succeeded in ${res.testedEnvironment} (${res.latencyMs}ms).`);
    } catch (err: unknown) {
      setError(apiErrorMessage(err, "IRP / GSP connection test failed."));
      await refreshDiagnostics();
    } finally {
      setTesting(false);
    }
  }

  async function handleResetSession() {
    if (resettingSession) return;
    setResettingSession(true);
    setError("");
    setNotice("");
    try {
      await resetComplianceGatewaySession(locationId);
      await refreshDiagnostics();
      setNotice("Cached gateway auth token and rate-limit cooldown cleared for this branch.");
    } catch (err: unknown) {
      setError(apiErrorMessage(err, "Unable to reset gateway session cache."));
    } finally {
      setResettingSession(false);
    }
  }

  const activeDefaults =
    (DEFAULT_PROVIDER_URLS[providerType] || DEFAULT_PROVIDER_URLS.taxpro_gsp)[environment === "production" ? "production" : "sandbox"];
  const showEwbBaseUrl = Boolean(selectedCapability?.credentialMapping?.ewbBaseUrlSupported || ewbBaseUrl.trim() || providerType === "nic_irp_v1" || providerType === "taxpro_gsp");
  const showIrpPreference = Boolean(selectedCapability?.credentialMapping?.irpPreferenceSupported || irpPreference !== "auto" || providerType === "taxpro_gsp");
  const approvedHostList =
    selectedCapability?.approvedHosts?.[environment === "production" ? "production" : "sandbox"] || [
      activeDefaults.baseUrl.replace(/^https?:\/\//, ""),
    ];

  const logColumns: Column<ComplianceCallLogItem>[] = useMemo(() => [
    {
      key: "document",
      header: "Document",
      render: row => row.documentNumber || row.targetKind,
    },
    {
      key: "operation",
      header: "Operation",
      render: row => (
        <span className="font-mono text-[11px]">
          {row.operation}
          {row.tokenRefreshed ? " (auth)" : ""}
        </span>
      ),
    },
    {
      key: "environment",
      header: "Env",
      render: row => (
        <Badge variant={row.environment === "production" ? "success" : "warning"}>
          {row.environment}
        </Badge>
      ),
    },
    {
      key: "outcome",
      header: "Outcome",
      render: row => (
        <Badge variant={CALL_OUTCOME_VARIANTS[row.outcome] || "neutral"}>
          {row.outcome.replaceAll("_", " ")}
        </Badge>
      ),
    },
    {
      key: "detail",
      header: "Status / Remediation",
      render: row => (
        <div className="max-w-xs space-y-0.5 text-[11px]">
          <div>
            {row.httpStatus ? `HTTP ${row.httpStatus}` : "Transport"}
            {row.errorCode ? ` · Code ${row.errorCode}` : ""}
          </div>
          {row.remediationHint && <div className="text-text-secondary">{row.remediationHint}</div>}
          {!row.remediationHint && row.sanitizedMessage && !["success", "duplicate_recovered", "not_found"].includes(row.outcome) && (
            <div className="text-text-secondary">{row.sanitizedMessage}</div>
          )}
        </div>
      ),
    },
    {
      key: "latencyMs",
      header: "Latency",
      align: "right",
      render: row => (row.latencyMs !== null && row.latencyMs !== undefined ? `${row.latencyMs}ms` : "-"),
    },
    {
      key: "correlationId",
      header: "Correlation ID",
      render: row => <span className="font-mono text-[11px] text-text-secondary">{row.correlationId}</span>,
    },
  ], []);

  const capabilityColumns: Column<ComplianceProviderCapability>[] = useMemo(() => [
    {
      key: "displayName",
      header: "Adapter / Route",
      render: row => (
        <div className="space-y-0.5">
          <div className="font-medium">{row.displayName}</div>
          <div className="text-[11px] text-text-secondary">{row.recommendedFor}</div>
        </div>
      ),
    },
    {
      key: "turnoverEligibility",
      header: "Eligibility",
      render: row => row.turnoverEligibility,
    },
    {
      key: "staticIpRequiredByTenant",
      header: "Tenant Static IP",
      render: row => (
        <Badge variant={row.staticIpRequiredByTenant ? "warning" : "success"}>
          {row.staticIpRequiredByTenant ? "Required (NIC)" : "Not Required"}
        </Badge>
      ),
    },
    {
      key: "pricingModel",
      header: "Commercial Model",
      render: row => <span className="text-[11px]">{row.pricingModel}</span>,
    },
    {
      key: "support",
      header: "Verified Ops",
      render: row => {
        const ops = Object.values(row.operations);
        const verifiedCount = ops.filter(o => o.status === "verified").length;
        const conditionalCount = ops.filter(o => o.status === "conditional").length;
        return (
          <div className="space-y-0.5 text-[11px]">
            <div>{verifiedCount} verified · {conditionalCount} conditional</div>
            {row.caveats[0] && <div className="text-text-secondary">{row.caveats[0]}</div>}
          </div>
        );
      },
    },
  ], []);

  const tabs: Tab[] = [
    {
      id: "credentials",
      label: "Credentials & Route",
      content: (
        <div className="space-y-3 pt-2">
          <Alert variant="info" title="Zero-cost Manual NIC Portal Fallback Always Preserved">
            You can always export official NIC v1.03 JSON and record verified portal IRN or E-Way Bill proofs manually even when automated API integration is disabled, rate-limited, or unconfigured.
          </Alert>

          {environment === "production" && (
            <Alert variant="warning" title="Production Environment Selected">
              Live production calls target official statutory NIC or GSP servers for this branch GSTIN. Complete sandbox connection testing and onboarding checks before enabling production API calls.
            </Alert>
          )}

          {selectedCapability && (
            <div className="rounded-lg border border-border/70 bg-surface-alt/40 p-2.5 text-xs text-text-secondary space-y-1">
              <div>
                <strong className="text-text">{selectedCapability.displayName}</strong> · {selectedCapability.recommendedFor}
              </div>
              <div>
                Auth: {selectedCapability.authMechanism} · Encryption: {selectedCapability.encryptionScheme}
              </div>
              <div>
                Approved {environment} hosts: <span className="font-mono">{approvedHostList.join(", ")}</span>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Select
              label="IRP / GSP Provider"
              value={providerType}
              options={PROVIDER_OPTIONS}
              onChange={e => handleProviderOrEnvChange(e.target.value as ComplianceGatewayProviderType, environment)}
            />
            <Select
              label="Environment"
              value={environment}
              options={ENV_OPTIONS}
              onChange={e => handleProviderOrEnvChange(providerType, e.target.value as "sandbox" | "production")}
            />
            <Input
              label="Gateway Base URL"
              value={baseUrl}
              onChange={e => setBaseUrl(e.target.value)}
              placeholder={activeDefaults.baseUrl}
              hint={`Must match allowlisted ${environment} host (${approvedHostList.join(", ")})`}
            />
            <Input
              label="Branch GSTIN"
              value={gstin}
              maxLength={15}
              onChange={e => setGstin(e.target.value.toUpperCase())}
              placeholder="24AAACE1234F1Z5"
              hint="Must match this branch's Regular GST Pharmacy Tax Profile"
            />
            {showEwbBaseUrl && (
              <Input
                label="E-Way Bill Base URL (optional)"
                value={ewbBaseUrl}
                onChange={e => setEwbBaseUrl(e.target.value)}
                placeholder={activeDefaults.ewbBaseUrl || activeDefaults.baseUrl}
                hint="Optional dedicated E-Way Bill host (e.g. ewaybillgst.gov.in for NIC Direct)"
              />
            )}
            {showIrpPreference && (
              <Select
                label="IRP Routing Preference"
                value={irpPreference}
                options={IRP_PREF_OPTIONS}
                onChange={e => setIrpPreference(e.target.value as "auto" | "1" | "2")}
                hint="For TaxPro multi-IRP failover routing"
              />
            )}
            <Input
              label="Client ID / App Key"
              value={clientId}
              onChange={e => setClientId(e.target.value)}
              placeholder={selectedCapability?.credentialMapping.clientIdLabel || "GSP Client ID / ASP ID"}
              hint={selectedCapability?.credentialMapping.clientIdLabel}
            />
            <Input
              label="Client Secret"
              type="password"
              value={clientSecret}
              onChange={e => setClientSecret(e.target.value)}
              placeholder={settings?.configured ? "Leave blank to keep stored secret" : "Enter GSP client secret"}
              hint={selectedCapability?.credentialMapping.clientSecretLabel}
            />
            <Input
              label="IRP / GSP API Username"
              value={username}
              onChange={e => setUsername(e.target.value)}
              placeholder="Taxpayer IRP/EWB API username"
              hint={selectedCapability?.credentialMapping.usernameLabel}
            />
            <Input
              label="IRP / GSP API Password"
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder={settings?.configured ? "Leave blank to keep stored password" : "Enter API password"}
              hint={selectedCapability?.credentialMapping.passwordLabel}
            />
          </div>

          <div className="space-y-2 border-t border-border/60 pt-2">
            <Checkbox
              label="Enable API gateway integration for this branch"
              checked={enabled}
              onChange={e => setEnabled(e.target.checked)}
            />
            <Checkbox
              label="I confirm these API credentials belong to this branch's GSTIN and environment"
              checked={confirmed}
              onChange={e => setConfirmed(e.target.checked)}
            />
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              variant="outline"
              size="sm"
              icon={<Wrench size={14} />}
              loading={testing}
              disabled={saving || loading || resettingSession}
              onClick={() => { void handleTestConnection(); }}
            >
              Test Connection
            </Button>
            {settings?.configured && (
              <Button
                variant="outline"
                size="sm"
                icon={<RefreshCw size={14} />}
                loading={resettingSession}
                disabled={saving || loading || testing}
                onClick={() => { void handleResetSession(); }}
              >
                Clear Session Cache
              </Button>
            )}
            <Button
              size="sm"
              loading={saving}
              disabled={!confirmed || saving || loading}
              onClick={() => { void handleSave(); }}
            >
              Save compliance credentials
            </Button>
          </div>

          {testResult && (
            <Alert variant="success" title={`Handshake Verified (${testResult.testedEnvironment})`}>
              <div className="space-y-1 text-xs">
                <div>{testResult.message}</div>
                <div className="text-text-secondary">
                  Latency: {testResult.latencyMs}ms · Correlation: <span className="font-mono">{testResult.correlationId}</span>
                  {testResult.publicKeySource ? ` · RSA Key: ${testResult.publicKeySource}` : ""}
                </div>
              </div>
            </Alert>
          )}
        </div>
      ),
    },
    {
      id: "diagnostics",
      label: "Status & Call Logs",
      badge: statusData
        ? statusData.queueSummary.einvoiceReconciliationRequired +
          statusData.queueSummary.ewbReconciliationRequired +
          statusData.queueSummary.outboxDeadLetter
        : undefined,
      content: (
        <div className="space-y-3 pt-2">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs text-text-secondary">
              Branch readiness checklist, rate limits, circuit breakers, and scrubbed recent gateway calls.
            </div>
            <Button
              variant="outline"
              size="xs"
              icon={<RefreshCw size={12} />}
              onClick={() => { void refreshDiagnostics(); }}
            >
              Refresh Status
            </Button>
          </div>

          {statusData ? (
            <>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 text-xs">
                <div className="rounded-lg border border-border/70 bg-surface-alt/30 p-2.5">
                  <div className="font-medium">Queue &amp; Reconciliation</div>
                  <div className="mt-1 text-text-secondary">
                    Pending IRN: {statusData.queueSummary.einvoicePending} · Reconcile IRN: {statusData.queueSummary.einvoiceReconciliationRequired} · Reconcile EWB: {statusData.queueSummary.ewbReconciliationRequired} · Dead-letter: {statusData.queueSummary.outboxDeadLetter}
                  </div>
                </div>
                <div className="rounded-lg border border-border/70 bg-surface-alt/30 p-2.5">
                  <div className="font-medium">Rate Limit &amp; Cooldown</div>
                  <div className="mt-1 text-text-secondary">
                    {statusData.throttle
                      ? `${statusData.throttle.windowCount}/${statusData.throttle.windowLimit} calls in ${statusData.throttle.windowSeconds}s · Validation streak: ${statusData.throttle.consecutiveValidationErrors}${statusData.throttle.cooldownRemainingSeconds > 0 ? ` · Cooldown ${statusData.throttle.cooldownRemainingSeconds}s` : ""}`
                      : "Configure credentials to inspect throttle state."}
                  </div>
                </div>
                <div className="rounded-lg border border-border/70 bg-surface-alt/30 p-2.5">
                  <div className="font-medium">Auth Session &amp; RSA Key</div>
                  <div className="mt-1 text-text-secondary">
                    {statusData.session.active
                      ? `Cached token valid (~${statusData.session.remainingSeconds ?? 0}s)`
                      : "No active token in cache"} · RSA key: {statusData.nicKeySource}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5 rounded-lg border border-border/70 bg-surface-alt/20 p-2.5">
                <div className="text-xs font-medium">Pre-Live Onboarding Readiness Checks</div>
                <div className="space-y-1">
                  {statusData.readinessChecks.map(item => (
                    <div key={item.key} className="flex items-start gap-2 text-xs">
                      {item.ok ? (
                        <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-success-text" />
                      ) : (
                        <AlertTriangle size={14} className="mt-0.5 shrink-0 text-warning-text" />
                      )}
                      <div>
                        <span>{item.label}</span>
                        {item.note && <div className="text-[11px] text-text-secondary">{item.note}</div>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <Table
                title="Recent Outbound API Calls (Scrubbed)"
                data={statusData.recentCallLogs}
                columns={logColumns}
                keyField="id"
                density="compact"
                variant="bordered"
                searchable={false}
                pagination={false}
                mobileCardView={false}
                emptyMessage="No compliance gateway calls recorded at this branch yet."
              />
            </>
          ) : (
            <Alert variant="info" title="Diagnostics Unavailable">
              Save or load gateway settings to view readiness checks and recent call logs.
            </Alert>
          )}
        </div>
      ),
    },
    {
      id: "capabilities",
      label: "Provider Matrix",
      content: (
        <div className="space-y-3 pt-2">
          {capabilities?.nicKeyConfig && (
            <Alert
              variant={capabilities.nicKeyConfig.productionConfigured ? "info" : "warning"}
              title="Environment NIC RSA Public Key Status"
            >
              Sandbox key source: <span className="font-mono">{capabilities.nicKeyConfig.sandboxKeySource}</span> · Production key source: <span className="font-mono">{capabilities.nicKeyConfig.productionKeySource}</span>. Direct NIC and TaxPro adapters require verified NIC RSA public keys for Password and AppKey encryption.
            </Alert>
          )}
          <Table
            title="GST e-Invoice & E-Way Bill Integration Options"
            data={capabilities?.providers || []}
            columns={capabilityColumns}
            keyField="providerType"
            density="compact"
            variant="bordered"
            searchable={false}
            pagination={false}
            mobileCardView={false}
            emptyMessage="Provider capability matrix is loading."
          />
        </div>
      ),
    },
  ];

  return (
    <Card padding="md" className="space-y-3 border-border">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <ShieldCheck size={18} className="text-primary" />
          <CardTitle className="text-base">GST e-Invoice (IRP) &amp; E-Way Bill API Gateway</CardTitle>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant={environment === "production" ? "success" : "warning"}>
            {environment === "production" ? "Production" : "Sandbox"}
          </Badge>
          <Badge variant={enabled ? "info" : "neutral"}>
            {enabled ? "API Enabled" : "Manual Fallback Only"}
          </Badge>
          {statusData?.session.active && (
            <Badge variant="success">Token Cached</Badge>
          )}
        </div>
      </div>

      <p className="text-xs text-text-secondary">
        Configure GSP / IRP API credentials per branch for automated e-Invoice IRN &amp; E-Way Bill generation. Client secrets and passwords are encrypted with AES-256-GCM at rest and never returned by read APIs.
      </p>

      {error && <Alert variant="error" title="Compliance Gateway Error">{error}</Alert>}
      {notice && <Alert variant="success" title="Compliance Gateway">{notice}</Alert>}
      {settings?.lastAuthError && (
        <Alert variant="error" title={`Last IRP authentication error (${settings.authFailureCount || 1})`}>
          {settings.lastAuthError}
        </Alert>
      )}
      {settings?.lastConnectionTest && !testResult && (
        <Alert
          variant={settings.lastConnectionTest.ok ? "info" : "warning"}
          title={`Last Connection Test (${settings.lastConnectionTest.testedEnvironment})`}
        >
          {settings.lastConnectionTest.message || (settings.lastConnectionTest.ok ? "Passed" : "Failed")} · {settings.lastConnectionTest.latencyMs}ms
        </Alert>
      )}

      <Tabs tabs={tabs} defaultTab="credentials" variant="underline" scrollActiveIntoView={false} />
    </Card>
  );
}
