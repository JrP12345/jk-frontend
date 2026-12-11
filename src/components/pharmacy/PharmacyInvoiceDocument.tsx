import { formatCurrency } from "@/lib/currency";
import { pharmacyDocumentTitle, type IssuedPharmacyInvoice } from "@/lib/pharmacyInvoice";
import styles from "./PharmacyPrint.module.css";

/** Print only the saved issuer, recipient, lots and calculation. */
export function PharmacyInvoiceDocument({ invoice }: { invoice: IssuedPharmacyInvoice }) {
  const document = invoice.taxDocument, issuer = document.issuer;
  const title = pharmacyDocumentTitle(document.kind);
  const taxMode = invoice.calculation?.taxMode || ((invoice.igstTotal ?? 0) > 0 ? "igst" : (invoice.utgstTotal ?? 0) > 0 ? "utgst" : "sgst");
  const isIgst = taxMode === "igst", isUt = taxMode === "utgst";
  const showTax = document.kind !== "ordinary_bill" || invoice.tax !== 0;
  const splitTaxLabel = isIgst ? "IGST" : isUt ? "UTGST" : "SGST";
  const currency = invoice.currency || "INR";
  const amount = (value: number) => formatCurrency(value, currency, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const money = (paise: number) => amount(paise / 100);
  const issued = new Date(invoice.issuedAt);
  const date = issued.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric" });
  const time = issued.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" });
  const hasPayment = [invoice.amountPaid, invoice.balanceDue].every(value => typeof value === "number" && Number.isFinite(value) && value >= 0);
  const totals = invoice.calculation?.totals;
  const discount = totals ? totals.lineDiscountPaise + totals.invoiceDiscountPaise : 0;
  const closing = <div className={styles.closing}>
    <p className={styles.lineCount}>Item lines: <strong>{invoice.items.length}</strong></p>
    <section className={styles.summaryGrid} aria-label="Invoice totals">
      <div className={styles.documentNotes}>
        <h3>Payment status</h3>
        <p className={styles.paymentStatus}>{invoice.status.replaceAll("_", " ")}</p>
        <h3>Tax &amp; billing notes</h3>
        {!showTax && <p>GST is not collected.</p>}
        <p>{showTax && "Rates include applicable GST. "}Item amounts include applied discounts.</p>
        {discount !== 0 && <p>Discount included: {money(discount)}</p>}
      </div>
      <div>
        <h3>Bill summary</h3>
        <dl className={styles.documentTotals}>
          <div><dt>{showTax ? "Value before GST" : "Subtotal"}</dt><dd>{amount(invoice.subtotal)}</dd></div>
          {showTax && (isIgst ? <div><dt>IGST</dt><dd>{amount(invoice.igstTotal ?? 0)}</dd></div> : <>
            <div><dt>CGST</dt><dd>{amount(invoice.cgstTotal)}</dd></div>
            <div><dt>{splitTaxLabel}</dt><dd>{amount(isUt ? (invoice.utgstTotal ?? 0) : invoice.sgstTotal)}</dd></div>
          </>)}
          {totals && totals.roundOffPaise !== 0 && <div><dt>Round-off</dt><dd>{money(totals.roundOffPaise)}</dd></div>}
          <div className={styles.grandTotal}><dt>Grand total</dt><dd>{amount(invoice.totalAmount)}</dd></div>
          {hasPayment && <><div><dt>Amount received</dt><dd>{amount(invoice.amountPaid!)}</dd></div><div><dt>Balance due</dt><dd>{amount(invoice.balanceDue!)}</dd></div></>}
        </dl>
      </div>
    </section>
    <footer className={styles.documentFooter}>
      <div><h3>Billing information</h3><p>Batch and expiry details reflect the goods supplied.</p><p>Please retain this bill for your records.</p></div>
      <div className={styles.signature}><p>For {issuer.legalName}</p><div /><strong>{issuer.authorisedSignatory}</strong><p>Authorised signature</p></div>
    </footer>
  </div>;
  return <article className={`${styles.document} ${styles.retailDocument}`} aria-label="Issued pharmacy document">
    <header className={styles.documentHeader}>
      <div className={styles.issuer}>
        <h1>{issuer.legalName}</h1><p>{issuer.address}</p>
        <p className={styles.registration}>Drug licences: {issuer.drugLicenceNumbers.join(" / ")}</p>
        <p className={styles.registration}>{issuer.gstin ? <>GSTIN: {issuer.gstin} · State code: {issuer.stateCode}</> : "GST registration: Unregistered"}</p>
      </div>
      <div className={styles.documentMeta}><h2>{title}</h2><p className={styles.copyLabel}>Customer copy</p><strong>{invoice.invoiceNumber}</strong></div>
    </header>
    <section className={styles.recipientGrid} aria-label="Recipient and supply details">
      <div>
        <h3>Customer details</h3><strong>{document.recipient.name}</strong>
        {document.recipient.address && <p>{document.recipient.address}</p>}
        {showTax && document.recipient.stateCode && <p>Recipient state code: {document.recipient.stateCode}</p>}
        {document.recipient.deliveryAddress && document.recipient.deliveryAddress !== issuer.address && <p>Delivery address: {document.recipient.deliveryAddress}</p>}
      </div>
      <div>
        <h3>Bill details</h3>
        <dl>
          <div><dt>Bill date</dt><dd>{date}</dd></div>
          <div><dt>Bill time</dt><dd>{time} IST</dd></div>
          <div><dt>Financial year</dt><dd>{invoice.financialYear}</dd></div>
        </dl>
      </div>
    </section>
    {showTax && <p className={styles.supplyDetails}>Place of supply: <b>{document.placeOfSupply}</b> · Reverse charge: <b>{document.reverseCharge ? "Yes" : "No"}</b></p>}
    {document.notice && <p className={styles.documentNotice}>{document.notice}</p>}
    <div className={styles.itemsHeading}><h3>Items supplied</h3><span>All prices in {currency}</span></div>
    <table className={styles.items} aria-label="Billed medicines and tax">
      <colgroup>{[4, 30, 14, 10, 9, 10, 11, 12].map((width, index) => <col key={index} style={{ width: `${width}%` }} />)}</colgroup>
      <thead><tr><th scope="col">#</th><th scope="col">Medicine / item</th><th scope="col">Batch no.</th><th scope="col">Expiry</th><th scope="col">Qty</th><th scope="col">MRP / unit</th><th scope="col">Rate / unit</th><th scope="col">Amount</th></tr></thead>
      {invoice.items.map((item, index) => {
        const lots = item.batches || [];
        const unit = item.unitSnapshot?.baseUnit || item.unitCode;
        const lot = lots.length === 1 ? lots[0] : undefined;
        const rates = [...new Set(lots.map(batch => batch.sellingPricePaise))];
        const lotFallback = lots.length > 1 ? "See lots" : "—";
        return <tbody className={styles.itemGroup} key={index}>
          <tr className={styles.itemRow}>
            <td className={styles.ordinal} data-label="Item">{index + 1}</td>
            <td data-label="Product"><strong>{item.description}</strong>{item.hsnSacCode && <small>HSN: {item.hsnSacCode}</small>}</td>
            <td data-label="Batch no.">{lot?.batchNumber ?? lotFallback}</td>
            <td data-label="Expiry">{lot?.expiryValue ?? lotFallback}</td>
            <td data-label="Quantity">{item.quantity}<small>{unit}</small></td>
            <td data-label="MRP / unit">{lot ? money(lot.mrpPaise) : lotFallback}</td>
            <td data-label="Rate / unit">{item.nonLotUnitPricePaise !== undefined ? money(item.nonLotUnitPricePaise) : rates.length === 1 ? money(rates[0]) : rates.length > 1 ? "See lots" : item.quantity > 0 ? money(item.grossAmountPaise / item.quantity) : "—"}</td>
            <td data-label="Amount"><strong>{money(item.grossAmountPaise)}</strong></td>
          </tr>
          {lots.length > 1 && lots.map((batch, lotIndex) => <tr key={lotIndex} className={styles.batchRow}><td colSpan={8}><div>
            <span>Batch <strong>{batch.batchNumber}</strong></span><span>Expiry {batch.expiryValue}</span><span>{batch.quantity} {unit}</span><span>MRP / unit {money(batch.mrpPaise)}</span><span>Rate / unit {money(batch.sellingPricePaise)}</span>
          </div></td></tr>)}
          {showTax && <tr className={styles.batchRow}><td colSpan={8}><div>
            <span>Taxable value: {money(item.baseAmountPaise)}</span><span>GST: {item.gstRate}%</span>
            {!isIgst && <span>CGST: {money(item.cgstPaise)}</span>}
            <span>{splitTaxLabel}: {money(isIgst ? (item.igstPaise ?? 0) : isUt ? (item.utgstPaise ?? 0) : item.sgstPaise)}</span>
          </div></td></tr>}
          {index === invoice.items.length - 1 && <tr className={styles.closingRow}><td colSpan={8}>{closing}</td></tr>}
        </tbody>;
      })}
    </table>
  </article>;
}
