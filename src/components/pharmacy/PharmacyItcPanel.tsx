"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, FileCheck2, Plus, RotateCcw } from "lucide-react";
import { Alert, Badge, Button, Card, DatePicker, Input, Select, Spinner, Table, Tabs, Textarea } from "@/components/ui";
import Modal from "@/components/queue/QueueDialog";
import {
  createItcAdjustment,
  createSampleItcReversal,
  fetchPharmacyItc,
  fetchRule37OverduePurchases,
  uploadGstr2bMatch,
  type Gstr2bMatchResult,
  type PharmacyItcEntryItem,
  type PharmacyItcSummary,
  type Rule37OverdueItem,
} from "@/lib/pharmacyItc";
import { parseReceiptPaise } from "@/lib/pharmacyStockReceipts";
import { money } from "./pharmacyWorkspace";

interface Props {
  locationId: string;
  canManage: boolean;
}

export function PharmacyItcPanel({ locationId, canManage }: Props) {
  const [tab, setTab] = useState("ledger");
  const [direction, setDirection] = useState<"all" | "credit" | "reversal">("all");
  const [gstr2bStatus, setGstr2bStatus] = useState<"all" | "pending" | "matched" | "mismatch">("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [summary, setSummary] = useState<PharmacyItcSummary>({
    eligiblePaise: 0,
    reversedPaise: 0,
    netItcPaise: 0,
    matchedCount: 0,
    mismatchCount: 0,
    pendingCount: 0,
  });
  const [totalMatchingCount, setTotalMatchingCount] = useState(0);
  const [truncated, setTruncated] = useState(false);
  const [items, setItems] = useState<PharmacyItcEntryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [rule37Items, setRule37Items] = useState<Rule37OverdueItem[]>([]);
  const [rule37AtRiskPaise, setRule37AtRiskPaise] = useState(0);
  const [rule37Loading, setRule37Loading] = useState(false);
  const [rule37Error, setRule37Error] = useState("");
  const [sampleOpen, setSampleOpen] = useState(false);
  const [gstrOpen, setGstrOpen] = useState(false);
  const [adjPreset, setAdjPreset] = useState<{
    entryKind: "rule37_reversal" | "rule37_reclaim" | "rule42_43_reversal";
    purchaseId?: string;
    invoiceNumber?: string;
    taxablePaise?: number;
    cgstPaise?: number;
    sgstPaise?: number;
    utgstPaise?: number;
    igstPaise?: number;
    reason?: string;
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await fetchPharmacyItc(locationId, {
        direction: direction === "all" ? undefined : direction,
        gstr2bStatus: gstr2bStatus === "all" ? undefined : gstr2bStatus,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      });
      setSummary(data.summary);
      setTotalMatchingCount(data.totalMatchingCount ?? data.items.length);
      setTruncated(Boolean(data.truncated));
      setItems(data.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load ITC register.");
    } finally {
      setLoading(false);
    }
  }, [locationId, direction, gstr2bStatus, startDate, endDate]);

  const loadRule37 = useCallback(async () => {
    setRule37Loading(true);
    setRule37Error("");
    try {
      const data = await fetchRule37OverduePurchases(locationId);
      setRule37Items(data.items);
      setRule37AtRiskPaise(data.totalAtRiskItcPaise);
    } catch (err) {
      setRule37Error(err instanceof Error ? err.message : "Failed to load Rule 37 monitor.");
    } finally {
      setRule37Loading(false);
    }
  }, [locationId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (tab === "rule37") void loadRule37();
  }, [tab, loadRule37]);

  return (
    <div className="space-y-3 p-3 md:p-4">
      <Tabs
        activeTab={tab}
        onChange={setTab}
        scrollActiveIntoView={false}
        tabs={[
          {
            id: "ledger",
            label: "ITC Register & GSTR-2B",
            content: (
              <div className="space-y-3 pt-2">
          {!loading && !error && (
            <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
              <Card className="p-3">
                <div className="text-[11px] text-text-secondary">Eligible ITC (Sec 16 / RCM)</div>
                <div className="text-sm font-semibold text-text-primary">{money(summary.eligiblePaise / 100)}</div>
              </Card>
              <Card className="p-3">
                <div className="text-[11px] text-text-secondary">Reversed (Rule 37 / 17(5) / 42-43)</div>
                <div className="text-sm font-semibold text-danger">{money(summary.reversedPaise / 100)}</div>
              </Card>
              <Card className="p-3">
                <div className="text-[11px] text-text-secondary">Net Claimable ITC</div>
                <div className="text-sm font-semibold text-primary">{money(summary.netItcPaise / 100)}</div>
              </Card>
              <Card className="p-3">
                <div className="text-[11px] text-text-secondary">GSTR-2B Status</div>
                <div className="text-xs font-medium text-text-primary">
                  {summary.matchedCount} matched · {summary.mismatchCount} mismatch · {summary.pendingCount} pending
                </div>
              </Card>
            </div>
          )}

          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-end lg:justify-between">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:flex lg:flex-wrap lg:items-end">
              <div className="w-full sm:w-44">
                <Select
                  size="sm"
                  label="Filter ledger"
                  value={direction}
                  onChange={e => setDirection(e.target.value as "all" | "credit" | "reversal")}
                  options={[
                    { value: "all", label: "All ITC entries" },
                    { value: "credit", label: "Eligible credits & reclaims" },
                    { value: "reversal", label: "Reversals (37 / 17(5) / 42)" },
                  ]}
                />
              </div>
              <div className="w-full sm:w-40">
                <Select
                  size="sm"
                  label="GSTR-2B status"
                  value={gstr2bStatus}
                  onChange={e => setGstr2bStatus(e.target.value as "all" | "pending" | "matched" | "mismatch")}
                  options={[
                    { value: "all", label: "All statuses" },
                    { value: "pending", label: "Pending" },
                    { value: "matched", label: "Matched" },
                    { value: "mismatch", label: "Mismatch" },
                  ]}
                />
              </div>
              <div className="w-full sm:w-56">
                <DatePicker
                  size="sm"
                  mode="range"
                  label="ITC dates"
                  placeholder="All dates"
                  startDate={startDate}
                  endDate={endDate}
                  onRangeChange={range => {
                    setStartDate(range.startDate);
                    setEndDate(range.endDate);
                  }}
                />
              </div>
            </div>
            {canManage && (
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" onClick={() => setGstrOpen(true)}>
                  <FileCheck2 size={14} className="mr-1" aria-hidden="true" />
                  Match GSTR-2B JSON
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    setAdjPreset({
                      entryKind: "rule42_43_reversal",
                      reason: "Rule 42/43 proportionate ITC reversal for exempt/non-business supplies",
                    })
                  }
                >
                  <RotateCcw size={14} className="mr-1" aria-hidden="true" />
                  Rule 42/43 adjustment
                </Button>
                <Button size="sm" onClick={() => setSampleOpen(true)}>
                  <Plus size={14} className="mr-1" aria-hidden="true" />
                  Sample reversal
                </Button>
              </div>
            )}
          </div>

          {truncated && (
            <Alert variant="info">
              Showing {items.length} of {totalMatchingCount} matching ITC entries. Narrow ITC dates above to inspect older records.
            </Alert>
          )}

          {error && <Alert variant="error" title="Could not load ITC entries" action={<Button size="sm" variant="outline" onClick={() => void load()}>Retry</Button>}>{error}</Alert>}

          {loading ? (
            <div className="flex items-center justify-center py-8">
              <Spinner size="sm" label="Loading ITC entries…" />
            </div>
          ) : error ? null : items.length === 0 ? (
            <p className="py-6 text-center text-xs text-text-secondary">No ITC entries recorded for this location.</p>
          ) : (
            <Table variant="flat" density="compact" showColumnVisibility={false}
              columns={[
                {
                  key: "kind",
                  header: "Entry",
                  render: row => (
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-medium text-text-primary">{row.sectionRef}</span>
                        {row.reverseCharge && <Badge variant="info" size="sm">RCM</Badge>}
                      </div>
                      <div className="text-[11px] text-text-secondary">{row.reason || row.entryKind.replaceAll("_", " ")}</div>
                    </div>
                  ),
                },
                {
                  key: "invoice",
                  header: "Invoice / GSTIN",
                  render: row => (
                    <div className="text-xs">
                      <div>{row.invoiceNumber || "—"}</div>
                      <div className="text-[11px] text-text-secondary">{row.supplierGstin || ""}</div>
                    </div>
                  ),
                },
                {
                  key: "tax",
                  header: "Tax",
                  render: row => (
                    <span className={row.direction === "reversal" ? "font-medium text-danger" : "font-medium text-text-primary"}>
                      {row.direction === "reversal" ? "-" : "+"}
                      {money(row.totalTaxPaise / 100)}
                    </span>
                  ),
                },
                {
                  key: "gstr2b",
                  header: "GSTR-2B",
                  render: row => (
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1">
                        <Badge
                          variant={
                            row.gstr2bStatus === "matched"
                              ? "success"
                              : row.gstr2bStatus === "mismatch"
                                ? "danger"
                                : "neutral"
                          }
                        >
                          {row.gstr2bStatus}
                        </Badge>
                        {row.gstr2bSection && <Badge variant="neutral" size="sm">{row.gstr2bSection.toUpperCase()}</Badge>}
                        {row.headMismatch && <Badge variant="warning" size="sm">Head mismatch</Badge>}
                      </div>
                      {row.gstr2bReason && <div className="text-[11px] text-danger">{row.gstr2bReason}</div>}
                    </div>
                  ),
                },
              ]}
              data={items} searchPlaceholder="Search ITC entries"
              keyField="id"
            />
          )}
              </div>
            ),
          },
          {
            id: "rule37",
            label: "Rule 37 (>180 Days) Monitor",
            content: (
              <div className="space-y-3 pt-2">
          {!rule37Loading && !rule37Error && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <Card className="p-3">
                <div className="text-[11px] text-text-secondary">Overdue Unpaid Invoices (&gt;180 days)</div>
                <div className="text-sm font-semibold text-text-primary">{rule37Items.length}</div>
              </Card>
              <Card className="p-3">
                <div className="text-[11px] text-text-secondary">Remaining Rule 37 At-Risk ITC</div>
                <div className="text-sm font-semibold text-danger">{money(rule37AtRiskPaise / 100)}</div>
              </Card>
            </div>
          )}
          {rule37Error && <Alert variant="error" title="Could not load Rule 37 monitor" action={<Button size="sm" variant="outline" onClick={() => void loadRule37()}>Retry</Button>}>{rule37Error}</Alert>}
          {rule37Loading ? (
            <div className="flex items-center justify-center py-8">
              <Spinner size="sm" label="Checking 180-day supplier payables…" />
            </div>
          ) : rule37Items.length === 0 ? (
            <p className="py-6 text-center text-xs text-text-secondary">No supplier invoices past 180 days with unpaid Rule 37 exposure.</p>
          ) : (
            <Table
              variant="flat"
              density="compact"
              showColumnVisibility={false}
              keyField="purchaseId"
              searchPlaceholder="Search overdue supplier invoices"
              data={rule37Items}
              columns={[
                {
                  key: "invoice",
                  header: "Purchase Invoice",
                  render: row => (
                    <div className="text-xs">
                      <div className="font-medium text-text-primary">{row.supplierInvoiceNumber}</div>
                      <div className="text-[11px] text-text-secondary">{row.supplierName} · {row.ageDays}d overdue</div>
                    </div>
                  ),
                },
                {
                  key: "due",
                  header: "Unpaid Due",
                  render: row => <span className="text-xs tabular-nums">{money(row.duePaise / 100)}</span>,
                },
                {
                  key: "itc",
                  header: "At-Risk ITC",
                  render: row => (
                    <div className="text-xs">
                      <div className="font-medium text-danger tabular-nums">{money(row.remainingReversiblePaise / 100)}</div>
                      {row.netReversedRule37Paise > 0 && (
                        <div className="text-[11px] text-text-secondary">Already reversed: {money(row.netReversedRule37Paise / 100)}</div>
                      )}
                    </div>
                  ),
                },
                {
                  key: "action",
                  header: "Rule 37 Action",
                  render: row => canManage ? (
                    <div className="flex flex-wrap gap-1.5">
                      {row.remainingReversiblePaise > 0 && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            setAdjPreset({
                              entryKind: "rule37_reversal",
                              purchaseId: row.purchaseId,
                              invoiceNumber: row.supplierInvoiceNumber,
                              ...row.recommendedReversal,
                              reason: `Rule 37 reversal (>180 days unpaid) for ${row.supplierInvoiceNumber}`,
                            })
                          }
                        >
                          <AlertTriangle size={13} className="mr-1" aria-hidden="true" />
                          Reverse
                        </Button>
                      )}
                      {row.netReversedRule37Paise > 0 && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setAdjPreset({
                              entryKind: "rule37_reclaim",
                              purchaseId: row.purchaseId,
                              invoiceNumber: row.supplierInvoiceNumber,
                              reason: `Rule 37 reclaim after supplier payment for ${row.supplierInvoiceNumber}`,
                            })
                          }
                        >
                          Reclaim
                        </Button>
                      )}
                    </div>
                  ) : null,
                },
              ]}
            />
          )}
              </div>
            ),
          },
        ]}
      />

      {sampleOpen && (
        <SampleReversalModal
          locationId={locationId}
          onClose={() => setSampleOpen(false)}
          onSaved={() => {
            setSampleOpen(false);
            void load();
          }}
        />
      )}

      {adjPreset && (
        <ItcAdjustmentModal
          locationId={locationId}
          preset={adjPreset}
          onClose={() => setAdjPreset(null)}
          onSaved={() => {
            setAdjPreset(null);
            void load();
            if (tab === "rule37") void loadRule37();
          }}
        />
      )}

      {gstrOpen && (
        <Gstr2bMatchModal
          locationId={locationId}
          onClose={() => setGstrOpen(false)}
          onMatched={() => {
            void load();
          }}
        />
      )}
    </div>
  );
}

function SampleReversalModal({
  locationId,
  onClose,
  onSaved,
}: {
  locationId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [taxableRupees, setTaxableRupees] = useState("");
  const [cgstRupees, setCgstRupees] = useState("");
  const [sgstRupees, setSgstRupees] = useState("");
  const [utgstRupees, setUtgstRupees] = useState("");
  const [igstRupees, setIgstRupees] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [reason, setReason] = useState("Physician free sample distribution");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const cgstPaise = parseReceiptPaise(cgstRupees || "0") ?? 0;
    const sgstPaise = parseReceiptPaise(sgstRupees || "0") ?? 0;
    const utgstPaise = parseReceiptPaise(utgstRupees || "0") ?? 0;
    const igstPaise = parseReceiptPaise(igstRupees || "0") ?? 0;
    if (cgstPaise + sgstPaise + utgstPaise + igstPaise <= 0) {
      setError("Enter CGST/SGST, UTGST or IGST amount to reverse.");
      return;
    }
    setBusy(true);
    try {
      await createSampleItcReversal({
        locationId,
        taxablePaise: parseReceiptPaise(taxableRupees || "0") ?? 0,
        cgstPaise,
        sgstPaise,
        utgstPaise,
        igstPaise,
        reason: reason.trim(),
        invoiceNumber: invoiceNumber.trim() || undefined,
      });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to record sample ITC reversal.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal fitContent open title="Record Sec 17(5)(h) sample ITC reversal" onClose={onClose} size="md">
      <form onSubmit={handleSubmit} className="space-y-3">
        {error && <Alert variant="error">{error}</Alert>}
        <div className="grid grid-cols-2 gap-2.5">
          <Input size="sm" label="Taxable value (₹)" value={taxableRupees} onChange={e => setTaxableRupees(e.target.value)} />
          <Input size="sm" label="Source invoice #" value={invoiceNumber} onChange={e => setInvoiceNumber(e.target.value)} />
          <Input size="sm" label="CGST (₹)" value={cgstRupees} onChange={e => setCgstRupees(e.target.value)} />
          <Input size="sm" label="SGST (₹)" value={sgstRupees} onChange={e => setSgstRupees(e.target.value)} />
          <Input size="sm" label="UTGST (₹)" value={utgstRupees} onChange={e => setUtgstRupees(e.target.value)} />
          <Input size="sm" label="IGST (₹)" value={igstRupees} onChange={e => setIgstRupees(e.target.value)} />
        </div>
        <Input size="sm" label="Reason" value={reason} onChange={e => setReason(e.target.value)} />
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" size="sm" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={busy}>
            {busy ? "Recording..." : "Record reversal"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function ItcAdjustmentModal({
  locationId,
  preset,
  onClose,
  onSaved,
}: {
  locationId: string;
  preset: {
    entryKind: "rule37_reversal" | "rule37_reclaim" | "rule42_43_reversal";
    purchaseId?: string;
    invoiceNumber?: string;
    taxablePaise?: number;
    cgstPaise?: number;
    sgstPaise?: number;
    utgstPaise?: number;
    igstPaise?: number;
    reason?: string;
  };
  onClose: () => void;
  onSaved: () => void;
}) {
  const paiseToStr = (p?: number) => (p && p > 0 ? (p / 100).toFixed(2) : "");
  const [taxableRupees, setTaxableRupees] = useState(paiseToStr(preset.taxablePaise));
  const [cgstRupees, setCgstRupees] = useState(paiseToStr(preset.cgstPaise));
  const [sgstRupees, setSgstRupees] = useState(paiseToStr(preset.sgstPaise));
  const [utgstRupees, setUtgstRupees] = useState(paiseToStr(preset.utgstPaise));
  const [igstRupees, setIgstRupees] = useState(paiseToStr(preset.igstPaise));
  const [reason, setReason] = useState(preset.reason || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const cgstPaise = parseReceiptPaise(cgstRupees || "0") ?? 0;
    const sgstPaise = parseReceiptPaise(sgstRupees || "0") ?? 0;
    const utgstPaise = parseReceiptPaise(utgstRupees || "0") ?? 0;
    const igstPaise = parseReceiptPaise(igstRupees || "0") ?? 0;
    if (cgstPaise + sgstPaise + utgstPaise + igstPaise <= 0) {
      setError("Enter CGST/SGST, UTGST or IGST amount.");
      return;
    }
    setBusy(true);
    try {
      await createItcAdjustment({
        locationId,
        entryKind: preset.entryKind,
        purchaseId: preset.purchaseId,
        taxablePaise: parseReceiptPaise(taxableRupees || "0") ?? 0,
        cgstPaise,
        sgstPaise,
        utgstPaise,
        igstPaise,
        reason: reason.trim(),
      });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to record ITC adjustment.");
    } finally {
      setBusy(false);
    }
  }

  const title =
    preset.entryKind === "rule37_reversal"
      ? `Rule 37 Reversal (>180 days)${preset.invoiceNumber ? ` · ${preset.invoiceNumber}` : ""}`
      : preset.entryKind === "rule37_reclaim"
        ? `Rule 37 Reclaim (Payment Completed)${preset.invoiceNumber ? ` · ${preset.invoiceNumber}` : ""}`
        : "Record Rule 42 / 43 Proportionate ITC Reversal";

  return (
    <Modal fitContent open title={title} onClose={onClose} size="md">
      <form onSubmit={handleSubmit} className="space-y-3">
        {error && <Alert variant="error">{error}</Alert>}
        <div className="grid grid-cols-2 gap-2.5">
          <Input size="sm" label="Taxable value (₹)" value={taxableRupees} onChange={e => setTaxableRupees(e.target.value)} />
          <Input size="sm" label="CGST (₹)" value={cgstRupees} onChange={e => setCgstRupees(e.target.value)} />
          <Input size="sm" label="SGST (₹)" value={sgstRupees} onChange={e => setSgstRupees(e.target.value)} />
          <Input size="sm" label="UTGST (₹)" value={utgstRupees} onChange={e => setUtgstRupees(e.target.value)} />
          <Input size="sm" label="IGST (₹)" value={igstRupees} onChange={e => setIgstRupees(e.target.value)} />
        </div>
        <Input size="sm" label="Reason / working note" value={reason} onChange={e => setReason(e.target.value)} />
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" size="sm" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={busy}>
            {busy ? "Recording..." : "Save adjustment"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function Gstr2bMatchModal({
  locationId,
  onClose,
  onMatched,
}: {
  locationId: string;
  onClose: () => void;
  onMatched: () => void;
}) {
  const [rawJson, setRawJson] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Gstr2bMatchResult | null>(null);

  async function handleMatch() {
    setError("");
    setBusy(true);
    try {
      const parsed = JSON.parse(rawJson) as {
        data?: { docdata?: { b2b?: unknown[]; b2ba?: unknown[]; cdn?: unknown[] }; fp?: string; ret_period?: string };
        docdata?: { b2b?: unknown[]; b2ba?: unknown[]; cdn?: unknown[] };
        b2b?: unknown[];
        b2ba?: unknown[];
        cdn?: unknown[];
        fp?: string;
        ret_period?: string;
      };
      const docdata = parsed.data?.docdata || parsed.docdata || parsed;
      const b2b = Array.isArray(docdata.b2b) ? docdata.b2b : undefined;
      const b2ba = Array.isArray(docdata.b2ba) ? docdata.b2ba : undefined;
      const cdn = Array.isArray(docdata.cdn) ? docdata.cdn : undefined;
      if (!b2b && !b2ba?.length && !cdn?.length) {
        setError("JSON must contain b2b, b2ba, or cdn sections (GST portal GSTR-2B format).");
        setBusy(false);
        return;
      }
      const res = await uploadGstr2bMatch(locationId, {
        b2b,
        b2ba,
        cdn,
        ret_period: parsed.data?.ret_period || parsed.data?.fp || parsed.ret_period || parsed.fp,
      });
      setResult(res);
      if (res.matched > 0 || res.mismatched > 0) {
        onMatched();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid GSTR-2B JSON.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal fitContent open title="Match GSTR-2B JSON (B2B / B2BA / CDN)" onClose={onClose} size="lg">
      <div className="space-y-3">
        {error && <Alert variant="error">{error}</Alert>}
        {result && (
          <div className="space-y-2">
            <Alert variant="info">
              {`Matched: ${result.matched}, Mismatched: ${result.mismatched}, Not in books: ${result.notInBooks.length}${result.retPeriod ? ` (${result.retPeriod})` : ""}`}
            </Alert>
            {result.mismatchedEntries && result.mismatchedEntries.length > 0 && (
              <div className="max-h-32 overflow-y-auto rounded border border-border p-2 text-xs">
                <div className="font-semibold text-danger">Mismatches ({result.mismatchedEntries.length})</div>
                {result.mismatchedEntries.slice(0, 10).map(m => (
                  <div key={m.id} className="text-[11px] text-text-secondary">
                    [{m.section.toUpperCase()}] {m.supplierGstin} · {m.documentNumber}: {m.reason} (Book {money(m.bookTaxPaise / 100)} vs 2B {money(m.portalTaxPaise / 100)})
                  </div>
                ))}
              </div>
            )}
            {result.notInBooks.length > 0 && (
              <div className="max-h-32 overflow-y-auto rounded border border-border p-2 text-xs">
                <div className="font-semibold text-warning">In GSTR-2B Only / Missing in Books ({result.notInBooks.length})</div>
                {result.notInBooks.slice(0, 10).map((n, i) => (
                  <div key={`${n.supplierGstin}-${n.invoiceNumber}-${i}`} className="text-[11px] text-text-secondary">
                    [{(n.section || "b2b").toUpperCase()}] {n.supplierGstin} · {n.documentNumber || n.invoiceNumber}: {money(n.portalTaxPaise / 100)} {n.reason ? `(${n.reason})` : ""}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        <Textarea
          label="GSTR-2B JSON"
          rows={6}
          placeholder='Paste GSTR-2B JSON (with "b2b"/"b2ba"/"cdn" or "data.docdata")'
          value={rawJson}
          onChange={e => setRawJson(e.target.value)}
        />
        <div className="flex justify-end gap-2">
          <Button type="button" size="sm" variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button type="button" size="sm" disabled={busy || !rawJson.trim()} onClick={handleMatch}>
            {busy ? "Matching..." : "Run match"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
