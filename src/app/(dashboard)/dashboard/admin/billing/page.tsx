"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { Alert, Card, CardHeader, CardTitle, CardDescription, CardContent, Button, Input, Badge, Table, Tabs, Modal, EmptyState, useToast, Skeleton } from "@/components/ui";
import { buttonClassName } from "@/components/ui/Button";
import { billingService, SaaSPlan } from "@/services/billing.service";
import { ProductAccessSetup } from "@/components/billing/ProductAccessSetup";
import { AdminPlanEditor, pharmacyTrialSummary } from "@/components/billing/AdminPlanEditor";
import { API_URL } from "@/lib/api";
import { apiErrorMessage } from "@/lib/apiError";
import { RotateCw, Plus, Building2, CreditCard, Layers, Search, Edit3, CheckCircle2, CalendarPlus, KeyRound, Eye, EyeOff, Shield } from "lucide-react";

import styles from "./AdminBilling.module.css";
import { useBillingResource } from "./useBillingResource";

const dayMs = 86_400_000;
const formatEndDate = (date: Date | string) => new Date(date).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
type ExtensionTarget = {
  id: string;
  status: string;
  organizationId?: { name?: string };
  currentPeriodEnd?: string;
  trialEndsAt?: string;
  entitlementSource?: string | null;
  cancelledAt?: string | null;
  pendingCheckout?: { paymentId?: string | null };
};

function extensionEnd(row: ExtensionTarget) {
  if (row.cancelledAt || row.pendingCheckout?.paymentId) return;
  if (row.status === "active") return row.currentPeriodEnd;
  const trial = row.entitlementSource === "trial" || !row.entitlementSource &&
    (row.status === "trialing" || row.trialEndsAt === row.currentPeriodEnd);
  if (trial && ["trialing", "expired"].includes(row.status)) return row.trialEndsAt;
}

export default function AdminBillingPage() {
  const { toast } = useToast();
  const planResource = useBillingResource(billingService.adminGetPlans, "Plans could not be loaded.");
  const subscriptionResource = useBillingResource(billingService.adminGetSubscriptions, "Subscriptions could not be loaded.");
  const reviewResource = useBillingResource(billingService.adminGetPaymentReviews, "Captured payment reviews could not be loaded.");
  const gatewayResource = useBillingResource(billingService.adminGetRazorpayConfig, "Gateway configuration could not be loaded.");
  const { reload: loadPlans } = planResource;
  const { reload: loadSubscriptions } = subscriptionResource;
  const { reload: loadReviews } = reviewResource;
  const { reload: loadGateway } = gatewayResource;
  const plans = planResource.data ?? [];
  const subscriptions = subscriptionResource.data ?? [];
  const paymentReviews = reviewResource.data ?? [];
  const loadError = planResource.error;
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState<"plans" | "subscriptions" | "razorpay">("plans");

  // Extend Trial Modal state
  const [extension, setExtension] = useState<{ target: ExtensionTarget; end: string; openedAt: number } | null>(null);
  const [extraDays, setExtraDays] = useState("15");
  const [extensionError, setExtensionError] = useState("");
  const [extensionBlocked, setExtensionBlocked] = useState(false);
  const [savingTrial, setSavingTrial] = useState(false);
  const [manualGrantSub, setManualGrantSub] = useState<any | null>(null);
  const [manualGrantReason, setManualGrantReason] = useState("");
  const [savingManualGrant, setSavingManualGrant] = useState(false);

  // Razorpay Gateway Config Form (Root Admin Only)
  const [gatewayDraft, setGatewayDraft] = useState<{ keyId: string; keySecret: string; webhookSecret: string } | null>(null);
  const razorpayConfig = gatewayDraft ?? {
    keyId: gatewayResource.data?.keyId || "",
    keySecret: gatewayResource.data?.keySecret || "",
    webhookSecret: gatewayResource.data?.webhookSecret || "",
  };
  const [showKeySecret, setShowKeySecret] = useState(false);
  const [showWebhookSecret, setShowWebhookSecret] = useState(false);
  const [savingRazorpay, setSavingRazorpay] = useState(false);

  const [editingPlan, setEditingPlan] = useState<SaaSPlan | null | undefined>(undefined);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadPlans();
      void loadSubscriptions();
      void loadReviews();
      void loadGateway();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadGateway, loadPlans, loadReviews, loadSubscriptions]);

  const refreshSubscriptions = () => {
    void loadSubscriptions();
    void loadReviews();
  };
  const activeResource = activeTab === "plans" ? planResource : activeTab === "subscriptions" ? subscriptionResource : gatewayResource;
  const refreshSection = activeTab === "plans" ? loadPlans : activeTab === "subscriptions" ? refreshSubscriptions : loadGateway;
  const isRefreshing = activeResource.loading || (activeTab === "subscriptions" && reviewResource.loading);
  const subscriptionWritesReady = subscriptionResource.ready && reviewResource.ready;
  const days = Number(extraDays);
  const validExtensionDays = Number.isSafeInteger(days) && days >= 1 && days <= 365;
  const isAccessExtension = extension?.target.status === "active";
  const proposedEnd = extension && validExtensionDays
    ? new Date(Math.max(Date.parse(extension.end), extension.openedAt) + days * dayMs)
    : null;

  async function handleExtendTrial() {
    if (!extension || !validExtensionDays || !subscriptionWritesReady || extensionBlocked || savingTrial) return;
    setSavingTrial(true);
    setExtensionError("");
    try {
      const result = await billingService.adminExtendTrial(extension.target.id, days, {
        expectedStatus: extension.target.status,
        expectedEnd: extension.end,
      });
      const newEnd = isAccessExtension ? result?.currentPeriodEnd : result?.trialEndsAt;
      toast({
        title: isAccessExtension ? "Access extended" : "Trial extended",
        description: newEnd ? `New end date ${formatEndDate(newEnd)}.` : `Extended by ${days} days.`,
        variant: "success",
      });
      setExtension(null);
      refreshSubscriptions();
    } catch (error) {
      const reason = apiErrorMessage(error, "Could not confirm the extension.");
      const nextRequiresRefresh = (error as { response?: { status?: number } })?.response?.status !== 400;
      setExtensionBlocked(nextRequiresRefresh);
      setExtensionError(nextRequiresRefresh ? `${reason} Close this dialog and review the current end date before trying again.` : reason);
      if (nextRequiresRefresh) refreshSubscriptions();
    } finally {
      setSavingTrial(false);
    }
  }

  function subscriptionActions(row: ExtensionTarget) {
    const end = extensionEnd(row);
    return <div className={styles.actions}>
      {row.status !== "active" && <Button variant="primary" size="sm" disabled={!subscriptionWritesReady}
        onClick={() => { setManualGrantSub(row); setManualGrantReason(""); }}>
        <CheckCircle2 className="h-4 w-4 shrink-0" />Grant access
      </Button>}
      {end && Number.isFinite(Date.parse(end)) && <Button variant="outline" size="sm" disabled={!subscriptionWritesReady} onClick={() => {
        setExtraDays("15");
        setExtensionError("");
        setExtensionBlocked(false);
        setExtension({ target: row, end, openedAt: Date.now() });
      }}>
        <CalendarPlus className="h-4 w-4 shrink-0" />{row.status === "active" ? "Extend access" : "Extend Trial"}
      </Button>}
    </div>;
  }

  const handleSaveRazorpayConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRazorpay || !gatewayResource.ready) return;
    setSavingRazorpay(true);
    try {
      await billingService.adminSaveRazorpayConfig({
        keyId: razorpayConfig.keyId,
        keySecret: razorpayConfig.keySecret,
        webhookSecret: razorpayConfig.webhookSecret,
      });
      toast({
        title: "Razorpay Dynamic Keys Saved",
        description: "Platform payment gateway credentials updated dynamically in MongoDB.",
        variant: "success",
      });
      await loadGateway();
      setGatewayDraft(null);
    } catch (err: any) {
      toast({
        title: "Error Saving Config",
        description: err.response?.data?.message || "Failed to save dynamic keys.",
        variant: "error",
      });
    } finally {
      setSavingRazorpay(false);
    }
  };

  const filteredSubs = subscriptions.filter((s: any) => {
    const orgName = s.organizationId?.name || "";
    return orgName.toLowerCase().includes(searchQuery.toLowerCase());
  });

  if ([planResource, subscriptionResource, reviewResource, gatewayResource].every(resource => resource.loading && resource.data === undefined && !resource.error)) return <div className={styles.workspace} role="status" aria-label="Loading platform billing" aria-busy="true"><Skeleton height="4rem" /><Skeleton height="7rem" /><Skeleton height="3.5rem" /><div className={styles.planGrid}>{[0, 1, 2].map(item => <Skeleton key={item} height="20rem" />)}</div></div>;

  const totalActiveSubs = subscriptions.filter((s: any) => s.status === "active").length;
  const totalTrialingOrgs = subscriptions.filter((s: any) => s.status === "trialing").length;

  return (
    <div className={styles.workspace}>
      <header className={styles.header}><h1>Plans &amp; subscriptions</h1><div className={styles.headerActions}><Button variant="outline" className={styles.iconAction} aria-label="Refresh platform billing" title="Refresh current billing section" onClick={refreshSection} loading={isRefreshing}><RotateCw className="h-4 w-4" /></Button><Button className={styles.createAction} aria-label="Create plan" title="Create plan" disabled={!planResource.ready} onClick={() => setEditingPlan(null)}><Plus className="h-4 w-4" /><span className={styles.createLabel}>Create plan</span></Button></div><p>Manage plan prices, usage limits and organization subscriptions.</p></header>
      <dl className={styles.summary} aria-label="Platform billing summary">
        {[{ label: "Organizations", value: subscriptions.length, resource: subscriptionResource }, { label: "Active subscriptions", value: totalActiveSubs, resource: subscriptionResource }, { label: "Free trials", value: totalTrialingOrgs, resource: subscriptionResource }, { label: "Configured plans", value: plans.length, resource: planResource }].map(metric => <div key={metric.label}><dt>{metric.label}</dt><dd>{metric.resource.data === undefined ? <span aria-label="Unavailable">—</span> : <>{metric.value}{metric.resource.error && <span className="block text-xs font-normal text-text-secondary">Last loaded</span>}</>}</dd></div>)}
      </dl>
      <nav aria-label="Billing sections"><Tabs className={styles.tabs} variant="pills" activeTab={activeTab} scrollActiveIntoView={false} onChange={id => { if (id === "plans" || id === "subscriptions" || id === "razorpay") setActiveTab(id); }} tabs={[{ id: "plans", label: "Plans", icon: <Layers /> }, { id: "subscriptions", label: "Subscriptions", icon: <Building2 /> }, { id: "razorpay", label: "Gateway", icon: <CreditCard /> }]} /></nav>
      {activeResource.loading && activeResource.data === undefined && <div role="status" aria-label="Loading billing section"><Skeleton height="10rem" /></div>}
      {activeTab === "plans" && loadError && <Alert variant={planResource.data ? "warning" : "error"} title={planResource.data ? "Plans could not be refreshed" : "Plans unavailable"} action={<Button variant="outline" onClick={loadPlans} loading={planResource.loading}>Retry plans</Button>}>{planResource.data ? "Showing the last loaded plans. Refresh before making changes." : loadError}</Alert>}
      {activeTab === "plans" && planResource.data !== undefined && <section aria-label="Configured plans" className={styles.planGrid}>
        {!plans.length && <EmptyState icon={<Layers />} title="No plans configured yet" description="Create a subscription plan to set its price, limits and features." />}
        {plans.map(plan => <Card key={plan.id || plan.slug} contentClassName="gap-4">
          <div><div className={styles.planTitle}><h2>{plan.name}</h2><Badge variant={plan.status === "active" ? "success" : "neutral"} size="sm" dot>{plan.status}</Badge></div><p className={`${styles.meta} ${styles.planDescription}`}>{plan.description}</p>{plan.commercialFamily === "location_products" ? <p className="mt-3 text-sm font-medium">Location-based pricing <span className="block mt-1 text-xs font-normal text-text-secondary">Preview selected branches for the total.</span></p> : <p className="mt-3 text-2xl font-semibold tabular-nums">₹{plan.monthlyPrice?.toLocaleString("en-IN")} <span className="text-xs font-normal text-text-secondary">/ month</span></p>}</div>
          <div className="border-t border-border pt-4"><h3 className="mb-3 text-xs font-medium text-text-secondary">Resource limits</h3><dl className={styles.quotaGrid}><div><dt>Locations</dt><dd>{plan.limits?.maxLocations} {plan.limits?.maxLocations === 1 ? "branch" : "branches"}</dd></div><div><dt>Doctors</dt><dd>{plan.limits?.maxDoctors}</dd></div><div><dt>Staff</dt><dd>{plan.limits?.maxStaff}</dd></div><div><dt>Patients</dt><dd>{(plan.limits?.maxPatients || 500).toLocaleString("en-IN")}</dd></div></dl></div>
          <div className="flex flex-wrap gap-1.5">{plan.features?.analytics && <Badge variant="primary" size="sm">Analytics</Badge>}{plan.features?.auditLogs && <Badge variant="primary" size="sm">Audit logs</Badge>}{plan.features?.aiFeatures && <Badge variant="primary" size="sm">Clinical AI</Badge>}{plan.features?.multiBranch && <Badge variant="primary" size="sm">Multi-branch</Badge>}</div>
          {plan.commercialFamily === "location_products" && <div className="space-y-1">
            <p className="text-sm font-medium">{plan.status !== "active" ? "Pharmacy trial unavailable" :
              plan.rootOnlyPharmacy ? "Root-assisted trial" : plan.selfServicePharmacy ? "Public and Root-assisted trial" : "Pharmacy trial unavailable"}</p>
            {plan.status === "active" && (plan.rootOnlyPharmacy || plan.selfServicePharmacy) &&
              <p className={styles.meta}>{pharmacyTrialSummary(plan)}</p>}
          </div>}
          <div className={styles.planFooter}>
            <Button variant="outline" size="sm" aria-label={`Edit plan: ${plan.name}`} disabled={!planResource.ready} onClick={() => setEditingPlan(plan)}><Edit3 className="h-4 w-4" />Edit plan</Button>
            {planResource.ready && plan.status === "active" && plan.commercialFamily === "location_products" && (plan.rootOnlyPharmacy || plan.selfServicePharmacy) &&
              <Link className={buttonClassName({ variant: "outline", size: "sm" })} href={`/dashboard/organizations?create=1&pharmacyPlanId=${encodeURIComponent(plan.id)}`}>Add organization</Link>}
          </div>
        </Card>)}
      </section>}

      {activeTab === "subscriptions" && subscriptionResource.error && <Alert variant="error" title="Subscriptions unavailable" action={<Button variant="outline" onClick={loadSubscriptions} loading={subscriptionResource.loading}>Retry subscriptions</Button>}>{subscriptionResource.error}</Alert>}
      {activeTab === "subscriptions" && reviewResource.error && <Alert variant="error" title="Payment reviews unavailable" action={<Button variant="outline" onClick={loadReviews} loading={reviewResource.loading}>Retry payment reviews</Button>}>Refresh payment reviews before changing subscription access.</Alert>}
      {activeTab === "subscriptions" && subscriptionResource.data !== undefined && <div className={styles.content}>
        {paymentReviews.length > 0 && <Card className="border-warning/40 bg-warning/10"><h2 className="text-sm font-semibold">Captured payments requiring review ({paymentReviews.length})</h2><div className="mt-3 space-y-3">{paymentReviews.map(payment => <div key={payment._id} className={styles.review}><strong>{payment.organizationId?.name || "Organization unavailable"}</strong><p>{payment.planId?.name || "Plan unavailable"} / ₹{payment.amount?.toLocaleString("en-IN")}</p><p className="font-mono text-xs">Order {payment.razorpayOrderId}<br />Payment {payment.razorpayPaymentId}</p><p className="text-xs text-text-secondary">Review the existing entitlement and invoice before a manual grant or refund.</p></div>)}</div></Card>}
        <section aria-label="Organization subscriptions" className={styles.panel}><div className={styles.toolbar}><Input icon={<Search />} type="search" placeholder="Search organization subscriptions" aria-label="Search organization subscriptions" value={searchQuery} onChange={event => setSearchQuery(event.target.value)} /></div>
          <Table className={styles.responsiveTable} data={filteredSubs} searchable={false} showColumnVisibility={false} fitContent caption="Organization subscriptions" emptyMessage="No organization subscriptions match the current search filter." columns={[
            { header: "Organization", accessor: (row: any) => <div className="min-w-0 [overflow-wrap:anywhere]"><p className="text-sm font-semibold">{row.organizationId?.name || "Unassigned"}</p><p className={styles.meta}>{row.organizationId?.city || "General"}</p></div> },
            { header: "Plan", accessor: (row: any) => <div><p className="text-sm font-medium text-accent">{row.planId?.name || "Starter Tier"}</p><p className={styles.meta}><span className="capitalize">{row.billingCycle || "monthly"}</span> cycle</p></div> },
            { header: "Status & period end", accessor: (row: any) => <div><Badge variant={row.status === "active" ? "success" : row.status === "trialing" ? "warning" : "error"} size="sm" dot>{row.status}</Badge><p className={styles.meta}>{new Date(row.currentPeriodEnd || row.trialEndsAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</p></div> },
            { header: "Actions", align: "right", accessor: subscriptionActions },
          ]} renderMobileCard={(row: any) => <article className={styles.subscriptionCard} aria-label={`Subscription for ${row.organizationId?.name || "Unassigned"}`}><div><h3>{row.organizationId?.name || "Unassigned"}</h3><p className={styles.meta}>{row.organizationId?.city || "General"}</p></div><dl className={styles.subscriptionFacts}><div><dt>Plan</dt><dd>{row.planId?.name || "Starter Tier"}<span className="block mt-1 text-xs capitalize text-text-secondary">{row.billingCycle || "monthly"} cycle</span></dd></div><div><dt>Status</dt><dd><Badge variant={row.status === "active" ? "success" : row.status === "trialing" ? "warning" : "error"} size="sm" dot>{row.status}</Badge></dd></div><div className="col-span-2"><dt>Trial / period end</dt><dd>{new Date(row.currentPeriodEnd || row.trialEndsAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</dd></div></dl>{subscriptionActions(row)}</article>} />
        </section>
      </div>}

      {activeTab === "razorpay" && gatewayResource.error && <Alert variant="error" title="Gateway configuration unavailable" action={<Button variant="outline" onClick={loadGateway} loading={gatewayResource.loading}>Retry gateway</Button>}>{gatewayResource.error}</Alert>}
      {activeTab === "razorpay" && gatewayResource.data !== undefined && (
        <Card className="rounded-2xl border border-border/80 bg-surface shadow-xs overflow-hidden">
          <form onSubmit={handleSaveRazorpayConfig}>
            <CardHeader className={styles.gatewayHeading}>
              <div>
                <CardTitle as="h2" className="text-base font-semibold text-text">
                  Razorpay Platform Payment Gateway
                </CardTitle>
                <CardDescription className="text-xs text-text-muted mt-0.5">
                  Configure payment credentials for subscription checkout and payment updates.
                </CardDescription>
              </div>

            </CardHeader>

            <CardContent className="pt-4 space-y-4">
              <div className={styles.formGrid}>
                <Input
                  label="Razorpay Key ID (RAZORPAY_KEY_ID)"
                  disabled={savingRazorpay}
                  placeholder="rzp_live_xxxxxxxxxxxx"
                  value={razorpayConfig.keyId}
                  onChange={(e) => setGatewayDraft({ ...razorpayConfig, keyId: e.target.value })}
                />
                <div>
                  <Input
                    label="Razorpay Key Secret (RAZORPAY_KEY_SECRET)"
                    disabled={savingRazorpay}
                    type={showKeySecret ? "text" : "password"}
                    placeholder="Enter Razorpay Key Secret"
                    value={razorpayConfig.keySecret}
                    onChange={(e) => setGatewayDraft({ ...razorpayConfig, keySecret: e.target.value })}
                  />
                  <button
                    type="button"
                    aria-label={showKeySecret ? "Hide Razorpay key secret" : "Show Razorpay key secret"}
                    onClick={() => setShowKeySecret(!showKeySecret)}
                    className={styles.secretAction}
                  >
                    {showKeySecret ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    {showKeySecret ? "Hide secret" : "Show secret"}
                  </button>
                </div>
              </div>

              <div className={styles.formGrid}>
                <div>
                  <Input
                    label="Razorpay Webhook Secret (RAZORPAY_WEBHOOK_SECRET)"
                    disabled={savingRazorpay}
                    type={showWebhookSecret ? "text" : "password"}
                    placeholder="Enter Webhook Secret"
                    value={razorpayConfig.webhookSecret}
                    onChange={(e) => setGatewayDraft({ ...razorpayConfig, webhookSecret: e.target.value })}
                  />
                  <button
                    type="button"
                    aria-label={showWebhookSecret ? "Hide webhook secret" : "Show webhook secret"}
                    onClick={() => setShowWebhookSecret(!showWebhookSecret)}
                    className={styles.secretAction}
                  >
                    {showWebhookSecret ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    {showWebhookSecret ? "Hide secret" : "Show secret"}
                  </button>
                </div>
                <Input
                  label="Registered Webhook Endpoint URL"
                  readOnly
                  value={`${API_URL}/billing/webhook`}
                />
              </div>

              <div className="p-3.5 bg-primary-500/[0.04] border border-primary-500/20 rounded-2xl text-xs text-text-muted leading-relaxed flex items-start gap-2.5">
                <Shield className="w-4 h-4 text-accent shrink-0 mt-0.5" />
                <div>
                  <strong className="text-text font-semibold">Platform payment account:</strong> Subscription payments for all organizations use these credentials. Update them only when changing the payment account.
                </div>
              </div>
            <div className={styles.formActions}><Button type="submit" variant="primary" loading={savingRazorpay} disabled={!gatewayResource.ready}><KeyRound className="h-4 w-4" />Save Gateway Keys</Button></div>
            </CardContent>
          </form>
        </Card>
      )}

      {/* ──────────────────────────────────────────────────────────────────────────
          7. EXTEND TRIAL MODAL
         ────────────────────────────────────────────────────────────────────────── */}
      {extension && (
        <Modal
          open
          onClose={() => setExtension(null)}
          title={isAccessExtension ? "Extend access period" : "Extend Free Trial Period"}
          size="sm"
          busy={savingTrial}
        >
          <div className="space-y-4 pt-1">
            <p className="text-sm font-medium">{extension.target.organizationId?.name || "Organization"}</p>
            <p className="text-sm text-text-secondary">Current end date {formatEndDate(extension.end)}.</p>
            <Input
              label={isAccessExtension ? "Additional access days" : "Additional Trial Days"}
              type="number"
              min={1}
              max={365}
              step={1}
              disabled={savingTrial || extensionBlocked}
              value={extraDays}
              onChange={(e) => setExtraDays(e.target.value)}
            />
            {proposedEnd && <p className="text-sm text-text-secondary">Proposed end date {formatEndDate(proposedEnd)}.</p>}
            {extensionError && <Alert variant="error">{extensionError}</Alert>}
            <div className={`${styles.formActions} pt-3 border-t border-border/60`}>
              <Button variant="outline" size="sm" disabled={savingTrial} onClick={() => setExtension(null)} className="w-full sm:w-auto min-h-[44px] sm:min-h-[36px]">
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                loading={savingTrial}
                disabled={!validExtensionDays || extensionBlocked || !subscriptionWritesReady}
                onClick={handleExtendTrial}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-[36px] font-semibold"
              >
                Confirm Extension
              </Button>
            </div>
          </div>
        </Modal>
      )}

      <Modal open={!!manualGrantSub} onClose={() => setManualGrantSub(null)} title="Grant manual subscription access" size={manualGrantSub?.planId?.commercialFamily === "location_products" ? "lg" : "sm"}>
        {manualGrantSub?.planId?.commercialFamily === "location_products" ? <ProductAccessSetup organizationId={manualGrantSub.organizationId?.id || manualGrantSub.organizationId?._id} subscriptionId={manualGrantSub.id} onSaved={() => { setManualGrantSub(null); refreshSubscriptions(); }} /> : <div className="space-y-4 pt-1">
          <p className="text-sm text-text-secondary">Grant {manualGrantSub?.organizationId?.name} access to {manualGrantSub?.planId?.name}. This is a Root override and does not record a payment.</p>
          <Input label="Reason for manual grant" value={manualGrantReason} onChange={(event) => setManualGrantReason(event.target.value)} placeholder="Describe the approved exception" minLength={10} />
          <div className={styles.formActions}>
            <Button variant="outline" onClick={() => setManualGrantSub(null)}>Cancel</Button>
            <Button disabled={manualGrantReason.trim().length < 10 || !manualGrantSub?.planId?.slug} loading={savingManualGrant} onClick={async () => {
              if (!manualGrantSub?.planId?.slug) return;
              setSavingManualGrant(true);
              try {
                await billingService.adminActivateSubscription(manualGrantSub.id, manualGrantSub.planId.slug, manualGrantSub.billingCycle || "monthly", manualGrantReason.trim());
                toast({ title: "Access granted", description: "The manual entitlement is active and attributed to this Root account.", variant: "success" });
                setManualGrantSub(null);
                refreshSubscriptions();
              } catch (err: any) {
                toast({ title: "Grant failed", description: err.response?.data?.message || "Could not grant subscription access.", variant: "error" });
              } finally { setSavingManualGrant(false); }
            }}>Grant access</Button>
          </div>
        </div>}
      </Modal>

      {/* ──────────────────────────────────────────────────────────────────────────
          8. PLAN EDIT / CREATE MODAL
         ────────────────────────────────────────────────────────────────────────── */}
      {editingPlan !== undefined && <AdminPlanEditor initial={editingPlan ?? undefined} onClose={() => setEditingPlan(undefined)}
        onSaved={name => {
          toast({ title: "Plan saved", description: name, variant: "success" });
          setEditingPlan(undefined);
          void loadPlans();
        }} />}
    </div>
  );
}
