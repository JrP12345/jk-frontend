"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Search, ArrowRight, Info } from "lucide-react";
import { Alert, Badge, Button, Card, Input, Select, Checkbox, Modal, Spinner, Table } from "@/components/ui";
import { authScopeKey, referenceOwnerKey } from "@/lib/authScope";
import { apiErrorMessage } from "@/lib/apiError";
import { useAuthStore } from "@/store/authStore";
import { useLatestRead } from "@/hooks/useLatestRead";
import { returnInvoicePage, readReturnSource, previewReturn, submitReturn, recoverReturn, type ReturnSource, type ReturnQuote, type ReturnCommit, type ReturnResult } from "@/lib/pharmacyReturns";
import type { InvoiceSummary } from "@/lib/pharmacyCollections";
import { money } from "./pharmacyWorkspace";
import { PharmacyReturnDocumentButton } from "./PharmacyReturnDocumentButton";
import { PharmacyUnlinkedExpiryReturnModal } from "./PharmacyUnlinkedExpiryReturnModal";

const message = (failure: unknown) => apiErrorMessage(failure, "Return could not be confirmed. Keep the same reference.");
type Reference = { key: string; invoiceId: string };
function readReference(storageKey: string): Reference | null { const value = sessionStorage.getItem(storageKey); if (!value) return null; const ref = JSON.parse(value); if (!ref || !/^[a-zA-Z0-9_-]{8,100}$/.test(ref.key) || typeof ref.invoiceId !== "string" || !ref.invoiceId) throw new Error("Return reference requires review before another posting"); return ref; }
export function PharmacyReturns(props: { initialInvoiceId?: string; locationId: string; canProcess: boolean; canApprove: boolean }) {
  const scope = authScopeKey(useAuthStore(state => state.user)); return <ReturnSession key={`${scope}:${props.locationId}`} {...props} />;
}
function ReturnSession({ initialInvoiceId, locationId, canProcess, canApprove }: { initialInvoiceId?: string; locationId: string; canProcess: boolean; canApprove: boolean }) {
  const user = useAuthStore(state => state.user), scope = authScopeKey(user), storageKey = `pharmacy-return:${referenceOwnerKey(user)}:${locationId}`;
  const [initial] = useState(() => { try { return { ref: readReference(storageKey), error: "" }; } catch (failure) { return { ref: null, error: message(failure) }; } });
  const [pending, setPending] = useState(initial.ref), [error, setError] = useState(initial.error), [busy, setBusy] = useState(false), [submitted, setSubmitted] = useState(false), [result, setResult] = useState<ReturnResult | null>(null), [correctable, setCorrectable] = useState(false);
  const [items, setItems] = useState<InvoiceSummary[]>([]), [next, setNext] = useState<string | null>(null), [search, setSearch] = useState(""), [listError, setListError] = useState("");
  const [listLoading, setListLoading] = useState(true), [loadingMore, setLoadingMore] = useState(false), [listVersion, setListVersion] = useState(0), [query, setQuery] = useState("");
  const [detailLoading, setDetailLoading] = useState(false), [reviewingCredit, setReviewingCredit] = useState(false);
  const [source, setSource] = useState<ReturnSource | null>(null), [quote, setQuote] = useState<ReturnQuote | null>(null);
  const [quantities, setQuantities] = useState<Record<string, string>>({}), [billedQuantities, setBilledQuantities] = useState<Record<string, string>>({}), [freeQuantities, setFreeQuantities] = useState<Record<string, string>>({}), [conditions, setConditions] = useState<Record<string, string>>({}), [dispositions, setDispositions] = useState<Record<string, "quarantined" | "restock">>({});
  const [noteKind, setNoteKind] = useState<"gst_credit_note" | "commercial_credit_note">("gst_credit_note");
  const [returnEwbNo, setReturnEwbNo] = useState("");
  const [reason, setReason] = useState(""), [review, setReview] = useState(""), [quarantine, setQuarantine] = useState(false), [inspectionConfirmed, setInspectionConfirmed] = useState(false);
  const [unlinkedOpen, setUnlinkedOpen] = useState(false);
  const alive = useRef(true), lock = useRef(false), revision = useRef(0), frozen = useRef<{ input: ReturnCommit; invoiceId: string; key: string } | null>(null);
  const beginList = useLatestRead(), beginDetail = useLatestRead(), beginQuote = useLatestRead();
  const current = () => alive.current && authScopeKey(useAuthStore.getState().user) === scope;
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const load = useCallback(async (number = "") => {
    const request = beginList(); setListError(""); setListLoading(true); setLoadingMore(false); setItems([]); setNext(null); setQuery(number.trim());
    try { if (!locationId) return; const page = await returnInvoicePage(locationId, number, undefined, request.signal); if (request.isCurrent()) { setItems(page.items); setNext(page.nextCursor); setListVersion(value => value + 1); } }
    catch (failure) { if (request.isCurrent()) setListError(message(failure)); }
    finally { if (request.isCurrent()) setListLoading(false); }
  }, [beginList, locationId]);
  async function loadMore() {
    if (!next || listLoading || loadingMore) return false;
    const request = beginList(); setLoadingMore(true); setListError("");
    try { const page = await returnInvoicePage(locationId, query, next, request.signal); if (!request.isCurrent()) return false; setItems(previous => [...previous, ...page.items.filter(row => !previous.some(existing => existing.id === row.id))]); setNext(page.nextCursor); return true; }
    catch (failure) { if (request.isCurrent()) setListError(message(failure)); return false; }
    finally { if (request.isCurrent()) setLoadingMore(false); }
  }
  useEffect(() => { let active = true; void Promise.resolve().then(() => { if (active) void load(); }); return () => { active = false; }; }, [load]);
  const firstInvoice = useRef(false);
  useEffect(() => { if (!initialInvoiceId || firstInvoice.current || pending && pending.invoiceId !== initialInvoiceId) return; firstInvoice.current = true; const request = beginDetail(); setDetailLoading(true); void readReturnSource(initialInvoiceId, locationId, request.signal).then(value => { if (request.isCurrent()) { setSource(value); setQuantities({}); setBilledQuantities({}); setFreeQuantities({}); setConditions({}); setDispositions({}); setNoteKind(value.isTaxableDocument === false || value.sec34GstExpired ? "commercial_credit_note" : "gst_credit_note"); setQuarantine(false); setInspectionConfirmed(false); setReason("Parcel cancelled or not collected"); } }).catch(e => { if (request.isCurrent()) setError(message(e)); }).finally(() => { if (request.isCurrent()) setDetailLoading(false); }); }, [initialInvoiceId, locationId, pending, beginDetail]);
  function invalidate() { revision.current++; beginQuote(); setReviewingCredit(false); setQuote(null); setError(""); }
  function closeSource() { if (busy) return; beginDetail(); beginQuote(); revision.current++; setDetailLoading(false); setReviewingCredit(false); setSource(null); setQuote(null); }
  async function open(id: string, correction = false) { if (busy || submitted && !correction || pending && pending.invoiceId !== id) return; const request = beginDetail(); invalidate(); setSource(null); setDetailLoading(true); try { const value = await readReturnSource(id, locationId, request.signal); if (request.isCurrent()) { setSource(value); setQuantities({}); setBilledQuantities({}); setFreeQuantities({}); setConditions({}); setDispositions({}); setNoteKind(value.isTaxableDocument === false || value.sec34GstExpired ? "commercial_credit_note" : "gst_credit_note"); setQuarantine(false); setInspectionConfirmed(false); setReason(""); setReview(""); } } catch (failure) { if (request.isCurrent()) setError(message(failure)); } finally { if (request.isCurrent()) setDetailLoading(false); } }
  async function preview() {
    if (!source || !canProcess || busy || submitted || reviewingCredit) return; const request = beginQuote(), version = revision.current; setError(""); setQuote(null); setReviewingCredit(true);
    try {
      const lines: Array<{ sourceLineId: string; sourceBatchId: string; quantity: number; billedQuantity?: number; freeQuantity?: number; condition: string; disposition?: "quarantined" | "restock" }> = [];
      for (const line of source.lines) {
        const id = `${line.sourceLineId}:${line.sourceBatchId}`;
        const cond = conditions[id] || "unknown";
        const disp = dispositions[id];
        if (disp === "restock" && (cond !== "unopened" || line.eligibleForRestock === false || source.inventoryMode === "billing_only")) {
          throw new Error("Only unopened, unexpired, unblocked tracked inventory can be marked for restocking.");
        }
        const hasSchemeFree = Boolean(line.soldFreeQuantity && line.soldFreeQuantity > 0);
        if (hasSchemeFree) {
          const rawBilled = billedQuantities[id] ?? "0";
          const rawFree = freeQuantities[id] ?? "0";
          if (rawBilled === "0" && rawFree === "0") continue;
          if (!/^\d+$/.test(rawBilled) || !/^\d+$/.test(rawFree) || !Number.isSafeInteger(Number(rawBilled)) || !Number.isSafeInteger(Number(rawFree))) {
            throw new Error("Use non-negative whole quantities for billed and free scheme units.");
          }
          const billed = Number(rawBilled), free = Number(rawFree);
          if (billed + free <= 0) continue;
          if (billed > (line.remainingBilledQuantity ?? line.remainingQuantity) || free > (line.remainingFreeQuantity ?? 0)) {
            throw new Error("Use positive whole quantities within the remaining sold lots.");
          }
          lines.push({ sourceLineId: line.sourceLineId, sourceBatchId: line.sourceBatchId, quantity: billed + free, billedQuantity: billed, freeQuantity: free, condition: cond, ...(disp === "restock" ? { disposition: "restock" } : {}) });
        } else {
          const value = quantities[id];
          if (!value || value === "0") continue;
          if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) <= 0 || Number(value) > line.remainingQuantity) {
            throw new Error("Use positive whole quantities within the remaining sold lots.");
          }
          lines.push({ sourceLineId: line.sourceLineId, sourceBatchId: line.sourceBatchId, quantity: Number(value), condition: cond, ...(disp === "restock" ? { disposition: "restock" } : {}) });
        }
      }
      if (lines.length) {
        const sourceByLine = new Map<string, { soldBilled: number; soldFree: number; retBilled: number; retFree: number; addBilled: number; addFree: number }>();
        for (const sLine of source.lines) {
          const prev = sourceByLine.get(sLine.sourceLineId) || { soldBilled: 0, soldFree: 0, retBilled: 0, retFree: 0, addBilled: 0, addFree: 0 };
          prev.soldBilled += sLine.soldBilledQuantity ?? sLine.soldQuantity;
          prev.soldFree += sLine.soldFreeQuantity ?? 0;
          prev.retBilled += sLine.returnedBilledQuantity ?? sLine.returnedQuantity;
          prev.retFree += sLine.returnedFreeQuantity ?? 0;
          sourceByLine.set(sLine.sourceLineId, prev);
        }
        for (const l of lines) {
          const grp = sourceByLine.get(l.sourceLineId);
          if (grp) {
            grp.addBilled += l.billedQuantity ?? l.quantity;
            grp.addFree += l.freeQuantity ?? 0;
          }
        }
        for (const grp of sourceByLine.values()) {
          if (grp.soldFree > 0 && BigInt(grp.retBilled + grp.addBilled) * BigInt(grp.soldFree) > BigInt(grp.retFree + grp.addFree) * BigInt(grp.soldBilled)) {
            throw new Error("Return proportion must include corresponding free scheme units rather than only billed units.");
          }
        }
      }
      const anyQuarantined = lines.some(line => (line.disposition ?? "quarantined") === "quarantined");
      const anyRestock = lines.some(line => line.disposition === "restock");
      if (!lines.length || reason.trim().length < 3 || review.trim().length < 3) throw new Error("Select returned quantities and record actual reason, condition/approval reference and physical quarantine.");
      if (anyQuarantined && !quarantine) throw new Error("Select returned quantities and record actual reason, condition/approval reference and physical quarantine.");
      if (anyRestock && !inspectionConfirmed) throw new Error("Confirm quality inspection of unopened unexpired items before restocking.");
      const value = await previewReturn(source.invoiceId, {
        locationId,
        lines,
        reason: reason.trim(),
        reviewReference: review.trim(),
        ...(anyQuarantined ? { confirmedQuarantine: true as const } : {}),
        ...(anyRestock ? { confirmedInspection: true as const } : {}),
        ...(source.documentVersion === 4 || (source.sec34GstExpired && source.isTaxableDocument) ? { noteKind } : {}),
        ...(returnEwbNo.trim() ? { returnEwbNo: returnEwbNo.trim(), returnEwbMode: "buyer_ewb" as const } : {}),
      }, request.signal);
      if (request.isCurrent() && version === revision.current) setQuote(value);
    } catch (failure) { if (request.isCurrent() && version === revision.current) setError(message(failure)); }
    finally { if (request.isCurrent()) setReviewingCredit(false); }
  }
  async function post(retry = false) {
    if (!current() || lock.current || !canProcess || !canApprove || result || !retry && (!quote || !source)) return;
    lock.current = true; setBusy(true); setError(""); setCorrectable(false); revision.current++;
    try {
      const stored = readReference(storageKey); if ((stored?.key || null) !== (pending?.key || null)) throw new Error("Return reference changed. Check it before another posting.");
      const ref = pending || { key: crypto.randomUUID(), invoiceId: source!.invoiceId }; if (!pending) sessionStorage.setItem(storageKey, JSON.stringify(ref)); setPending(ref);
      const pinned = frozen.current || { input: JSON.parse(JSON.stringify(quote!.issueInput)) as ReturnCommit, invoiceId: ref.invoiceId, key: ref.key }; frozen.current = pinned; setSubmitted(true);
      const value = await submitReturn(pinned.invoiceId, pinned.input, pinned.key); if (current()) { setResult(value); setSource(null); setQuote(null); }
    } catch (failure) { if (current()) { setError(message(failure)); setCorrectable([400, 409].includes((failure as { response?: { status?: number } })?.response?.status || 0)); } }
    finally { lock.current = false; if (current()) setBusy(false); }
  }
  async function recover() { if (!current() || lock.current || !pending) return; lock.current = true; setBusy(true); setError(""); revision.current++; try { const value = await recoverReturn(locationId, pending.key); if (value.invoiceId !== pending.invoiceId) throw new Error("Recovered return invoice needs review"); if (current()) { setResult(value); setSource(null); setQuote(null); } } catch (failure) { if (current()) setError(message(failure)); } finally { lock.current = false; if (current()) setBusy(false); } }
  function done() { if (!result || busy) return; try { if (readReference(storageKey)?.key !== result.requestKey) throw new Error("Return reference changed; recover the saved result"); sessionStorage.removeItem(storageKey); setPending(null); setResult(null); setSubmitted(false); setSource(null); setReason(""); setReview(""); setReturnEwbNo(""); frozen.current = null; setError(""); void load(); } catch (failure) { setError(message(failure)); } }
  const editable = canProcess && !submitted && !result && !busy;
  const recovery = pending && <Alert variant={result ? "success" : "warning"} title={result ? "Return committed" : "Pending return"}>
    {result ? <div className="space-y-3"><p className="text-xs font-medium">{result.noteKind === "commercial_credit_note" ? "Commercial credit note" : "Credit note"} {result.creditNoteNumber}</p><dl className="grid grid-cols-3 gap-3 text-xs">{[{ label: "Credit", value: result.creditedPaise }, { label: "Remaining due", value: result.balancePaise }, { label: "Refund payable", value: result.refundPayablePaise }].map(item => <div key={item.label}><dt>{item.label}</dt><dd className="mt-1 font-semibold tabular-nums">{money(item.value / 100)}</dd></div>)}</dl><p className="text-xs">{result.disposition === "restocked" ? "Verified unopened items were restocked." : result.disposition === "mixed" ? "Verified unopened items were restocked; remaining items are quarantined." : "Returned goods are quarantined."} Refund payouts are recorded separately. {result.noteKind === "commercial_credit_note" ? "Commercial credit only without GST adjustment." : "Tax adjustment needs professional review."}</p><div className="flex flex-wrap items-center gap-2"><PharmacyReturnDocumentButton returnId={result.returnId} creditNoteNumber={result.creditNoteNumber} locationId={locationId} canApprove={canApprove} /><Button size="xs" aria-label="Done with return" disabled={busy} onClick={done}>New return</Button></div></div> : <div className="space-y-2"><p className="break-all text-xs">Reference {pending.key}</p><div className="flex flex-wrap gap-2"><Button size="xs" disabled={busy} onClick={() => { void recover(); }}>Check return result</Button>{submitted && <Button size="xs" disabled={busy || !canApprove} onClick={() => { void post(true); }}>Retry same return</Button>}{(!submitted || correctable) && <Button size="xs" disabled={busy} variant="outline" onClick={() => { frozen.current = null; setSubmitted(false); setCorrectable(false); void open(pending.invoiceId, true); }}>Review original return</Button>}</div></div>}
  </Alert>;
  const reviewDisabled = (row: InvoiceSummary) => busy || detailLoading || submitted || Boolean(pending && pending.invoiceId !== row.id);
  const status = (row: InvoiceSummary) => row.status ? <Badge variant={row.status === "paid" ? "success" : ["unpaid", "partially_paid"].includes(row.status) ? "warning" : "neutral"}>{row.status === "partially_paid" ? "Part paid" : row.status.replaceAll("_", " ")}</Badge> : <span className="text-xs text-text-secondary">Not recorded</span>;
  return <section className="min-w-0 space-y-3" aria-label="Pharmacy sales returns">
    {!source && !detailLoading && <>{error && <Alert variant="error" title="Return needs attention">{error}</Alert>}{recovery}</>}
    <Card padding="none" className="shadow-none" contentClassName="gap-0">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-3 py-3 md:px-4">
        <div>
          <h2 className="text-sm font-semibold text-text md:text-base">Sales returns</h2>
          <p className="mt-1 text-xs text-text-secondary">Find the original bill to review returned items and credit.</p>
        </div>
        {canProcess && (
          <Button size="xs" variant="outline" disabled={busy || !locationId} onClick={() => setUnlinkedOpen(true)}>
            Unlinked Expiry
          </Button>
        )}
      </header>
      <form className="flex items-end gap-2 border-b border-border/60 p-3 md:px-4" onSubmit={event => { event.preventDefault(); void load(search); }}>
        <div className="min-w-0 flex-1 md:max-w-sm"><Input size="sm" label="Bill number" aria-label="Find return invoice number" icon={<Search size={15} aria-hidden="true" />} placeholder="Search by bill number" value={search} onChange={event => setSearch(event.target.value)} maxLength={50} /></div><Button size="xs" type="submit" aria-label="Find return invoice" disabled={listLoading || loadingMore}>Find</Button>
        {query && <Button size="xs" variant="ghost" disabled={listLoading || loadingMore} onClick={() => { setSearch(""); void load(); }}>Clear</Button>}
      </form>
      <Table<InvoiceSummary> key={listVersion} caption="Return invoices" variant="flat" density="compact" fitContent searchable={false} showColumnVisibility={false} pagination defaultRowsPerPage={10} rowsPerPageOptions={[10]} data={items} loading={listLoading || loadingMore} error={listError} onRetry={() => { void load(query); }} hasMore={Boolean(next)} onLoadMore={loadMore} mobileLayout="list"
        columns={[
          { key: "invoiceNumber", header: "Bill", render: row => <span className="text-xs font-medium text-text">{row.invoiceNumber}</span> },
          { key: "customer", header: "Customer", render: row => <span className="text-xs text-text-secondary">{row.customerSnapshot?.name || "Walk-in customer"}</span> },
          { key: "totalAmount", header: "Bill total", align: "right", render: row => <span className="text-xs tabular-nums">{money(row.totalAmount)}</span> },
          { key: "status", header: "Payment", render: status },
          { key: "actions", header: "", align: "right", render: row => <Button size="xs" variant="outline" aria-label={`Review return ${row.invoiceNumber}`} disabled={reviewDisabled(row)} onClick={() => { void open(row.id); }}>Review</Button> },
        ]}
        renderMobileCard={row => <button type="button" aria-label={`Review return ${row.invoiceNumber}`} disabled={reviewDisabled(row)} onClick={() => { void open(row.id); }} className="flex min-h-16 w-full items-center gap-3 px-3 py-3 text-left hover:bg-surface-hover disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus-ring"><span className="min-w-0 flex-1"><strong className="block break-all text-xs font-semibold text-text">{row.invoiceNumber}</strong><span className="mt-0.5 block truncate text-[11px] text-text-secondary">{row.customerSnapshot?.name || "Walk-in customer"}</span></span><span className="shrink-0 text-right"><strong className="mb-1 block text-xs tabular-nums">{money(row.totalAmount)}</strong>{status(row)}</span><ArrowRight size={14} className="shrink-0 text-text-secondary" aria-hidden="true" /></button>}
        emptyMessage={!locationId ? "Choose a location to review returns." : query ? "No bills match this number." : "No bills available for return review."} />
      <p className="flex items-start gap-1.5 border-t border-border/60 px-3 py-2 text-[11px] text-text-secondary md:px-4"><Info size={13} className="mt-0.5 shrink-0" aria-hidden="true" />Returns go into quarantine. Credit notes and refund payments are recorded separately.</p>
    </Card>
    <Modal open={Boolean(source || detailLoading)} title={source ? `Return ${source.invoiceNumber}` : "Review return"} description={source?.customerName} size="xl" presentation="sheet" busy={busy} onClose={closeSource} footer={source && canProcess && (!submitted || busy) ? <div className="flex w-full items-center justify-end gap-2"><Button size="sm" variant={quote ? "outline" : "primary"} className="flex-1 md:flex-none" aria-label="Review source credit" disabled={!editable} loading={reviewingCredit} onClick={() => { void preview(); }}>Review credit</Button>{quote && <Button size="sm" className="flex-1 md:flex-none" aria-label="Approve and post return" disabled={!canApprove || !editable} loading={busy} onClick={() => { void post(); }}>Post return</Button>}</div> : undefined}>
      {detailLoading ? <div role="status" className="flex items-center gap-2 p-3 text-sm"><Spinner size="sm" />Loading original bill…</div> : source && <section className="min-w-0 space-y-4" aria-label="Original return source">
        {error && <Alert variant="error" title="Return needs attention">{error}</Alert>}{recovery}
        <dl className="grid grid-cols-3 gap-3 border-b border-border/60 pb-3 text-xs">{[{ label: "Original total", value: source.totalPaise }, { label: "Previous credits", value: source.creditedPaise }, { label: "Balance due", value: source.balancePaise }].map(item => <div key={item.label}><dt className="text-text-secondary">{item.label}</dt><dd className="mt-1 font-semibold tabular-nums text-text">{money(item.value / 100)}</dd></div>)}</dl>
        {source.inventoryMode === "billing_only" && <p className="rounded-lg bg-surface-alt p-3 text-xs text-text-secondary">Stock was not tracked for this sale. Its return credit will not update inventory.</p>}
        <fieldset disabled={!editable} className="min-w-0 space-y-4"><legend className="mb-2 text-xs font-semibold text-text">Returned items</legend><div className="divide-y divide-border/60">{source.lines.map(line => { const id = `${line.sourceLineId}:${line.sourceBatchId}`; const hasSchemeFree = Boolean(line.soldFreeQuantity && line.soldFreeQuantity > 0); const cond = conditions[id] || "unknown"; const canRestock = cond === "unopened" && line.eligibleForRestock !== false && source.inventoryMode !== "billing_only"; const lineDisp = canRestock ? (dispositions[id] || "quarantined") : "quarantined"; return <fieldset className="grid min-w-0 gap-3 py-3 first:pt-0 md:grid-cols-[minmax(0,1fr)_auto_10rem_10rem] md:items-end" key={id}>
          <div className="min-w-0"><strong className="text-xs font-semibold text-text">{line.description}</strong><p className="mt-1 text-[11px] text-text-secondary">{line.nonLot ? "General merchandise" : <>Batch {line.batchNumber} · Printed expiry {line.expiryValue}</>}{line.scheme?.label ? ` · Scheme ${line.scheme.label}` : ""}{!line.nonLot && line.eligibleForRestock === false ? " · Restock blocked (expired/hold)" : ""}</p><p className="mt-1 text-[11px] text-text-secondary">{hasSchemeFree ? `Sold ${line.soldBilledQuantity}+${line.soldFreeQuantity} · Returned ${line.returnedBilledQuantity ?? 0}+${line.returnedFreeQuantity ?? 0} · Remaining ${line.remainingBilledQuantity ?? line.remainingQuantity}+${line.remainingFreeQuantity ?? 0} ${line.unitSnapshot.baseUnit}` : `Sold ${line.soldQuantity} · Returned ${line.returnedQuantity} · Remaining ${line.remainingQuantity} ${line.unitSnapshot.baseUnit}`}</p></div>
          <div className="grid grid-cols-2 gap-2 md:contents">{hasSchemeFree ? <div className="col-span-2 flex gap-2 md:col-span-1"><Input size="sm" label="Billed qty" aria-label={`Return billed quantity ${line.batchNumber || line.description}`} type="number" min="0" max={line.remainingBilledQuantity ?? line.remainingQuantity} step="1" value={billedQuantities[id] || "0"} onChange={event => { invalidate(); setBilledQuantities(previous => ({ ...previous, [id]: event.target.value })); }} /><Input size="sm" label="Free qty" aria-label={`Return free quantity ${line.batchNumber || line.description}`} type="number" min="0" max={line.remainingFreeQuantity ?? 0} step="1" value={freeQuantities[id] || "0"} onChange={event => { invalidate(); setFreeQuantities(previous => ({ ...previous, [id]: event.target.value })); }} /></div> : <Input size="sm" label="Quantity" aria-label={`Return quantity ${line.batchNumber || line.description}`} type="number" min="0" max={line.remainingQuantity} step="1" value={quantities[id] || "0"} onChange={event => { invalidate(); setQuantities(previous => ({ ...previous, [id]: event.target.value })); }} />}<div className="flex min-w-0 flex-col gap-1.5"><label className="text-xs font-medium text-text" htmlFor={`${id}-condition-trigger`}>Condition</label><Select size="sm" id={`${id}-condition`} aria-label={`Returned condition ${line.batchNumber || line.description}`} value={cond} onChange={event => { invalidate(); const nextCond = event.target.value; setConditions(previous => ({ ...previous, [id]: nextCond })); if (nextCond !== "unopened") setDispositions(prev => ({ ...prev, [id]: "quarantined" })); }} options={["unknown", "unopened", "opened", "damaged", "expired"].map(value => ({ value, label: value.charAt(0).toUpperCase() + value.slice(1) }))} /></div><div className="flex min-w-0 flex-col gap-1.5"><label className="text-xs font-medium text-text" htmlFor={`${id}-disposition-trigger`}>Disposition</label><Select size="sm" id={`${id}-disposition`} aria-label={`Return disposition ${line.batchNumber || line.description}`} value={lineDisp} disabled={!canRestock} onChange={event => { invalidate(); setDispositions(prev => ({ ...prev, [id]: event.target.value as "quarantined" | "restock" })); }} options={[{ value: "quarantined", label: "Quarantine" }, ...(canRestock ? [{ value: "restock", label: "Restock" }] : [])]} /></div></div>
        </fieldset>; })}</div>
          {source.sec34GstExpired && source.isTaxableDocument && (
            <Alert variant="warning" title="CGST Sec 34(2) GST credit deadline passed">
              The 30 Nov statutory deadline ({source.sec34GstDeadline}) to reduce GST output tax on this financial year&apos;s invoice has elapsed. Return credit posts as a Commercial Credit Note without GST adjustment.
            </Alert>
          )}
          {(source.documentVersion === 4 || (source.sec34GstExpired && source.isTaxableDocument)) && (
            <div className="grid gap-3 md:grid-cols-2">
              <Select
                size="sm"
                label="Credit note kind"
                value={noteKind}
                disabled={Boolean(source.sec34GstExpired && source.isTaxableDocument)}
                onChange={event => { invalidate(); setNoteKind(event.target.value as typeof noteKind); }}
                options={
                  source.sec34GstExpired && source.isTaxableDocument
                    ? [{ value: "commercial_credit_note", label: "Commercial Credit Note (Sec 34(2) deadline elapsed)" }]
                    : [
                        { value: "gst_credit_note", label: "GST Credit Note (Sec 34)" },
                        { value: "commercial_credit_note", label: "Commercial Credit Note (No GST adjustment)" },
                      ]
                }
              />
              {source.documentVersion === 4 && (
                <Input
                  size="sm"
                  label="Buyer / Return E-Way Bill No (optional)"
                  placeholder="12-digit EWB for goods return movement"
                  maxLength={12}
                  value={returnEwbNo}
                  onChange={event => { invalidate(); setReturnEwbNo(event.target.value.replace(/\D/g, "").slice(0, 12)); }}
                />
              )}
            </div>
          )}
          <div className="grid gap-3 border-t border-border/60 pt-3 md:grid-cols-2"><Input size="sm" label="Return reason" aria-label="Actual return reason" placeholder="Why are these goods being returned?" value={reason} maxLength={500} onChange={event => { invalidate(); setReason(event.target.value); }} /><Input size="sm" label="Approval / review reference" aria-label="Actual approval/review reference" value={review} maxLength={200} onChange={event => { invalidate(); setReview(event.target.value); }} /></div>
          <Checkbox label="I placed these returned goods in physical quarantine" checked={quarantine} onChange={event => { invalidate(); setQuarantine(event.target.checked); }} />
          {Object.values(dispositions).includes("restock") && (
            <Checkbox label="I inspected returned unopened items and verified unexpired saleable condition for restocking" checked={inspectionConfirmed} onChange={event => { invalidate(); setInspectionConfirmed(event.target.checked); }} />
          )}
        </fieldset>
        {quote && <section aria-label="Reviewed return credit" className="space-y-2 rounded-lg border border-border/70 bg-surface-alt p-3"><div className="flex items-center justify-between gap-3"><h3 className="text-xs font-semibold text-text">Return credit ({quote.noteKind === "commercial_credit_note" ? "Commercial note" : "GST note"})</h3><strong className="text-sm tabular-nums text-text">{money(quote.totals.payablePaise / 100)}</strong></div><dl className="grid grid-cols-3 gap-2 text-[11px] text-text-secondary">{[{ label: "Captured value", value: quote.totals.baseAmountPaise }, ...((quote.totals.igstPaise ?? 0) > 0 ? [{ label: "IGST", value: quote.totals.igstPaise! }] : [{ label: "CGST", value: quote.totals.cgstPaise }, { label: (quote.totals.utgstPaise ?? 0) > 0 ? "UTGST" : "SGST", value: (quote.totals.utgstPaise ?? 0) > 0 ? quote.totals.utgstPaise! : quote.totals.sgstPaise }])].map(item => <div key={item.label}><dt>{item.label}</dt><dd className="mt-0.5 tabular-nums">{money(item.value / 100)}</dd></div>)}</dl><p className="text-[11px] text-text-secondary">Original prices and discounts apply. {quote.disposition === "restocked" ? "Verified unopened items will restock." : quote.disposition === "mixed" ? "Verified unopened items will restock; remaining items stay quarantined." : "Returned stock stays quarantined."} {quote.noteKind === "commercial_credit_note" ? "Commercial credit note issued without GST adjustment." : "Tax adjustment requires professional review."}</p>{!canApprove && <p className="text-xs text-text-secondary">Posting requires a return operator with financial approval authority.</p>}</section>}
        {source.credits.length > 0 && <section className="space-y-2 border-t border-border/60 pt-3" aria-label="Saved return credits"><h3 className="text-xs font-semibold text-text">Previous credit notes</h3>{source.credits.map(credit => <div key={credit.id} className="flex flex-wrap items-center justify-between gap-2 text-xs"><p>{credit.creditNoteNumber} · {money(credit.payablePaise / 100)}</p><PharmacyReturnDocumentButton returnId={credit.returnId} creditNoteNumber={credit.creditNoteNumber} locationId={locationId} canApprove={canApprove} /></div>)}</section>}
      </section>}
    </Modal>
    {unlinkedOpen && (
      <PharmacyUnlinkedExpiryReturnModal
        open={unlinkedOpen}
        locationId={locationId}
        canApprove={canApprove}
        onClose={() => setUnlinkedOpen(false)}
        onSubmitted={() => {
          void load(query);
        }}
      />
    )}
  </section>;
}
