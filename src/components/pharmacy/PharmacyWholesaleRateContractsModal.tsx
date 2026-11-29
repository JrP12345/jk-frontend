"use client";

import { useCallback, useEffect, useState } from "react";
import { Alert, Badge, Button, Checkbox, DatePicker, Input, Modal, Select } from "@/components/ui";
import {
  listWholesaleRateContracts,
  upsertWholesaleRateContract,
  type ContractPriceBasis,
  type WholesaleCustomer,
  type WholesaleProduct,
  type WholesaleRateContractRow,
} from "@/lib/pharmacyWholesale";
import { parseReceiptPaise } from "@/lib/pharmacyStockReceipts";

export function PharmacyWholesaleRateContractsModal({
  open,
  locationId,
  customer,
  products,
  canEdit,
  onClose,
  onSaved,
}: {
  open: boolean;
  locationId: string;
  customer: WholesaleCustomer;
  products: WholesaleProduct[];
  canEdit: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [rows, setRows] = useState<WholesaleRateContractRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [medicineId, setMedicineId] = useState("");
  const [expectedRevision, setExpectedRevision] = useState(0);
  const [priceBasis, setPriceBasis] = useState<ContractPriceBasis>("contract_rate");
  const [rateInr, setRateInr] = useState("");
  const [tradeDiscountPct, setTradeDiscountPct] = useState("0");
  const [tenderReference, setTenderReference] = useState("");
  const [validFrom, setValidFrom] = useState("");
  const [validUntil, setValidUntil] = useState("");
  const [maxBaseUnits, setMaxBaseUnits] = useState("");
  const [active, setActive] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await listWholesaleRateContracts(locationId, customer.id);
      setRows(res.items);
    } catch (err) {
      setError((err as { response?: { data?: { message?: string } } })?.response?.data?.message || "Could not load buyer rate contracts.");
    } finally {
      setLoading(false);
    }
  }, [locationId, customer.id]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) void load();
    });
    return () => {
      cancelled = true;
    };
  }, [open, load]);

  function editRow(row: WholesaleRateContractRow) {
    setMedicineId(row.medicineId);
    setExpectedRevision(row.revision);
    setPriceBasis(row.priceBasis);
    setRateInr(row.unitRatePaise !== undefined ? (row.unitRatePaise / 100).toFixed(2) : "");
    setTradeDiscountPct(String(row.tradeDiscountBps / 100));
    setTenderReference(row.tenderReference);
    setValidFrom(row.validFrom);
    setValidUntil(row.validUntil);
    setMaxBaseUnits(row.maxBaseUnits !== undefined ? String(row.maxBaseUnits) : "");
    setActive(row.active);
    setNotice("");
    setError("");
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!canEdit || busy || !medicineId) return;
    let unitRatePaise: number | undefined;
    if (priceBasis === "contract_rate") {
      const parsed = parseReceiptPaise(rateInr);
      if (parsed === null || parsed <= 0) {
        setError("Enter a positive fixed contract rate per base unit (INR).");
        return;
      }
      unitRatePaise = parsed;
    }
    const bps = parseReceiptPaise(tradeDiscountPct) ?? 0;
    const cap = maxBaseUnits.trim() ? Number(maxBaseUnits.trim()) : null;
    if (cap !== null && (!Number.isSafeInteger(cap) || cap < 1)) {
      setError("Tender max quantity must be a positive whole number of base units.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const saved = await upsertWholesaleRateContract({
        locationId,
        partyId: customer.id,
        medicineId,
        expectedRevision,
        ...(tenderReference.trim() ? { tenderReference: tenderReference.trim() } : {}),
        priceBasis,
        ...(unitRatePaise !== undefined ? { unitRatePaise } : {}),
        tradeDiscountBps: Math.min(10000, Math.max(0, bps)),
        ...(validFrom ? { validFrom } : {}),
        ...(validUntil ? { validUntil } : {}),
        maxBaseUnits: cap,
        active,
      });
      setNotice(`Saved contract for ${saved.medicineName}${saved.tenderReference ? ` (${saved.tenderReference})` : ""}.`);
      setMedicineId("");
      setExpectedRevision(0);
      setRateInr("");
      setMaxBaseUnits("");
      setTenderReference("");
      await load();
      onSaved();
    } catch (err) {
      setError((err as { response?: { data?: { message?: string } } })?.response?.data?.message || "Could not save rate contract.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Buyer rate contracts & tenders" description={customer.name} size="lg" presentation="sheet" busy={busy}>
      <div className="space-y-4 text-xs">
        {error && <Alert variant="error" title="Rate contract error">{error}</Alert>}
        {notice && <Alert variant="success" title="Contract updated">{notice}</Alert>}

        {canEdit && (
          <form onSubmit={e => { void save(e); }} className="space-y-2.5 rounded-xl border border-border/70 bg-surface-alt/25 p-3">
            <strong className="block font-semibold text-text">{expectedRevision > 0 ? "Update rate contract" : "Add product rate contract"}</strong>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <Select
                size="sm"
                label="Product *"
                value={medicineId}
                disabled={expectedRevision > 0}
                onChange={e => {
                  const id = e.target.value;
                  setMedicineId(id);
                  const existing = rows.find(r => r.medicineId === id);
                  if (existing) editRow(existing);
                  else setExpectedRevision(0);
                }}
                options={[
                  { value: "", label: "Select product" },
                  ...products.map(p => ({ value: p.id, label: `${p.name} (${p.unitDefinition?.baseUnit || "u"})` })),
                ]}
              />
              <Select
                size="sm"
                label="Pricing basis *"
                value={priceBasis}
                onChange={e => setPriceBasis(e.target.value as ContractPriceBasis)}
                options={[
                  { value: "contract_rate", label: "Fixed contract rate (INR)" },
                  { value: "ptr", label: "PTR" },
                  { value: "pts", label: "PTS" },
                  { value: "wholesale_default", label: "Wholesale default" },
                ]}
              />
              {priceBasis === "contract_rate" ? (
                <Input size="sm" label="Rate / base unit (INR) *" type="number" min="0.01" step="0.01" value={rateInr} onChange={e => setRateInr(e.target.value)} />
              ) : (
                <Input size="sm" label="Contract discount (%)" type="number" min="0" max="100" step="0.01" value={tradeDiscountPct} onChange={e => setTradeDiscountPct(e.target.value)} />
              )}
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
              {priceBasis === "contract_rate" && (
                <Input size="sm" label="Contract discount (%)" type="number" min="0" max="100" step="0.01" value={tradeDiscountPct} onChange={e => setTradeDiscountPct(e.target.value)} />
              )}
              <Input size="sm" label="Tender / MOU ref" value={tenderReference} maxLength={100} placeholder="e.g. TND-2026-04" onChange={e => setTenderReference(e.target.value)} />
              <Input size="sm" label="Max base units cap" type="number" min="1" step="1" placeholder="Unlimited" value={maxBaseUnits} onChange={e => setMaxBaseUnits(e.target.value)} />
              <DatePicker size="sm" label="Valid from" value={validFrom} onChange={setValidFrom} />
              <DatePicker size="sm" label="Valid until" value={validUntil} onChange={setValidUntil} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Checkbox label="Active contract" checked={active} onChange={e => setActive(e.target.checked)} />
              <div className="flex gap-2">
                {expectedRevision > 0 && (
                  <Button size="xs" variant="ghost" onClick={() => { setExpectedRevision(0); setMedicineId(""); }}>
                    New entry
                  </Button>
                )}
                <Button size="xs" type="submit" loading={busy} disabled={!medicineId}>
                  Save contract
                </Button>
              </div>
            </div>
          </form>
        )}

        <div className="space-y-1.5">
          <strong className="block font-semibold text-text">Configured Contracts</strong>
          {loading ? (
            <p className="text-text-secondary">Loading contracts…</p>
          ) : !rows.length ? (
            <p className="text-text-secondary">No rate contracts recorded for {customer.name}.</p>
          ) : (
            rows.map(row => (
              <div key={row.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 p-2.5">
                <div>
                  <strong>{row.medicineName}</strong>{" "}
                  <Badge variant={row.active ? "success" : "neutral"}>{row.active ? "Active" : "Inactive"}</Badge>
                  {row.tenderReference && <Badge variant="info">{row.tenderReference}</Badge>}
                  <p className="mt-0.5 text-[11px] text-text-secondary">
                    {row.priceBasis === "contract_rate" && row.unitRatePaise !== undefined
                      ? `Fixed ₹${(row.unitRatePaise / 100).toFixed(2)}/${row.baseUnit}`
                      : row.priceBasis.toUpperCase()}
                    {row.tradeDiscountBps > 0 ? ` · Disc ${(row.tradeDiscountBps / 100).toFixed(2)}%` : ""}
                    {row.maxBaseUnits !== undefined
                      ? ` · Supplied ${row.suppliedBaseUnits}/${row.maxBaseUnits} ${row.baseUnit} (${row.remainingUnits ?? 0} left)`
                      : ` · Supplied ${row.suppliedBaseUnits} ${row.baseUnit}`}
                    {row.validUntil ? ` · Till ${row.validUntil}` : ""}
                  </p>
                </div>
                {canEdit && (
                  <Button size="xs" variant="outline" onClick={() => editRow(row)}>
                    Edit
                  </Button>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </Modal>
  );
}
