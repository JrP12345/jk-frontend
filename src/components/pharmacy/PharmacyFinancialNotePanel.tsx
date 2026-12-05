"use client";

import { useState } from "react";
import { Alert, Badge, Button, Checkbox, DatePicker, Input, Select } from "@/components/ui";
import { pharmacyFinanceMessage } from "@/hooks/usePharmacyFinanceCommand";
import { issueFinancialNote, type FinancialNoteSummary } from "@/lib/pharmacyFinance";
import {
  cancelFinancialNoteIrn,
  fetchFinancialNoteEinvoiceJson,
  generateFinancialNoteIrn,
  reconcileFinancialNoteIrn,
  recordManualFinancialNoteIrn,
} from "@/lib/pharmacyWholesaleCompliance";
import { triggerBlobDownload } from "@/lib/pharmacyWholesaleInvoice";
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
  const [irnTargetId, setIrnTargetId] = useState<string | null>(null);
  const [cancelTargetId, setCancelTargetId] = useState<string | null>(null);
  const [manualIrn, setManualIrn] = useState("");
  const [manualAckNo, setManualAckNo] = useState("");
  const [manualAckDt, setManualAckDt] = useState("");
  const [manualQr, setManualQr] = useState("");
  const [reconcileProvider, setReconcileProvider] = useState(false);
  const [cancelReasonCode, setCancelReasonCode] = useState<"1" | "2" | "3" | "4">("1");
  const [cancelRemarks, setCancelRemarks] = useState("");
  const [noteBusy, setNoteBusy] = useState(false);

  async function runNoteCompliance(successMsg: string, action: () => Promise<void>) {
    if (noteBusy) return;
    setNoteBusy(true);
    setError("");
    setSuccess("");
    try {
      await action();
      setSuccess(successMsg);
      onIssued();
    } catch (failure) {
      setError(pharmacyFinanceMessage(failure));
    } finally {
      setNoteBusy(false);
    }
  }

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
                  hint={partyRole === "customer" && sourceId ? "Linked customer notes lock GST mode and place of supply to the source invoice." : undefined}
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
          {existingNotes.map(n => {
            const noteId = n.financialNoteId || n.id || "";
            const eInv = n.eInvoice;
            const showIrn = Boolean(noteId && partyRole === "customer" && n.taxTreatment === "gst_adjusted" && eInv?.applicable);
            return (
              <div key={noteId || n.noteNumber} className="space-y-2 rounded-lg border border-border/70 p-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <strong>{n.noteNumber}</strong>{" "}
                    <Badge variant={n.noteKind === "debit_note" ? "warning" : "info"}>
                      {n.noteKind === "debit_note" ? "Debit Note" : "Credit Note"}
                    </Badge>{" "}
                    <Badge variant="neutral">
                      {n.taxTreatment === "gst_adjusted" ? `GST ${n.gstRate}%` : "Commercial (No GST)"}
                    </Badge>
                    {showIrn && eInv && (
                      <>
                        {" "}
                        <Badge
                          variant={
                            eInv.status === "irn_generated" && eInv.verificationStatus === "verified"
                              ? "success"
                              : eInv.status === "failed" || eInv.status === "cancelled"
                                ? "danger"
                                : "warning"
                          }
                        >
                          IRN: {eInv.status.replaceAll("_", " ")}
                        </Badge>
                      </>
                    )}
                    {n.sourceInvoiceNumber ? ` · Bill ${n.sourceInvoiceNumber}` : n.sourceSupplierInvoiceNumber ? ` · Purchase ${n.sourceSupplierInvoiceNumber}` : ""}
                    <p className="mt-0.5 text-[11px] text-text-secondary">
                      {n.reasonCategory.replaceAll("_", " ")} · {n.reason} · {n.sourceDate}
                    </p>
                    {showIrn && eInv?.irn && (
                      <p className="mt-0.5 break-all text-[11px] text-text-secondary">
                        IRN: {eInv.irn} · Ack {eInv.ackNo || "-"}
                      </p>
                    )}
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
                {showIrn && eInv && (
                  <div className="flex flex-wrap items-center gap-1.5 border-t border-border/50 pt-1.5">
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={noteBusy}
                      onClick={() => {
                        void runNoteCompliance("Downloaded NIC note JSON.", async () => {
                          const res = await fetchFinancialNoteEinvoiceJson(noteId, locationId);
                          triggerBlobDownload(new Blob([JSON.stringify(res.payload, null, 2)], { type: "application/json;charset=utf-8" }), res.filename);
                        });
                      }}
                    >
                      NIC JSON
                    </Button>
                    {eInv.status !== "irn_generated" && eInv.status !== "cancelled" && (
                      <>
                        {(eInv.providerMode === "gsp_api" || eInv.status === "reconciliation_required") && (
                          <>
                            <Button
                              size="xs"
                              variant="outline"
                              loading={noteBusy}
                              onClick={() => {
                                void runNoteCompliance(`Generated IRN for ${n.noteNumber}.`, async () => {
                                  await generateFinancialNoteIrn(noteId, locationId);
                                });
                              }}
                            >
                              {eInv.status === "reconciliation_required" ? "Reconcile & Complete" : "Generate IRN"}
                            </Button>
                            <Button
                              size="xs"
                              variant="outline"
                              disabled={noteBusy}
                              onClick={() => {
                                void runNoteCompliance(`Reconciled IRN for ${n.noteNumber}.`, async () => {
                                  await reconcileFinancialNoteIrn(noteId, locationId);
                                });
                              }}
                            >
                              Reconcile
                            </Button>
                          </>
                        )}
                        <Button
                          size="xs"
                          variant="outline"
                          disabled={noteBusy}
                          onClick={() => {
                            setCancelTargetId(null);
                            setIrnTargetId(irnTargetId === noteId ? null : noteId);
                          }}
                        >
                          {irnTargetId === noteId ? "Hide Portal IRN" : "Record Portal IRN"}
                        </Button>
                      </>
                    )}
                    {eInv.status === "irn_generated" && (
                      <Button
                        size="xs"
                        variant="outline"
                        disabled={noteBusy}
                        onClick={() => {
                          setIrnTargetId(null);
                          setCancelTargetId(cancelTargetId === noteId ? null : noteId);
                        }}
                      >
                        Cancel IRN (24h)
                      </Button>
                    )}
                  </div>
                )}
                {irnTargetId === noteId && (
                  <div className="grid grid-cols-1 gap-2 rounded-lg border border-border/60 bg-surface-alt/20 p-2 sm:grid-cols-2">
                    <Input size="sm" label="64-hex IRN *" maxLength={64} value={manualIrn} onChange={e => setManualIrn(e.target.value)} />
                    <Input size="sm" label="NIC Ack No *" maxLength={40} value={manualAckNo} onChange={e => setManualAckNo(e.target.value)} />
                    <Input size="sm" label="Ack Date/Time *" placeholder="2026-11-29 10:30:00" value={manualAckDt} onChange={e => setManualAckDt(e.target.value)} />
                    <Input size="sm" label="Signed QR Payload *" value={manualQr} onChange={e => setManualQr(e.target.value)} />
                    <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2">
                      <Checkbox label="Reconcile via IRP gateway" checked={reconcileProvider} onChange={e => setReconcileProvider(e.target.checked)} />
                      <Button
                        size="xs"
                        loading={noteBusy}
                        disabled={!reconcileProvider && (!manualIrn.trim() || !manualAckNo.trim() || !manualAckDt.trim() || !manualQr.trim())}
                        onClick={() => {
                          void runNoteCompliance(`Verified portal IRN saved for ${n.noteNumber}.`, async () => {
                            await recordManualFinancialNoteIrn(noteId, {
                              locationId,
                              irn: manualIrn.trim(),
                              ackNo: manualAckNo.trim(),
                              ackDt: manualAckDt.trim(),
                              signedQrCode: manualQr.trim(),
                              ...(reconcileProvider ? { reconcileWithProvider: true } : {}),
                            });
                            setIrnTargetId(null);
                          });
                        }}
                      >
                        Save Verified IRN
                      </Button>
                    </div>
                  </div>
                )}
                {cancelTargetId === noteId && (
                  <div className="grid grid-cols-1 gap-2 rounded-lg border border-warning/40 bg-warning/5 p-2 sm:grid-cols-3">
                    <Select
                      size="sm"
                      label="Cancel Reason *"
                      value={cancelReasonCode}
                      onChange={e => setCancelReasonCode(e.target.value as "1" | "2" | "3" | "4")}
                      options={[
                        { value: "1", label: "1 - Duplicate" },
                        { value: "2", label: "2 - Data entry mistake" },
                        { value: "3", label: "3 - Order cancelled" },
                        { value: "4", label: "4 - Others" },
                      ]}
                    />
                    <Input size="sm" label="Remarks *" value={cancelRemarks} onChange={e => setCancelRemarks(e.target.value)} />
                    <div className="flex items-end gap-2">
                      <Button
                        size="xs"
                        variant="danger"
                        loading={noteBusy}
                        disabled={cancelRemarks.trim().length < 3}
                        onClick={() => {
                          void runNoteCompliance(`Cancelled IRN for ${n.noteNumber}.`, async () => {
                            await cancelFinancialNoteIrn(noteId, {
                              locationId,
                              cancelReasonCode,
                              cancelRemarks: cancelRemarks.trim(),
                              manualPortalConfirmed: eInv?.providerMode !== "gsp_api",
                            });
                            setCancelTargetId(null);
                            setCancelRemarks("");
                          });
                        }}
                      >
                        Confirm Cancel
                      </Button>
                      <Button size="xs" variant="ghost" onClick={() => setCancelTargetId(null)}>Close</Button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
