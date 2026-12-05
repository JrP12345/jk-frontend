import { Fragment } from "react";
import { formatCurrency } from "@/lib/currency";
import type { IssuedWholesaleInvoice } from "@/lib/pharmacyWholesaleInvoice";
import styles from "./PharmacyPrint.module.css";

const docTitle = (kind: IssuedWholesaleInvoice["taxDocument"]["kind"]) =>
  ({
    tax_invoice: "Tax Invoice (B2B Wholesale)",
    bill_of_supply: "Bill of Supply (B2B Wholesale)",
    invoice_cum_bill_of_supply: "Tax Invoice-cum-Bill of Supply (B2B)",
    ordinary_bill: "Non-GST Bill (B2B)",
  })[kind];

/** Immutable A4 B2B tax invoice document strictly rendered from captured invoice evidence. */
export function PharmacyWholesaleInvoiceDocument({ invoice }: { invoice: IssuedWholesaleInvoice }) {
  const document = invoice.taxDocument;
  const issuer = document.issuer;
  const recipient = document.recipient;
  const currency = invoice.currency || "INR";
  const amount = (value: number) => formatCurrency(value, currency, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const money = (paise: number) => amount(paise / 100);
  const issued = new Date(invoice.issuedAt);
  const taxMode = invoice.calculation?.taxMode || (invoice.isInterstate ? "igst" : "sgst");
  const hasPayment = [invoice.amountPaid, invoice.balanceDue].every(v => typeof v === "number" && Number.isFinite(v) && v >= 0);

  return (
    <article className={styles.document} aria-label="Issued B2B wholesale document">
      <header className={styles.documentHeader}>
        <div className={styles.issuer}>
          <p className={styles.eyebrow}>WHOLESALE PHARMACY</p>
          <h1>{issuer.legalName}</h1>
          <p>{issuer.address}</p>
          <p className={styles.registration}>
            Wholesale Drug Licences (Form 20B/21B): {issuer.wholesaleDrugLicenceNumbers.join(" / ")}
          </p>
          <p className={styles.registration}>
            GSTIN: {issuer.gstin} · State code: {issuer.stateCode}
          </p>
        </div>
        <div className={styles.documentMeta}>
          <h2>{docTitle(document.kind)}</h2>
          <strong>{invoice.invoiceNumber}</strong>
          {invoice.deliveryChallanNumber && (
            <p className={styles.registration}>From Delivery Challan: {invoice.deliveryChallanNumber}</p>
          )}
          <dl>
            <div>
              <dt>Date</dt>
              <dd>{issued.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric" })}</dd>
            </div>
            <div>
              <dt>Time</dt>
              <dd>{issued.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" })} IST</dd>
            </div>
            <div>
              <dt>Financial year</dt>
              <dd>{invoice.financialYear}</dd>
            </div>
            {invoice.creditDueAt && (
              <div>
                <dt>Credit due date</dt>
                <dd>{new Date(invoice.creditDueAt).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric" })}</dd>
              </div>
            )}
          </dl>
        </div>
      </header>

      <section className={styles.recipientGrid} aria-label="Buyer and shipping details">
        <div>
          <h3>Bill to ({recipient.customerType || "B2B"})</h3>
          <strong>{recipient.name}</strong>
          {recipient.address && <p>{recipient.address}</p>}
          <p>
            GSTIN: {recipient.gstin || "Unregistered"} · State code: {recipient.stateCode}
          </p>
          {recipient.licenceNumber && (
            <p>
              Drug Licence: {recipient.licenceNumber}
              {recipient.licenceFormType ? ` (${recipient.licenceFormType})` : ""}
              {recipient.licenceValidUntil ? ` · Valid until ${recipient.licenceValidUntil}` : ""}
            </p>
          )}
          {recipient.deliveryAddress && (
            <p>
              Ship to{document.thirdPartyShipTo?.legalName ? ` (3rd-party consignee ${document.thirdPartyShipTo.legalName}${document.thirdPartyShipTo.gstin ? `, GSTIN ${document.thirdPartyShipTo.gstin}` : ""})` : ""}: {recipient.deliveryAddress} (State {recipient.shippingStateCode || recipient.stateCode})
            </p>
          )}
          {document.thirdPartyShipTo?.directionReference && (
            <p>Buyer direction ref: {document.thirdPartyShipTo.directionReference}{document.thirdPartyShipTo.licenceNumber ? ` · Consignee DL ${document.thirdPartyShipTo.licenceNumber}` : ""}</p>
          )}
        </div>
        <dl>
          <div>
            <dt>Place of supply</dt>
            <dd>
              State {document.placeOfSupply} ({document.supplyBasis === "seller_location" ? "Seller location · Sec 10(1)(c)" : document.supplyNature === "third_party_bill_to_ship_to" ? "Bill-To · Sec 10(1)(b)" : document.supplyBasis === "shipping_state" ? "Ship-To · Sec 10(1)(a)" : "Bill-To · Sec 10(1)(a)"})
            </dd>
          </div>
          <div>
            <dt>Tax supply</dt>
            <dd>{taxMode === "none" ? "Composition / Exempt" : taxMode === "igst" ? "Inter-state IGST" : taxMode === "utgst" ? "Intra-UT CGST + UTGST" : "Intra-state CGST + SGST"}</dd>
          </div>
          <div>
            <dt>Reverse charge</dt>
            <dd>{document.reverseCharge ? "Yes" : "No"}</dd>
          </div>
          <div>
            <dt>Payment status</dt>
            <dd className={styles.paymentStatus}>{invoice.status.replaceAll("_", " ")}</dd>
          </div>
        </dl>
      </section>

      {document.notice && <p className={styles.documentNotice}>{document.notice}</p>}
      {(invoice.eInvoice?.applicable || invoice.eWayBill?.applicable || invoice.eWayBill?.ewbNo || invoice.dispatch?.vehicleNo) && (
        <section className={styles.documentNotice} aria-label="GST compliance and dispatch reference">
          {invoice.eInvoice?.applicable && (
            <p>
              {invoice.eInvoice.status === "irn_generated" && invoice.eInvoice.irn ? (
                <>
                  <strong>IRN:</strong> {invoice.eInvoice.irn} · <strong>Ack No:</strong> {invoice.eInvoice.ackNo || "—"} (
                  {invoice.eInvoice.ackDt || "—"}) · <strong>Signed QR:</strong>{" "}
                  {invoice.eInvoice.signedQrCode ? `${invoice.eInvoice.signedQrCode.slice(0, 36)}...` : "Pending"}
                </>
              ) : invoice.eInvoice.status === "cancelled" ? (
                <strong>E-Invoice IRN Cancelled (Reason {invoice.eInvoice.cancelReasonCode || "—"})</strong>
              ) : (
                <strong>COMPLIANCE PENDING: Mandatory GST E-Invoice IRN not yet generated — not valid for ITC or dispatch.</strong>
              )}
            </p>
          )}
          {(invoice.eWayBill?.applicable || invoice.eWayBill?.ewbNo) && (
            <p>
              <strong>E-Way Bill:</strong>{" "}
              {invoice.eWayBill.ewbNo
                ? `${invoice.eWayBill.ewbNo}${invoice.eWayBill.validUntil ? ` (Valid till ${invoice.eWayBill.validUntil})` : ""}${invoice.eWayBill.status === "part_b_pending" ? " · PART-B VEHICLE UPDATE PENDING" : ""}`
                : `Pending (${invoice.eWayBill.mandatoryReason || "Threshold triggered"})`}
            </p>
          )}
          {invoice.dispatch && (invoice.dispatch.mode === "delivery" || invoice.dispatch.vehicleNo || invoice.dispatch.transporterName || invoice.dispatch.consignmentRef) && (
            <p>
              <strong>Dispatch ({invoice.dispatch.status.replaceAll("_", " ")}):</strong>{" "}
              {invoice.dispatch.transporterName || "Self / Direct"}
              {invoice.dispatch.vehicleNo ? ` · Vehicle ${invoice.dispatch.vehicleNo}` : ""}
              {invoice.dispatch.consignmentRef ? ` · LR ${invoice.dispatch.consignmentRef}` : ""}
              {invoice.dispatch.packageCount ? ` · ${invoice.dispatch.packageCount} pkg` : ""}
            </p>
          )}
        </section>
      )}

      <table className={styles.items} aria-label="Billed wholesale items and tax">
        <colgroup>
          <col style={{ width: "4%" }} />
          <col style={{ width: "28%" }} />
          <col style={{ width: "9%" }} />
          <col style={{ width: "11%" }} />
          <col style={{ width: "9%" }} />
          <col style={{ width: "12%" }} />
          <col style={{ width: "14%" }} />
          <col style={{ width: "13%" }} />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">#</th>
            <th scope="col">Product / Mfr / HSN</th>
            <th scope="col">Qty</th>
            <th scope="col">Rate (Excl)*</th>
            <th scope="col">Disc</th>
            <th scope="col">Taxable</th>
            <th scope="col">{taxMode === "igst" ? "IGST" : taxMode === "utgst" ? "CGST + UTGST" : "CGST + SGST"}</th>
            <th scope="col">Total</th>
          </tr>
        </thead>
        <tbody>
          {invoice.items.map((item, index) => {
            const lots = item.batches || [];
            const rates = [...new Set(lots.map(lot => lot.sellingPricePaise))];
            const billedQty = item.billedQuantity ?? item.quantity;
            const freeQty = item.freeQuantity ?? 0;
            const hasScheme = freeQty > 0;
            const billedRateDisplay =
              item.billedRateNumeratorPaise !== undefined && item.billedRateDenominatorUnits
                ? amount(item.billedRateNumeratorPaise / item.billedRateDenominatorUnits / 100)
                : rates.length === 1
                  ? money(rates[0])
                  : rates.length > 1
                    ? "See batches"
                    : item.quantity > 0
                      ? money(item.baseAmountPaise / billedQty)
                      : "—";
            const taxAmountPaise =
              taxMode === "igst"
                ? item.igstPaise ?? 0
                : (item.cgstPaise ?? 0) + (taxMode === "utgst" ? item.utgstPaise ?? 0 : item.sgstPaise ?? 0);
            const discText = item.tradeDiscountBps
              ? `${(item.tradeDiscountBps / 100).toFixed(2)}%`
              : item.lineDiscountPaise
                ? money(item.lineDiscountPaise)
                : "—";

            return (
              <Fragment key={index}>
                <tr className={styles.itemRow}>
                  <td className={styles.ordinal} data-label="Item">
                    {index + 1}
                  </td>
                  <td data-label="Product">
                    <strong>{item.description}</strong>
                    <small>
                      HSN {item.hsnSacCode}
                      {item.manufacturer ? ` · Mfr: ${item.manufacturer}` : ""}
                      {item.wholesalePriceBasis || item.priceBasis ? ` · ${(item.wholesalePriceBasis || item.priceBasis || "").toUpperCase()}` : ""}
                      {item.scheme?.label ? ` · Scheme: ${item.scheme.label}` : ""}
                    </small>
                  </td>
                  <td data-label="Quantity">
                    {hasScheme ? (
                      <>
                        {billedQty}+{freeQty}
                        <small>
                          {item.quantity} {item.unitSnapshot?.baseUnit || item.unitCode}
                        </small>
                      </>
                    ) : (
                      <>
                        {item.quantity}
                        <small>{item.unitSnapshot?.baseUnit || item.unitCode}</small>
                      </>
                    )}
                  </td>
                  <td data-label="Rate (Excl GST)">
                    {rates.length > 1 && !hasScheme ? "See batches" : billedRateDisplay}
                  </td>
                  <td data-label="Discount">{discText}</td>
                  <td data-label="Taxable value">{money(item.baseAmountPaise)}</td>
                  <td data-label="GST">
                    {money(taxAmountPaise)}
                    <small>
                      {item.gstRate}%
                      {taxMode === "igst"
                        ? ""
                        : ` (${money(item.cgstPaise)} + ${money(taxMode === "utgst" ? item.utgstPaise ?? 0 : item.sgstPaise)})`}
                    </small>
                  </td>
                  <td data-label="Amount">
                    <strong>{money(item.grossAmountPaise)}</strong>
                  </td>
                </tr>
                {lots.map((lot, lotIndex) => (
                  <tr key={lotIndex} className={styles.batchRow}>
                    <td />
                    <td colSpan={7} data-label="Batch details">
                      <div>
                        <span>
                          Batch <strong>{lot.batchNumber}</strong>
                        </span>
                        <span>Expiry {lot.expiryValue}</span>
                        <span>
                          {lot.freeQuantity !== undefined && lot.freeQuantity > 0
                            ? `${lot.quantity} (${lot.billedQuantity ?? 0}+${lot.freeQuantity}) ${item.unitSnapshot?.baseUnit || item.unitCode}`
                            : `${lot.quantity} ${item.unitSnapshot?.baseUnit || item.unitCode}`}
                        </span>
                        <span>MRP {money(lot.mrpPaise)}</span>
                        <span>Rate {money(lot.sellingPricePaise)}</span>
                      </div>
                    </td>
                  </tr>
                ))}
              </Fragment>
            );
          })}
        </tbody>
      </table>

      <div className={styles.closing}>
        <section className={styles.summaryGrid} aria-label="Wholesale invoice totals">
          <div className={styles.documentNotes}>
            <h3>Declaration & terms</h3>
            <p>* Rates are tax-exclusive B2B trade rates per billed unit. Free scheme units are deducted from inventory without extra taxable charge; trade discounts are deducted prior to GST calculation.</p>
            {invoice.calculation && (
              <p>Total trade & bill discount: {money(invoice.calculation.totals.lineDiscountPaise + invoice.calculation.totals.invoiceDiscountPaise)}</p>
            )}
            <p>Certified that the particulars above are true and correct under applicable GST and Drug &amp; Cosmetics Rules.</p>
          </div>
          <dl className={styles.documentTotals}>
            <div>
              <dt>Taxable value</dt>
              <dd>{amount(invoice.subtotal)}</dd>
            </div>
            {taxMode === "igst" ? (
              <div>
                <dt>IGST</dt>
                <dd>{amount(invoice.igstTotal ?? 0)}</dd>
              </div>
            ) : (
              <>
                <div>
                  <dt>CGST</dt>
                  <dd>{amount(invoice.cgstTotal)}</dd>
                </div>
                <div>
                  <dt>{taxMode === "utgst" ? "UTGST" : "SGST"}</dt>
                  <dd>{amount(taxMode === "utgst" ? invoice.utgstTotal ?? 0 : invoice.sgstTotal)}</dd>
                </div>
              </>
            )}
            {invoice.calculation && (
              <div>
                <dt>Round-off</dt>
                <dd>{money(invoice.calculation.totals.roundOffPaise)}</dd>
              </div>
            )}
            <div className={styles.grandTotal}>
              <dt>Grand Total ({currency})</dt>
              <dd>{amount(invoice.totalAmount)}</dd>
            </div>
            {hasPayment && (
              <>
                <div>
                  <dt>Amount received</dt>
                  <dd>{amount(invoice.amountPaid!)}</dd>
                </div>
                <div>
                  <dt>Receivable balance</dt>
                  <dd>{amount(invoice.balanceDue!)}</dd>
                </div>
              </>
            )}
          </dl>
        </section>
        <footer className={styles.documentFooter}>
          <div>
            <p>
              {docTitle(document.kind)} · {invoice.invoiceNumber}
            </p>
            <p>Issued {issued.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}</p>
          </div>
          <div className={styles.signature}>
            <p>For {issuer.legalName}</p>
            <div />
            <strong>{issuer.authorisedSignatory}</strong>
            <p>Authorised signatory (sign the printed document)</p>
          </div>
        </footer>
      </div>
    </article>
  );
}
