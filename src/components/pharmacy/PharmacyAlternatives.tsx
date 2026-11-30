"use client";
import { useEffect, useState } from "react";
import { Alert, Badge, Button, Spinner } from "@/components/ui";
import Modal from "@/components/queue/QueueDialog";
import { useLatestRead } from "@/hooks/useLatestRead";
import api from "@/lib/api";
import type { CounterProduct } from "@/lib/pharmacyCounter";
import { money } from "./pharmacyWorkspace";
import styles from "./PharmacyWorkspace.module.css";
type Product = CounterProduct & { dosageForm: string };
type Comparison = { locationId: string; source: Product; items: Product[]; nextCursor: string | null; basis: string };
export function PharmacyAlternatives({ medicineId, locationId, onClose }: { medicineId: string; locationId: string; onClose: () => void }) {
  const begin = useLatestRead(), [page, setPage] = useState<Comparison | null>(null), [cursor, setCursor] = useState<string | undefined>(), [error, setError] = useState(""), [busy, setBusy] = useState(true), [retry, setRetry] = useState(0);
  useEffect(() => {
    const request = begin(); setBusy(true); setPage(null); setError("");
    void api.get(`/pharmacy/medicines/${medicineId}/alternatives`, { params: { locationId, cursor }, signal: request.signal }).then(response => {
      const result = response.data?.data as Comparison;
      if (!result || result.locationId !== locationId || result.source?.id !== medicineId || !Array.isArray(result.items) || result.items.length > 25 || typeof result.basis !== "string" || result.nextCursor !== null && !/^[a-f\d]{24}$/i.test(result.nextCursor) || result.items.some(row => !row.id || !row.name || !row.genericName || !row.strength || !row.dosageForm || !Number.isSafeInteger(row.stockQuantity))) throw Error("Comparison could not be confirmed");
      if (request.isCurrent()) setPage(result);
    }).catch(failure => { if (request.isCurrent()) setError(failure?.response?.data?.message || failure.message || "Comparison is unavailable"); }).finally(() => { if (request.isCurrent()) setBusy(false); });
  }, [begin, medicineId, locationId, cursor, retry]);
  return <Modal fitContent open presentation="sheet" title="Compare medicine brands" size="lg" onClose={onClose} footer={page && (cursor || page.nextCursor) ? <>{cursor && <Button size="sm" variant="outline" onClick={() => setCursor(undefined)}>First comparison page</Button>}{page.nextCursor && <Button size="sm" onClick={() => setCursor(page.nextCursor!)}>Next comparison page</Button>}</> : undefined}><section className={styles.list} aria-label="Medicine comparison">
    {busy && <div role="status" className="flex items-center gap-2 py-4 text-xs text-text-secondary"><Spinner size="sm" /><span>Checking matching medicines...</span></div>}
    {error && <Alert variant="error" title="Comparison unavailable" action={<Button size="sm" variant="outline" onClick={() => setRetry(value => value + 1)}>Retry comparison</Button>}>{error}</Alert>}
    {page && <>
      <div className="space-y-1 rounded-xl border border-border/70 bg-surface-alt/40 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-text">{page.source.name}</h3>
          <Badge variant="neutral" size="sm">{page.source.strength} · {page.source.dosageForm}</Badge>
        </div>
        <p className="text-xs text-text-secondary">{page.source.genericName} · {page.basis}</p>
      </div>
      {!page.items.length && <p className="py-4 text-center text-xs text-text-secondary">No exact matches on this candidate page.</p>}
      <div className="space-y-2">{page.items.map(product => <article className="space-y-1.5 rounded-xl border border-border bg-surface p-3" key={product.id}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <strong className="text-xs font-semibold text-text">{product.name}</strong>
            <p className="text-[11px] text-text-secondary">{product.manufacturer || "Manufacturer not recorded"} · {product.strength} · {product.dosageForm}</p>
          </div>
          <Badge variant={product.stockQuantity > 0 ? "success" : "warning"} size="sm">Stock {product.stockQuantity}</Badge>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-secondary tabular-nums">
          <span>{product.retailPricePaise === undefined ? "Price checked at billing" : `${money(product.retailPricePaise / 100)} per ${product.unitDefinition?.baseUnit}`}</span>
          <span>·</span>
          <span>{product.rackLocation ? `Rack ${product.rackLocation}` : "Rack not recorded"}</span>
        </div>
        {product.saleBlocked && <p className="rounded-md bg-warning-subtle px-2 py-1 text-[11px] font-medium text-text">Sale hold: {product.saleBlockReason}</p>}
      </article>)}</div>
    </>}
  </section></Modal>;
}
