"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Badge, Button, Input, Modal, Select, Spinner } from "@/components/ui";
import api from "@/lib/api";
import { authScopeKey } from "@/lib/authScope";
import { useAuthStore } from "@/store/authStore";
import { createPharmacyLocalClient } from "@/lib/pharmacyDrafts";
import { useLatestRead } from "@/hooks/useLatestRead";
import { dateLabel, money } from "./pharmacyWorkspace";
import type { BatchStickerSeed } from "./PharmacyBarcodeStickersModal";

type Lot = { id: string; batchNumber: string; quantity: number; status: string; expiryDate: string; printedExpiry?: string; sellingPrice: number; mrp?: number; purchaseCost?: number; saleBlocked: boolean };
type StockState = { medicineId: string; locationId: string; name: string; stockQuantity: number; stockRevision: number; unitDefinition: { baseUnit: string } | null;
  totals: { saleable: number; quarantined: number; expired: number; held: number } | null; review: string; batches: Lot[]; nextCursor: string | null };
type CountCommand = { key: string; input: { medicineId: string; batchId?: string; expectedRevision: number; expectedQuantity: number; newQuantity: number; clientRequestId: string; reason: string; notes: string } };
type Movement = {
  _id: string;
  revision: number;
  kind: string;
  reason: string;
  beforeQuantity: number;
  afterQuantity: number;
  notes?: string;
  wholesaleSupply?: { billedQuantity: number; freeQuantity: number; schemeLabel?: string };
  createdAt: string;
};
const errorMessage = (e: unknown) => (e as { response?: { data?: { message?: string } } })?.response?.data?.message || (e instanceof Error ? e.message : "Stock operation could not be confirmed. Keep the same reference.");

export function PharmacyProductStockTools({ medicineId, locationId, canAdjust, canReadMovements, onClose, onChanged, onPrintStickers }: {
  medicineId: string; locationId: string; canAdjust: boolean; canReadMovements: boolean; onClose: () => void; onChanged: () => void; onPrintStickers?: (seed: BatchStickerSeed) => void;
}) {
  const scope = authScopeKey(useAuthStore(state => state.user)), storageKey = `pharmacy-product-count:${scope}:${locationId}:${medicineId}`;
  const [journal] = useState(() => createPharmacyLocalClient<CountCommand | null>(scope, locationId, `product-count-${medicineId}`, raw => {
    if (raw === null) return null;
    const command = raw as CountCommand;
    if (!/^[a-zA-Z0-9_-]{8,100}$/.test(command?.key || "") || command.input?.medicineId !== medicineId || command.input.clientRequestId !== command.key ||
      ![command.input.expectedRevision, command.input.expectedQuantity, command.input.newQuantity].every(n => Number.isSafeInteger(n) && n >= 0)) throw Error("Saved physical count needs review");
    return command;
  }));
  const [data, setData] = useState<StockState | null>(null), [cursor, setCursor] = useState<string>(), [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [selected, setSelected] = useState(""), [quantity, setQuantity] = useState(""), [reason, setReason] = useState("physical_audit"), [notes, setNotes] = useState("");
  const [canRetry, setCanRetry] = useState(false), [staleCount, setStaleCount] = useState(false);
  const [pending, setPending] = useState<string | null>(null), [result, setResult] = useState<Movement | null>(null), [ready, setReady] = useState(false), [durable, setDurable] = useState(false);
  const [history, setHistory] = useState<Movement[]>([]), [nextRevision, setNextRevision] = useState<number | null>(null), [historyError, setHistoryError] = useState("");
  const [coldBatchId, setColdBatchId] = useState<string | null>(null), [coldTemp, setColdTemp] = useState("12"), [coldMin, setColdMin] = useState("2"), [coldMax, setColdMax] = useState("8"), [coldNotes, setColdNotes] = useState(""), [coldNotice, setColdNotice] = useState("");
  const alive = useRef(true), lock = useRef(false), command = useRef<CountCommand | null>(null), begin = useLatestRead(), historyRead = useLatestRead();
  const current = useCallback(() => alive.current && authScopeKey(useAuthStore.getState().user) === scope, [scope]);
  useEffect(() => { alive.current = true; void journal.load().then(saved => { if (!current()) return; command.current = saved.value; setCanRetry(Boolean(saved.value)); setDurable(saved.durable); setPending(sessionStorage.getItem(storageKey) || saved.value?.key || null); setReady(true); }).catch(e => { if (current()) setError(errorMessage(e)); }); return () => { alive.current = false; }; }, [journal, storageKey, current]);
  const load = useCallback(async () => {
    const request = begin(); setLoading(true); setError("");
    try { const response = await api.get(`/pharmacy/medicines/${medicineId}/stock-state`, { params: { locationId, ...(cursor ? { cursor } : {}) }, signal: request.signal });
      const value = response.data?.data as StockState;
      if (value?.medicineId !== medicineId || value.locationId !== locationId || !Array.isArray(value.batches) || value.batches.length > 25 || !Number.isSafeInteger(value.stockRevision)) throw Error("Stock snapshot needs review");
      if (request.isCurrent() && current()) { setData(value); setSelected(""); setQuantity(""); }
    } catch (e) { if (request.isCurrent() && current()) { setData(null); setError(errorMessage(e)); } } finally { if (request.isCurrent() && current()) setLoading(false); }
  }, [begin, current, cursor, locationId, medicineId]);
  useEffect(() => { let active = true; void Promise.resolve().then(() => { if (active) void load(); }); return () => { active = false; }; }, [load]);
  async function movements(beforeRevision?: number) {
    const request = historyRead(); setHistoryError("");
    try { const response = await api.get(`/pharmacy/medicines/${medicineId}/stock-movements`, { params: { locationId, limit: 25, ...(beforeRevision !== undefined ? { beforeRevision } : {}) }, signal: request.signal });
      if (request.isCurrent() && current()) { setHistory(response.data.data.movements); setNextRevision(response.data.data.nextBeforeRevision); }
    } catch (e) { if (request.isCurrent() && current()) setHistoryError(errorMessage(e)); }
  }
  async function submitColdChain(batchId: string) {
    if (!current() || lock.current || !canAdjust) return;
    lock.current = true; setBusy(true); setError(""); setColdNotice("");
    try {
      const res = await api.post(`/pharmacy/batches/${encodeURIComponent(batchId)}/cold-chain-excursion`, {
        locationId,
        temperatureCelsius: Number(coldTemp),
        minAllowedCelsius: Number(coldMin),
        maxAllowedCelsius: Number(coldMax),
        ...(coldNotes.trim() ? { notes: coldNotes.trim() } : {}),
      });
      const out = res.data?.data as { outOfRange?: boolean; status?: string };
      if (current()) {
        setColdNotice(out?.outOfRange ? `Out-of-range temperature (${coldTemp}°C): batch quarantined (${out.status}).` : `In-range cold-chain check (${coldTemp}°C) recorded.`);
        setColdBatchId(null);
        setColdNotes("");
        onChanged();
        await load();
      }
    } catch (e) {
      if (current()) setError(errorMessage(e));
    } finally {
      lock.current = false;
      if (current()) setBusy(false);
    }
  }
  async function recover() {
    if (!pending || lock.current || !current()) return; lock.current = true; setBusy(true); setError("");
    try { const response = await api.get(`/pharmacy/medicines/${medicineId}/stock-adjustments/${pending}`, { params: { locationId } }); if (current()) setResult(response.data.data.movement); }
    catch (e) { if (current()) setError(errorMessage(e)); } finally { lock.current = false; if (current()) setBusy(false); }
  }
  async function count(event: React.FormEvent) {
    event.preventDefault(); if (!current() || lock.current || !canAdjust || !data || !ready || !durable || result) return;
    lock.current = true; setBusy(true); setError("");
    try {
      if (pending && !command.current) throw Error("Recover the original count before submitting another adjustment.");
      const batch = data.batches.find(lot => lot.id === selected);
      if (!command.current) {
        if (data.batches.length && !batch || !/^\d+$/.test(quantity) || !Number.isSafeInteger(Number(quantity)) || notes.trim().length < 3) throw Error("Select the exact batch, count its base units and record a count/disposal reference.");
        const key = crypto.randomUUID(); command.current = { key, input: { medicineId, ...(batch ? { batchId: batch.id } : {}), expectedRevision: data.stockRevision, expectedQuantity: batch?.quantity ?? data.stockQuantity,
          newQuantity: Number(quantity), clientRequestId: key, reason, notes: notes.trim() } };
        const saved = await journal.save(command.current);
        if (!saved.durable) { setDurable(false); throw Error("The physical count was not sent. Durable recovery storage is unavailable; restore browser storage first."); }
        setPending(key); setCanRetry(true); sessionStorage.setItem(storageKey, key);
      }
      const response = await api.post("/pharmacy/adjust-stock", command.current.input, { headers: { "Idempotency-Key": command.current.key } });
      if (current()) { setResult(response.data.data.movement); onChanged(); }
    } catch (e) { if (current()) { setError(errorMessage(e)); setStaleCount((e as { response?: { data?: { details?: { code?: string } } } })?.response?.data?.details?.code === "STOCK_COUNT_STALE"); } } finally { lock.current = false; if (current()) setBusy(false); }
  }
  async function recount() {
    if (!staleCount || busy || !current()) return;
    try { const saved = await journal.save(null); if (!saved.durable) throw Error("Restore durable storage before clearing the rejected count."); sessionStorage.removeItem(storageKey); command.current = null; setPending(null); setCanRetry(false); setStaleCount(false); setNotes(""); await load(); }
    catch (e) { if (current()) setError(errorMessage(e)); }
  }
  async function acknowledge() {
    if (!result || busy) return;
    try { await journal.save(null); sessionStorage.removeItem(storageKey); command.current = null; setPending(null); setCanRetry(false); setResult(null); setNotes(""); onChanged(); void load(); }
    catch (e) { setError(errorMessage(e)); }
  }
  return <Modal open presentation="sheet" title="Batches, stock and movement history" description={data?.name} onClose={onClose} busy={busy} size="lg"><div className="space-y-4">
    {error && <Alert variant="error" title="Stock needs attention">{error}</Alert>}
    {coldNotice && <Alert variant="info" title="Cold-chain audit recorded">{coldNotice}</Alert>}
    {loading && <div role="status" className="flex items-center gap-2 py-2 text-xs text-text-secondary"><Spinner size="sm" /><span>Loading current stock…</span></div>}
    {pending && <Alert variant={result ? "success" : "warning"} title={result ? "Stock adjustment confirmed" : "Check original physical count"}><p className="break-all font-mono text-xs">Reference {pending}</p>{result ? <div className="mt-2 space-y-2"><p className="text-xs">Revision {result.revision}: {result.beforeQuantity} → {result.afterQuantity}</p><Button size="sm" disabled={busy} onClick={() => { void acknowledge(); }}>Done with this count</Button></div> : <div className="mt-2 flex flex-wrap gap-2"><Button size="sm" disabled={busy || !canReadMovements} onClick={() => { void recover(); }}>Check count result</Button>{staleCount && <Button size="sm" disabled={busy} onClick={() => { void recount(); }}>Reload stock and recount rejected adjustment</Button>}{canRetry && canAdjust && !staleCount && <Button size="sm" disabled={busy} onClick={() => { void count({ preventDefault() {} } as React.FormEvent); }}>Retry same count</Button>}</div>}</Alert>}
    {data && <>
      <div className="rounded-xl border border-border/70 bg-surface-alt/40 p-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="text-xs font-medium text-text-secondary">Physical stock</span>
          <strong className="text-base font-semibold tabular-nums text-text">{data.stockQuantity} {data.unitDefinition?.baseUnit || "units"}</strong>
        </div>
        {data.totals && (
          <dl className="mt-2.5 grid grid-cols-2 gap-2 border-t border-border/60 pt-2.5 text-xs sm:grid-cols-4">
            <div><dt className="text-text-secondary">Saleable</dt><dd className="font-semibold tabular-nums text-text">{data.totals.saleable}</dd></div>
            <div><dt className="text-text-secondary">Quarantined</dt><dd className="font-semibold tabular-nums text-text">{data.totals.quarantined}</dd></div>
            <div><dt className="text-text-secondary">Expired</dt><dd className="font-semibold tabular-nums text-text">{data.totals.expired}</dd></div>
            <div><dt className="text-text-secondary">Held</dt><dd className="font-semibold tabular-nums text-text">{data.totals.held}</dd></div>
          </dl>
        )}
      </div>
      {data.review && <Alert variant="warning" title="Reconciliation required">{data.review}</Alert>}
      <div className="space-y-2">{data.batches.map(lot => <article className="space-y-1.5 rounded-xl border border-border bg-surface p-3" key={lot.id}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <strong className="text-xs font-semibold text-text">{lot.batchNumber}</strong>
            <Badge variant={lot.status === "active" ? "success" : "warning"} size="sm">{lot.status}</Badge>
            {lot.saleBlocked && <Badge variant="warning" size="sm">Sale hold</Badge>}
            {lot.mrp === undefined && <Badge variant="warning" size="sm">Missing MRP</Badge>}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold tabular-nums text-text">{lot.quantity} {data.unitDefinition?.baseUnit}</span>
            {canAdjust && lot.status === "active" && (
              <Button size="xs" variant="outline" onClick={() => setColdBatchId(coldBatchId === lot.id ? null : lot.id)}>
                Cold-chain
              </Button>
            )}
            {onPrintStickers && <Button size="xs" variant="outline" onClick={() => onPrintStickers({ medicineId: data.medicineId, batchNumber: lot.batchNumber, expiry: lot.printedExpiry || lot.expiryDate.slice(0, 7), sellingPricePaise: Math.round(lot.sellingPrice * 100), mrpPaise: lot.mrp !== undefined ? Math.round(lot.mrp * 100) : undefined, copies: Math.max(1, Math.min(lot.quantity || 1, 25)) })}>Print stickers</Button>}
          </div>
        </div>
        <p className="text-xs text-text-secondary tabular-nums">Expiry {lot.printedExpiry || dateLabel(lot.expiryDate)} · Selling {money(lot.sellingPrice)} · MRP {lot.mrp === undefined ? "Missing: counter billing blocked" : money(lot.mrp)}{lot.purchaseCost !== undefined ? ` · Cost ${money(lot.purchaseCost)}` : ""}</p>
        {coldBatchId === lot.id && (
          <div className="mt-2 grid grid-cols-1 gap-2 rounded-lg border border-border/70 bg-surface-alt/40 p-2 sm:grid-cols-5 sm:items-end">
            <Input size="sm" label="Temp (°C)" type="number" step="0.1" value={coldTemp} onChange={e => setColdTemp(e.target.value)} />
            <Input size="sm" label="Min (°C)" type="number" step="0.1" value={coldMin} onChange={e => setColdMin(e.target.value)} />
            <Input size="sm" label="Max (°C)" type="number" step="0.1" value={coldMax} onChange={e => setColdMax(e.target.value)} />
            <Input size="sm" label="Notes" value={coldNotes} maxLength={240} onChange={e => setColdNotes(e.target.value)} />
            <Button size="sm" variant="primary" disabled={busy} onClick={() => { void submitColdChain(lot.id); }}>Log check</Button>
          </div>
        )}
      </article>)}</div>
      <div className="flex flex-wrap gap-2"><Button size="xs" variant="outline" disabled={busy || loading} onClick={() => { if (cursor) setCursor(undefined); else void load(); }}>First batch page</Button>{data.nextCursor && <Button size="xs" variant="outline" disabled={busy || loading} onClick={() => setCursor(data.nextCursor!)}>Next batch page</Button>}</div>
      {canAdjust && !pending && <form onSubmit={event => { void count(event); }} className="space-y-3 rounded-xl border border-border p-3"><h3 className="text-xs font-semibold text-text">Record a physical count or disposal</h3><p className="text-xs text-text-secondary">Count actual base units. Quarantined goods can only be reduced through a referenced disposal; this never releases them for sale.</p>
        {!durable && ready && <Alert variant="warning" title="Local recovery storage required">Allow durable browser storage before submitting a physical adjustment.</Alert>}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {!!data.batches.length && <Select size="sm" label="Count batch" value={selected} onChange={e => { setSelected(e.target.value); setQuantity(""); }} options={[{ value: "", label: "Choose the exact batch" }, ...data.batches.map(lot => ({ value: lot.id, label: `${lot.batchNumber} · ${lot.status} · ${lot.quantity} units` }))]} />}
          <Input size="sm" label="Actual units remaining" type="number" min="0" step="1" value={quantity} onChange={e => setQuantity(e.target.value)} required />
          <Select size="sm" label="Stock adjustment reason" value={reason} onChange={e => setReason(e.target.value)} options={[{ value: "physical_audit", label: "Physical count correction" }, { value: "damaged", label: "Damaged goods disposal" }, { value: "expired", label: "Expired goods disposal" }, { value: "other", label: "Other reviewed correction" }]} />
          <Input size="sm" label="Count / disposal source reference" minLength={3} maxLength={500} value={notes} onChange={e => setNotes(e.target.value)} required />
        </div>
        <div className="flex justify-end"><Button size="sm" type="submit" loading={busy} disabled={!durable || !ready || loading}>Confirm physical adjustment</Button></div>
      </form>}
    </>}
    {canReadMovements && <section className="space-y-2.5 border-t border-border/70 pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-text">Stock movements</h3>
        <Button size="xs" variant="outline" disabled={busy} onClick={() => { void movements(); }}>Show latest movements</Button>
      </div>
      {historyError && <Alert variant="error" title="Movement history unavailable">{historyError}</Alert>}
      {history.length > 0 && (
        <ul className="divide-y divide-border/60 rounded-xl border border-border/70 bg-surface">
          {history.map(row => (
            <li key={row._id} className="space-y-1 px-3 py-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="neutral" size="sm">{row.kind.replaceAll("_", " ")}</Badge>
                  <strong className="tabular-nums text-text">Rev {row.revision}: {row.beforeQuantity} → {row.afterQuantity}</strong>
                  {row.wholesaleSupply && (row.wholesaleSupply.freeQuantity > 0 || row.wholesaleSupply.schemeLabel) && (
                    <Badge variant="primary" size="sm">Billed {row.wholesaleSupply.billedQuantity} + Free {row.wholesaleSupply.freeQuantity}{row.wholesaleSupply.schemeLabel ? ` (${row.wholesaleSupply.schemeLabel})` : ""}</Badge>
                  )}
                </div>
                <span className="text-[11px] text-text-secondary">{dateLabel(row.createdAt)}</span>
              </div>
              {row.notes && <p className="text-[11px] text-text-secondary">{row.notes}</p>}
            </li>
          ))}
        </ul>
      )}
      {nextRevision !== null && <Button size="xs" variant="outline" onClick={() => { void movements(nextRevision); }}>Older movements</Button>}
    </section>}
  </div></Modal>;
}
