"use client";

import { useCallback, useEffect, useState } from "react";
import { Search } from "lucide-react";
import { Alert, Badge, Button, Checkbox, DatePicker, Input, Select, Tabs, cn } from "@/components/ui";
import { PharmacyDrawerGate } from "./PharmacyDrawerGate";
import { useLatestRead } from "@/hooks/useLatestRead";
import { pharmacyFinanceMessage } from "@/hooks/usePharmacyFinanceCommand";
import {
  customerStatement,
  fetchCustomerStatementPdfBlob,
  refundSource,
  refundInvoicePage,
  resolveCustomerPdc,
  type CustomerStatement,
  type RefundSource,
} from "@/lib/pharmacyFinance";
import { triggerBlobDownload } from "@/lib/pharmacyWholesaleInvoice";
import { parseReceiptPaise } from "@/lib/pharmacyStockReceipts";
import { PharmacyFinancePartyLookup } from "./PharmacyFinancePartyLookup";
import { PharmacyBeatCollectionModal } from "./PharmacyBeatCollectionModal";
import { PharmacyCollections } from "./PharmacyCollections";
import { PharmacyFinancialNotePanel } from "./PharmacyFinancialNotePanel";
import type { FinanceCommand } from "./PharmacyFinance";
import { money } from "./pharmacyWorkspace";

export function PharmacyCustomerFinance({
  locationId,
  command,
  canSettle,
  canCollect,
  canViewSales,
  locked,
  resume,
}: {
  locationId: string;
  command: FinanceCommand;
  canSettle: boolean;
  canCollect: boolean;
  canViewSales: boolean;
  locked: boolean;
  resume: number;
}) {
  const [statement, setStatement] = useState<CustomerStatement | null>(null);
  const [refund, setRefund] = useState<RefundSource | null>(null);
  const [error, setError] = useState("");
  const [collectId, setCollectId] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [number, setNumber] = useState("");
  const [invoices, setInvoices] = useState<Array<{ id: string; invoiceNumber: string }>>([]);
  const [next, setNext] = useState<string | null>(null);
  const [ledgerTab, setLedgerTab] = useState("invoices");
  const [pdcMsg, setPdcMsg] = useState("");
  const [pdcBusyId, setPdcBusyId] = useState<string | null>(null);
  const [pdcRefMap, setPdcRefMap] = useState<Record<string, string>>({});
  const [pdcNoteMap, setPdcNoteMap] = useState<Record<string, string>>({});
  const [pdcAllocOpen, setPdcAllocOpen] = useState<string | null>(null);
  const [pdcAllocValues, setPdcAllocValues] = useState<Record<string, Record<string, string>>>({});
  const [beatOpen, setBeatOpen] = useState(false);
  const [periodStart, setPeriodStart] = useState("");
  const [periodEnd, setPeriodEnd] = useState("");
  const [pdfBusy, setPdfBusy] = useState(false);
  const beginRead = useLatestRead();
  const beginRefund = useLatestRead();
  const beginSearch = useLatestRead();

  const openRefund = useCallback(
    async (id: string) => {
      const request = beginRefund();
      setError("");
      setRefund(null);
      try {
        const value = await refundSource(id, locationId, request.signal);
        if (request.isCurrent()) setRefund(value);
      } catch (failure) {
        if (request.isCurrent()) setError(pharmacyFinanceMessage(failure));
      }
    },
    [beginRefund, locationId]
  );

  const openStatement = useCallback(
    async (id: string, preservePdcMsg = false, startOverride?: string, endOverride?: string) => {
      const request = beginRead();
      setError("");
      if (!preservePdcMsg) setPdcMsg("");
      setStatement(null);
      setRefund(null);
      setCollectId(null);
      setPage(0);
      const startDate = startOverride !== undefined ? startOverride : periodStart;
      const endDate = endOverride !== undefined ? endOverride : periodEnd;
      try {
        const value = await customerStatement(id, locationId, {
          signal: request.signal,
          ...(startDate ? { startDate } : {}),
          ...(endDate ? { endDate } : {}),
        });
        if (request.isCurrent()) setStatement(value);
      } catch (failure) {
        if (request.isCurrent()) setError(pharmacyFinanceMessage(failure));
      }
    },
    [beginRead, locationId, periodStart, periodEnd]
  );

  async function downloadStatementPdf() {
    if (!statement || pdfBusy) return;
    setPdfBusy(true);
    setError("");
    try {
      const { blob, fileName } = await fetchCustomerStatementPdfBlob(
        statement.customerId,
        locationId,
        periodStart || undefined,
        periodEnd || undefined,
      );
      triggerBlobDownload(blob, fileName);
    } catch (failure) {
      setError(pharmacyFinanceMessage(failure));
    } finally {
      setPdfBusy(false);
    }
  }

  useEffect(() => {
    if (resume && command.pending?.kind === "customer_refund") void openRefund(command.pending.sourceId);
  }, [resume, command.pending, openRefund]);

  async function handleResolvePdc(eventId: string, action: "clear" | "bounce") {
    if (!statement || pdcBusyId || !canSettle) return;
    const refText = (pdcRefMap[eventId] || "").trim();
    const noteText = (pdcNoteMap[eventId] || "").trim();
    if (refText.length < 3 || (action === "bounce" && noteText.length < 3)) {
      setError(
        action === "bounce"
          ? "Enter cheque return/review reference and bounce reason (min 3 characters)."
          : "Enter bank clearance reference (min 3 characters)."
      );
      return;
    }
    setPdcBusyId(eventId);
    setError("");
    setPdcMsg("");
    try {
      const customAllocations =
        action === "clear" && pdcAllocOpen === eventId
          ? statement.invoices
              .filter(inv => inv.balancePaise > 0)
              .map(inv => {
                const raw = (pdcAllocValues[eventId]?.[inv.invoiceId] || "").trim();
                const paise = parseReceiptPaise(raw);
                if (raw && (paise === undefined || paise === null || paise < 0 || paise > inv.balancePaise)) throw new Error(`Check PDC allocation for ${inv.invoiceNumber}`);
                return paise && paise > 0
                  ? { invoiceId: inv.invoiceId, amountPaise: paise, expectedPaymentRevision: inv.paymentRevision }
                  : null;
              })
              .filter((x): x is { invoiceId: string; amountPaise: number; expectedPaymentRevision: number } => Boolean(x))
          : [];
      const outcome = await resolveCustomerPdc(
        statement.customerId,
        eventId,
        action,
        {
          locationId,
          manualConfirmed: true,
          reviewReference: noteText || `${action === "clear" ? "Cleared" : "Bounced"} PDC ${refText}`,
          ...(action === "clear"
            ? {
                clearanceReference: refText,
                excessToAdvance: true,
                ...(pdcAllocOpen === eventId ? { allocations: customAllocations } : {}),
              }
            : { bounceReason: noteText }),
        },
        `pdc_${crypto.randomUUID()}`
      );
      setPdcMsg(
        action === "clear"
          ? `PDC ${outcome.label} cleared (${money(outcome.amountPaise / 100)}).`
          : `PDC ${outcome.label} marked bounced; receivable remains open.`
      );
      await openStatement(statement.customerId, true);
    } catch (failure) {
      setError(pharmacyFinanceMessage(failure));
    } finally {
      setPdcBusyId(null);
    }
  }

  async function searchInvoices(cursor?: string) {
    const request = beginSearch();
    setError("");
    try {
      const result = await refundInvoicePage(locationId, number.trim(), cursor, request.signal);
      if (request.isCurrent()) {
        setInvoices(result.items);
        setNext(result.nextCursor);
      }
    } catch (failure) {
      if (request.isCurrent()) setError(pharmacyFinanceMessage(failure));
    }
  }

  const creditSummary = statement?.creditSummary;
  const statementMetrics = statement
    ? [
        { label: "Due (branch)", value: statement.totals.duePaise, highlight: true },
        ...(creditSummary
          ? [
              { label: "Org exposure", value: creditSummary.orgOutstandingPaise },
              { label: "Overdue", value: creditSummary.overduePaise },
              { label: "Advance balance", value: creditSummary.advanceBalancePaise },
              { label: "Pending PDC", value: creditSummary.pendingPdcPaise },
            ]
          : []),
        { label: "Refund payable", value: statement.totals.refundPayablePaise },
        { label: "Already refunded", value: statement.totals.refundedPaise },
      ]
    : [];

  return (
    <section className="min-w-0 space-y-4" aria-label="Customer dues and refunds">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <PharmacyFinancePartyLookup
            locationId={locationId}
            kind="customer"
            disabled={locked || Boolean(command.pending)}
            onSelect={party => {
              void openStatement(party.id);
            }}
          />
        </div>
        {canSettle && (
          <Button
            size="xs"
            variant="outline"
            disabled={locked || Boolean(command.pending)}
            onClick={() => setBeatOpen(true)}
          >
            Beat Collection
          </Button>
        )}
      </div>
      <PharmacyBeatCollectionModal
        open={beatOpen}
        locationId={locationId}
        canSettle={canSettle}
        onClose={() => setBeatOpen(false)}
        onRecorded={() => {
          if (statement) void openStatement(statement.customerId, true);
        }}
      />

      {error && (
        <Alert variant="error" title="Customer balance unavailable">
          {error}
        </Alert>
      )}
      {pdcMsg && (
        <Alert variant="success" title="PDC status updated">
          {pdcMsg}
        </Alert>
      )}

      {statement && (
        <section
          aria-label="Customer balance statement"
          className="space-y-3 rounded-xl border border-border/70 bg-surface p-3 md:p-4"
        >
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="break-words text-sm font-semibold text-text md:text-base">{statement.customerName}</h3>
                {creditSummary?.limitPaise != null && (
                  <Badge variant="info">
                    Credit avail {money((creditSummary.availableCreditPaise ?? 0) / 100)} / {money(creditSummary.limitPaise / 100)}
                  </Badge>
                )}
                {creditSummary && creditSummary.overdueInvoiceCount > 0 && (
                  <Badge variant="warning">{creditSummary.overdueInvoiceCount} overdue</Badge>
                )}
                {creditSummary && creditSummary.unabsorbedCreditNotePaise > 0 && (
                  <Badge variant="neutral">CN pool {money(creditSummary.unabsorbedCreditNotePaise / 100)}</Badge>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <DatePicker size="sm" label="From" value={periodStart} onChange={setPeriodStart} />
                <DatePicker size="sm" label="To" value={periodEnd} onChange={setPeriodEnd} />
                <Button size="xs" variant="outline" disabled={locked} onClick={() => { void openStatement(statement.customerId); }}>
                  Refresh statement
                </Button>
                <Button size="xs" variant="outline" loading={pdfBusy} disabled={locked} onClick={() => { void downloadStatementPdf(); }}>
                  Statement PDF
                </Button>
              </div>
            </div>
            {statement.gstStatementNotice && (
              <p className="text-[11px] text-text-secondary">{statement.gstStatementNotice}</p>
            )}
            {statement.periodSummary && (periodStart || periodEnd) && (
              <div className="rounded-xl border border-border/60 bg-surface-alt/25 px-3 py-2 text-xs">
                <p className="font-semibold text-text">
                  Period summary ({statement.period?.startDate || "Opening"} to {statement.period?.endDate || "Today"})
                </p>
                <p className="text-text-secondary tabular-nums">
                  Opening {money(statement.periodSummary.openingDuePaise / 100)} · Billed {money(statement.periodSummary.periodBilledPaise / 100)} · Collected {money(statement.periodSummary.periodCollectedPaise / 100)} · Credit Notes {money(statement.periodSummary.periodCreditedPaise / 100)} · Period Closing {money(statement.periodSummary.closingDuePaise / 100)}
                </p>
              </div>
            )}
            {statement.openChallans && statement.openChallans.length > 0 && (
              <Alert variant="info" title={`${statement.openChallans.length} open CGST Rule 55 Delivery Challan(s)`}>
                <div className="space-y-1 text-xs">
                  {statement.openChallans.map(ch => (
                    <div key={ch.challanId}>
                      <strong>{ch.challanNumber}</strong> · {ch.movementReason.replaceAll("_", " ")} · Status: {ch.status} · Provisional {money(ch.provisionalTotalPaise / 100)}
                    </div>
                  ))}
                </div>
              </Alert>
            )}
            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {statementMetrics.map(item => (
                <div
                  key={item.label}
                  className={cn(
                    "rounded-xl border border-border/70 p-2.5",
                    item.highlight ? "bg-accent-subtle/40" : "bg-surface-alt/40"
                  )}
                >
                  <dt className="text-[11px] font-medium text-text-secondary">{item.label}</dt>
                  <dd className="mt-0.5 break-words text-sm font-semibold tabular-nums text-text sm:text-base">
                    {money(item.value / 100)}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          {statement.ageing && statement.ageing.totalOutstandingPaise > 0 && (
            <div className="rounded-xl border border-border/60 bg-surface-alt/25 p-2.5">
              <p className="mb-1.5 text-[11px] font-semibold text-text-secondary">Receivables ageing breakdown</p>
              <dl className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-5">
                {[
                  { label: "Not due", value: statement.ageing.currentPaise },
                  { label: "1–30 days", value: statement.ageing.days1To30Paise },
                  { label: "31–60 days", value: statement.ageing.days31To60Paise },
                  { label: "61–90 days", value: statement.ageing.days61To90Paise },
                  { label: "90+ days", value: statement.ageing.daysOver90Paise },
                ].map(bucket => (
                  <div key={bucket.label}>
                    <dt className="text-[11px] text-text-muted">{bucket.label}</dt>
                    <dd className="font-semibold tabular-nums">{money(bucket.value / 100)}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          <Tabs
            variant="pills"
            activeTab={ledgerTab}
            onChange={setLedgerTab}
            tabs={[
              {
                id: "invoices",
                label: "Invoices",
                badge: statement.invoices.length,
                content: (
                  <div className="space-y-3">
                    {statement.invoices.length > 0 ? (
                      <div className="divide-y divide-border/60 overflow-hidden rounded-xl border border-border/70">
                        {statement.invoices.slice(page * 25, (page + 1) * 25).map(row => (
                          <article
                            key={row.invoiceId}
                            className="flex flex-col gap-2.5 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between md:px-4"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <strong className="break-all text-xs font-semibold text-text">
                                  {row.documentVersion === 3 ? "Opening balance statement " : "Invoice "}
                                  {row.invoiceNumber}
                                </strong>
                                {row.isOverdue && <Badge variant="danger">Overdue {row.daysPastDue || 0}d</Badge>}
                                {row.creditDueAt && !row.isOverdue && row.balancePaise > 0 && (
                                  <Badge variant="neutral">Due {new Date(row.creditDueAt).toLocaleDateString("en-IN")}</Badge>
                                )}
                              </div>
                              <small className="block text-[11px] tabular-nums text-text-secondary">
                                Total {money(row.totalPaise / 100)} · Paid {money(row.paidPaise / 100)} · Due {money(row.balancePaise / 100)} · Refund payable{" "}
                                {money(row.refundPayablePaise / 100)}
                                {(row.creditAdjustedInPaise ?? 0) > 0 ? ` · CN adjusted in ${money((row.creditAdjustedInPaise ?? 0) / 100)}` : ""}
                              </small>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              {canViewSales && (
                                <Button
                                  size="xs"
                                  disabled={locked || Boolean(command.pending)}
                                  onClick={() => setCollectId(row.invoiceId)}
                                >
                                  Open document receipts {row.invoiceNumber}
                                </Button>
                              )}
                              <Button
                                size="xs"
                                variant="outline"
                                disabled={locked || Boolean(command.pending)}
                                onClick={() => {
                                  void openRefund(row.invoiceId);
                                }}
                              >
                                Review refund {row.invoiceNumber}
                              </Button>
                            </div>
                          </article>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-text-secondary">No customer invoices at this branch.</p>
                    )}

                    {(page > 0 || (page + 1) * 25 < statement.invoices.length) && (
                      <div className="flex flex-wrap items-center gap-2">
                        {page > 0 && (
                          <Button size="xs" variant="outline" onClick={() => setPage(value => value - 1)}>
                            Previous customer balance page
                          </Button>
                        )}
                        {(page + 1) * 25 < statement.invoices.length && (
                          <Button size="xs" variant="outline" onClick={() => setPage(value => value + 1)}>
                            Next customer balance page
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                ),
              },
              {
                id: "settle",
                label: "Receipts, Advances & PDC",
                content: (
                  <CustomerMultiSettlementForm
                    key={`${statement.customerId}:${statement.invoices.map(i => i.paymentRevision).join(",")}`}
                    locationId={locationId}
                    statement={statement}
                    disabled={locked || !(canSettle || canCollect) || Boolean(command.pending)}
                    onSubmit={(kind, input) => {
                      void command.submit(kind, statement.customerId, input);
                    }}
                  />
                ),
              },
              {
                id: "credit_notes",
                label: "Credit Notes",
                badge: (statement.creditNotes?.length ?? 0) + ((statement.financialNotes || []).filter(n => n.noteKind === "credit_note").length),
                content: (
                  <CustomerCreditNoteForm
                    key={`${statement.customerId}:${statement.creditNotes?.length ?? 0}:${statement.financialNotes?.length ?? 0}`}
                    locationId={locationId}
                    statement={statement}
                    disabled={locked || !canSettle || Boolean(command.pending)}
                    onSubmit={input => {
                      void command.submit("customer_credit_allocation", statement.customerId, input);
                    }}
                  />
                ),
              },
              {
                id: "financial_notes",
                label: "Debit / Credit Notes",
                badge: statement.financialNotes?.length ?? 0,
                content: (
                  <PharmacyFinancialNotePanel
                    locationId={locationId}
                    partyId={statement.customerId}
                    partyRole="customer"
                    partyName={statement.customerName}
                    partyRevision={statement.partyRevision}
                    sourceOptions={statement.invoices.map(inv => ({
                      id: inv.invoiceId,
                      label: `${inv.invoiceNumber} (Due ${money(inv.balancePaise / 100)})`,
                      revision: inv.paymentRevision,
                    }))}
                    existingNotes={statement.financialNotes || []}
                    disabled={locked || !canSettle || Boolean(command.pending)}
                    onIssued={() => {
                      void openStatement(statement.customerId, true);
                    }}
                  />
                ),
              },
              {
                id: "pdcs",
                label: "Post-Dated Cheques",
                badge: statement.pendingPdcs?.length ?? 0,
                content: (
                  <div className="space-y-2.5" aria-label="Customer post-dated cheques">
                    {!(statement.pdcs?.length) ? (
                      <p className="text-xs text-text-secondary">No post-dated cheques recorded for this customer.</p>
                    ) : (
                      statement.pdcs.map(pdc => (
                        <article key={pdc.eventId} className="space-y-2 rounded-xl border border-border/70 p-3 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <strong>Cheque {pdc.referenceNumber}</strong>
                              {pdc.chequeDate ? ` · Date ${pdc.chequeDate}` : ""}
                              {pdc.bankName ? ` · ${pdc.bankName}` : ""}
                            </div>
                            <div className="flex items-center gap-2">
                              <strong className="tabular-nums">{money(pdc.amountPaise / 100)}</strong>
                              <Badge variant={pdc.status === "cleared" ? "success" : pdc.status === "bounced" ? "danger" : "warning"}>
                                {pdc.status.replaceAll("_", " ")}
                              </Badge>
                            </div>
                          </div>
                          {((pdc.intendedAllocations || pdc.allocations || []) as Array<{ invoiceId: string; invoiceNumber?: string; amountPaise: number }>).length > 0 && (
                            <p className="text-[11px] text-text-secondary">
                              Against:{" "}
                              {(pdc.intendedAllocations || pdc.allocations || [])
                                .map(a => {
                                  const invNum =
                                    a.invoiceNumber ||
                                    statement.invoices.find(inv => inv.invoiceId === a.invoiceId)?.invoiceNumber ||
                                    "Invoice";
                                  return `${invNum} (${money(a.amountPaise / 100)})`;
                                })
                                .join(", ")}
                            </p>
                          )}
                          {pdc.clearanceReference && (
                            <p className="text-[11px] text-text-secondary">Clearance ref: {pdc.clearanceReference}</p>
                          )}
                          {pdc.bounceReason && (
                            <p className="text-[11px] text-danger">Bounce reason: {pdc.bounceReason}</p>
                          )}
                          {pdc.status === "pending_clearance" && canSettle && (
                            <div className="space-y-2 border-t border-border/50 pt-2">
                              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:items-end">
                                <Input
                                  size="sm"
                                  label={`Clearance / return ref ${pdc.referenceNumber}`}
                                  value={pdcRefMap[pdc.eventId] || ""}
                                  onChange={e => setPdcRefMap(prev => ({ ...prev, [pdc.eventId]: e.target.value }))}
                                />
                                <Input
                                  size="sm"
                                  label={`Review / bounce reason ${pdc.referenceNumber}`}
                                  value={pdcNoteMap[pdc.eventId] || ""}
                                  onChange={e => setPdcNoteMap(prev => ({ ...prev, [pdc.eventId]: e.target.value }))}
                                />
                                <div className="flex flex-wrap gap-1.5">
                                  <Button
                                    size="xs"
                                    variant="ghost"
                                    disabled={locked || Boolean(pdcBusyId)}
                                    onClick={() => {
                                      setPdcAllocOpen(prev => {
                                        if (prev === pdc.eventId) return null;
                                        const seed: Record<string, string> = {};
                                        for (const a of pdc.intendedAllocations || pdc.allocations || []) {
                                          seed[a.invoiceId] = (a.amountPaise / 100).toFixed(2);
                                        }
                                        setPdcAllocValues(curr => ({ ...curr, [pdc.eventId]: { ...seed, ...(curr[pdc.eventId] || {}) } }));
                                        return pdc.eventId;
                                      });
                                    }}
                                  >
                                    {pdcAllocOpen === pdc.eventId ? "Hide allocations" : "Adjust allocations"}
                                  </Button>
                                  <Button
                                    size="xs"
                                    disabled={locked || Boolean(pdcBusyId)}
                                    loading={pdcBusyId === pdc.eventId}
                                    onClick={() => { void handleResolvePdc(pdc.eventId, "clear"); }}
                                  >
                                    Clear cheque
                                  </Button>
                                  <Button
                                    size="xs"
                                    variant="outline"
                                    disabled={locked || Boolean(pdcBusyId)}
                                    loading={pdcBusyId === pdc.eventId}
                                    onClick={() => { void handleResolvePdc(pdc.eventId, "bounce"); }}
                                  >
                                    Mark bounced
                                  </Button>
                                </div>
                              </div>
                              {pdcAllocOpen === pdc.eventId && statement.invoices.some(i => i.balancePaise > 0) && (
                                <div className="grid grid-cols-1 gap-2 rounded-lg border border-border/60 bg-surface-alt/30 p-2 sm:grid-cols-2">
                                  {statement.invoices
                                    .filter(i => i.balancePaise > 0)
                                    .map(inv => (
                                      <Input
                                        key={inv.invoiceId}
                                        size="sm"
                                        label={`Allocate PDC ${pdc.referenceNumber} -> ${inv.invoiceNumber}`}
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        value={pdcAllocValues[pdc.eventId]?.[inv.invoiceId] || ""}
                                        onChange={e =>
                                          setPdcAllocValues(prev => ({
                                            ...prev,
                                            [pdc.eventId]: { ...(prev[pdc.eventId] || {}), [inv.invoiceId]: e.target.value },
                                          }))
                                        }
                                      />
                                    ))}
                                </div>
                              )}
                            </div>
                          )}
                        </article>
                      ))
                    )}
                  </div>
                ),
              },
              {
                id: "history",
                label: "History & Overrides",
                content: (
                  <div className="space-y-3 text-xs">
                    {statement.creditOverrides && statement.creditOverrides.length > 0 && (
                      <div className="space-y-1.5">
                        <strong className="text-xs font-semibold">Credit Policy Overrides</strong>
                        {statement.creditOverrides.map(ov => (
                          <div key={ov.invoiceId} className="rounded-lg border border-border/70 bg-surface-alt/30 p-2.5">
                            <p className="font-medium">
                              {ov.invoiceNumber} · Ref: {ov.reference} · Credit at issue {money(ov.creditAtIssuePaise / 100)}
                            </p>
                            <p className="text-[11px] text-text-secondary">
                              {ov.reason || "No written note"} · Approved {new Date(ov.approvedAt).toLocaleString("en-IN")}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="space-y-1.5">
                      <strong className="text-xs font-semibold">Payment &amp; Ledger Events</strong>
                      {!(statement.paymentHistory?.length) ? (
                        <p className="text-text-secondary">No recorded payment history yet.</p>
                      ) : (
                        statement.paymentHistory.map(ev => (
                          <div key={ev.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 p-2.5">
                            <div>
                              <strong>{ev.kind.replaceAll("_", " ")}</strong> ({ev.paymentMethod.toUpperCase()})
                              {ev.referenceNumber ? ` · Ref ${ev.referenceNumber}` : ""}
                              <p className="text-[11px] text-text-secondary">
                                {new Date(ev.recordedAt).toLocaleString("en-IN")}
                                {ev.allocations.length > 0
                                  ? ` · ${ev.allocations.map(a => `${a.invoiceNumber} (${money(a.amountPaise / 100)})`).join(", ")}`
                                  : ""}
                              </p>
                            </div>
                            <strong className="tabular-nums">{money(ev.amountPaise / 100)}</strong>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                ),
              },
            ]}
          />
        </section>
      )}

      <div className="space-y-2.5 rounded-xl border border-border/70 bg-surface-alt/25 p-3 md:p-3.5">
        <form
          className="flex flex-col gap-2 sm:flex-row sm:items-end"
          onSubmit={event => {
            event.preventDefault();
            void searchInvoices();
          }}
        >
          <div className="min-w-0 flex-1 sm:max-w-md">
            <Input
              size="sm"
              icon={<Search size={15} aria-hidden="true" />}
              label="Find refund bill number"
              placeholder="Search bill number with refundable credit"
              value={number}
              maxLength={50}
              disabled={locked || Boolean(command.pending)}
              onChange={event => setNumber(event.target.value)}
            />
          </div>
          <Button
            size="sm"
            type="submit"
            className="w-full shrink-0 sm:w-auto"
            disabled={locked || Boolean(command.pending)}
          >
            Find refundable bills
          </Button>
        </form>

        {(invoices.length > 0 || next) && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {invoices.map(row => (
              <Button
                size="xs"
                variant="outline"
                key={row.id}
                disabled={locked || Boolean(command.pending)}
                onClick={() => {
                  void openRefund(row.id);
                }}
              >
                Review refund bill {row.invoiceNumber}
              </Button>
            ))}
            {next && (
              <Button
                size="xs"
                variant="outline"
                disabled={locked || Boolean(command.pending)}
                onClick={() => {
                  void searchInvoices(next);
                }}
              >
                Next refund bill page
              </Button>
            )}
          </div>
        )}
      </div>

      {refund && (
        <CustomerRefundForm
          key={`${refund.invoiceId}:${refund.paymentRevision}`}
          source={refund}
          disabled={
            locked ||
            !canSettle ||
            Boolean(command.pending && (command.pending.kind !== "customer_refund" || command.pending.sourceId !== refund.invoiceId))
          }
          onSubmit={input => {
            void command.submit("customer_refund", refund.invoiceId, input);
          }}
        />
      )}

      {collectId && (
        <div className="space-y-3 rounded-xl border border-border/80 bg-surface p-3 md:p-4">
          <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-2.5">
            <h4 className="text-xs font-semibold text-text md:text-sm">Document receipts</h4>
            <Button size="xs" variant="outline" onClick={() => setCollectId(null)}>
              Close document receipts
            </Button>
          </div>
          <PharmacyCollections key={collectId} locationId={locationId} canCollect={canCollect} initialInvoiceId={collectId} />
        </div>
      )}
    </section>
  );
}

function CustomerRefundForm({
  source,
  disabled,
  onSubmit,
}: {
  source: RefundSource;
  disabled: boolean;
  onSubmit: (input: object) => void;
}) {
  const [drawerReady, setDrawerReady] = useState(false);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("cash");
  const [reference, setReference] = useState("");
  const [review, setReview] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState("");

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (disabled || !drawerReady) return;
    const amountPaise = parseReceiptPaise(amount);
    if (
      !confirmed ||
      amountPaise === null ||
      amountPaise <= 0 ||
      amountPaise > source.refundPayablePaise ||
      reference.trim().length < 3 ||
      review.trim().length < 3
    ) {
      setError("Confirm actual payout, its reference and an exact amount within the refund payable.");
      return;
    }
    onSubmit({
      locationId: source.locationId,
      invoiceId: source.invoiceId,
      expectedPaymentRevision: source.paymentRevision,
      expectedRefundPayablePaise: source.refundPayablePaise,
      amountPaise,
      paymentMethod: method,
      referenceNumber: reference.trim(),
      reviewReference: review.trim(),
      manualConfirmed: true,
    });
  }

  const refundMetrics = [
    { label: "Actual received", value: source.paidPaise },
    { label: "Credits", value: source.creditedPaise },
    { label: "Refunded", value: source.refundedPaise },
    { label: "Refund payable", value: source.refundPayablePaise, highlight: true },
  ];

  return (
    <section
      className="space-y-3 rounded-xl border border-border bg-surface-alt/30 p-3 md:p-4"
      aria-label="Customer refund source"
    >
      <div className="space-y-2.5">
        <h3 className="break-words text-sm font-semibold text-text">
          {source.invoiceNumber} · {source.customerName}
        </h3>
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {refundMetrics.map(item => (
            <div
              key={item.label}
              className={cn(
                "rounded-xl border border-border/70 p-2.5",
                item.highlight ? "bg-accent-subtle/40" : "bg-surface"
              )}
            >
              <dt className="text-[11px] font-medium text-text-secondary">{item.label}</dt>
              <dd className="mt-0.5 break-words text-xs font-semibold tabular-nums text-text sm:text-sm">
                {money(item.value / 100)}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      {error && (
        <Alert variant="error" title="Check actual payout">
          {error}
        </Alert>
      )}

      <PharmacyDrawerGate locationId={source.locationId} onReady={setDrawerReady} />

      <form onSubmit={submit}>
        <fieldset disabled={disabled || !drawerReady || source.refundPayablePaise === 0} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              size="sm"
              label="Actual customer refund (INR)"
              type="number"
              min="0.01"
              step="0.01"
              value={amount}
              onChange={event => setAmount(event.target.value)}
            />
            <Select
              size="sm"
              label="Customer refund method"
              value={method}
              onChange={event => setMethod(event.target.value)}
              options={["cash", "upi", "card", "bank"].map(value => ({ value, label: value.toUpperCase() }))}
            />
            <Input
              size="sm"
              label="Actual customer refund reference"
              value={reference}
              maxLength={200}
              onChange={event => setReference(event.target.value)}
            />
            <Input
              size="sm"
              label="Customer payout review reference"
              value={review}
              maxLength={200}
              onChange={event => setReview(event.target.value)}
            />
          </div>

          <Checkbox
            label="I confirmed that this refund was actually paid"
            checked={confirmed}
            onChange={event => setConfirmed(event.target.checked)}
          />

          <div>
            <Button size="xs" type="submit">
              Record actual customer refund
            </Button>
          </div>
        </fieldset>
      </form>
    </section>
  );
}

function CustomerMultiSettlementForm({
  locationId,
  statement,
  disabled,
  onSubmit,
}: {
  locationId: string;
  statement: CustomerStatement;
  disabled: boolean;
  onSubmit: (
    kind: "customer_receipt" | "customer_advance" | "customer_advance_adjustment" | "customer_pdc",
    input: object
  ) => void;
}) {
  const openInvoices = statement.invoices.filter(inv => inv.balancePaise > 0);
  const advanceAvailablePaise = statement.creditSummary?.advanceBalancePaise ?? 0;
  const [kind, setKind] = useState<"customer_receipt" | "customer_advance" | "customer_advance_adjustment" | "customer_pdc">("customer_receipt");
  const [method, setMethod] = useState("neft_rtgs");
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const [review, setReview] = useState("");
  const [chequeDate, setChequeDate] = useState("");
  const [bankName, setBankName] = useState("");
  const [allocMap, setAllocMap] = useState<Record<string, string>>({});
  const [excessToAdvance, setExcessToAdvance] = useState(true);
  const [confirmed, setConfirmed] = useState(false);
  const [drawerReady, setDrawerReady] = useState(false);
  const [formError, setFormError] = useState("");

  const needsDrawer = kind !== "customer_pdc" && kind !== "customer_advance_adjustment" && method === "cash";

  function autoAllocateOldest() {
    const totalPaise = parseReceiptPaise(amount);
    if (!totalPaise || totalPaise <= 0) {
      setFormError("Enter a positive INR receipt amount before auto-allocating.");
      return;
    }
    setFormError("");
    const ordered = [...openInvoices].sort((a, b) => {
      const da = a.creditDueAt ? Date.parse(a.creditDueAt) : Number.MAX_SAFE_INTEGER;
      const db = b.creditDueAt ? Date.parse(b.creditDueAt) : Number.MAX_SAFE_INTEGER;
      return da - db;
    });
    let rem = totalPaise;
    const nextMap: Record<string, string> = {};
    for (const inv of ordered) {
      if (rem <= 0) break;
      const take = Math.min(rem, inv.balancePaise);
      if (take > 0) {
        nextMap[inv.invoiceId] = (take / 100).toFixed(2);
        rem -= take;
      }
    }
    setAllocMap(nextMap);
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (disabled || (needsDrawer && !drawerReady)) return;
    const amountPaise = parseReceiptPaise(amount);
    if (!confirmed || !amountPaise || amountPaise <= 0 || reference.trim().length < 3 || review.trim().length < 3) {
      setFormError("Confirm actual receipt/advance details, reference, review note, and positive INR amount.");
      return;
    }
    if (kind === "customer_pdc") {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(chequeDate.trim())) {
        setFormError("Enter valid PDC cheque date.");
        return;
      }
    }
    if (kind === "customer_advance") {
      onSubmit("customer_advance", {
        locationId,
        customerId: statement.customerId,
        amountPaise,
        paymentMethod: method,
        referenceNumber: reference.trim(),
        reviewReference: review.trim(),
        ...(method === "cheque" && chequeDate ? { chequeDate } : {}),
        ...(bankName.trim() ? { bankName: bankName.trim() } : {}),
        manualConfirmed: true,
      });
      return;
    }
    if (kind === "customer_advance_adjustment" && amountPaise > advanceAvailablePaise) {
      setFormError(`Available advance (${money(advanceAvailablePaise / 100)}) is smaller than requested amount.`);
      return;
    }

    const allocations: Array<{ invoiceId: string; amountPaise: number; expectedPaymentRevision: number }> = [];
    let allocSum = 0;
    for (const inv of openInvoices) {
      const raw = (allocMap[inv.invoiceId] || "").trim();
      if (!raw || raw === "0") continue;
      const val = parseReceiptPaise(raw);
      if (!val || val <= 0 || val > inv.balancePaise) {
        setFormError(`Allocation for ${inv.invoiceNumber} must be within remaining balance (${money(inv.balancePaise / 100)}).`);
        return;
      }
      allocations.push({ invoiceId: inv.invoiceId, amountPaise: val, expectedPaymentRevision: inv.paymentRevision });
      allocSum += val;
    }
    if (allocSum > amountPaise) {
      setFormError("Allocated total exceeds payment amount.");
      return;
    }
    if (kind === "customer_advance_adjustment" && (!allocations.length || allocSum !== amountPaise)) {
      setFormError("Allocate the full advance adjustment amount across open invoices.");
      return;
    }
    if (kind === "customer_receipt" && !excessToAdvance && allocSum !== amountPaise) {
      setFormError("Allocate the full receipt amount or allow remaining excess to be held as customer advance.");
      return;
    }
    if (kind === "customer_receipt" && !allocations.length && !excessToAdvance) {
      setFormError("Select at least one invoice to settle.");
      return;
    }

    onSubmit(kind, {
      locationId,
      customerId: statement.customerId,
      amountPaise,
      paymentMethod: kind === "customer_advance_adjustment" ? "advance" : kind === "customer_pdc" ? "cheque" : method,
      referenceNumber: reference.trim(),
      reviewReference: review.trim(),
      ...(kind === "customer_pdc" || method === "cheque" ? { chequeDate: chequeDate.trim() || undefined } : {}),
      ...(bankName.trim() ? { bankName: bankName.trim() } : {}),
      ...(kind === "customer_receipt" || kind === "customer_pdc" ? { saveRemainderAsAdvance: excessToAdvance } : {}),
      manualConfirmed: true,
      allocations,
    });
  }

  return (
    <form className="space-y-3 text-xs" aria-label="Customer multi-invoice settlement" onSubmit={submit}>
      {formError && <Alert variant="warning" title="Check customer settlement">{formError}</Alert>}
      {needsDrawer && <PharmacyDrawerGate compact locationId={locationId} onReady={setDrawerReady} />}

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <Select
          size="sm"
          label="Customer ledger action"
          value={kind}
          onChange={e => {
            const nextKind = e.target.value as typeof kind;
            setKind(nextKind);
            setFormError("");
            setConfirmed(false);
            if (nextKind === "customer_pdc") setMethod("cheque");
          }}
          options={[
            { value: "customer_receipt", label: "Receive payment (multi-invoice)" },
            { value: "customer_advance", label: "Record customer advance" },
            { value: "customer_advance_adjustment", label: "Apply available advance" },
            { value: "customer_pdc", label: "Record post-dated cheque (PDC)" },
          ]}
        />
        {kind !== "customer_advance_adjustment" && kind !== "customer_pdc" && (
          <Select
            size="sm"
            label="Receipt method"
            value={method}
            onChange={e => setMethod(e.target.value)}
            options={[
              { value: "neft_rtgs", label: "NEFT / RTGS" },
              { value: "bank", label: "Bank transfer" },
              { value: "cheque", label: "Cheque" },
              { value: "upi", label: "UPI" },
              { value: "card", label: "Card" },
              { value: "cash", label: "Cash" },
            ]}
          />
        )}
        <Input
          size="sm"
          label="Total customer receipt / advance (INR)"
          type="number"
          min="0.01"
          step="0.01"
          value={amount}
          onChange={e => setAmount(e.target.value)}
        />
        <Input
          size="sm"
          label={kind === "customer_pdc" || method === "cheque" ? "Cheque number" : "Payment / UTR reference"}
          value={reference}
          maxLength={200}
          onChange={e => setReference(e.target.value)}
        />
        <Input
          size="sm"
          label="Customer receipt review note"
          value={review}
          maxLength={200}
          onChange={e => setReview(e.target.value)}
        />
        {(kind === "customer_pdc" || method === "cheque") && (
          <DatePicker size="sm" label="Cheque date" value={chequeDate} onChange={setChequeDate} />
        )}
        {(kind === "customer_pdc" || ["bank", "neft_rtgs", "cheque"].includes(method)) && (
          <Input size="sm" label="Bank name" maxLength={120} value={bankName} onChange={e => setBankName(e.target.value)} />
        )}
      </div>

      {kind !== "customer_advance" && (
        <div className="space-y-2 rounded-xl border border-border/70 p-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong className="text-xs font-semibold">Allocate across open customer invoices</strong>
            <div className="flex items-center gap-2">
              {openInvoices.length > 0 && (
                <Button size="xs" variant="outline" onClick={autoAllocateOldest}>
                  Auto-allocate oldest
                </Button>
              )}
              {(kind === "customer_receipt" || kind === "customer_pdc") && (
                <Checkbox
                  label="Hold excess as advance"
                  checked={excessToAdvance}
                  onChange={e => setExcessToAdvance(e.target.checked)}
                />
              )}
            </div>
          </div>
          {!openInvoices.length ? (
            <p className="text-[11px] text-text-secondary">No open unpaid customer invoices.</p>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {openInvoices.map(inv => (
                <Input
                  key={inv.invoiceId}
                  size="sm"
                  label={`Allocate ${inv.invoiceNumber} (Due ${money(inv.balancePaise / 100)})`}
                  type="number"
                  min="0"
                  step="0.01"
                  value={allocMap[inv.invoiceId] || ""}
                  onChange={e => setAllocMap(prev => ({ ...prev, [inv.invoiceId]: e.target.value }))}
                />
              ))}
            </div>
          )}
        </div>
      )}

      <Checkbox
        label="I verified this customer settlement/instrument"
        checked={confirmed}
        onChange={e => setConfirmed(e.target.checked)}
      />

      <Button size="xs" type="submit" disabled={disabled || (needsDrawer && !drawerReady)}>
        {kind === "customer_receipt"
          ? "Record customer payment"
          : kind === "customer_advance"
            ? "Record customer advance"
            : kind === "customer_advance_adjustment"
              ? "Apply advance to invoices"
              : "Record post-dated cheque"}
      </Button>
    </form>
  );
}

function CustomerCreditNoteForm({
  locationId,
  statement,
  disabled,
  onSubmit,
}: {
  locationId: string;
  statement: CustomerStatement;
  disabled: boolean;
  onSubmit: (input: object) => void;
}) {
  const poolNotes = [
    ...(statement.creditNotes || [])
      .filter(n => (n.availableToAllocatePaise ?? n.remainingAllocatablePaise ?? 0) > 0)
      .map(n => ({
        poolKey: `cn:${n.creditNoteId}`,
        kind: "credit_note" as const,
        id: n.creditNoteId,
        label: n.creditNoteNumber,
        sourceInvoiceId: n.sourceInvoiceId,
        availablePaise: n.availableToAllocatePaise ?? n.remainingAllocatablePaise ?? 0,
      })),
    ...(statement.financialNotes || [])
      .filter(n => n.noteKind === "credit_note" && (n.availableToAllocatePaise ?? 0) > 0)
      .map(n => {
        const fnId = n.financialNoteId || n.id!;
        return {
          poolKey: `fn:${fnId}`,
          kind: "financial_note" as const,
          id: fnId,
          label: n.noteNumber,
          sourceInvoiceId: undefined as string | undefined,
          availablePaise: n.availableToAllocatePaise ?? 0,
        };
      }),
  ];
  const [selectedPoolKey, setSelectedPoolKey] = useState(() => poolNotes[0]?.poolKey || "");
  const [reference, setReference] = useState("");
  const [review, setReview] = useState("");
  const [targetMap, setTargetMap] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");

  const activeNote = poolNotes.find(n => n.poolKey === selectedPoolKey) || poolNotes[0];
  const targetInvoices = statement.invoices.filter(
    inv => inv.balancePaise > 0 && (!activeNote?.sourceInvoiceId || inv.invoiceId !== activeNote.sourceInvoiceId)
  );

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (disabled || !activeNote) return;
    if (reference.trim().length < 3 || review.trim().length < 3) {
      setFormError("Enter adjustment reference and review reason (min 3 chars).");
      return;
    }
    const allocations: Array<{ invoiceId: string; amountPaise: number; expectedPaymentRevision: number }> = [];
    let sum = 0;
    for (const inv of targetInvoices) {
      const raw = (targetMap[inv.invoiceId] || "").trim();
      if (!raw || raw === "0") continue;
      const paise = parseReceiptPaise(raw);
      if (!paise || paise <= 0 || paise > inv.balancePaise) {
        setFormError(`Allocation on ${inv.invoiceNumber} exceeds remaining balance.`);
        return;
      }
      allocations.push({ invoiceId: inv.invoiceId, amountPaise: paise, expectedPaymentRevision: inv.paymentRevision });
      sum += paise;
    }
    if (!allocations.length || sum <= 0 || sum > activeNote.availablePaise) {
      setFormError(`Allocate a positive total within available credit note pool (${money(activeNote.availablePaise / 100)}).`);
      return;
    }
    onSubmit({
      locationId,
      customerId: statement.customerId,
      ...(activeNote.kind === "financial_note" ? { financialNoteId: activeNote.id } : { creditNoteId: activeNote.id }),
      amountPaise: sum,
      paymentMethod: "credit_note",
      referenceNumber: reference.trim(),
      reviewReference: review.trim(),
      manualConfirmed: true,
      allocations,
    });
  }

  return (
    <div className="space-y-3 text-xs">
      {!(statement.creditNotes?.length || poolNotes.length) ? (
        <p className="text-text-secondary">No customer credit notes issued yet.</p>
      ) : (
        <div className="space-y-1.5">
          {(statement.creditNotes || []).map(cnRow => (
            <div key={cnRow.creditNoteId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 p-2.5">
              <div>
                <strong>{cnRow.creditNoteNumber}</strong> ({cnRow.noteKind === "commercial_credit_note" ? "Commercial" : "GST"}) · From{" "}
                {cnRow.sourceInvoiceNumber}
                <p className="text-[11px] text-text-secondary">
                  Total {money(cnRow.payablePaise / 100)} · Allocated {money((cnRow.allocatedOutPaise ?? cnRow.allocatedPaise ?? 0) / 100)} · Available to transfer{" "}
                  <strong>{money((cnRow.availableToAllocatePaise ?? cnRow.remainingAllocatablePaise ?? 0) / 100)}</strong>
                </p>
              </div>
              {(cnRow.availableToAllocatePaise ?? cnRow.remainingAllocatablePaise ?? 0) > 0 && (
                <Button size="xs" variant={activeNote?.poolKey === `cn:${cnRow.creditNoteId}` ? "primary" : "outline"} onClick={() => setSelectedPoolKey(`cn:${cnRow.creditNoteId}`)}>
                  Select CN
                </Button>
              )}
            </div>
          ))}
          {(statement.financialNotes || [])
            .filter(n => n.noteKind === "credit_note" && (n.availableToAllocatePaise ?? 0) > 0)
            .map(fn => {
              const fnId = fn.financialNoteId || fn.id!;
              return (
                <div key={fnId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 p-2.5">
                  <div>
                    <strong>{fn.noteNumber}</strong> (Financial CN) · {fn.reasonCategory.replaceAll("_", " ")}
                    <p className="text-[11px] text-text-secondary">
                      Total {money(fn.totalPaise / 100)} · Available to allocate <strong>{money((fn.availableToAllocatePaise ?? 0) / 100)}</strong>
                    </p>
                  </div>
                  <Button size="xs" variant={activeNote?.poolKey === `fn:${fnId}` ? "primary" : "outline"} onClick={() => setSelectedPoolKey(`fn:${fnId}`)}>
                    Select CN
                  </Button>
                </div>
              );
            })}
        </div>
      )}

      {activeNote && targetInvoices.length > 0 && (
        <form className="space-y-2.5 rounded-xl border border-border bg-surface-alt/30 p-3" aria-label="Allocate credit note" onSubmit={submit}>
          <strong>
            Allocate {activeNote.label} (available {money(activeNote.availablePaise / 100)})
          </strong>
          {formError && <Alert variant="warning" title="Check credit note allocation">{formError}</Alert>}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Input size="sm" label="CN adjustment reference" value={reference} maxLength={200} onChange={e => setReference(e.target.value)} />
            <Input size="sm" label="CN adjustment review note" value={review} maxLength={200} onChange={e => setReview(e.target.value)} />
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {targetInvoices.map(inv => (
              <Input
                key={inv.invoiceId}
                size="sm"
                label={`Apply CN to ${inv.invoiceNumber} (Due ${money(inv.balancePaise / 100)})`}
                type="number"
                min="0"
                step="0.01"
                value={targetMap[inv.invoiceId] || ""}
                onChange={e => setTargetMap(prev => ({ ...prev, [inv.invoiceId]: e.target.value }))}
              />
            ))}
          </div>
          <Button size="xs" type="submit" disabled={disabled}>
            Allocate credit note
          </Button>
        </form>
      )}
    </div>
  );
}
