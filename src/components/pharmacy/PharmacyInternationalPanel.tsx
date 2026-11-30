"use client";

import { useEffect, useState } from "react";
import { Alert, Badge, Button, Card, Input, Select, Table } from "@/components/ui";
import {
  configureInternationalProfile,
  formatMinorCurrency,
  getInternationalTaxReport,
  issueInternationalCheckout,
  quoteInternationalCheckout,
  refundInternationalInvoice,
  type InternationalTaxSummaryReport,
} from "@/lib/pharmacyInternational";
import { previewInternationalTax, type InternationalTaxPreview } from "@/lib/pharmacyPhase7";

export function PharmacyInternationalPanel({ locationId, canManage }: { locationId: string; canManage: boolean }) {
  const [report, setReport] = useState<InternationalTaxSummaryReport | null>(null);
  const [taxIdInput, setTaxIdInput] = useState("");
  const [selectedMedicineId, setSelectedMedicineId] = useState("");
  const [qtyInput, setQtyInput] = useState("1");
  const [paymentMethod, setPaymentMethod] = useState<"card" | "cash" | "bank">("card");
  const [quoteSummary, setQuoteSummary] = useState<{ netMinorUnits: number; taxMinorUnits: number; grossMinorUnits: number } | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [countryCode, setCountryCode] = useState("AE");
  const [currency, setCurrency] = useState("AED");
  const [netMinor, setNetMinor] = useState("10000");
  const [rateBps, setRateBps] = useState("500");
  const [taxPreview, setTaxPreview] = useState<InternationalTaxPreview | null>(null);

  async function refreshReport() {
    try {
      const rep = await getInternationalTaxReport(locationId);
      setReport(rep);
      if (rep.sellableMedicines?.length && !selectedMedicineId) {
        setSelectedMedicineId(rep.sellableMedicines[0].id);
      }
    } catch {
      // Expected on IN organizations where international endpoints stay cleanly disabled
      setReport(null);
    }
  }

  useEffect(() => {
    let active = true;
    getInternationalTaxReport(locationId)
      .then(rep => {
        if (!active) return;
        setReport(rep);
        if (rep.sellableMedicines?.length) {
          setSelectedMedicineId(prev => prev || rep.sellableMedicines![0].id);
        }
      })
      .catch(() => {
        if (active) setReport(null);
      });
    return () => {
      active = false;
    };
  }, [locationId]);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!taxIdInput.trim()) return;
    setError("");
    setNotice("");
    setBusyAction(true);
    try {
      const saved = await configureInternationalProfile({
        locationId,
        internationalTaxId: taxIdInput.trim(),
      });
      setNotice(`Configured ${saved.countryCode}/${saved.currency} (${saved.regime}) with Tax ID ${saved.internationalTaxId}.`);
      await refreshReport();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save international tax profile.");
    } finally {
      setBusyAction(false);
    }
  }

  async function handleQuoteOrCheckout(issueSale: boolean) {
    if (!selectedMedicineId || !report) return;
    setError("");
    setNotice("");
    setBusyAction(true);
    const quantity = Math.max(1, Number(qtyInput || 1));
    const med = report.sellableMedicines?.find(m => m.id === selectedMedicineId);
    const lines = [
      {
        medicineId: selectedMedicineId,
        quantity,
        unitMinorUnits: med?.unitMinorUnits,
        taxRateBps: med?.taxRateBps,
      },
    ];
    try {
      if (!issueSale) {
        const quoted = await quoteInternationalCheckout({
          locationId,
          cashRounding: paymentMethod === "cash",
          lines,
        });
        setQuoteSummary({
          netMinorUnits: quoted.netMinorUnits,
          taxMinorUnits: quoted.taxMinorUnits,
          grossMinorUnits: quoted.grossMinorUnits,
        });
      } else {
        const key = typeof crypto !== "undefined" && "randomUUID" in crypto
          ? `intl-ui-${crypto.randomUUID()}`
          : `intl-ui-${Date.now()}`;
        const issued = await issueInternationalCheckout({
          locationId,
          idempotencyKey: key,
          paymentMethod,
          cashRounding: paymentMethod === "cash",
          lines,
        });
        setQuoteSummary(null);
        setNotice(
          `Issued ${issued.invoiceNumber} (${formatMinorCurrency(
            issued.internationalTaxSnapshot.grossMinorUnits,
            issued.internationalTaxSnapshot.currency,
            issued.internationalTaxSnapshot.minorUnitExponent,
          )}).`,
        );
        await refreshReport();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to process international checkout.");
    } finally {
      setBusyAction(false);
    }
  }

  async function handleRefund(invoiceId: string, remainingMinor: number) {
    if (remainingMinor <= 0) return;
    setError("");
    setNotice("");
    setBusyAction(true);
    try {
      const refunded = await refundInternationalInvoice({
        locationId,
        invoiceId,
        refundMinorUnits: remainingMinor,
        reason: "Customer return",
      });
      setNotice(`Refund recorded (${refunded.status}).`);
      await refreshReport();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to record international refund.");
    } finally {
      setBusyAction(false);
    }
  }

  async function handlePreview() {
    setError("");
    try {
      setTaxPreview(
        await previewInternationalTax({
          countryCode,
          currency,
          netMinorUnits: Number(netMinor || 0),
          taxRateBps: Number(rateBps || 0),
        }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to preview tax.");
    }
  }

  return (
    <div className="space-y-3">
      {error && <Alert variant="error">{error}</Alert>}
      {notice && <Alert variant="success">{notice}</Alert>}

      {report ? (
        <Card className="space-y-3 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold text-text-primary">
                International Branch ({report.countryCode} · {report.currency} · {report.regime})
              </h3>
              <p className="text-[11px] text-text-secondary">
                {report.invoiceCount} invoices · Net {formatMinorCurrency(report.totalNetMinorUnits, report.currency, report.minorUnitExponent)} · Tax {formatMinorCurrency(report.totalTaxMinorUnits, report.currency, report.minorUnitExponent)} · Gross {formatMinorCurrency(report.totalGrossMinorUnits, report.currency, report.minorUnitExponent)}
              </p>
            </div>
            <div className="flex flex-wrap gap-1">
              <Badge variant="warning">Statutory Filing: {report.gates.statutoryFilingEnabled ? "On" : "Gated"}</Badge>
              <Badge variant="warning">PBM: {report.gates.pbmIntegrationEnabled ? "On" : "Gated"}</Badge>
              <Badge variant="warning">Serialization: {report.gates.serializationEnabled ? "On" : "Gated"}</Badge>
              <Badge variant="warning">Controlled: {report.gates.controlledSubstancesEnabled ? "On" : "Gated"}</Badge>
            </div>
          </div>

          {canManage && (
            <form onSubmit={handleSaveProfile} className="grid gap-2 sm:grid-cols-3 sm:items-end">
              <Input size="sm" label="Local VAT / TRN / EIN" value={taxIdInput} onChange={e => setTaxIdInput(e.target.value)} />
              <Button type="submit" size="sm" disabled={busyAction}>Update jurisdiction ID</Button>
            </form>
          )}

          {report.sellableMedicines && report.sellableMedicines.length > 0 && (
            <div className="space-y-2 border-t border-border-default pt-2.5">
              <div className="grid gap-2 sm:grid-cols-5 sm:items-end">
                <div className="sm:col-span-2">
                  <Select
                    size="sm"
                    label="OTC Medicine"
                    value={selectedMedicineId}
                    onChange={e => setSelectedMedicineId(e.target.value)}
                    options={report.sellableMedicines.map(m => ({
                      value: m.id,
                      label: `${m.name} (${m.stockQuantity} in stock · ${formatMinorCurrency(m.unitMinorUnits, report.currency, report.minorUnitExponent)})`,
                    }))}
                  />
                </div>
                <Input size="sm" label="Qty" type="number" min={1} value={qtyInput} onChange={e => setQtyInput(e.target.value)} />
                <Select
                  size="sm"
                  label="Payment"
                  value={paymentMethod}
                  onChange={e => setPaymentMethod(e.target.value as "card" | "cash" | "bank")}
                  options={[
                    { value: "card", label: "Card" },
                    { value: "cash", label: "Cash" },
                    { value: "bank", label: "Bank Transfer" },
                  ]}
                />
                <div className="flex gap-1.5">
                  <Button type="button" size="sm" variant="secondary" disabled={busyAction} onClick={() => void handleQuoteOrCheckout(false)}>
                    Quote
                  </Button>
                  <Button type="button" size="sm" disabled={busyAction} onClick={() => void handleQuoteOrCheckout(true)}>
                    Pay & Issue
                  </Button>
                </div>
              </div>
              {quoteSummary && (
                <p className="text-[11px] text-text-secondary">
                  Quote: Net {formatMinorCurrency(quoteSummary.netMinorUnits, report.currency, report.minorUnitExponent)} + Tax {formatMinorCurrency(quoteSummary.taxMinorUnits, report.currency, report.minorUnitExponent)} = <strong>{formatMinorCurrency(quoteSummary.grossMinorUnits, report.currency, report.minorUnitExponent)}</strong>
                </p>
              )}
            </div>
          )}

          {report.recentInvoices && report.recentInvoices.length > 0 && (
            <Table variant="flat" density="compact" showColumnVisibility={false}
              columns={[
                { key: "invoiceNumber", header: "Invoice #", render: row => <span className="text-xs font-medium">{row.invoiceNumber}</span> },
                {
                  key: "grossMinorUnits",
                  header: "Total",
                  render: row => <span className="text-xs">{formatMinorCurrency(row.grossMinorUnits, row.currency, report.minorUnitExponent)}</span>,
                },
                {
                  key: "status",
                  header: "Status",
                  render: row => <Badge variant={row.status === "refunded" ? "warning" : "success"}>{row.status}</Badge>,
                },
                {
                  key: "id",
                  header: "Action",
                  render: row => {
                    const remaining = row.grossMinorUnits - row.refundedMinorUnits;
                    return remaining > 0 ? (
                      <Button type="button" size="sm" variant="ghost" disabled={busyAction} onClick={() => void handleRefund(row.id, remaining)}>
                        Refund
                      </Button>
                    ) : (
                      <span className="text-[11px] text-text-muted">Settled</span>
                    );
                  },
                },
              ]}
              data={report.recentInvoices} searchPlaceholder="Search recent invoices"
              keyField="id"
            />
          )}
        </Card>
      ) : (
        <Card className="p-3">
          <h3 className="mb-1 text-xs font-semibold text-text-primary">Multi-Country Tax Engine (Preview)</h3>
          <p className="mb-2 text-[11px] text-text-secondary">
            Current organization runs Indian GST (`IN`/`INR`). International checkout, refunds, and VAT/Sales-Tax reporting activate only on validated non-IN organizations (`AE`, `GB`, `US`, `CA`).
          </p>
          <div className="grid gap-2.5 sm:grid-cols-5 sm:items-end">
            <Select
              size="sm"
              label="Country"
              value={countryCode}
              onChange={e => setCountryCode(e.target.value)}
              options={[
                { value: "IN", label: "India (GST)" },
                { value: "US", label: "United States (Sales Tax)" },
                { value: "GB", label: "UK (VAT)" },
                { value: "AE", label: "UAE (VAT)" },
                { value: "CA", label: "Canada (GST/HST)" },
              ]}
            />
            <Input size="sm" label="Currency" value={currency} onChange={e => setCurrency(e.target.value)} />
            <Input size="sm" label="Net minor units" type="number" value={netMinor} onChange={e => setNetMinor(e.target.value)} />
            <Input size="sm" label="Rate (bps)" type="number" value={rateBps} onChange={e => setRateBps(e.target.value)} />
            <Button type="button" size="sm" onClick={handlePreview}>Preview tax</Button>
          </div>
          {taxPreview && (
            <div className="mt-2 text-xs text-text-secondary">
              Regime: <strong>{taxPreview.regime}</strong> · Tax: <strong>{taxPreview.taxMinorUnits}</strong> {taxPreview.currency} · Gross: <strong>{taxPreview.grossMinorUnits}</strong> ({taxPreview.breakdown.map(b => `${b.label}: ${b.amountMinorUnits}`).join(", ")})
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
