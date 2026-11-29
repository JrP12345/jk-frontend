"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, Button } from "@/components/ui";
import { useLatestRead } from "@/hooks/useLatestRead";
import { readCounterInvoice, type CounterInvoice } from "@/lib/pharmacyCollections";
import { canPrintPharmacyInvoice, type IssuedPharmacyInvoice } from "@/lib/pharmacyInvoice";
import { canPrintWholesaleInvoice, isWholesaleB2BInvoice, type IssuedWholesaleInvoice } from "@/lib/pharmacyWholesaleInvoice";
import { getPrintErrorMessage, printElement } from "@/lib/printBrand";
import { measurePharmacyStep } from "@/lib/pharmacySavePerformance";
import { readPharmacyPaper, type PharmacyPaper } from "@/lib/pharmacyPrintPreferences";
import { PharmacyInvoiceDocument } from "./PharmacyInvoiceDocument";
import { PharmacyWholesaleInvoiceDocument } from "./PharmacyWholesaleInvoiceDocument";
import { PharmacyDocumentButton } from "./PharmacyDocumentButton";
import styles from "./PharmacyPrint.module.css";

/** A print failure never retries either financial command. Only the saved document is read. */
export function PharmacySavedBillPrint({ invoiceId, locationId, savedDocument, onClose }: { invoiceId: string; locationId: string; savedDocument?: CounterInvoice; onClose: () => void }) {
  const [invoice, setInvoice] = useState<CounterInvoice | null>(null), [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [paper, setPaper] = useState<PharmacyPaper>("A4");
  const preview = useRef<HTMLDivElement>(null), printed = useRef<CounterInvoice | null>(null);
  const loaded = useRef<CounterInvoice | null>(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; }, [onClose]);
  const beginRead = useLatestRead();
  useEffect(() => {
    const request = beginRead();
    const cached = savedDocument || (loaded.current?.id === invoiceId && loaded.current.locationId === locationId ? loaded.current : null);
    void (cached ? Promise.resolve(cached) : readCounterInvoice(invoiceId, locationId, request.signal)).then(bill => {
      if (!request.isCurrent()) return;
      const printable = isWholesaleB2BInvoice(bill) ? canPrintWholesaleInvoice(bill) : canPrintPharmacyInvoice(bill);
      if (bill.id !== invoiceId || bill.locationId !== locationId || !printable) throw new Error("Saved bill evidence is incomplete. Open the saved bill before printing.");
      loaded.current = bill; setError(""); setPaper(isWholesaleB2BInvoice(bill) ? "A4" : readPharmacyPaper(locationId)); setInvoice(bill);
    }).catch(failure => { if (request.isCurrent()) setError(failure instanceof Error ? failure.message : "Saved bill could not be loaded for printing."); });
  }, [invoiceId, locationId, savedDocument, attempt, beginRead]);
  useEffect(() => {
    if (!invoice || !preview.current || printed.current === invoice) return;
    printed.current = invoice;
    let active = true;
    const element = preview.current;
    // This phase includes asset preparation and time spent in the native print dialog.
    void measurePharmacyStep("print_handoff", () => printElement(element, { title: invoice.invoiceNumber, paper,
      ...(paper !== "A4" ? { css: `html,body{width:calc(${paper} - 4mm)!important}` } : {}) })).then(() => { if (active) close.current(); }).catch(failure => { if (active) setError(getPrintErrorMessage(failure)); });
    return () => { active = false; };
  }, [invoice, paper]);
  const wholesaleDoc = invoice && isWholesaleB2BInvoice(invoice) ? invoice : null;
  return <>
    {!invoice && !error && <p role="status" className="fixed inset-x-4 bottom-20 z-[var(--layer-toast)] mx-auto w-fit rounded-control border border-border bg-surface px-4 py-2 text-sm text-text shadow-sm">Preparing saved bill for printing…</p>}
    <div aria-hidden="true" style={{ position: "fixed", left: -10000, top: 0, width: 800 }}><div ref={preview} className={`${styles.paper} ${!wholesaleDoc && paper !== "A4" ? styles.thermal : ""}`}>{wholesaleDoc ? <PharmacyWholesaleInvoiceDocument invoice={wholesaleDoc as IssuedWholesaleInvoice} /> : invoice && <PharmacyInvoiceDocument invoice={invoice as IssuedPharmacyInvoice} />}</div></div>
    {error && <div className="fixed inset-x-4 bottom-36 z-[var(--layer-toast)] mx-auto max-w-md"><Alert variant="warning" title="Bill saved; printing needs attention"><p>{error}</p><p>The bill remains saved. Choose a printer or Save as PDF in the print dialog; no printer is required to save a bill.</p><div className="mt-2 flex flex-wrap gap-2"><Button size="sm" onClick={() => { printed.current = null; setError(""); setInvoice(null); setAttempt(value => value + 1); }}>Retry printing</Button>{invoice && <PharmacyDocumentButton invoice={invoice} />}<Button size="sm" variant="outline" onClick={onClose}>Close</Button></div></Alert></div>}
  </>;
}
