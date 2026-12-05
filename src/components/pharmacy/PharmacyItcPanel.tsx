"use client";

import { useCallback, useEffect, useState } from "react";
import { FileCheck2, Plus } from "lucide-react";
import { Alert, Badge, Button, Card, Input, Select, Spinner, Table, Textarea } from "@/components/ui";
import Modal from "@/components/queue/QueueDialog";
import {
  createSampleItcReversal,
  fetchPharmacyItc,
  uploadGstr2bMatch,
  type PharmacyItcEntryItem,
  type PharmacyItcSummary,
} from "@/lib/pharmacyItc";
import { parseReceiptPaise } from "@/lib/pharmacyStockReceipts";
import { money } from "./pharmacyWorkspace";

interface Props {
  locationId: string;
  canManage: boolean;
}

export function PharmacyItcPanel({ locationId, canManage }: Props) {
  const [direction, setDirection] = useState<"all" | "credit" | "reversal">("all");
  const [summary, setSummary] = useState<PharmacyItcSummary>({
    eligiblePaise: 0,
    reversedPaise: 0,
    netItcPaise: 0,
    matchedCount: 0,
    mismatchCount: 0,
    pendingCount: 0,
  });
  const [items, setItems] = useState<PharmacyItcEntryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [sampleOpen, setSampleOpen] = useState(false);
  const [gstrOpen, setGstrOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await fetchPharmacyItc(locationId, direction === "all" ? undefined : direction);
      setSummary(data.summary);
      setItems(data.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load ITC register.");
    } finally {
      setLoading(false);
    }
  }, [locationId, direction]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-3 p-3 md:p-4">
      {!loading && !error && <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Card className="p-3">
          <div className="text-[11px] text-text-secondary">Eligible ITC (Sec 16)</div>
          <div className="text-sm font-semibold text-text-primary">{money(summary.eligiblePaise)}</div>
        </Card>
        <Card className="p-3">
          <div className="text-[11px] text-text-secondary">Reversed (Sec 17(5)(h))</div>
          <div className="text-sm font-semibold text-danger">{money(summary.reversedPaise)}</div>
        </Card>
        <Card className="p-3">
          <div className="text-[11px] text-text-secondary">Net Claimable ITC</div>
          <div className="text-sm font-semibold text-primary">{money(summary.netItcPaise)}</div>
        </Card>
        <Card className="p-3">
          <div className="text-[11px] text-text-secondary">GSTR-2B Status</div>
          <div className="text-xs font-medium text-text-primary">
            {summary.matchedCount} matched · {summary.mismatchCount} mismatch · {summary.pendingCount} pending
          </div>
        </Card>
      </div>}

      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end sm:justify-between">
        <div className="w-full sm:w-48">
          <Select
            size="sm"
            label="Filter ledger"
            value={direction}
            onChange={e => setDirection(e.target.value as "all" | "credit" | "reversal")}
            options={[
              { value: "all", label: "All ITC entries" },
              { value: "credit", label: "Eligible credits" },
              { value: "reversal", label: "Sec 17(5)(h) reversals" },
            ]}
          />
        </div>
        {canManage && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => setGstrOpen(true)}>
              <FileCheck2 size={14} className="mr-1" aria-hidden="true" />
              Match GSTR-2B JSON
            </Button>
            <Button size="sm" onClick={() => setSampleOpen(true)}>
              <Plus size={14} className="mr-1" aria-hidden="true" />
              Sample reversal
            </Button>
          </div>
        )}
      </div>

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
                  <div className="text-xs font-medium text-text-primary">{row.sectionRef}</div>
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
                  {money(row.totalTaxPaise)}
                </span>
              ),
            },
            {
              key: "gstr2b",
              header: "GSTR-2B",
              render: row => (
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
              ),
            },
          ]}
          data={items} searchPlaceholder="Search ITC entries"
          keyField="id"
        />
      )}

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

      {gstrOpen && (
        <Gstr2bMatchModal
          locationId={locationId}
          onClose={() => setGstrOpen(false)}
          onMatched={() => {
            setGstrOpen(false);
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
  const [result, setResult] = useState<{ matched: number; mismatched: number; notInBooks: number } | null>(null);

  async function handleMatch() {
    setError("");
    setBusy(true);
    try {
      const parsed = JSON.parse(rawJson) as { data?: { docdata?: { b2b?: unknown[] } }; b2b?: unknown[] };
      const b2b = parsed.b2b || parsed.data?.docdata?.b2b;
      if (!Array.isArray(b2b)) {
        setError("JSON must contain a b2b array (standard GST portal GSTR-2B format).");
        setBusy(false);
        return;
      }
      const res = await uploadGstr2bMatch(locationId, b2b);
      setResult({ matched: res.matched, mismatched: res.mismatched, notInBooks: res.notInBooks.length });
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
    <Modal fitContent open title="Match GSTR-2B JSON" onClose={onClose} size="lg">
      <div className="space-y-3">
        {error && <Alert variant="error">{error}</Alert>}
        {result && (
          <Alert variant="info">
            {`Matched: ${result.matched}, Mismatched: ${result.mismatched}, Not in books: ${result.notInBooks}`}
          </Alert>
        )}
        <Textarea
          label="GSTR-2B JSON"
          rows={6}
          placeholder='Paste GSTR-2B JSON (with "b2b": [...] or "data.docdata.b2b")'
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
