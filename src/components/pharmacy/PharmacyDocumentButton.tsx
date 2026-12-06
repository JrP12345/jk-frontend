"use client";

import { Download, FileText, Share2 } from "lucide-react";
import { useRef, useState } from "react";
import { Button, Select } from "@/components/ui";
import Modal from "@/components/ui/Modal";
import PrintButton from "@/components/ui/PrintButton";
import { printElement, PrintPreparationError } from "@/lib/printBrand";
import { canPrintPharmacyInvoice, pharmacyDocumentTitle, type IssuedPharmacyInvoice } from "@/lib/pharmacyInvoice";
import { sendRetailInvoiceWhatsApp, sendWholesaleInvoiceWhatsApp } from "@/lib/pharmacyWhatsapp";
import { apiErrorMessage } from "@/lib/apiError";
import {
  canPrintWholesaleInvoice,
  fetchWholesaleInvoicePdfBlob,
  isWholesaleB2BInvoice,
  triggerBlobDownload,
  type IssuedWholesaleInvoice,
} from "@/lib/pharmacyWholesaleInvoice";
import { validateCollectionReceipt, type CollectionReceipt } from "@/lib/pharmacyCollections";
import { PharmacyInvoiceDocument } from "./PharmacyInvoiceDocument";
import { PharmacyWholesaleInvoiceDocument } from "./PharmacyWholesaleInvoiceDocument";
import { CollectionReceiptSummary } from "./PharmacyCollectionReceipt";
import { isOpeningBalanceInvoice } from "@/lib/pharmacyOpeningBalance";
import { PharmacyOpeningStatementDocument } from "./PharmacyOpeningStatementDocument";
import { PHARMACY_PAPER_OPTIONS, readPharmacyPaper, rememberPharmacyPaper, type PharmacyPaper } from "@/lib/pharmacyPrintPreferences";
import styles from "./PharmacyPrint.module.css";

function printableReceipt(invoice: unknown, receipt: CollectionReceipt) {
  try {
    const bill = invoice as (IssuedPharmacyInvoice | IssuedWholesaleInvoice) & { id?: string; locationId?: string };
    validateCollectionReceipt(receipt);
    const opening = isOpeningBalanceInvoice(invoice) ? invoice : null;
    const wholesale = !opening && isWholesaleB2BInvoice(invoice) ? invoice : null;
    return (
      (Boolean(opening) || (wholesale ? canPrintWholesaleInvoice(wholesale) : canPrintPharmacyInvoice(bill))) &&
      bill.kind === "pharmacy" &&
      bill.id === receipt.invoiceId &&
      bill.locationId === receipt.locationId &&
      bill.invoiceNumber === receipt.invoiceNumber &&
      receipt.paidPaise + receipt.balancePaise + receipt.creditedPaise ===
        (opening ? opening.openingBalanceSnapshot.amountPaise : bill.calculation?.totals.payablePaise)
    );
  } catch { return false; }
}
export function PharmacyDocumentButton({ invoice, receipt, directPrint = false }: { invoice: unknown; receipt?: CollectionReceipt; directPrint?: boolean }) {
  const [open, setOpen] = useState(false), [paper, setPaper] = useState<PharmacyPaper>("A4"), [paperNotice, setPaperNotice] = useState("");
  const [pdfBusy, setPdfBusy] = useState(false);
  const [waBusy, setWaBusy] = useState(false);
  const preview = useRef<HTMLDivElement>(null);
  const opening = isOpeningBalanceInvoice(invoice) ? invoice : null;
  const wholesale = !opening && isWholesaleB2BInvoice(invoice) ? invoice : null;
  const ready = receipt
    ? printableReceipt(invoice, receipt)
    : Boolean(opening) || (wholesale ? canPrintWholesaleInvoice(wholesale) : canPrintPharmacyInvoice(invoice));
  const bill = invoice as IssuedPharmacyInvoice;
  const title = receipt
    ? "Collection receipt"
    : opening
      ? "Opening balance statement"
      : wholesale
        ? "B2B Tax Invoice"
        : ready
          ? pharmacyDocumentTitle(bill.taxDocument.kind)
          : "Pharmacy bill";
  const issuer = ready ? opening ? opening.openingBalanceSnapshot.issuer : wholesale ? wholesale.taxDocument.issuer : bill.taxDocument.issuer : null;
  const locationId = (invoice as { locationId?: string } | null)?.locationId || "";
  const invoiceId = (invoice as { id?: string } | null)?.id || "";
  async function print(selectedPaper = paper) {
    if (!ready || !preview.current) throw new PrintPreparationError("not-ready");
    const printable = directPrint ? preview.current.cloneNode(true) as HTMLDivElement : preview.current;
    const effectivePaper = wholesale ? "A4" : selectedPaper;
    printable.classList.toggle(styles.thermal, effectivePaper !== "A4");
    await printElement(printable, { title: receipt ? `Receipt ${receipt.invoiceNumber}` : wholesale ? wholesale.invoiceNumber : bill.invoiceNumber, paper: effectivePaper,
      css: effectivePaper === "A4" ? "thead{display:table-header-group}tfoot{display:table-footer-group}" : `html,body{width:calc(${effectivePaper} - 4mm)!important}` });
  }
  async function handlePdfAction(share: boolean) {
    if (!wholesale || !invoiceId || !locationId || pdfBusy) return;
    setPdfBusy(true);
    setPaperNotice("");
    try {
      const { blob, fileName } = await fetchWholesaleInvoicePdfBlob(invoiceId, locationId);
      if (share && typeof navigator !== "undefined" && typeof navigator.share === "function") {
        const file = new File([blob], fileName, { type: "application/pdf" });
        const canShareFiles = typeof navigator.canShare === "function" ? navigator.canShare({ files: [file] }) : false;
        if (canShareFiles) {
          await navigator.share({
            files: [file],
            title: `B2B Invoice ${wholesale.invoiceNumber}`,
            text: `${wholesale.taxDocument.issuer.legalName} · Invoice ${wholesale.invoiceNumber} · Total INR ${wholesale.totalAmount.toFixed(2)}`,
          });
          return;
        }
      }
      triggerBlobDownload(blob, fileName);
      if (share) {
        setPaperNotice("PDF downloaded. Attach it directly in WhatsApp or email to share with the customer.");
      }
    } catch {
      setPaperNotice("Could not generate the B2B PDF right now. Use Print or Save as PDF instead.");
    } finally {
      setPdfBusy(false);
    }
  }
  async function handleWhatsAppQueue() {
    if (!invoiceId || !locationId || waBusy || receipt || opening) return;
    setWaBusy(true);
    setPaperNotice("");
    try {
      const key = `ui_wa_${crypto.randomUUID()}`;
      const res = wholesale
        ? await sendWholesaleInvoiceWhatsApp(invoiceId, { locationId, confirmed: true }, key)
        : await sendRetailInvoiceWhatsApp(invoiceId, { locationId, confirmed: true }, key);
      setPaperNotice(`WhatsApp delivery queued for ${res.documentNumber || "document"} via outbox.`);
    } catch (err) {
      setPaperNotice(apiErrorMessage(err, "Could not queue WhatsApp PDF share."));
    } finally {
      setWaBusy(false);
    }
  }
  const document = ready ? <div ref={preview} className={`${styles.paper} ${!wholesale && paper !== "A4" ? styles.thermal : ""}`}>
        {receipt && issuer ? <article className={styles.receiptDocument} aria-label="Saved pharmacy collection receipt"><header><p className={styles.eyebrow}>COLLECTION RECEIPT</p><h2>{issuer.legalName}</h2><p>{issuer.address}</p><p className={styles.registration}>Drug licences: {(("wholesaleDrugLicenceNumbers" in issuer && issuer.wholesaleDrugLicenceNumbers?.length ? issuer.wholesaleDrugLicenceNumbers : issuer.drugLicenceNumbers) || []).join(", ")}</p>{"gstin" in issuer && typeof issuer.gstin === "string" && issuer.gstin.length > 0 && <p>GSTIN: {issuer.gstin}</p>}<strong>{receipt.invoiceNumber}</strong></header><p className={styles.receiptCustomer}>Customer: {opening ? opening.customerSnapshot!.name : wholesale ? wholesale.taxDocument.recipient.name : bill.taxDocument.recipient.name}</p><CollectionReceiptSummary receipt={receipt} print /><p className={styles.receiptNote}>Staff-confirmed manual collection. {opening ? "Received against the referenced opening balance statement." : "The issued bill contains the supply and tax details."}</p></article> : opening ? <PharmacyOpeningStatementDocument invoice={opening} /> : wholesale ? <PharmacyWholesaleInvoiceDocument invoice={wholesale} /> : <PharmacyInvoiceDocument invoice={bill} />}
      </div> : null;
  if (directPrint) return <><PrintButton size="sm" variant="ghost" documentName={receipt ? "receipt" : opening ? "statement" : "bill"} disabled={!ready} onPrint={() => print(readPharmacyPaper(locationId))}>{receipt ? "Print receipt" : opening ? "Print statement" : "Print bill"}</PrintButton><div hidden aria-hidden="true">{document}</div>{!ready && <small>Saved document evidence is incomplete. Review it before printing.</small>}</>;
  return <><Button size="sm" variant="ghost" aria-label={receipt ? `Preview receipt ${receipt.receiptId}` : opening ? "Preview opening balance statement" : wholesale ? `Preview B2B invoice ${wholesale.invoiceNumber}` : "Preview saved pharmacy bill"} disabled={!ready} onClick={() => { setPaper(wholesale ? "A4" : readPharmacyPaper(locationId)); setPaperNotice(""); setOpen(true); }}><FileText size={15} aria-hidden="true" />{receipt ? "View receipt" : opening ? "View statement" : "View bill"}</Button>
    {!ready && <small>Saved document evidence is incomplete. Review it before printing.</small>}
    {open && ready && <Modal open presentation="sheet" title={title} description={receipt ? receipt.invoiceNumber : wholesale ? wholesale.invoiceNumber : bill.invoiceNumber} onClose={() => setOpen(false)} size="xl" className={styles.previewDialog} bodyClassName={styles.previewBody} contentClassName={styles.previewContent} footer={<div className="flex w-full flex-wrap items-center justify-end gap-2">
      {wholesale && invoiceId && (
        <>
          <Button size="sm" variant="outline" loading={pdfBusy} icon={<Download size={14} aria-hidden="true" />} onClick={() => { void handlePdfAction(false); }}>Download PDF</Button>
          <Button size="sm" variant="outline" loading={pdfBusy} icon={<Share2 size={14} aria-hidden="true" />} onClick={() => { void handlePdfAction(true); }}>Share</Button>
        </>
      )}
      {!receipt && !opening && invoiceId && locationId && (
        <Button size="sm" variant="outline" loading={waBusy} onClick={() => { void handleWhatsAppQueue(); }}>Send WhatsApp</Button>
      )}
      <PrintButton size="sm" variant="primary" documentName={receipt ? "collection receipt" : opening ? "opening balance statement" : "pharmacy bill"} onPrint={() => print()}>Print</PrintButton>
    </div>}>
      <div className={styles.previewToolbar}>
      {!wholesale && <Select label="Pharmacy paper size" value={paper} onChange={event => { const selected = event.target.value as PharmacyPaper; setPaper(selected); setPaperNotice(rememberPharmacyPaper(locationId, selected) ? "" : "This paper size applies now. Browser storage could not remember it for the next print."); }} options={[...PHARMACY_PAPER_OPTIONS]} />}
      <p className="text-xs text-text-secondary">{wholesale ? "A4 B2B tax invoice with GSTIN, drug licence and batch details." : "Print or save as PDF. Your saved bill stays unchanged."}</p>
      {paperNotice && <p role="status" className="text-xs text-text-secondary">{paperNotice}</p>}
      </div>
      <div className={styles.previewScroll} role="region" aria-label="Document preview" tabIndex={0}>
      <div style={{ width: wholesale || paper === "A4" ? "100%" : paper, maxWidth: "100%", marginInline: "auto" }}>{document}</div></div>
    </Modal>}
  </>;
}
