"use client";

import { useEffect, useState } from "react";
import { Alert, Button, Checkbox, Input, Modal, Select } from "@/components/ui";
import { financeParties, type FinanceParty } from "@/lib/pharmacyFinance";
import { submitUnlinkedExpiryReturn, type UnlinkedExpiryReturnResult } from "@/lib/pharmacyReturns";
import { parseReceiptPaise } from "@/lib/pharmacyStockReceipts";
import { money, readMedicinePage, type Medicine } from "./pharmacyWorkspace";

interface LineDraft {
  medicineId: string;
  batchNumber: string;
  expiryPrecision: "day" | "month";
  expiryValue: string;
  quantity: string;
  creditInr: string;
}

const blankLine = (): LineDraft => ({
  medicineId: "",
  batchNumber: "",
  expiryPrecision: "month",
  expiryValue: "",
  quantity: "1",
  creditInr: "0",
});

export function PharmacyUnlinkedExpiryReturnModal({
  open,
  locationId,
  canApprove,
  onClose,
  onSubmitted,
}: {
  open: boolean;
  locationId: string;
  canApprove: boolean;
  onClose: () => void;
  onSubmitted: (res: UnlinkedExpiryReturnResult) => void;
}) {
  const [customers, setCustomers] = useState<FinanceParty[]>([]);
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [customerId, setCustomerId] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [refBills, setRefBills] = useState("");
  const [reason, setReason] = useState("");
  const [reviewRef, setReviewRef] = useState("");
  const [confirmedQuarantine, setConfirmedQuarantine] = useState(false);
  const [lines, setLines] = useState<LineDraft[]>([blankLine()]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<UnlinkedExpiryReturnResult | null>(null);

  useEffect(() => {
    if (!open || !locationId) return;
    const ctrl = new AbortController();
    void financeParties(locationId, "customer", "", false, undefined, ctrl.signal)
      .then(res => setCustomers(res.items))
      .catch(() => {});
    void readMedicinePage(locationId, ctrl.signal, { page: 1 })
      .then(res => setMedicines(res.items.filter(m => Boolean(m.unitDefinition))))
      .catch(() => {});
    return () => ctrl.abort();
  }, [open, locationId]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!canApprove || busy) return;
    if (!confirmedQuarantine) {
      setError("Confirm physical quarantine before posting an expiry return.");
      return;
    }
    if (reason.trim().length < 3 || reviewRef.trim().length < 3) {
      setError("Enter both return reason and approval reference (min 3 characters).");
      return;
    }
    const payloadLines: Array<{
      medicineId: string;
      batchNumber: string;
      expiry: { precision: "day" | "month"; value: string };
      quantity: number;
      creditPaise: number;
      expectedStockRevision: number;
    }> = [];

    for (const line of lines) {
      const med = medicines.find(m => m.id === line.medicineId);
      if (!med) {
        setError("Select a reviewed product for every expired return row.");
        return;
      }
      if (!line.batchNumber.trim()) {
        setError(`Enter printed batch number for ${med.name}.`);
        return;
      }
      const expPat = line.expiryPrecision === "month" ? /^\d{4}-\d{2}$/ : /^\d{4}-\d{2}-\d{2}$/;
      if (!expPat.test(line.expiryValue.trim())) {
        setError(`Enter expiry as ${line.expiryPrecision === "month" ? "YYYY-MM" : "YYYY-MM-DD"} for ${med.name}.`);
        return;
      }
      const qty = Number(line.quantity);
      if (!Number.isSafeInteger(qty) || qty < 1) {
        setError(`Enter a positive whole quantity for ${med.name}.`);
        return;
      }
      const creditPaise = line.creditInr.trim() ? parseReceiptPaise(line.creditInr) : 0;
      if (creditPaise === null || creditPaise < 0) {
        setError(`Enter valid commercial credit INR for ${med.name}.`);
        return;
      }
      payloadLines.push({
        medicineId: med.id,
        batchNumber: line.batchNumber.trim(),
        expiry: { precision: line.expiryPrecision, value: line.expiryValue.trim() },
        quantity: qty,
        creditPaise,
        expectedStockRevision: (med as unknown as { stockRevision?: number }).stockRevision ?? 0,
      });
    }

    const referenceInvoiceNumbers = refBills
      .split(",")
      .map(s => s.trim())
      .filter(Boolean);

    setBusy(true);
    setError("");
    try {
      const res = await submitUnlinkedExpiryReturn(
        {
          locationId,
          ...(customerId ? { customerId } : customerName.trim() ? { customerName: customerName.trim() } : {}),
          ...(referenceInvoiceNumbers.length ? { referenceInvoiceNumbers } : {}),
          reason: reason.trim(),
          reviewReference: reviewRef.trim(),
          confirmedQuarantine: true,
          lines: payloadLines,
        },
        `ret_unlinked_${crypto.randomUUID()}`,
      );
      setResult(res);
      onSubmitted(res);
    } catch (err) {
      setError((err as { response?: { data?: { message?: string } } })?.response?.data?.message || "Could not post unlinked expiry return.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Unlinked / Multi-Bill Customer Expiry Return" size="xl" presentation="sheet" busy={busy}>
      <div className="space-y-3 text-xs">
        <p className="text-text-secondary">
          Quarantines returned expired batches when original single-invoice linkage is unavailable or spans multiple bills, and issues a Commercial Credit Note without GST output tax adjustment (Circular 92/11/2019).
        </p>
        {error && <Alert variant="error" title="Expiry return needs attention">{error}</Alert>}
        {result ? (
          <Alert variant="success" title="Unlinked expiry return quarantined">
            <div className="space-y-2">
              <p>
                Commercial credit approved: <strong>{money(result.approvedCreditPaise / 100)}</strong>
                {result.financialNoteNumber ? ` · Financial Credit Note ${result.financialNoteNumber} added to customer ledger.` : "."}
              </p>
              <Button size="xs" onClick={onClose}>Close</Button>
            </div>
          </Alert>
        ) : (
          <form onSubmit={e => { void submit(e); }} className="space-y-3">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <Select
                size="sm"
                label="Customer (optional for ledger credit)"
                value={customerId}
                onChange={e => setCustomerId(e.target.value)}
                options={[
                  { value: "", label: "Walk-in / no ledger credit note" },
                  ...customers.map(c => ({ value: c.id, label: c.name })),
                ]}
              />
              {!customerId && (
                <Input size="sm" label="Customer name (optional)" value={customerName} maxLength={120} onChange={e => setCustomerName(e.target.value)} />
              )}
              <Input
                size="sm"
                label="Reference bill numbers (comma-separated)"
                placeholder="e.g. INV-001, INV-009"
                value={refBills}
                onChange={e => setRefBills(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <strong className="font-semibold text-text">Expired items to quarantine</strong>
                <Button size="xs" variant="outline" onClick={() => setLines(prev => [...prev, blankLine()])}>
                  Add line
                </Button>
              </div>
              {lines.map((line, idx) => (
                <div key={idx} className="grid grid-cols-1 gap-2 rounded-lg border border-border/70 p-2.5 sm:grid-cols-6 sm:items-end">
                  <div className="sm:col-span-2">
                    <Select
                      size="sm"
                      label="Medicine *"
                      value={line.medicineId}
                      onChange={e => setLines(prev => prev.map((r, i) => (i === idx ? { ...r, medicineId: e.target.value } : r)))}
                      options={[
                        { value: "", label: "Choose product" },
                        ...medicines.map(m => ({ value: m.id, label: m.name })),
                      ]}
                    />
                  </div>
                  <Input
                    size="sm"
                    label="Batch No *"
                    value={line.batchNumber}
                    onChange={e => setLines(prev => prev.map((r, i) => (i === idx ? { ...r, batchNumber: e.target.value } : r)))}
                  />
                  <div className="grid grid-cols-2 gap-1.5">
                    <Select
                      size="sm"
                      label="Expiry"
                      value={line.expiryPrecision}
                      onChange={e => setLines(prev => prev.map((r, i) => (i === idx ? { ...r, expiryPrecision: e.target.value as "day" | "month" } : r)))}
                      options={[
                        { value: "month", label: "YYYY-MM" },
                        { value: "day", label: "YYYY-MM-DD" },
                      ]}
                    />
                    <Input
                      size="sm"
                      label="Value *"
                      placeholder={line.expiryPrecision === "month" ? "2026-01" : "2026-01-31"}
                      value={line.expiryValue}
                      onChange={e => setLines(prev => prev.map((r, i) => (i === idx ? { ...r, expiryValue: e.target.value } : r)))}
                    />
                  </div>
                  <Input
                    size="sm"
                    label="Qty (base) *"
                    type="number"
                    min="1"
                    step="1"
                    value={line.quantity}
                    onChange={e => setLines(prev => prev.map((r, i) => (i === idx ? { ...r, quantity: e.target.value } : r)))}
                  />
                  <Input
                    size="sm"
                    label="Credit (INR)"
                    type="number"
                    min="0"
                    step="0.01"
                    value={line.creditInr}
                    onChange={e => setLines(prev => prev.map((r, i) => (i === idx ? { ...r, creditInr: e.target.value } : r)))}
                  />
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Input size="sm" label="Expiry return reason *" value={reason} maxLength={500} onChange={e => setReason(e.target.value)} />
              <Input size="sm" label="Approval reference *" value={reviewRef} maxLength={200} onChange={e => setReviewRef(e.target.value)} />
            </div>

            <Checkbox
              label="I placed these expired goods in physical quarantine (excluded from restocking)"
              checked={confirmedQuarantine}
              onChange={e => setConfirmedQuarantine(e.target.checked)}
            />

            <div className="flex justify-end gap-2">
              <Button size="sm" variant="outline" onClick={onClose}>Cancel</Button>
              <Button size="sm" type="submit" loading={busy} disabled={!canApprove}>
                Quarantine &amp; Issue Credit
              </Button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}
