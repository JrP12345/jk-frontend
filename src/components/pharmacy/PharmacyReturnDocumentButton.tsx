"use client";
import { useRef, useState } from "react";
import { FileText } from "lucide-react";
import { Alert, Badge, Button, Checkbox, Input, PrintButton, Select } from "@/components/ui";
import Modal from "@/components/queue/QueueDialog";
import { PharmacyDetailLoadingState } from "./PharmacyDetailLoader";
import { useLatestRead } from "@/hooks/useLatestRead";
import { readReturnDocument, type ReturnDocument } from "@/lib/pharmacyReturns";
import {
  cancelCreditNoteIrn,
  fetchCreditNoteEinvoiceJson,
  generateCreditNoteIrn,
  getCreditNoteCompliance,
  reconcileCreditNoteIrn,
  recordManualCreditNoteIrn,
  type WholesaleEinvoiceState,
} from "@/lib/pharmacyWholesaleCompliance";
import { triggerBlobDownload } from "@/lib/pharmacyWholesaleInvoice";
import { printElement, PrintPreparationError } from "@/lib/printBrand";
import { money } from "./pharmacyWorkspace";
import styles from "./PharmacyPrint.module.css";

function isWholesaleB2bCreditNoteDoc(creditNote: ReturnDocument["creditNote"]) {
  if (creditNote.noteKind === "commercial_credit_note") return false;
  const snap = creditNote.issuerSnapshot as {
    version?: number;
    supplyMode?: string;
    issuer?: { wholesaleDrugLicenceNumbers?: string[] };
    recipient?: { gstRegistration?: string; gstin?: string };
  };
  if (snap.recipient?.gstRegistration === "unregistered") return false;
  return Boolean(
    snap.supplyMode === "wholesale_b2b" ||
      snap.version === 4 ||
      snap.issuer?.wholesaleDrugLicenceNumbers?.length ||
      snap.recipient?.gstin,
  );
}

export function PharmacyReturnDocumentButton({ returnId, locationId, creditNoteNumber, canApprove = false }: { returnId: string; locationId: string; creditNoteNumber?: string; canApprove?: boolean }) {
  const [modalOpen, setModalOpen] = useState(false);
  const [doc, setDoc] = useState<ReturnDocument | null>(null),
    [cnCompliance, setCnCompliance] = useState<WholesaleEinvoiceState | null>(null),
    [error, setError] = useState(""),
    [irnError, setIrnError] = useState(""),
    [irnBusy, setIrnBusy] = useState(false),
    [manualOpen, setManualOpen] = useState(false),
    [cancelOpen, setCancelOpen] = useState(false),
    [irn, setIrn] = useState(""),
    [ackNo, setAckNo] = useState(""),
    [ackDt, setAckDt] = useState(""),
    [signedQrCode, setSignedQrCode] = useState(""),
    [signedInvoice, setSignedInvoice] = useState(""),
    [reconcileProvider, setReconcileProvider] = useState(false),
    [cancelReasonCode, setCancelReasonCode] = useState<"1" | "2" | "3" | "4">("1"),
    [cancelRemarks, setCancelRemarks] = useState(""),
    [loading, setLoading] = useState(false),
    preview = useRef<HTMLDivElement>(null);
  const beginRead = useLatestRead();
  async function open() {
    setModalOpen(true);
    const request = beginRead(); setLoading(true); setError(""); setIrnError(""); setManualOpen(false); setCancelOpen(false); setDoc(null); setCnCompliance(null);
    try {
      const value = await readReturnDocument(returnId, locationId, request.signal);
      if (request.isCurrent()) {
        setDoc(value);
        if (isWholesaleB2bCreditNoteDoc(value.creditNote)) {
          void getCreditNoteCompliance(value.creditNote.id, locationId).then(c => { if (request.isCurrent()) setCnCompliance(c); }).catch(() => {});
        }
      }
    }
    catch (failure) { if (request.isCurrent()) setError(failure instanceof Error ? failure.message : "Saved credit note could not be loaded"); }
    finally { if (request.isCurrent()) setLoading(false); }
  }
  function close() {
    beginRead();
    setLoading(false);
    setModalOpen(false);
  }
  async function handleGenerateIrn() {
    if (!doc || irnBusy) return;
    setIrnBusy(true); setIrnError("");
    try {
      const saved = await generateCreditNoteIrn(doc.creditNote.id, locationId, `crn_irn_${crypto.randomUUID()}`);
      setCnCompliance(saved);
    } catch (failure) {
      setIrnError(failure instanceof Error ? failure.message : "Credit note IRN generation failed");
    } finally { setIrnBusy(false); }
  }
  async function handleReconcileIrn() {
    if (!doc || irnBusy) return;
    setIrnBusy(true); setIrnError("");
    try {
      const saved = await reconcileCreditNoteIrn(doc.creditNote.id, locationId);
      setCnCompliance(saved);
    } catch (failure) {
      setIrnError(failure instanceof Error ? failure.message : "Credit note IRN reconciliation failed");
    } finally { setIrnBusy(false); }
  }
  async function handleManualIrn() {
    if (!doc || irnBusy) return;
    setIrnBusy(true); setIrnError("");
    try {
      const saved = await recordManualCreditNoteIrn(
        doc.creditNote.id,
        {
          locationId,
          irn: irn.trim(),
          ackNo: ackNo.trim(),
          ackDt: ackDt.trim(),
          signedQrCode: signedQrCode.trim(),
          ...(signedInvoice.trim() ? { signedInvoice: signedInvoice.trim() } : {}),
          ...(reconcileProvider ? { reconcileWithProvider: true } : {}),
        },
        `crn_mirn_${crypto.randomUUID()}`,
      );
      setCnCompliance(saved);
      setManualOpen(false);
    } catch (failure) {
      setIrnError(failure instanceof Error ? failure.message : "Manual portal CRN IRN could not be saved");
    } finally { setIrnBusy(false); }
  }
  async function handleCancelIrn() {
    if (!doc || irnBusy) return;
    setIrnBusy(true); setIrnError("");
    try {
      const saved = await cancelCreditNoteIrn(doc.creditNote.id, {
        locationId,
        cancelReasonCode,
        cancelRemarks: cancelRemarks.trim(),
        manualPortalConfirmed: cnCompliance?.providerMode !== "gsp_api",
      });
      setCnCompliance(saved);
      setCancelOpen(false);
      setCancelRemarks("");
    } catch (failure) {
      setIrnError(failure instanceof Error ? failure.message : "Credit note IRN cancellation failed");
    } finally { setIrnBusy(false); }
  }
  async function print() { if (!doc || !preview.current) throw new PrintPreparationError("not-ready"); await printElement(preview.current, { title: doc.creditNote.creditNoteNumber, paper: "A4" }); }
  const showIrnActions = Boolean(doc && isWholesaleB2bCreditNoteDoc(doc.creditNote));
  return <><Button size="xs" variant="outline" aria-label={`View credit note${creditNoteNumber ? ` ${creditNoteNumber}` : ""}`} onClick={() => { void open(); }} icon={<FileText size={14} aria-hidden="true" />}>Credit note</Button>
    {modalOpen && <Modal open presentation="sheet" title="Sales return credit note" description={doc?.creditNote.creditNoteNumber || creditNoteNumber} onClose={close} size="xl" className={styles.previewDialog} bodyClassName={styles.previewBody} contentClassName={styles.previewContent} footer={doc ? <div className="flex w-full flex-wrap items-center justify-between gap-2">{showIrnActions && <div className="flex flex-wrap items-center gap-1.5"><Button size="sm" variant="outline" onClick={() => { void fetchCreditNoteEinvoiceJson(doc.creditNote.id, locationId).then(res => { triggerBlobDownload(new Blob([JSON.stringify(res.payload, null, 2)], { type: "application/json" }), res.filename); }).catch(err => setIrnError(err instanceof Error ? err.message : "Credit note NIC JSON unavailable")); }}>NIC CRN JSON</Button>{canApprove && (!cnCompliance?.irn || cnCompliance?.status === "reconciliation_required" || cnCompliance?.status === "failed") && cnCompliance?.status !== "cancelled" && <><Button size="sm" variant="outline" loading={irnBusy} onClick={() => { void handleGenerateIrn(); }}>{cnCompliance?.status === "reconciliation_required" ? "Reconcile & Complete CRN" : "Generate CRN IRN"}</Button><Button size="sm" variant="outline" disabled={irnBusy} onClick={() => { void handleReconcileIrn(); }}>Reconcile CRN</Button><Button size="sm" variant="outline" disabled={irnBusy} onClick={() => setManualOpen(v => !v)}>{manualOpen ? "Hide Portal IRN" : "Record Portal IRN"}</Button></>}{canApprove && cnCompliance?.status === "irn_generated" && <Button size="sm" variant="outline" disabled={irnBusy} onClick={() => setCancelOpen(v => !v)}>Cancel CRN IRN (24h)</Button>}</div>}<PrintButton size="sm" documentName="return credit note" onPrint={print}>Print</PrintButton></div> : undefined}>{loading || error ? <PharmacyDetailLoadingState label="Loading credit note..." error={error} errorTitle="Credit note unavailable" onRetry={() => { void open(); }} /> : doc && (() => {
      const issuer = doc.creditNote.issuerSnapshot.issuer as { legalName: string; address: string; gstin?: string; drugLicenceNumbers?: string[]; wholesaleDrugLicenceNumbers?: string[] };
      const recipient = doc.creditNote.issuerSnapshot.recipient as { name: string; gstin?: string; licenceNumber?: string };
      const licences = issuer.drugLicenceNumbers || issuer.wholesaleDrugLicenceNumbers || [];
      const igstPaise = doc.creditNote.igstPaise ?? 0;
      const utgstPaise = doc.creditNote.utgstPaise ?? 0;
      const isCommercialNote = doc.creditNote.noteKind === "commercial_credit_note";
      const dispositionNote =
        doc.disposition === "restocked"
          ? "Verified unopened unexpired goods were restocked."
          : doc.disposition === "mixed"
            ? "Verified unopened items were restocked; remaining items are quarantined."
            : "Returned goods are quarantined.";
      return <div className="space-y-3">{irnError && <Alert variant="error" title="Credit note IRN notice">{irnError}</Alert>}{cnCompliance?.status === "reconciliation_required" && <Alert variant="warning" title="CRN IRP outcome uncertain">Click Reconcile CRN to check whether IRP already issued an IRN before retrying.</Alert>}{cancelOpen && showIrnActions && cnCompliance?.status === "irn_generated" && <div className="grid grid-cols-1 gap-2 rounded-xl border border-warning/40 bg-warning/5 p-3 sm:grid-cols-3"><Select size="sm" label="NIC Cancel Reason *" value={cancelReasonCode} onChange={e => setCancelReasonCode(e.target.value as "1" | "2" | "3" | "4")} options={[{ value: "1", label: "1 - Duplicate" }, { value: "2", label: "2 - Data entry mistake" }, { value: "3", label: "3 - Order cancelled" }, { value: "4", label: "4 - Others" }]} /><Input size="sm" label="Cancellation Remarks *" value={cancelRemarks} onChange={e => setCancelRemarks(e.target.value)} /><div className="flex items-end gap-2"><Button size="xs" variant="danger" loading={irnBusy} disabled={cancelRemarks.trim().length < 3} onClick={() => { void handleCancelIrn(); }}>Confirm Cancel</Button><Button size="xs" variant="ghost" onClick={() => setCancelOpen(false)}>Close</Button></div></div>}{manualOpen && showIrnActions && !cnCompliance?.irn && <form onSubmit={e => { e.preventDefault(); void handleManualIrn(); }} className="grid grid-cols-1 gap-2.5 rounded-xl border border-border/70 bg-surface-alt/30 p-3 sm:grid-cols-2"><Input size="sm" label="64-hex IRN *" maxLength={64} value={irn} onChange={e => setIrn(e.target.value)} /><Input size="sm" label="NIC Ack No *" maxLength={40} value={ackNo} onChange={e => setAckNo(e.target.value)} /><Input size="sm" label="Ack Date/Time *" placeholder="2026-11-29 10:30:00" value={ackDt} onChange={e => setAckDt(e.target.value)} /><Input size="sm" label="Signed QR Payload *" value={signedQrCode} onChange={e => setSignedQrCode(e.target.value)} /><Input size="sm" label="Signed Invoice JWS (optional)" value={signedInvoice} onChange={e => setSignedInvoice(e.target.value)} /><div className="flex items-center"><Checkbox label="Reconcile via configured IRP gateway" checked={reconcileProvider} onChange={e => setReconcileProvider(e.target.checked)} /></div><div className="flex justify-end gap-2 sm:col-span-2"><Button type="button" size="xs" variant="outline" disabled={irnBusy} onClick={() => setManualOpen(false)}>Cancel</Button><Button type="submit" size="xs" loading={irnBusy} disabled={!reconcileProvider && (!irn.trim() || !ackNo.trim() || !ackDt.trim() || !signedQrCode.trim())}>Save Verified CRN IRN</Button></div></form>}<div className={styles.previewScroll} role="region" aria-label="Credit note preview" tabIndex={0}><div ref={preview} className={styles.paper}>
      <article className="space-y-3 text-xs" aria-label="Saved sales return credit note"><header className="space-y-1 border-b border-border/70 pb-3"><h2 className="text-base font-semibold">{isCommercialNote ? "Commercial credit note" : "GST sales return credit note"}</h2><strong className="block text-sm">{issuer.legalName}</strong><p>{issuer.address}</p><p>Drug licences: {licences.join(", ")}</p>{issuer.gstin && <p>GSTIN: {issuer.gstin}</p>}</header>
        <div className="grid grid-cols-1 gap-2 rounded-lg border border-border/60 bg-surface-alt/20 p-2.5 sm:grid-cols-2">
          <div className="space-y-0.5"><p><strong>{doc.creditNote.creditNoteNumber}</strong> ({isCommercialNote ? "Commercial - no GST adjustment" : "GST credit note"})</p><p>Issued: {new Date(doc.creditNote.issuedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} (IST)</p><p>Source invoice: <strong>{doc.invoiceNumber}</strong> ({new Date(doc.creditNote.sourceIssuedAt).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })})</p></div>
          <div className="space-y-0.5"><p>Customer: <strong>{recipient.name}</strong></p>{recipient.gstin && <p>Buyer GSTIN: {recipient.gstin}</p>}{recipient.licenceNumber && <p>DL: {recipient.licenceNumber}</p>}{cnCompliance?.irn && <p className="break-all">CRN IRN: {cnCompliance.irn} · Ack {cnCompliance.ackNo || "-"} {cnCompliance.verificationStatus === "verified" ? <Badge variant="success">Verified</Badge> : null}{cnCompliance.status === "cancelled" ? <Badge variant="danger">Cancelled</Badge> : null}</p>}{(cnCompliance?.returnEwbNo || cnCompliance?.returnEwbApplicable) && <p>Return Movement EWB: {cnCompliance.returnEwbNo ? <strong>{cnCompliance.returnEwbNo}</strong> : "Pending / Buyer EWB advised under Rule 138"}</p>}</div>
        </div>
        <p className="text-text-secondary">Reason: {doc.reason} · Review reference: {doc.reviewReference}</p>
        <table><thead><tr><th>Original product / lot</th><th>Returned quantity</th><th>Condition</th><th>Disposition</th><th>Credit (INR)</th></tr></thead><tbody>{doc.lines.map((line, index) => <tr key={index}><td>{line.description}{line.batchNumber && <> · {line.batchNumber}</>}</td><td className="tabular-nums">{(line.freeQuantity ?? 0) > 0 ? `${line.quantity} (${line.billedQuantity ?? 0}+${line.freeQuantity})` : line.quantity}</td><td>{line.condition}</td><td>{line.disposition === "restock" ? "Restocked" : "Quarantined"}</td><td className="tabular-nums">{money(line.payablePaise / 100)}</td></tr>)}</tbody></table>
        <dl className="ml-auto max-w-xs space-y-1 border-t border-border/70 pt-2.5 tabular-nums"><div className="flex justify-between gap-4"><dt>Captured value{" "}</dt><dd>{money(doc.creditNote.baseAmountPaise / 100)}</dd></div>{igstPaise > 0 ? <div className="flex justify-between gap-4"><dt>IGST{" "}</dt><dd>{money(igstPaise / 100)}</dd></div> : <><div className="flex justify-between gap-4"><dt>CGST{" "}</dt><dd>{money(doc.creditNote.cgstPaise / 100)}</dd></div><div className="flex justify-between gap-4"><dt>{utgstPaise > 0 ? "UTGST" : "SGST"}{" "}</dt><dd>{money((utgstPaise > 0 ? utgstPaise : doc.creditNote.sgstPaise) / 100)}</dd></div></>}{doc.creditNote.roundOffPaise !== 0 && <div className="flex justify-between gap-4"><dt>Allocation / rounding{" "}</dt><dd>{money(doc.creditNote.roundOffPaise / 100)}</dd></div>}<div className="flex justify-between gap-4 border-t border-border/70 pt-1 text-sm font-semibold"><dt>{isCommercialNote ? "Commercial credit" : "Credit total"}{" "}</dt><dd>{money(doc.creditNote.payablePaise / 100)}</dd></div></dl>
        <p className="text-[11px] text-text-secondary">{dispositionNote} This credit note does not record a refund payment. {isCommercialNote ? "Commercial credit only without GST adjustment." : "Tax adjustment requires professional review."}</p>
      </article>
    </div></div></div>;
    })()}</Modal>}
  </>;
}
