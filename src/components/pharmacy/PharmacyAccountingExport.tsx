"use client";

import { useRef, useState } from "react";
import { BookOpen, ChevronDown, Download, FileJson } from "lucide-react";
import { Alert, Button, Card, Checkbox, Input } from "@/components/ui";
import api from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { authScopeKey } from "@/lib/authScope";
import {
  downloadGstr1Json,
  gstr1JsonExportKinds,
  reportError,
  tallyExportKinds,
  type PharmacyReportPage,
  type ReportFilters,
} from "@/lib/pharmacyReports";

const defaults = {
  receivable: "Pharmacy receivables",
  sales: "Pharmacy sales",
  cgst: "Output CGST",
  sgst: "Output SGST",
  utgst: "Output UTGST",
  igst: "Output IGST",
  rounding: "Pharmacy round off",
};

const defaultReceiptLedgers = {
  cash: "Cash",
  bank: "Bank Account",
  neft_rtgs: "Bank NEFT/RTGS",
  cheque: "Cheque-in-Hand",
  upi: "UPI Bank",
  card: "Card Settlement",
  customerAdvance: "Customer Advances",
};

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  try {
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    URL.revokeObjectURL(url);
  }
}

export function PharmacyAccountingExport({ page, filters }: { page: PharmacyReportPage; filters: ReportFilters }) {
  const canTally = tallyExportKinds.has(page.kind);
  const canGstr1Json = gstr1JsonExportKinds.has(page.kind);
  const isPurchaseSide = page.kind === "purchases" || page.kind === "purchase_returns";
  const isB2bOrCdn = page.kind === "gstr1_b2b" || page.kind === "gstr1_cdn";
  const showReceiptLedgers = page.kind === "collections" || page.kind === "cash_events";
  const showReturnLedger = page.kind === "sales_returns" || page.kind === "gstr1_cdn";
  const showExemptLedger = page.kind === "tax" || page.kind === "gstr1_b2b";

  const [ledgers, setLedgers] = useState(
    isPurchaseSide
      ? {
          ...defaults,
          receivable: "Supplier payables",
          sales: page.kind === "purchase_returns" ? "Purchase returns" : "Pharmacy purchases",
          cgst: "Input CGST",
          sgst: "Input SGST",
          utgst: "Input UTGST",
          igst: "Input IGST",
        }
      : defaults
  );
  const [purchaseReturnLedger, setPurchaseReturnLedger] = useState("Purchase Returns");
  const [receiptLedgers, setReceiptLedgers] = useState(defaultReceiptLedgers);
  const [salesReturnLedger, setSalesReturnLedger] = useState("Sales Returns");
  const [salesExemptLedger, setSalesExemptLedger] = useState("Pharmacy exempt sales");
  const [partyByName, setPartyByName] = useState(isB2bOrCdn);
  const [companyName, setCompanyName] = useState("");
  const [busy, setBusy] = useState(false);
  const [gstrBusy, setGstrBusy] = useState(false);
  const [error, setError] = useState("");
  const [gstrError, setGstrError] = useState("");
  const lock = useRef(false);
  const gstrLock = useRef(false);
  const scope = authScopeKey(useAuthStore(state => state.user));

  if (page.totalScope !== "complete" || (!canTally && !canGstr1Json)) return null;

  const crossMonth = page.startDate.slice(0, 7) !== page.endDate.slice(0, 7);

  async function downloadTally() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const mappedReceiptLedgers: Record<string, string> = {};
      if (showReceiptLedgers) {
        for (const [key, val] of Object.entries(receiptLedgers)) {
          if (val.trim()) mappedReceiptLedgers[key] = val.trim();
        }
      }
      if (showReturnLedger && salesReturnLedger.trim()) {
        mappedReceiptLedgers.salesReturn = salesReturnLedger.trim();
      }
      if (showExemptLedger && salesExemptLedger.trim()) {
        mappedReceiptLedgers.salesExempt = salesExemptLedger.trim();
      }
      const options: Record<string, unknown> = {
        partyByName,
        ...(companyName.trim() ? { companyName: companyName.trim() } : {}),
        ...(Object.keys(mappedReceiptLedgers).length ? { receiptLedgers: mappedReceiptLedgers } : {}),
        ...(isPurchaseSide
          ? {
              purchaseLedgers: {
                supplierPayable: ledgers.receivable,
                purchase: ledgers.sales,
                purchaseReturn: page.kind === "purchase_returns" ? (purchaseReturnLedger.trim() || ledgers.sales) : undefined,
                inputCgst: ledgers.cgst,
                inputSgst: ledgers.sgst,
                inputUtgst: ledgers.utgst,
                inputIgst: ledgers.igst,
              },
            }
          : {}),
      };
      const response = await api.post(
        `/pharmacy/reports/${page.kind}/accounting-export`,
        { filters: { ...filters, expectedDigest: page.digest }, ledgers, options },
        { responseType: "blob" }
      );
      if (authScopeKey(useAuthStore.getState().user) !== scope) return;
      if (
        !(response.data instanceof Blob) ||
        !String(response.headers["content-type"] || "").startsWith("application/xml") ||
        response.headers["x-report-digest"] !== page.digest
      ) {
        throw Error("Accounting export does not match the reviewed report");
      }
      triggerBlobDownload(response.data, `pharmacy-${page.kind}-${page.endDate}-tally.xml`);
    } catch (failure) {
      const message = await reportError(failure);
      if (authScopeKey(useAuthStore.getState().user) === scope) setError(message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function downloadGstr1() {
    if (gstrLock.current) return;
    gstrLock.current = true;
    setGstrBusy(true);
    setGstrError("");
    try {
      const { blob, filename } = await downloadGstr1Json(page.kind, filters, page.digest);
      if (authScopeKey(useAuthStore.getState().user) !== scope) return;
      triggerBlobDownload(blob, filename);
    } catch (failure) {
      const message = await reportError(failure);
      if (authScopeKey(useAuthStore.getState().user) === scope) setGstrError(message);
    } finally {
      gstrLock.current = false;
      setGstrBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      {canGstr1Json && (
        <Card padding="none" className="rounded-xl shadow-none" contentClassName="gap-0">
          <div className="flex flex-col gap-3 p-3 text-xs sm:flex-row sm:items-center sm:justify-between md:p-4">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 font-semibold text-text">
                <FileJson size={15} className="shrink-0 text-accent" aria-hidden="true" />
                <span>Statutory GSTR-1 JSON export</span>
              </div>
              <p className="leading-relaxed text-text-secondary">
                Generates GSTN Phase-3 GSTR-1 JSON with B2B, B2CL, B2CS, CDNR, CDNUR, separated B2B/B2C Table 12 HSN, and Table 13 document
                series reconciled for the reviewed return month.
              </p>
              {crossMonth && (
                <p className="font-medium text-warning-text">
                  Selected dates span multiple months ({page.startDate} to {page.endDate}); pick one calendar month to export GSTR-1 JSON.
                </p>
              )}
            </div>
            <div className="shrink-0">
              <Button
                size="xs"
                variant="outline"
                icon={<Download size={14} aria-hidden="true" />}
                disabled={gstrBusy || crossMonth}
                loading={gstrBusy}
                onClick={() => {
                  void downloadGstr1();
                }}
              >
                {gstrBusy ? "Preparing GSTR-1 JSON..." : "Download GSTR-1 JSON"}
              </Button>
            </div>
          </div>
          {gstrError && (
            <div className="border-t border-border/60 p-3 md:px-4">
              <Alert variant="error" title="GSTR-1 export unavailable">
                {gstrError}
              </Alert>
            </div>
          )}
        </Card>
      )}

      {canTally && (
        <Card padding="none" className="rounded-xl shadow-none" contentClassName="gap-0">
          <details className="group">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 bg-surface-alt/40 px-3 py-2.5 text-xs font-semibold text-text transition-colors select-none hover:bg-surface-hover md:px-4 [&::-webkit-details-marker]:hidden">
              <span className="flex min-w-0 items-center gap-2">
                <BookOpen size={15} className="shrink-0 text-accent" aria-hidden="true" />
                <span>Tally accounting export</span>
              </span>
              <ChevronDown
                size={15}
                className="shrink-0 text-text-secondary transition-transform duration-150 group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>

            <div className="space-y-3 border-t border-border/60 p-3 text-xs md:p-4">
              <p className="leading-relaxed text-text-secondary">
                Match these names to existing ledgers in the accountant&apos;s Tally company. Vouchers include deterministic GUIDs so repeat
                imports deduplicate safely. Receipts, inventory and GST filing still need reconciliation against Tally trial balances.
              </p>

              <fieldset className="space-y-3" disabled={busy}>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <Checkbox
                    label={isPurchaseSide ? "Use supplier name as Tally party ledger" : "Use buyer name as Tally party ledger for B2B"}
                    checked={partyByName}
                    onChange={event => setPartyByName(event.target.checked)}
                  />
                  <div className="sm:w-64">
                    <Input
                      size="sm"
                      label="Tally company name (optional)"
                      placeholder="Default company"
                      value={companyName}
                      maxLength={100}
                      onChange={event => setCompanyName(event.target.value)}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {Object.entries(ledgers).map(([key, value]) => (
                    <Input
                      key={key}
                      size="sm"
                      label={`Tally ${key} ledger`}
                      value={value}
                      maxLength={100}
                      onChange={event => setLedgers(previous => ({ ...previous, [key]: event.target.value }))}
                    />
                  ))}

                  {showExemptLedger && (
                    <Input
                      size="sm"
                      label="Tally salesExempt ledger"
                      value={salesExemptLedger}
                      maxLength={100}
                      onChange={event => setSalesExemptLedger(event.target.value)}
                    />
                  )}

                  {showReturnLedger && (
                    <Input
                      size="sm"
                      label="Tally salesReturn ledger"
                      value={salesReturnLedger}
                      maxLength={100}
                      onChange={event => setSalesReturnLedger(event.target.value)}
                    />
                  )}

                  {page.kind === "purchase_returns" && (
                    <Input
                      size="sm"
                      label="Tally purchaseReturn ledger"
                      value={purchaseReturnLedger}
                      maxLength={100}
                      onChange={event => setPurchaseReturnLedger(event.target.value)}
                    />
                  )}

                  {showReceiptLedgers &&
                    Object.entries(receiptLedgers).map(([key, value]) => (
                      <Input
                        key={key}
                        size="sm"
                        label={`Receipt ${key} ledger`}
                        value={value}
                        maxLength={100}
                        onChange={event => setReceiptLedgers(previous => ({ ...previous, [key]: event.target.value }))}
                      />
                    ))}
                </div>

                <div>
                  <Button
                    size="xs"
                    icon={<Download size={14} aria-hidden="true" />}
                    disabled={busy || !page.rows.length}
                    loading={busy}
                    onClick={() => {
                      void downloadTally();
                    }}
                  >
                    {busy ? "Preparing accounting file..." : "Download reviewed Tally XML"}
                  </Button>
                </div>
              </fieldset>

              {error && (
                <Alert variant="error" title="Accounting export unavailable">
                  {error}
                </Alert>
              )}
            </div>
          </details>
        </Card>
      )}
    </div>
  );
}
