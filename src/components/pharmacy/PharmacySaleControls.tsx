"use client";
import { useEffect, useRef, useState } from "react";
import { Alert, Badge, Button, Checkbox, Input, Select, Spinner } from "@/components/ui";
import Modal from "@/components/queue/QueueDialog";
import { useLatestRead } from "@/hooks/useLatestRead";
import { useAuthStore } from "@/store/authStore";
import { authScopeKey } from "@/lib/authScope";
import { hasPharmacySettingsAccess } from "@/lib/pharmacyCapabilities";
import { apiErrorMessage } from "@/lib/apiError";
import { readPharmacySaleControls, savePharmacySaleControl, readRecallImpact, type RecallImpact, type PharmacySaleControls as Controls } from "@/lib/pharmacySaleControls";
import { PharmacyRecallWorkspace } from "./PharmacyRecallWorkspace";

interface Props { medicineId: string; locationId: string; onClose: () => void; onChanged: () => void }
export function PharmacySaleControls(props: Props) {
  const scope = authScopeKey(useAuthStore(state => state.user));
  return <ControlSession key={`${scope}:${props.locationId}:${props.medicineId}`} {...props} />;
}
function ControlSession({ medicineId, locationId, onClose, onChanged }: Props) {
  const user = useAuthStore(state => state.user), scope = authScopeKey(user), canManage = hasPharmacySettingsAccess(user);
  const [data, setData] = useState<Controls | null>(null), [cursor, setCursor] = useState<string>(), [reload, setReload] = useState(0), [loading, setLoading] = useState(true);
  const [impact, setImpact] = useState<RecallImpact | null>(null), [impactBusy, setImpactBusy] = useState(false), [impactError, setImpactError] = useState(""), [impactCursor, setImpactCursor] = useState<string>();
  const [followUp, setFollowUp] = useState<{ medicineId: string; locationId: string } | null>(null);
  const impactRead = useLatestRead();
  const [target, setTarget] = useState("product"), [reason, setReason] = useState(""), [reference, setReference] = useState(""), [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [recallConsoleOpen, setRecallConsoleOpen] = useState(false);
  const beginRead = useLatestRead(), lock = useRef(false), alive = useRef(true);
  const current = () => alive.current && authScopeKey(useAuthStore.getState().user) === scope;
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    const request = beginRead();
    readPharmacySaleControls(medicineId, locationId, cursor, request.signal).then(value => { if (request.isCurrent()) setData(value); })
      .catch(failure => { if (request.isCurrent()) setError(apiErrorMessage(failure, "Sale controls could not be loaded.")); })
      .finally(() => { if (request.isCurrent()) setLoading(false); });
    return () => { beginRead(); };
  }, [medicineId, locationId, cursor, reload, beginRead]);
  const selected = target === "product" ? data?.saleControl : data?.batches.find(lot => lot.id === target)?.saleControl;
  const blocked = selected?.blocked === true;
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!data || !canManage || !confirmed || lock.current || !current() || target !== "product" && !data.batches.some(lot => lot.id === target)) return;
    lock.current = true; setBusy(true); setError(""); setNotice("");
    try {
      const result = await savePharmacySaleControl(target === "product" ? "product" : "batch", target === "product" ? medicineId : target, locationId,
        { expectedRevision: selected?.revision || 0, blocked: !blocked, reason: reason.trim(), reviewReference: reference.trim(), confirmed: true });
      if (current()) { setData(null); setConfirmed(false); setReason(""); setReference(""); setNotice(result.offlineNotice || (blocked ? "Sale hold released. Other product, batch, expiry and dispensing checks still apply." : "Sale hold saved. Physical stock and historical bills are unchanged.")); setLoading(true); setReload(value => value + 1); onChanged(); }
    } catch (failure) { if (current()) { setData(null); setConfirmed(false); setError(`${apiErrorMessage(failure, "Sale control could not be confirmed.")} Reload its current result before retrying.`); } }
    finally { lock.current = false; if (current()) setBusy(false); }
  }
  async function trace(cursor?: string, supplyCursor?: string) {
    if (!current() || !canManage) return; const request = impactRead(); setImpactBusy(true); setImpactError("");
    try { const result = await readRecallImpact(medicineId, locationId, { ...(target !== "product" ? { batchId: target } : {}), ...(cursor ? { cursor } : {}), ...(supplyCursor ? { supplyCursor } : {}) }, request.signal); if (request.isCurrent() && current()) { setImpact(result); setImpactCursor(cursor); } }
    catch (e) { if (request.isCurrent() && current()) { setImpact(null); setImpactError(apiErrorMessage(e, "Recall impact could not be confirmed")); } }
    finally { if (request.isCurrent() && current()) setImpactBusy(false); }
  }
  if (recallConsoleOpen && data) return <PharmacyRecallWorkspace locationId={locationId} medicineId={medicineId} productName={data.name} batches={data.batches} canManage={canManage} onClose={() => setRecallConsoleOpen(false)} onChanged={() => { setLoading(true); setReload(value => value + 1); onChanged(); }} />;
  if (followUp) return <PharmacySaleControls {...followUp} onClose={() => { setFollowUp(null); setImpact(null); }} onChanged={onChanged} />;
  return <Modal fitContent open presentation="sheet" title="Product and batch sale holds" description={data?.name} onClose={onClose} busy={busy} size="lg">
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-border/70 bg-surface-alt/40 p-3">
        <p className="min-w-0 flex-1 text-xs leading-relaxed text-text-secondary">Block the exact product or batch after reviewing your source. These controls do not change stock counts, classify a medicine as legally banned, or replace physical quarantine.</p>
        <Button size="xs" variant="outline" disabled={busy || loading} onClick={() => { setLoading(true); setData(null); setConfirmed(false); setError(""); setReload(value => value + 1); }}>Reload sale controls</Button>
      </div>
      {error && <Alert variant="error" title="Sale controls need attention">{error}</Alert>}
      {notice && <Alert variant="info" title="Sale control saved">{notice}</Alert>}
      {loading && <div role="status" className="flex items-center gap-2 py-2 text-xs text-text-secondary"><Spinner size="sm" /><span>Loading sale controls…</span></div>}
      {data && <form onSubmit={save} className="space-y-3 rounded-xl border border-border bg-surface p-3"><fieldset disabled={busy || !canManage} className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div className="min-w-0 flex-1"><Select size="sm" label="Apply to" value={target} options={[{ value: "product", label: "Whole product — all batches" }, ...data.batches.map(lot => ({ value: lot.id, label: `${lot.batchNumber} · ${lot.status}${lot.saleControl?.blocked ? " · On hold" : ""}` }))]} onChange={event => { impactRead(); setImpact(null); setImpactError(""); setImpactBusy(false); setTarget(event.target.value); setConfirmed(false); }} /></div>
          <Badge variant={blocked ? "warning" : "neutral"}>{blocked ? "Sale hold active" : "No sale hold on this selection"}</Badge>
        </div>
        {selected && <p className="rounded-lg bg-surface-alt/40 px-2.5 py-2 text-xs text-text-secondary">{selected.reason} · Reference: <strong className="font-medium text-text">{selected.reviewReference}</strong> · {new Date(selected.changedAt).toLocaleString()}</p>}
        {target !== "product" && data.saleControl?.blocked && <Alert variant="warning" title="Product-wide hold active">The whole product is also blocked. Releasing this batch hold will not release the product hold.</Alert>}
        {canManage && <><div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><Input size="sm" label="Reason for this action" required minLength={3} maxLength={500} value={reason} onChange={event => { setReason(event.target.value); setConfirmed(false); }} />
          <Input size="sm" label="Source / review reference" required minLength={3} maxLength={200} value={reference} onChange={event => { setReference(event.target.value); setConfirmed(false); }} /></div>
          <Checkbox label={`I verified the exact selection and intend to ${blocked ? "release" : "apply"} this sale hold`} checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
          <div className="flex justify-end"><Button size="sm" type="submit" disabled={!confirmed || loading} loading={busy}>{blocked ? "Release sale hold" : "Stop selling selection"}</Button></div></>}
      </fieldset></form>}
      {data && (cursor || data.nextCursor) && <div className="flex gap-2">{cursor && <Button size="xs" variant="outline" disabled={busy} onClick={() => { setTarget("product"); setConfirmed(false); setData(null); setLoading(true); setCursor(undefined); }}>First batch page</Button>}{data.nextCursor && <Button size="xs" variant="outline" disabled={busy} onClick={() => { setTarget("product"); setConfirmed(false); setLoading(true); setCursor(data.nextCursor!); setData(null); }}>More batches</Button>}</div>}
      {canManage && <section className="space-y-3 border-t border-border/70 pt-3"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-xs font-semibold text-text">Cross-branch recall trace</h3><div className="flex flex-wrap gap-2"><Button size="xs" variant="outline" disabled={busy || loading || impactBusy} onClick={() => { void trace(); }}>Review recall impact across branches</Button><Button size="xs" variant="secondary" disabled={busy || loading || !data} onClick={() => setRecallConsoleOpen(true)}>Closed-loop recalls</Button></div></div>{impactError && <Alert variant="error" title="Recall trace unavailable">{impactError}</Alert>}{impactBusy && <div role="status" className="flex items-center gap-2 text-xs text-text-secondary"><Spinner size="sm" /><span>Loading recall impact...</span></div>}{impact && <div className="space-y-3"><p className="text-xs text-text-secondary">{impact.coverage}</p>{impact.batchNumber && <p className="text-xs text-text-secondary">Printed batch: <strong className="text-text">{impact.batchNumber}</strong>. Verify the same manufacturer/product before taking action.</p>}<div className="space-y-2">{impact.products.map(row => <article key={row.medicineId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border p-3 text-xs"><div className="min-w-0"><strong>{row.branch} | {row.name}</strong><p className="text-text-secondary">{row.match} | {row.physicalUnits} physical units in matching lots | {row.archived ? "Archived: history retained" : row.blocked ? "Product hold active" : "Review hold status"}</p></div><Button size="xs" variant="outline" disabled={row.archived || row.medicineId === medicineId && row.locationId === locationId} onClick={() => setFollowUp({ medicineId: row.medicineId, locationId: row.locationId })}>Review exact product / batch holds</Button></article>)}</div>{impact.nextCursor && <Button size="xs" variant="outline" disabled={impactBusy} onClick={() => { void trace(impact.nextCursor!); }}>More matching products</Button>}<h4 className="text-xs font-semibold text-text">Retained retail supply trace</h4>{!impact.canTraceBills ? <p className="text-xs text-text-secondary">Sales-read permission is required to trace saved bills.</p> : !impact.supplies.length ? <p className="text-xs text-text-secondary">No matching retained retail supplies on this page.</p> : <ul className="divide-y divide-border/60 rounded-xl border border-border/70 text-xs">{impact.supplies.map(row => <li className="flex flex-wrap items-center justify-between gap-2 px-3 py-2" key={row.id}><span className="font-mono text-[11px]">{row.invoiceNumber || "Saved bill"}</span><span className="text-text-secondary">{new Date(row.suppliedAt).toLocaleString()} · {row.lines.reduce((sum, line) => sum + line.quantity, 0)} matched supplied units</span></li>)}</ul>}{impact.nextSupplyCursor && <Button size="xs" variant="outline" disabled={impactBusy} onClick={() => { void trace(impactCursor, impact.nextSupplyCursor!); }}>Next affected bills</Button>}<p className="text-xs text-text-secondary">Review each exact branch product/batch with the existing hold form. Nothing is blocked, returned or refunded automatically.</p></div>}</section>}
      {!canManage && <p className="text-xs text-text-secondary">An organization administrator must change sale holds.</p>}
      <p className="text-xs text-text-secondary">A disconnected billing PC cannot receive a new hold until it reconnects. Contact its operator immediately. Hold release requires closing any original offline session.</p>
    </div>
  </Modal>;
}
