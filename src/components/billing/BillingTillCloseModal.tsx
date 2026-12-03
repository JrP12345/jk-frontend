"use client";

import type { FormEvent } from "react";
import { AlertTriangle, Banknote, CheckCircle2, IndianRupee, Receipt } from "lucide-react";
import { Button, Input, Select, Spinner, Textarea, cn } from "@/components/ui";
import PrintDialogActions from "@/components/ui/PrintDialogActions";
import Modal from "@/components/queue/QueueDialog";
import { formatCurrency } from "@/lib/currency";
import { printElement } from "@/lib/printBrand";

const TILL_EVIDENCE_LABELS: Record<string, string> = {
  missing_invoice_organization: "Historical payment ownership requires reconciliation",
  different_currency: "Payment currency differs from this location",
  unknown_payment_method: "Payment method needs review",
  reversal_or_deleted_invoice: "Refund, cancellation or deletion needs reconciliation",
  invalid_receipt_ledger: "Receipt history needs review",
  missing_receipt_date: "Collection date is missing",
  invalid_receipt_amount: "Collected amount needs review",
  duplicate_receipt_identity: "Repeated receipt reference needs review",
  future_receipt_date: "Collection date is in the future",
  receipt_balance_mismatch: "Invoice paid balance does not match its receipts",
  incomplete_legacy_payment_evidence: "Historical payment details are incomplete",
};

export interface BillingTillSummary {
  date: string;
  locationId: string;
  collectionBasis?: string;
  timezone?: string;
  currency?: string;
  reconciliation?: {
    requiresReview: boolean;
    issueCount: number;
    issues: Array<{ invoiceId: string; invoiceNumber: string; reason: string }>;
  };
  systemTotals: {
    cash: number;
    upi: number;
    card: number;
    other: number;
    total: number;
    invoiceCount: number;
    receiptCount?: number;
    legacyReceiptCount?: number;
  };
  latestShift?: any;
}

interface BillingTillCloseModalProps {
  open: boolean;
  onClose: () => void;
  locations: Array<{ id: string; name: string }>;
  tillLocationId: string;
  onSelectLocation: (locationId: string) => void;
  tillSummary: BillingTillSummary | null;
  loadingTillSummary: boolean;
  tillError: string | null;
  onRetrySummary: (locationId: string) => void;
  actualCashCounted: string;
  onActualCashCountedChange: (value: string) => void;
  varianceReason: string;
  onVarianceReasonChange: (value: string) => void;
  handoverNotes: string;
  onHandoverNotesChange: (value: string) => void;
  submittingTillClose: boolean;
  zReportSlip: any | null;
  onViewLatestShift: (shift: any) => void;
  onSubmit: (e: FormEvent) => void;
  cashierFallbackName?: string;
  styles: Record<string, string>;
}

/** Daily collection report (Z-Report) modal and shift cash variance reconciliation. */
export function BillingTillCloseModal({
  open,
  onClose,
  locations,
  tillLocationId,
  onSelectLocation,
  tillSummary,
  loadingTillSummary,
  tillError,
  onRetrySummary,
  actualCashCounted,
  onActualCashCountedChange,
  varianceReason,
  onVarianceReasonChange,
  handoverNotes,
  onHandoverNotesChange,
  submittingTillClose,
  zReportSlip,
  onViewLatestShift,
  onSubmit,
  cashierFallbackName,
  styles,
}: BillingTillCloseModalProps) {
  const tillCurrency = tillSummary?.currency || "INR";
  const reportCurrency = zReportSlip?.currency || "INR";

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Daily collection report"
      footerClassName={zReportSlip ? styles.printFooter : undefined}
      description="Save a comparison against gross cash receipts. Open and close physical drawers separately."
      size="md"
      busy={submittingTillClose}
      bodyClassName={styles.dialogBody}
      footer={
        zReportSlip ? (
          <PrintDialogActions
            documentName="daily report"
            disabled={!zReportSlip}
            onPrint={async () => {
              const element = document.getElementById("z-report-print");
              await printElement(element);
            }}
            onClose={onClose}
          />
        ) : (
          <div className={styles.dialogActions}>
            <Button
              type="button"
              disabled={submittingTillClose}
              variant="outline"
              size="sm"
              onClick={onClose}
              className="w-full sm:w-auto min-h-[44px]"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="close-till"
              size="sm"
              variant="primary"
              loading={submittingTillClose}
              disabled={
                loadingTillSummary ||
                !tillSummary ||
                Boolean(tillError) ||
                tillSummary.locationId !== tillLocationId ||
                Boolean(tillSummary.reconciliation?.requiresReview)
              }
              className="w-full sm:w-auto min-h-[44px] font-bold bg-warning hover:bg-warning text-background"
            >
              <Banknote className="w-3.5 h-3.5 mr-1.5" />
              Save daily collection report
            </Button>
          </div>
        )
      }
    >
      {zReportSlip ? (
        <div className="space-y-4 pt-1">
          <div id="z-report-print" className="p-4 rounded-2xl bg-surface border border-border/80 space-y-3 font-mono text-xs">
            <div className="text-center border-b border-dashed border-border/80 pb-3">
              <h3 className="font-bold text-sm tracking-wide uppercase text-text">
                {locations.find((c) => c.id === tillLocationId)?.name || "Ekavyu Healthcare"}
              </h3>
              <p className="text-[11px] text-text-muted">
                {zReportSlip.collectionBasis === "receipt_v1" ? "DAILY COLLECTION SNAPSHOT" : "LEGACY DAILY REPORT"}
              </p>
              <p className="text-[10px] text-text-muted mt-0.5">
                Report Date: {zReportSlip.shiftDate} • Saved:{" "}
                {zReportSlip.endedAt
                  ? new Date(zReportSlip.endedAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                      timeZone: zReportSlip.timezone,
                    })
                  : "Not recorded"}{" "}
                {zReportSlip.timezone || ""}
              </p>
              <p className="text-[10px] text-text-muted">
                Cashier: <strong>{zReportSlip.cashierName || cashierFallbackName}</strong>
              </p>
            </div>

            <div className="space-y-1.5 pt-1">
              <div className="flex justify-between text-text-muted">
                <span>{zReportSlip.collectionBasis === "receipt_v1" ? "Invoices with collections:" : "Settled Invoices:"}</span>
                <span className="font-bold text-text">{zReportSlip.systemTotals?.invoiceCount ?? 0}</span>
              </div>
              <div className="flex justify-between text-text-muted">
                <span>System Cash Total:</span>
                <span className="font-bold text-text">
                  {formatCurrency(zReportSlip.systemTotals?.cash, reportCurrency, { minimumFractionDigits: 2 })}
                </span>
              </div>
              {zReportSlip.collectionBasis === "receipt_v1" && (
                <p className="text-text-muted">
                  {zReportSlip.systemTotals?.receiptCount || 0} receipts · {zReportSlip.systemTotals?.legacyReceiptCount || 0} recorded legacy payments
                </p>
              )}
              <div className="flex justify-between text-text-muted">
                <span>UPI / QR:</span>
                <span className="font-bold text-text">
                  {formatCurrency(zReportSlip.systemTotals?.upi, reportCurrency, { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="flex justify-between text-text-muted">
                <span>Card / POS Terminals:</span>
                <span className="font-bold text-text">
                  {formatCurrency(zReportSlip.systemTotals?.card, reportCurrency, { minimumFractionDigits: 2 })}
                </span>
              </div>
              {(zReportSlip.systemTotals?.other || 0) > 0 && (
                <div className="flex justify-between text-text-muted">
                  <span>Other / Online:</span>
                  <span className="font-bold text-text">
                    {formatCurrency(zReportSlip.systemTotals?.other, reportCurrency, { minimumFractionDigits: 2 })}
                  </span>
                </div>
              )}
              <div className="flex justify-between border-t border-dashed border-border/80 pt-1.5 font-bold text-text">
                <span>Total Day Collections:</span>
                <span className="text-accent dark:text-accent">
                  {formatCurrency(zReportSlip.systemTotals?.total, reportCurrency, { minimumFractionDigits: 2 })}
                </span>
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-surface-alt border border-border space-y-1 mt-2">
              <div className="flex justify-between">
                <span className="font-bold text-text">Physical Cash Counted:</span>
                <span className="font-bold text-text">
                  {formatCurrency(zReportSlip.actualCashCounted, reportCurrency, { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="flex justify-between items-center pt-1 border-t border-border/60">
                <span className="font-bold">Drawer Variance:</span>
                <span
                  className={cn(
                    "px-2 py-0.5 rounded text-[11px] font-bold",
                    zReportSlip.cashVariance === 0
                      ? "bg-success/20 text-success-text dark:text-success-text"
                      : zReportSlip.cashVariance < 0
                      ? "bg-danger/20 text-danger-text dark:text-danger-text"
                      : "bg-primary/20 text-accent dark:text-accent"
                  )}
                >
                  {zReportSlip.cashVariance === 0
                    ? `BALANCED (${formatCurrency(0, reportCurrency, { minimumFractionDigits: 2 })})`
                    : zReportSlip.cashVariance < 0
                    ? `SHORTAGE (-${formatCurrency(Math.abs(zReportSlip.cashVariance), reportCurrency, { minimumFractionDigits: 2 })})`
                    : `SURPLUS (+${formatCurrency(zReportSlip.cashVariance, reportCurrency, { minimumFractionDigits: 2 })})`}
                </span>
              </div>
              {zReportSlip.varianceReason && (
                <p className="text-[10px] text-text-muted pt-1">
                  <strong>Variance Reason:</strong> {zReportSlip.varianceReason}
                </p>
              )}
            </div>

            {zReportSlip.handoverNotes && (
              <div className="text-[11px] text-text-muted pt-1">
                <strong>Handover Notes:</strong> {zReportSlip.handoverNotes}
              </div>
            )}

            <div className="pt-6 grid grid-cols-2 gap-4 text-center border-t border-dashed border-border/80 text-[10px] text-text-muted">
              <div>
                <div className="border-b border-border/80 h-6 mb-1" />
                <p>Cashier Signature</p>
              </div>
              <div>
                <div className="border-b border-border/80 h-6 mb-1" />
                <p>Manager / Auditor Sign</p>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <form id="close-till" onSubmit={onSubmit} className="space-y-4 pt-1">
          {locations.length > 1 && (
            <Select
              label="Location *"
              value={tillLocationId}
              onChange={(e) => onSelectLocation(e.target.value)}
              options={locations.map((c) => ({ value: String(c.id), label: c.name }))}
              required
            />
          )}

          {tillError ? (
            <div role="alert" className={styles.readError}>
              {tillError}
              <Button type="button" size="sm" variant="outline" onClick={() => onRetrySummary(tillLocationId)}>
                Try again
              </Button>
            </div>
          ) : loadingTillSummary ? (
            <div className="py-8 flex flex-col items-center justify-center space-y-2 text-text-muted">
              <Spinner size="md" />
              <p className="text-xs">Loading till totals...</p>
            </div>
          ) : (
            <>
              <div className="p-3.5 rounded-2xl bg-surface-alt border border-border/80 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-text-muted flex items-center gap-1.5">
                    <Receipt className="w-3.5 h-3.5 text-accent" />
                    System Collections ({tillSummary?.date || new Date().toISOString().slice(0, 10)})
                  </span>
                  <span className="text-xs font-bold text-text">
                    {tillSummary?.systemTotals?.invoiceCount ?? 0} invoices with collections
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div className="p-2.5 rounded-xl bg-surface border border-border/60">
                    <p className="text-[10px] text-text-muted font-semibold">CASH DRAWER</p>
                    <p className="text-sm font-bold text-success-text dark:text-success-text font-mono mt-0.5">
                      {formatCurrency(tillSummary?.systemTotals?.cash, tillCurrency, { minimumFractionDigits: 2 })}
                    </p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-surface border border-border/60">
                    <p className="text-[10px] text-text-muted font-semibold">UPI / QR</p>
                    <p className="text-sm font-bold text-accent dark:text-accent font-mono mt-0.5">
                      {formatCurrency(tillSummary?.systemTotals?.upi, tillCurrency, { minimumFractionDigits: 2 })}
                    </p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-surface border border-border/60">
                    <p className="text-[10px] text-text-muted font-semibold">POS / CARDS</p>
                    <p className="text-sm font-bold text-accent dark:text-accent font-mono mt-0.5">
                      {formatCurrency(tillSummary?.systemTotals?.card, tillCurrency, { minimumFractionDigits: 2 })}
                    </p>
                  </div>
                  <div className="p-2.5 rounded-xl bg-surface border border-border/60">
                    <p className="text-[10px] text-text-muted font-semibold">TOTAL RECEIPTS</p>
                    <p className="text-sm font-bold text-text font-mono mt-0.5">
                      {formatCurrency(tillSummary?.systemTotals?.total, tillCurrency, { minimumFractionDigits: 2 })}
                    </p>
                  </div>
                </div>

                <p className="text-xs text-text-muted">
                  Gross receipts by collection date{tillSummary?.timezone ? ` · ${tillSummary.timezone}` : ""}. Use Physical cash drawer to reconcile opening float, refunds, payouts and handover.
                </p>
                {tillSummary?.systemTotals.receiptCount !== undefined && (
                  <p className="text-xs">
                    {tillSummary.systemTotals.receiptCount} receipts · {tillSummary.systemTotals.legacyReceiptCount || 0} recorded legacy payments
                  </p>
                )}
                {(tillSummary?.systemTotals.other || 0) > 0 && (
                  <p className="text-xs">
                    Other / online payments: {formatCurrency(tillSummary?.systemTotals.other, tillCurrency, { minimumFractionDigits: 2 })}
                  </p>
                )}
                {tillSummary?.reconciliation?.requiresReview && (
                  <div role="alert" className={styles.readError}>
                    {tillSummary.reconciliation.issueCount} payment evidence issues need reconciliation before closing. Review the affected invoices; uncertain amounts are excluded from these totals.
                    <ul>
                      {tillSummary.reconciliation.issues.map((issue, index) => (
                        <li key={`${issue.invoiceId}-${index}`}>
                          {issue.invoiceNumber}: {TILL_EVIDENCE_LABELS[issue.reason] || "Payment details need review"}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {tillSummary?.latestShift && (
                  <div className="p-2 rounded-xl bg-warning/10 border border-warning/20 text-xs text-warning-text dark:text-warning-text flex items-center justify-between">
                    <span>
                      ℹ️ Shift already closed today at{" "}
                      <strong>{new Date(tillSummary.latestShift.endedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</strong>.
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => onViewLatestShift(tillSummary.latestShift)}
                      className="text-[10px] font-bold border-warning/30"
                    >
                      View last collection report
                    </Button>
                  </div>
                )}
              </div>

              <div className="space-y-3 pt-1">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                  <Input
                    label={`Actual Physical Cash Counted (${tillCurrency}) *`}
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="e.g. 2450.00"
                    value={actualCashCounted}
                    onChange={(e) => onActualCashCountedChange(e.target.value)}
                    required
                  />

                  {actualCashCounted !== "" && !isNaN(Number(actualCashCounted)) && (() => {
                    const counted = Number(actualCashCounted);
                    const sys = tillSummary?.systemTotals?.cash ?? 0;
                    const diff = Math.round((counted - sys) * 100) / 100;
                    const isBalanced = diff === 0;
                    const isShort = diff < 0;

                    return (
                      <div
                        className={cn(
                          "p-2.5 rounded-xl border flex items-center gap-2 text-xs font-bold",
                          isBalanced
                            ? "bg-success/10 border-success/30 text-success-text dark:text-success-text"
                            : isShort
                            ? "bg-danger/10 border-danger/30 text-danger-text dark:text-danger-text"
                            : "bg-primary/10 border-accent/30 text-accent dark:text-accent"
                        )}
                      >
                        {isBalanced ? (
                          <>
                            <CheckCircle2 className="w-4 h-4 text-success-text shrink-0" />
                            <span>BALANCED: Matches system cash.</span>
                          </>
                        ) : isShort ? (
                          <>
                            <AlertTriangle className="w-4 h-4 text-danger-text shrink-0" />
                            <span>SHORTAGE: -{formatCurrency(Math.abs(diff), tillCurrency, { minimumFractionDigits: 2 })}</span>
                          </>
                        ) : (
                          <>
                            <IndianRupee className="w-4 h-4 text-accent shrink-0" />
                            <span>SURPLUS: +{formatCurrency(diff, tillCurrency, { minimumFractionDigits: 2 })}</span>
                          </>
                        )}
                      </div>
                    );
                  })()}
                </div>

                {actualCashCounted !== "" && Number(actualCashCounted) !== (tillSummary?.systemTotals?.cash ?? 0) && (
                  <Input
                    label="Reason for difference *"
                    placeholder="e.g. Returned petty cash, change rounding, unrecorded refund..."
                    value={varianceReason}
                    onChange={(e) => onVarianceReasonChange(e.target.value)}
                    required
                  />
                )}

                <Textarea
                  label="Handover notes (optional)"
                  placeholder="e.g. 500x4, 200x2, 100x1. Handed over drawer keys to Evening Shift..."
                  value={handoverNotes}
                  onChange={(e) => onHandoverNotesChange(e.target.value)}
                  rows={2}
                />
              </div>
            </>
          )}
        </form>
      )}
    </Modal>
  );
}
