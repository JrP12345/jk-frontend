"use client";

import { useState } from "react";
import { Alert, Badge, Button, Checkbox, DatePicker, Input, Select } from "@/components/ui";
import { pharmacyFinanceMessage } from "@/hooks/usePharmacyFinanceCommand";
import { issueFinancialNote, type FinancialNoteSummary } from "@/lib/pharmacyFinance";
import { parseReceiptPaise } from "@/lib/pharmacyStockReceipts";
import { money } from "./pharmacyWorkspace";

interface SourceOption {
  id: string;
  label: string;
  revision?: number;
}

export function PharmacyFinancialNotePanel({
  locationId,
  partyId,
  partyRole,
  partyName,
  partyRevision,
  sourceOptions,
  existingNotes,
  disabled,
  onIssued,
}: {
  locationId: string;
  partyId: string;
  partyRole: "customer" | "supplier";
  partyName: string;
  partyRevision?: number;
  sourceOptions: SourceOption[];
  existingNotes: FinancialNoteSummary[];
  disabled: boolean;
  onIssued: () => void;
}) {
  const [noteKind, setNoteKind] = useState<"credit_note" | "debit_note">("credit_note");
  const [taxTreatment, setTaxTreatment] = useState<"commercial_no_gst" | "gst_adjusted">("commercial_no_gst");
  const [reasonCategory, setReasonCategory] = useState<"rate_difference" | "post_sale_discount" | "shortage_damage_claim" | "scheme_rebate" | "other">("rate_difference");
  const [sourceDate, setSourceDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [baseInr, setBaseInr] = useState("");
  const [gstRate, setGstRate] = useState("12");
  const [taxMode, setTaxMode] = useState<"cgst_sgst" | "cgst_utgst" | "igst">("cgst_sgst");
  const [sourceId, setSourceId] = useState("");
  const [applyToSource, setApplyToSource] = useState(true);
  const [referenceNumber, setReferenceNumber] = useState("");
  const [reason, setReason] = useState("");
  const [reviewReference, setReviewReference] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (disabled || busy) return;
    const basePaise = parseReceiptPaise(baseInr);
    if (!basePaise || basePaise <= 0) {
      setError("Enter a positive base amount in INR.");
      return;
    }
    if (!sourceDate) {
      setError("Choose note date.");
      return;
    }
    if (partyRole === "customer" && taxTreatment === "gst_adjusted" && !sourceId) {
      setError("GST Section 34 credit/debit notes require a linked customer invoice.");
      return;
    }
    if (reason.trim().length < 3 || reviewReference.trim().length < 3) {
      setError("Enter both reason and review reference (min 3 characters).");
      return;
    }
    setBusy(true);
    setError("");
    setSuccess("");
    const selectedSource = sourceOptions.find(s => s.id === sourceId);
    try {
      const saved = await issueFinancialNote(
        {
          locationId,
          partyId,
          partyRole,
          noteKind,
          taxTreatment,
          reasonCategory,
          sourceDate,
          baseAmountPaise: basePaise,
          gstRate: taxTreatment === "gst_adjusted" ? Number(gstRate) : 0,
          ...(taxTreatment === "gst_adjusted" ? { taxMode } : { taxMode: "exempt" as const }),
          ...(partyRole === "customer" && sourceId ? { sourceInvoiceId: sourceId } : {}),
          ...(partyRole === "supplier" && sourceId ? { sourcePurchaseId: sourceId } : {}),
          applyToSource,
          ...(referenceNumber.trim() ? { referenceNumber: referenceNumber.trim() } : {}),
          reason: reason.trim(),
          reviewReference: reviewReference.trim(),
          ...(partyRevision !== undefined ? { expectedPartyRevision: partyRevision } : {}),
          ...(selectedSource?.revision !== undefined ? { expectedSourceRevision: selectedSource.revision } : {}),
        },
        `fin_${crypto.randomUUID()}`,
      );
      setSuccess(`Issued ${saved.noteNumber} for ${money(saved.totalPaise / 100)}.`);
      setBaseInr("");
      setReason("");
      setReferenceNumber("");
      onIssued();
    } catch (failure) {
      setError(pharmacyFinanceMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 text-xs">
      <form onSubmit={e => { void submit(e); }} className="space-y-3 rounded-xl border border-border/70 bg-surface-alt/25 p-3">
        <div>
          <strong className="text-xs font-semibold text-text">
            Issue Financial {noteKind === "credit_note" ? "Credit" : "Debit"} Note · {partyName} (No stock movement)
          </strong>
          <p className="mt-0.5 text-[11px] text-text-secondary">
            For rate differences, Circular 92/11/2019 post-sale trade discounts, shortages or supplier scheme rebates without moving physical inventory.
          </p>
        </div>
        {error && <Alert variant="error" title="Check financial note">{error}</Alert>}
        {success && <Alert variant="success" title="Financial note recorded">{success}</Alert>}

        <fieldset disabled={disabled || busy} className="space-y-2.5">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <Select
              size="sm"
              label="Note type"
              value={noteKind}
              onChange={e => setNoteKind(e.target.value as typeof noteKind)}
              options={[
                { value: "credit_note", label: partyRole === "customer" ? "Credit Note (reduce receivable)" : "Supplier Credit Note (reduces payable)" },
                { value: "debit_note", label: partyRole === "customer" ? "Debit Note (add customer receivable)" : "Supplier Debit Claim (pending credit)" },
              ]}
            />
            <Select
              size="sm"
              label="GST / Circular treatment"
              value={taxTreatment}
              onChange={e => setTaxTreatment(e.target.value as typeof taxTreatment)}
              options={[
                { value: "commercial_no_gst", label: "Commercial note (No GST · Circular 92/11/2019)" },
                { value: "gst_adjusted", label: "GST Sec 34 Credit / Debit Note" },
              ]}
            />
            <Select
              size="sm"
              label="Reason category"
              value={reasonCategory}
              onChange={e => setReasonCategory(e.target.value as typeof reasonCategory)}
              options={[
                { value: "rate_difference", label: "Rate difference" },
                { value: "post_sale_discount", label: "Post-sale / turnover discount" },
                { value: "shortage_damage_claim", label: "Shortage / transit claim" },
                { value: "scheme_rebate", label: "Scheme / target rebate" },
                { value: "other", label: "Other adjustment" },
              ]}
            />
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
            <DatePicker size="sm" label="Note date *" value={sourceDate} onChange={setSourceDate} />
            <Input
              size="sm"
              label="Base amount (INR) *"
              type="number"
              min="0.01"
              step="0.01"
              value={baseInr}
              onChange={e => setBaseInr(e.target.value)}
            />
            {taxTreatment === "gst_adjusted" && (
              <>
                <Select
                  size="sm"
                  label="GST slab"
                  value={gstRate}
                  onChange={e => setGstRate(e.target.value)}
                  options={[
                    { value: "5", label: "5% GST" },
                    { value: "12", label: "12% GST" },
                    { value: "18", label: "18% GST" },
                    { value: "28", label: "28% GST" },
                  ]}
                />
                <Select
                  size="sm"
                  label="Tax mode"
                  value={taxMode}
                  onChange={e => setTaxMode(e.target.value as typeof taxMode)}
                  options={[
                    { value: "cgst_sgst", label: "CGST + SGST" },
                    { value: "cgst_utgst", label: "CGST + UTGST" },
                    { value: "igst", label: "IGST (Inter-state)" },
                  ]}
                />
              </>
            )}
            <Select
              size="sm"
              label={partyRole === "customer" ? "Linked customer bill (optional unless GST)" : "Linked supplier bill (optional)"}
              value={sourceId}
              onChange={e => setSourceId(e.target.value)}
              options={[
                { value: "", label: partyRole === "customer" ? "Unlinked / account-wide" : "Account-wide claim" },
                ...sourceOptions.map(s => ({ value: s.id, label: s.label })),
              ]}
            />
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <Input size="sm" label="Reason / narrative *" value={reason} maxLength={400} onChange={e => setReason(e.target.value)} />
            <Input size="sm" label="Review / approval ref *" value={reviewReference} maxLength={200} onChange={e => setReviewReference(e.target.value)} />
            <Input size="sm" label="External vendor/party ref (optional)" value={referenceNumber} maxLength={120} onChange={e => setReferenceNumber(e.target.value)} />
          </div>

          {sourceId && noteKind === "credit_note" && (
            <Checkbox
              label={partyRole === "customer" ? "Adjust linked invoice balance due immediately" : "Apply immediately to linked supplier payable"}
              checked={applyToSource}
              onChange={e => setApplyToSource(e.target.checked)}
            />
          )}

          <div className="flex justify-end">
            <Button size="xs" type="submit" loading={busy} disabled={disabled}>
              Issue Financial {noteKind === "credit_note" ? "Credit Note" : "Debit Note"}
            </Button>
          </div>
        </fieldset>
      </form>

      {existingNotes.length > 0 && (
        <div className="space-y-1.5">
          <strong className="text-xs font-semibold text-text">Issued Financial Debit / Credit Notes</strong>
          {existingNotes.map(n => (
            <div key={n.financialNoteId || n.id || n.noteNumber} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 p-2.5">
              <div>
                <strong>{n.noteNumber}</strong>{" "}
                <Badge variant={n.noteKind === "debit_note" ? "warning" : "info"}>
                  {n.noteKind === "debit_note" ? "Debit Note" : "Credit Note"}
                </Badge>{" "}
                <Badge variant="neutral">
                  {n.taxTreatment === "gst_adjusted" ? `GST ${n.gstRate}%` : "Commercial (No GST)"}
                </Badge>
                {n.sourceInvoiceNumber ? ` · Bill ${n.sourceInvoiceNumber}` : n.sourceSupplierInvoiceNumber ? ` · Purchase ${n.sourceSupplierInvoiceNumber}` : ""}
                <p className="mt-0.5 text-[11px] text-text-secondary">
                  {n.reasonCategory.replaceAll("_", " ")} · {n.reason} · {n.sourceDate}
                </p>
              </div>
              <div className="text-right tabular-nums">
                <strong>{money(n.totalPaise / 100)}</strong>
                {(n.availableToAllocatePaise ?? 0) > 0 && (
                  <p className="text-[11px] text-primary">Unallocated {money((n.availableToAllocatePaise ?? 0) / 100)}</p>
                )}
                {(n.remainingClaimPaise ?? 0) > 0 && (
                  <p className="text-[11px] text-warning-text">Open claim {money((n.remainingClaimPaise ?? 0) / 100)}</p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
