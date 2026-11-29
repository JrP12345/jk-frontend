"use client";

import { useEffect, useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Alert, Button, Input, Modal, Select } from "@/components/ui";
import { financeParties, submitBeatCollection, type BeatCollectionResult, type FinanceParty } from "@/lib/pharmacyFinance";
import { parseReceiptPaise } from "@/lib/pharmacyStockReceipts";
import { money } from "./pharmacyWorkspace";

interface BeatRow {
  customerId: string;
  customerName?: string;
  amountInr: string;
  referenceNumber: string;
}

const blankRow = (): BeatRow => ({ customerId: "", amountInr: "", referenceNumber: "" });

export function PharmacyBeatCollectionModal({
  open,
  locationId,
  canSettle,
  onClose,
  onRecorded,
}: {
  open: boolean;
  locationId: string;
  canSettle: boolean;
  onClose: () => void;
  onRecorded: (res: BeatCollectionResult) => void;
}) {
  const [customers, setCustomers] = useState<FinanceParty[]>([]);
  const [routeBeat, setRouteBeat] = useState("");
  const [customerSearch, setCustomerSearch] = useState("");
  const [customerCursor, setCustomerCursor] = useState<string>();
  const [nextCustomers, setNextCustomers] = useState<string | null>(null);
  const [lookupError, setLookupError] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "upi" | "bank" | "neft_rtgs">("cash");
  const [command, setCommand] = useState<{ key: string; input: Parameters<typeof submitBeatCollection>[0] } | null>(null);
  const lock = useRef(false);
  const [reviewRef, setReviewRef] = useState("");
  const [rows, setRows] = useState<BeatRow[]>([blankRow()]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<BeatCollectionResult | null>(null);

  useEffect(() => {
    if (!open || !locationId) return;
    const ctrl = new AbortController();
    void financeParties(locationId, "customer", customerSearch, false, customerCursor, ctrl.signal, routeBeat)
      .then(res => { if (!ctrl.signal.aborted) { setCustomers(res.items); setNextCustomers(res.nextCursor); setLookupError(""); } })
      .catch(() => { if (!ctrl.signal.aborted) setLookupError("Could not load collection customers. Search again."); });
    return () => ctrl.abort();
  }, [open, locationId, customerSearch, customerCursor, routeBeat]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSettle || busy || lock.current || result) return;
    if (reviewRef.trim().length < 3) {
      setError("Enter a route / beat collection review reference (min 3 characters).");
      return;
    }
    const entries: Array<{ customerId: string; amountPaise: number; referenceNumber: string }> = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!r.customerId) {
        setError(`Select a customer on row ${i + 1}.`);
        return;
      }
      const paise = parseReceiptPaise(r.amountInr);
      if (!paise || paise <= 0) {
        setError(`Enter a positive collected INR amount on row ${i + 1}.`);
        return;
      }
      if (r.referenceNumber.trim().length < 2) {
        setError(`Enter receipt / UTR ref on row ${i + 1}.`);
        return;
      }
      entries.push({ customerId: r.customerId, amountPaise: paise, referenceNumber: r.referenceNumber.trim() });
    }
    setBusy(true);
    lock.current = true;
    setError("");
    try {
      const pending = command || { key: `beat_${crypto.randomUUID()}`, input: {
          locationId,
          ...(routeBeat.trim() ? { routeBeat: routeBeat.trim() } : {}),
          paymentMethod,
          reviewReference: reviewRef.trim(),
          entries,
        } };
      setCommand(pending);
      const res = await submitBeatCollection(pending.input, pending.key);
      setResult(res);
      onRecorded(res);
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 400 || status === 403 || status === 422) setCommand(null);
      setError((err as { response?: { data?: { message?: string } } })?.response?.data?.message || "Could not record beat collection.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Route / Salesman Beat Bulk Collection" size="xl" presentation="sheet" busy={busy}>
      <form onSubmit={e => { void submit(e); }} className="space-y-3 text-xs">
        <p className="text-[11px] text-text-secondary">
          Record multi-chemist route collections in one batch. Receipts settle oldest open invoices FIFO and save any remainder as customer advance.
        </p>

        {result && (
          <Alert variant="success" title="Beat collection recorded">
            Collected {money(result.totalCollectedPaise / 100)} across {result.count} customer(s) via {result.paymentMethod.toUpperCase()}.
          </Alert>
        )}
        {error && <Alert variant="error" title="Check beat collection">{error}</Alert>}

        <fieldset disabled={busy || Boolean(command) || Boolean(result)} className="space-y-3">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <Input size="sm" label="Route / Beat name" placeholder="e.g. North Zone - Tue" value={routeBeat} maxLength={100} onChange={e => { setRouteBeat(e.target.value); setCustomerCursor(undefined); }} />
          <Select
            size="sm"
            label="Collection method *"
            value={paymentMethod}
            onChange={e => setPaymentMethod(e.target.value as typeof paymentMethod)}
            options={[
              { value: "cash", label: "Cash (active drawer)" },
              { value: "upi", label: "UPI" },
              { value: "neft_rtgs", label: "NEFT / RTGS" },
              { value: "bank", label: "Bank transfer" },
            ]}
          />
          <Input size="sm" label="Batch review ref *" value={reviewRef} maxLength={200} onChange={e => setReviewRef(e.target.value)} />
        </div>

        <div className="space-y-2 rounded-xl border border-border/70 p-2.5">
          <Input size="sm" label="Find collection customer" value={customerSearch} maxLength={100} onChange={e => { setCustomerSearch(e.target.value); setCustomerCursor(undefined); }} />
          {lookupError && <Alert variant="error">{lookupError}</Alert>}
          {nextCustomers && <Button size="xs" variant="outline" type="button" onClick={() => setCustomerCursor(nextCustomers)}>Next customers</Button>}
          <div className="flex items-center justify-between">
            <strong className="font-semibold text-text">Customer receipts ({rows.length})</strong>
            <Button size="xs" variant="outline" type="button" disabled={rows.length >= 50} icon={<Plus size={12} />} onClick={() => setRows(p => [...p, blankRow()])}>
              Add customer
            </Button>
          </div>
          {rows.map((row, idx) => (
            <div key={idx} className="grid grid-cols-1 gap-2 rounded-lg border border-border/50 p-2 sm:grid-cols-4 sm:items-end">
              <div className="sm:col-span-2">
                <Select
                  size="sm"
                  label="Customer *"
                  value={row.customerId}
                  onChange={e => setRows(p => p.map((x, i) => (i === idx ? { ...x, customerId: e.target.value, customerName: customers.find(c => c.id === e.target.value)?.name || x.customerName } : x)))}
                  options={[{ value: "", label: "Select customer" }, ...(row.customerId && !customers.some(c => c.id === row.customerId) ? [{ value: row.customerId, label: row.customerName || "Selected customer" }] : []), ...customers.map(c => ({ value: c.id, label: c.name }))]}
                />
              </div>
              <Input
                size="sm"
                label="Amount (INR) *"
                type="number"
                min="0.01"
                step="0.01"
                value={row.amountInr}
                onChange={e => setRows(p => p.map((x, i) => (i === idx ? { ...x, amountInr: e.target.value } : x)))}
              />
              <div className="flex items-end gap-1">
                <Input
                  size="sm"
                  label="Receipt / UTR ref *"
                  value={row.referenceNumber}
                  maxLength={100}
                  onChange={e => setRows(p => p.map((x, i) => (i === idx ? { ...x, referenceNumber: e.target.value } : x)))}
                />
                {rows.length > 1 && (
                  <Button size="xs" variant="ghost" type="button" aria-label={`Remove row ${idx + 1}`} onClick={() => setRows(p => p.filter((_, i) => i !== idx))}>
                    <Trash2 size={12} />
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>

        </fieldset>
        <div className="flex justify-end gap-2">
          {result && <Button size="xs" type="button" variant="outline" onClick={() => { setCommand(null); setResult(null); setRows([blankRow()]); setError(""); }}>New collection</Button>}
          <Button size="xs" type="submit" loading={busy} disabled={!canSettle || Boolean(result)}>{command && !result ? "Retry collection" : "Record collection"}</Button>
        </div>
      </form>
    </Modal>
  );
}
