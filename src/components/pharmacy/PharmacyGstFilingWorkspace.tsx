"use client";

import { useCallback, useEffect, useState } from "react";
import { Alert, Badge, Button, Card, DatePicker, Input, Modal, Select, Spinner, Table, Tabs } from "@/components/ui";
import { pharmacyFinanceMessage } from "@/hooks/usePharmacyFinanceCommand";
import { useLatestRead } from "@/hooks/useLatestRead";
import {
  closeAndCarryForwardFy,
  closeGstPeriod,
  downloadGstr3bJson,
  downloadGstr3bTallyXml,
  fetchAccountingPeriods,
  fetchGstReconciliation,
  fetchGstr3bPreparation,
  recordGstFilingAck,
  reopenGstPeriod,
  type AccountingPeriodRecord,
  type FyCarryForwardResult,
  type GstAndFinanceReconciliationResponse,
  type Gstr3bPreparationResponse,
} from "@/lib/pharmacyAccounting";
import { triggerBlobDownload } from "@/lib/pharmacyWholesaleInvoice";
import { hasPharmacySettingsAccess } from "@/lib/pharmacyCapabilities";
import { useAuthStore } from "@/store/authStore";
import { money } from "./pharmacyWorkspace";

const formatInr = (paise: number) => money(paise / 100);

function currentMonthKey(): string {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}

function currentFyKey(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth() + 1;
  const start = m >= 4 ? y : y - 1;
  return `${start}-${String(start + 1).slice(-2)}`;
}

function statusBadgeVariant(status: string): "success" | "warning" | "danger" | "neutral" {
  if (status === "closed" || status === "acknowledgement_recorded") return "success";
  if (status === "reopened") return "warning";
  return "neutral";
}

export function PharmacyGstFilingWorkspace({ locationId }: { locationId: string }) {
  const user = useAuthStore(state => state.user);
  const canManageAccounting = hasPharmacySettingsAccess(user);
  const [periodKey, setPeriodKey] = useState(currentMonthKey);
  const [workspaceTab, setWorkspaceTab] = useState("gstr3b");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [prep, setPrep] = useState<Gstr3bPreparationResponse | null>(null);
  const [recon, setRecon] = useState<GstAndFinanceReconciliationResponse | null>(null);
  const [periods, setPeriods] = useState<AccountingPeriodRecord[]>([]);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionMessage, setActionMessage] = useState("");
  const [actionError, setActionError] = useState("");

  // Modals
  const [ackModalOpen, setAckModalOpen] = useState(false);
  const [ackRef, setAckRef] = useState("");
  const [ackNotes, setAckNotes] = useState("");

  const [reopenTarget, setReopenTarget] = useState<AccountingPeriodRecord | null>(null);
  const [reopenAuthBy, setReopenAuthBy] = useState("");
  const [reopenAuthRef, setReopenAuthRef] = useState("");
  const [reopenReason, setReopenReason] = useState("");

  // FY Carry Forward
  const [fyKey, setFyKey] = useState(currentFyKey);
  const [fyPreview, setFyPreview] = useState<FyCarryForwardResult | null>(null);
  const [fyConfirmOpen, setFyConfirmOpen] = useState(false);

  const beginLoad = useLatestRead();

  const loadWorkspace = useCallback(async () => {
    const req = beginLoad();
    setLoading(true);
    setError("");
    try {
      const [prepRes, reconRes, periodRows] = await Promise.all([
        fetchGstr3bPreparation({ locationId, periodKey }, req.signal).catch(err => {
          if (err?.name === "CanceledError") throw err;
          return null;
        }),
        fetchGstReconciliation({ locationId, periodKey }, req.signal),
        fetchAccountingPeriods(locationId, req.signal),
      ]);
      if (!req.isCurrent()) return;
      setPrep(prepRes);
      setRecon(reconRes);
      setPeriods(periodRows);
    } catch (failure) {
      if (req.isCurrent()) setError(pharmacyFinanceMessage(failure));
    } finally {
      if (req.isCurrent()) setLoading(false);
    }
  }, [beginLoad, locationId, periodKey]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  async function handleExportGstr3bJson() {
    setActionError("");
    setActionBusy(true);
    try {
      const { blob, filename } = await downloadGstr3bJson({ locationId, periodKey });
      triggerBlobDownload(blob, filename);
      setActionMessage("Exported GSTR-3B preparation worksheet JSON (not filed on GSTN).");
    } catch (err) {
      setActionError(pharmacyFinanceMessage(err));
    } finally {
      setActionBusy(false);
    }
  }

  async function handleExportGstr3bTally() {
    setActionError("");
    setActionBusy(true);
    try {
      const { blob, filename } = await downloadGstr3bTallyXml({ locationId, periodKey });
      triggerBlobDownload(blob, filename);
      setActionMessage("Exported GSTR-3B Sec 49 / Rule 88A offset Tally Journal XML.");
    } catch (err) {
      setActionError(pharmacyFinanceMessage(err));
    } finally {
      setActionBusy(false);
    }
  }

  async function handleCloseMonth(targetKey: string) {
    setActionError("");
    setActionMessage("");
    setActionBusy(true);
    try {
      const saved = await closeGstPeriod({ locationId, periodKey: targetKey });
      setActionMessage(`Locked GST month ${saved.periodKey}. Backdated edits are now blocked.`);
      await loadWorkspace();
    } catch (err) {
      setActionError(pharmacyFinanceMessage(err));
    } finally {
      setActionBusy(false);
    }
  }

  async function handleSaveAck(e: React.FormEvent) {
    e.preventDefault();
    setActionError("");
    setActionBusy(true);
    try {
      const saved = await recordGstFilingAck(periodKey, {
        locationId,
        acknowledgementNumber: ackRef.trim(),
        notes: ackNotes.trim() || undefined,
      });
      setAckModalOpen(false);
      setAckRef("");
      setAckNotes("");
      setActionMessage(`Recorded GSTN ARN ${saved.filingAckNo} for ${saved.periodKey}.`);
      await loadWorkspace();
    } catch (err) {
      setActionError(pharmacyFinanceMessage(err));
    } finally {
      setActionBusy(false);
    }
  }

  async function handleReopen(e: React.FormEvent) {
    e.preventDefault();
    if (!reopenTarget) return;
    setActionError("");
    setActionBusy(true);
    try {
      const reopened = await reopenGstPeriod(reopenTarget.periodKey, {
        locationId,
        periodType: reopenTarget.periodType,
        authorizedBy: reopenAuthBy.trim(),
        authorizationReference: reopenAuthRef.trim(),
        reason: reopenReason.trim(),
      });
      setReopenTarget(null);
      setReopenAuthBy("");
      setReopenAuthRef("");
      setReopenReason("");
      setActionMessage(`Reopened ${reopened.periodKey} with audit reference.`);
      await loadWorkspace();
    } catch (err) {
      setActionError(pharmacyFinanceMessage(err));
    } finally {
      setActionBusy(false);
    }
  }

  async function handleFyCarryForward(dryRun: boolean) {
    setActionError("");
    setActionMessage("");
    setActionBusy(true);
    try {
      const res = await closeAndCarryForwardFy({ locationId, financialYear: fyKey, dryRun });
      setFyPreview(res);
      if (!dryRun) {
        setFyConfirmOpen(false);
        setActionMessage(`Closed FY ${res.closingFinancialYear} and carried opening ledgers forward to FY ${res.openingFinancialYear}.`);
        await loadWorkspace();
      }
    } catch (err) {
      setActionError(pharmacyFinanceMessage(err));
    } finally {
      setActionBusy(false);
    }
  }

  const fyOptions = [0, 1, 2].map(offset => {
    const startYear = new Date().getUTCFullYear() - offset;
    const key = `${startYear}-${String(startYear + 1).slice(-2)}`;
    return { value: key, label: `FY ${key}` };
  });

  const t31Rows = prep
    ? [
        { key: "3.1(a)", label: "Outward taxable supplies (other than zero/nil/exempt)", ...prep.gstr3b.table3_1.a_outwardTaxable },
        { key: "3.1(b)", label: "Outward taxable supplies (zero rated: Export / SEZ)", ...prep.gstr3b.table3_1.b_outwardZeroRated },
        { key: "3.1(c)", label: "Other outward supplies (Nil rated, exempted)", ...prep.gstr3b.table3_1.c_outwardNilExempt },
        { key: "3.1(d)", label: "Inward supplies liable to Reverse Charge (RCM)", ...prep.gstr3b.table3_1.d_inwardRcm },
        { key: "3.1(e)", label: "Non-GST outward supplies", ...prep.gstr3b.table3_1.e_nonGstOutward },
      ]
    : [];

  const t4Rows = prep
    ? [
        { section: "4(A)(3)", description: "Inward supplies liable to reverse charge (RCM ITC)", ...prep.gstr3b.table4.a_itcAvailable.a3_inwardRcm },
        { section: "4(A)(5)", description: "All other ITC (eligible B2B purchases & debit notes)", ...prep.gstr3b.table4.a_itcAvailable.a5_allOtherItc },
        { section: "4(B)(1)", description: "Permanent reversal: Sec 17(5) write-offs/samples & Rule 42/43", ...prep.gstr3b.table4.b_itcReversed.b1_permanentSec17_5_Rule42_43 },
        { section: "4(B)(2)", description: "Temporary reversal: Rule 37 unpaid >180d & other", ...prep.gstr3b.table4.b_itcReversed.b2_temporaryRule37_Mismatch },
        { section: "4(C)", description: "Net ITC available for offset [4(A) - 4(B)]", ...prep.gstr3b.table4.c_netItcAvailable },
        { section: "4(D)(1)", description: "ITC reclaimed under Rule 37 upon supplier payment", ...prep.gstr3b.table4.d_otherDetails.d1_reclaimedRule37 },
      ]
    : [];

  const periodButtonLabel = recon?.periodStatus === "closed" ? "Closed" : recon?.periodStatus === "reopened" ? "Re-lock month" : "Close month";

  return (
    <div className="space-y-3">
      <Card padding="sm" className="rounded-xl shadow-none">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-48">
              <DatePicker
                size="sm"
                mode="month"
                label="GST return month"
                value={periodKey}
                onChange={v => {
                  if (v && /^\d{4}-\d{2}/.test(v)) setPeriodKey(v.slice(0, 7));
                }}
              />
            </div>
            {recon && (
              <div className="flex flex-wrap items-center gap-2 pb-1 text-xs">
                <Badge variant={statusBadgeVariant(recon.periodStatus)}>{recon.periodStatus.toUpperCase()}</Badge>
                <Badge variant={statusBadgeVariant(recon.statutoryFilingStatus)}>
                  {recon.statutoryFilingStatus === "acknowledgement_recorded" ? "GSTN ARN Recorded" : "Preparation Only"}
                </Badge>
                <span className="text-text-secondary">
                  {recon.startDate} to {recon.endDate} (FY {recon.financialYear})
                </span>
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="xs" variant="outline" disabled={loading || actionBusy} onClick={() => void loadWorkspace()}>
              Refresh
            </Button>
            {canManageAccounting && recon && recon.periodStatus !== "closed" && (
              <Button size="xs" variant="primary" disabled={loading || actionBusy} onClick={() => void handleCloseMonth(periodKey)}>
                {periodButtonLabel}
              </Button>
            )}
          </div>
        </div>
      </Card>

      {actionError && <Alert variant="error" title="Action blocked">{actionError}</Alert>}
      {actionMessage && <Alert variant="success" title="Accounting update">{actionMessage}</Alert>}
      {error && <Alert variant="error" title="Could not load GST workspace">{error}</Alert>}

      {loading ? (
        <div className="flex items-center justify-center py-10">
          <Spinner size="sm" label="Loading GSTR-3B & reconciliation workspace..." />
        </div>
      ) : (
        <Tabs
          activeTab={workspaceTab}
          onChange={setWorkspaceTab}
          scrollActiveIntoView={false}
          tabs={[
            {
              id: "gstr3b",
              label: "GSTR-3B Worksheet",
              content: prep ? (
                <div className="space-y-3 pt-2">
                  <Alert variant="warning" title="Preparation & Reconciliation Worksheet Only">
                    {prep.disclaimer}
                    {prep.filingAckNo && (
                      <div className="mt-1 font-medium">
                        Recorded GSTN ARN: {prep.filingAckNo} {prep.filedAt ? `on ${prep.filedAt.slice(0, 10)}` : ""}
                      </div>
                    )}
                  </Alert>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs text-text-secondary">
                      Opening Electronic Credit Ledger ({prep.openingCreditSource}):{" "}
                      <strong className="text-text">
                        IGST {formatInr(prep.openingCreditLedger.igstPaise)} · CGST {formatInr(prep.openingCreditLedger.cgstPaise)} · SGST {formatInr(prep.openingCreditLedger.sgstPaise + prep.openingCreditLedger.utgstPaise)}
                      </strong>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button size="xs" variant="outline" disabled={actionBusy} onClick={() => void handleExportGstr3bJson()}>
                        Export 3B JSON
                      </Button>
                      <Button size="xs" variant="outline" disabled={actionBusy} onClick={() => void handleExportGstr3bTally()}>
                        Tally 3B Journal
                      </Button>
                      {canManageAccounting && (
                        <Button size="xs" variant="secondary" disabled={actionBusy} onClick={() => setAckModalOpen(true)}>
                          Record GSTN ARN
                        </Button>
                      )}
                    </div>
                  </div>

                  {prep.gstr3b.warnings.length > 0 && (
                    <Alert variant="info" title="Preparation checks">
                      <ul className="list-disc pl-4 text-xs">
                        {prep.gstr3b.warnings.map((w, i) => <li key={i}>{w}</li>)}
                      </ul>
                    </Alert>
                  )}

                  <Card padding="none" className="rounded-xl shadow-none">
                    <div className="border-b border-border/70 px-3 py-2 text-xs font-semibold text-text">
                      Table 3.1: Outward Supplies &amp; Inward Reverse Charge
                    </div>
                    <Table
                      variant="flat"
                      density="compact"
                      fitContent
                      searchable={false}
                      pagination={false}
                      showColumnVisibility={false}
                      keyField="key"
                      data={t31Rows}
                      columns={[
                        { key: "key", header: "Row" },
                        { key: "label", header: "Nature of supply" },
                        { key: "taxable", header: "Taxable", align: "right", render: r => formatInr(r.taxablePaise) },
                        { key: "igst", header: "IGST", align: "right", render: r => formatInr(r.igstPaise) },
                        { key: "cgst", header: "CGST", align: "right", render: r => formatInr(r.cgstPaise) },
                        { key: "sgst", header: "SGST/UTGST", align: "right", render: r => formatInr(r.sgstPaise + r.utgstPaise) },
                      ]}
                    />
                  </Card>

                  <Card padding="none" className="rounded-xl shadow-none">
                    <div className="border-b border-border/70 px-3 py-2 text-xs font-semibold text-text">
                      Table 4: Eligible ITC (Circular 170/02/2022-GST Structure)
                    </div>
                    <Table
                      variant="flat"
                      density="compact"
                      fitContent
                      searchable={false}
                      pagination={false}
                      showColumnVisibility={false}
                      keyField="section"
                      data={t4Rows}
                      columns={[
                        { key: "section", header: "Table 4" },
                        { key: "description", header: "Details" },
                        { key: "igst", header: "IGST", align: "right", render: r => formatInr(r.igstPaise) },
                        { key: "cgst", header: "CGST", align: "right", render: r => formatInr(r.cgstPaise) },
                        { key: "sgst", header: "SGST/UTGST", align: "right", render: r => formatInr(r.sgstPaise + r.utgstPaise) },
                      ]}
                    />
                  </Card>

                  <Card padding="sm" className="rounded-xl shadow-none">
                    <h4 className="text-xs font-semibold text-text">Table 6.1: Payment of Tax (Sec 49(5) &amp; Rule 88A Cross-Utilization)</h4>
                    <p className="mt-0.5 text-[11px] text-text-secondary">{prep.gstr3b.table6_1.setOffPolicyNote}</p>
                    <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4 text-xs">
                      <div className="rounded-lg border border-border/70 p-2.5">
                        <div className="text-[11px] text-text-secondary">Forward Output Tax</div>
                        <div className="mt-1 font-semibold text-text">
                          {formatInr(
                            prep.gstr3b.table6_1.forwardLiability.igstPaise +
                              prep.gstr3b.table6_1.forwardLiability.cgstPaise +
                              prep.gstr3b.table6_1.forwardLiability.sgstPaise +
                              prep.gstr3b.table6_1.forwardLiability.utgstPaise,
                          )}
                        </div>
                      </div>
                      <div className="rounded-lg border border-border/70 p-2.5">
                        <div className="text-[11px] text-text-secondary">ITC Set-off Utilized</div>
                        <div className="mt-1 font-semibold text-success">
                          {formatInr(prep.gstr3b.table6_1.itcUtilized.totalItcUtilizedPaise)}
                        </div>
                      </div>
                      <div className="rounded-lg border border-border/70 p-2.5">
                        <div className="text-[11px] text-text-secondary">Total Cash Payable (incl. RCM)</div>
                        <div className="mt-1 font-semibold text-text">
                          {formatInr(
                            prep.gstr3b.table6_1.cashPayableTotal.igstPaise +
                              prep.gstr3b.table6_1.cashPayableTotal.cgstPaise +
                              prep.gstr3b.table6_1.cashPayableTotal.sgstPaise +
                              prep.gstr3b.table6_1.cashPayableTotal.utgstPaise,
                          )}
                        </div>
                      </div>
                      <div className="rounded-lg border border-border/70 p-2.5">
                        <div className="text-[11px] text-text-secondary">Closing Electronic Credit Ledger</div>
                        <div className="mt-1 font-semibold text-accent">
                          {formatInr(
                            prep.gstr3b.table6_1.closingCreditLedger.igstPaise +
                              prep.gstr3b.table6_1.closingCreditLedger.cgstPaise +
                              prep.gstr3b.table6_1.closingCreditLedger.sgstPaise +
                              prep.gstr3b.table6_1.closingCreditLedger.utgstPaise,
                          )}
                        </div>
                      </div>
                    </div>
                  </Card>
                </div>
              ) : (
                <Alert variant="info" title="GSTR-3B not applicable or profile incomplete">
                  Configure a Regular GST branch tax profile to generate GSTR-3B preparation tables. Composition branches file CMP-08 under Operational Reports.
                </Alert>
              ),
            },
            {
              id: "reconciliation",
              label: "Books vs GST & Exceptions",
              badge: recon?.readinessIssues.length || undefined,
              content: recon ? (
                <div className="space-y-3 pt-2">
                  {recon.readinessIssues.length > 0 ? (
                    <div className="space-y-2">
                      {recon.readinessIssues.map(issue => (
                        <Alert key={issue.code} variant={issue.severity === "blocker" ? "error" : "warning"} title={issue.title}>
                          {issue.detail}
                        </Alert>
                      ))}
                    </div>
                  ) : (
                    <Alert variant="success" title="Books, GST, Till & Compliance reconciled">
                      No blocking discrepancies detected for this period.
                    </Alert>
                  )}

                  <div className="grid grid-cols-1 gap-3 md:grid-cols-3 text-xs">
                    <Card padding="sm" className="rounded-xl shadow-none space-y-1">
                      <div className="font-semibold text-text">Outward Books vs GSTR-1</div>
                      <p className="text-text-secondary">Active bills: {recon.outwardCrossCheck.activeInvoicesCount} · Cancelled: {recon.outwardCrossCheck.cancelledInvoicesCount} · Option 72A: {recon.outwardCrossCheck.optionAReturnSuppliesCount}</p>
                      <p>Net book taxable: <strong>{formatInr(recon.outwardCrossCheck.netBookOutwardTaxablePaise)}</strong></p>
                      <p>GSTR-1 total taxable: <strong>{formatInr(recon.outwardCrossCheck.gstr1Summary?.totalOutwardTaxablePaise ?? 0)}</strong></p>
                      <p>Commercial notes excluded: {recon.outwardCrossCheck.commercialNotesCount} ({formatInr(recon.outwardCrossCheck.commercialNotesTotalPaise)})</p>
                    </Card>

                    <Card padding="sm" className="rounded-xl shadow-none space-y-1">
                      <div className="font-semibold text-text">Inward Purchases &amp; ITC</div>
                      <p className="text-text-secondary">Posted bills: {recon.inwardCrossCheck.postedPurchasesCount} · ITC rows: {recon.inwardCrossCheck.itcEntriesCount}</p>
                      <p>Purchase taxable: <strong>{formatInr(recon.inwardCrossCheck.purchaseTaxablePaise)}</strong></p>
                      <p>Purchase tax booked: <strong>{formatInr(recon.inwardCrossCheck.purchaseTaxPaise)}</strong></p>
                      <p className={recon.inwardCrossCheck.rule37AtRiskCount > 0 ? "text-warning-text font-medium" : "text-text-secondary"}>
                        Rule 37 overdue (&gt;180d): {recon.inwardCrossCheck.rule37AtRiskCount} bills ({formatInr(recon.inwardCrossCheck.rule37AtRiskPayablePaise)})
                      </p>
                    </Card>

                    <Card padding="sm" className="rounded-xl shadow-none space-y-1">
                      <div className="font-semibold text-text">Collections &amp; Drawer Health</div>
                      <p className="text-text-secondary">Counter collections: <strong>{formatInr(recon.collectionsAndTillCheck.counterCollectedPaise)}</strong></p>
                      <p>UPI: {formatInr(recon.collectionsAndTillCheck.tenderTotals.upi || 0)} · Card: {formatInr(recon.collectionsAndTillCheck.tenderTotals.card || 0)} · Cash: {formatInr(recon.collectionsAndTillCheck.tenderTotals.cash || 0)}</p>
                      <p>Drawers open: {recon.collectionsAndTillCheck.openPeriodDrawersCount} · Pending variances: {recon.collectionsAndTillCheck.unresolvedVarianceDrawersCount}</p>
                      <p>Gateway review intents: {recon.collectionsAndTillCheck.pendingGatewayIntentsCount}</p>
                    </Card>
                  </div>
                </div>
              ) : null,
            },
            {
              id: "periods",
              label: "Period Locks & Audit",
              badge: periods.length || undefined,
              content: (
                <div className="space-y-3 pt-2">
                  <Table
                    variant="flat"
                    density="compact"
                    fitContent
                    searchable={false}
                    pagination={false}
                    showColumnVisibility={false}
                    keyField="id"
                    data={periods}
                    emptyMessage="No GST months or financial years have been closed yet."
                    columns={[
                      { key: "periodKey", header: "Period", render: r => <span className="font-medium text-text">{r.periodKey} ({r.periodType === "financial_year" ? "FY" : "Month"})</span> },
                      { key: "status", header: "Lock State", render: r => <Badge variant={statusBadgeVariant(r.status)}>{r.status}</Badge> },
                      { key: "filing", header: "Statutory Status", render: r => <Badge variant={statusBadgeVariant(r.statutoryFilingStatus)}>{r.filingAckNo ? `ARN ${r.filingAckNo}` : "Prep Only"}</Badge> },
                      { key: "outward", header: "Outward Tax", align: "right", render: r => r.closingSnapshot ? formatInr(r.closingSnapshot.outwardTaxPaise) : "—" },
                      { key: "netCash", header: "Net Cash GST", align: "right", render: r => r.closingSnapshot?.netCashTaxPayable ? formatInr(r.closingSnapshot.netCashTaxPayable.totalPaise ?? 0) : "—" },
                      {
                        key: "actions",
                        header: "Actions",
                        render: r => (
                          <div className="flex gap-1.5">
                            {canManageAccounting && r.status === "closed" ? (
                              <Button size="xs" variant="outline" onClick={() => setReopenTarget(r)}>
                                Reopen
                              </Button>
                            ) : canManageAccounting && r.periodType === "gst_month" ? (
                              <Button size="xs" variant="secondary" disabled={actionBusy} onClick={() => void handleCloseMonth(r.periodKey)}>
                                Lock
                              </Button>
                            ) : null}
                          </div>
                        ),
                      },
                    ]}
                  />
                </div>
              ),
            },
            {
              id: "fyClose",
              label: "FY Closing & Carry-Forward",
              content: (
                <div className="space-y-3 pt-2">
                  <Card padding="sm" className="rounded-xl shadow-none space-y-3">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                      <div className="w-56">
                        <Select
                          size="sm"
                          label="Financial year to close"
                          value={fyKey}
                          options={fyOptions}
                          onChange={e => setFyKey(e.target.value)}
                        />
                      </div>
                      {canManageAccounting && (
                        <>
                          <Button size="xs" variant="outline" disabled={actionBusy} onClick={() => void handleFyCarryForward(true)}>
                            Preview carry-forward
                          </Button>
                          <Button size="xs" variant="primary" disabled={actionBusy} onClick={() => setFyConfirmOpen(true)}>
                            Close FY &amp; carry forward
                          </Button>
                        </>
                      )}
                    </div>
                    {!canManageAccounting && (
                      <p className="text-xs text-text-secondary">
                        Period locking, GSTN acknowledgements, and FY carry-forward require pharmacy owner or organization administrator access.
                      </p>
                    )}
                    <p className="text-xs text-text-secondary">
                      Freezes 31 March party receivables, supplier payables, stock valuation, drawer cash, and Electronic Credit Ledger (IGST/CGST/SGST/UTGST) onto the 1 April opening record without duplicating live invoices.
                    </p>
                  </Card>

                  {fyPreview && (
                    <Card padding="sm" className="rounded-xl shadow-none space-y-2 text-xs">
                      <Alert variant="info" title={`Preview: FY ${fyPreview.closingFinancialYear} -> FY ${fyPreview.openingFinancialYear}`}>
                        {fyPreview.doubleCountingGuardNotice}
                      </Alert>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                        <div className="rounded-lg border border-border/70 p-2">
                          <div className="text-[11px] text-text-secondary">Credit Ledger C/F</div>
                          <div className="font-semibold text-accent">{formatInr(fyPreview.fyOpeningLedger.openingCreditLedger.totalPaise ?? 0)}</div>
                        </div>
                        <div className="rounded-lg border border-border/70 p-2">
                          <div className="text-[11px] text-text-secondary">Customer Dues C/F</div>
                          <div className="font-semibold">{formatInr(fyPreview.fyOpeningLedger.customerReceivablesPaise)}</div>
                        </div>
                        <div className="rounded-lg border border-border/70 p-2">
                          <div className="text-[11px] text-text-secondary">Customer Advances</div>
                          <div className="font-semibold">{formatInr(fyPreview.fyOpeningLedger.customerAdvancesPaise)}</div>
                        </div>
                        <div className="rounded-lg border border-border/70 p-2">
                          <div className="text-[11px] text-text-secondary">Supplier Payables C/F</div>
                          <div className="font-semibold">{formatInr(fyPreview.fyOpeningLedger.supplierPayablesPaise)}</div>
                        </div>
                        <div className="rounded-lg border border-border/70 p-2">
                          <div className="text-[11px] text-text-secondary">Closing Till Cash</div>
                          <div className="font-semibold">{formatInr(fyPreview.fyOpeningLedger.closingDrawerCashPaise)}</div>
                        </div>
                        <div className="rounded-lg border border-border/70 p-2">
                          <div className="text-[11px] text-text-secondary">Closing Stock Value</div>
                          <div className="font-semibold">{formatInr(fyPreview.fyOpeningLedger.stockValuationPaise)}</div>
                        </div>
                      </div>
                    </Card>
                  )}
                </div>
              ),
            },
          ]}
        />
      )}

      {ackModalOpen && (
        <Modal open title={`Record GSTN Portal ARN (${periodKey})`} onClose={() => setAckModalOpen(false)} size="sm">
          <form onSubmit={handleSaveAck} className="space-y-3">
            <Input
              size="sm"
              label="GSTN ARN / Acknowledgement number"
              placeholder="e.g. AA2711260012345"
              value={ackRef}
              onChange={e => setAckRef(e.target.value)}
              required
            />
            <Input
              size="sm"
              label="Filing notes (optional)"
              value={ackNotes}
              onChange={e => setAckNotes(e.target.value)}
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" size="xs" variant="outline" onClick={() => setAckModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" size="xs" variant="primary" disabled={actionBusy}>
                Save ARN
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {reopenTarget && (
        <Modal open title={`Reopen Locked Period (${reopenTarget.periodKey})`} onClose={() => setReopenTarget(null)} size="md">
          <form onSubmit={handleReopen} className="space-y-3">
            <Alert variant="warning" title="Authorized Reopening Audit Required">
              Post-close adjustments after reopening are logged against the period revision and audit trail.
            </Alert>
            <Input
              size="sm"
              label="Authorized by (Partner / Owner / CA)"
              value={reopenAuthBy}
              onChange={e => setReopenAuthBy(e.target.value)}
              required
            />
            <Input
              size="sm"
              label="Authorization / Ticket reference"
              value={reopenAuthRef}
              onChange={e => setReopenAuthRef(e.target.value)}
              required
            />
            <Input
              size="sm"
              label="Reason for reopening"
              placeholder="Minimum 8 characters explaining required correction"
              value={reopenReason}
              onChange={e => setReopenReason(e.target.value)}
              required
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" size="xs" variant="outline" onClick={() => setReopenTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" size="xs" variant="primary" disabled={actionBusy}>
                Authorize reopen
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {fyConfirmOpen && (
        <Modal open title={`Close FY ${fyKey} & Carry Balances Forward?`} onClose={() => setFyConfirmOpen(false)} size="sm">
          <div className="space-y-3 text-xs">
            <p className="text-text-secondary">
              This locks FY {fyKey} against backdated entries and records opening April 1 balances for the next financial year.
            </p>
            <div className="flex justify-end gap-2">
              <Button size="xs" variant="outline" onClick={() => setFyConfirmOpen(false)}>
                Cancel
              </Button>
              <Button size="xs" variant="primary" disabled={actionBusy} onClick={() => void handleFyCarryForward(false)}>
                Confirm FY close
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
