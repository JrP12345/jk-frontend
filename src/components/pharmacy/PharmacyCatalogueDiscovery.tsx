"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Alert, Button, Checkbox, DatePicker, Input, Select, Spinner } from "@/components/ui";
import Modal from "@/components/queue/QueueDialog";
import { useLatestRead } from "@/hooks/useLatestRead";
import { authScopeKey } from "@/lib/authScope";
import { useAuthStore } from "@/store/authStore";
import { adoptCatalogueProduct, searchGlobalProducts, type GlobalCataloguePage, type GlobalCatalogueProduct } from "@/lib/pharmacyGlobalCatalogue";
import { parseReceiptPaise } from "@/lib/pharmacyStockReceipts";
import { validatePharmacyUnits } from "@/lib/pharmacyUnits";
import type { PurchaseProduct } from "@/services/pharmacyPurchase.service";
import styles from "./PharmacyWorkspace.module.css";

interface Props { locationId: string; inventoryMode?: "tracked" | "billing_only"; initialSearch?: string; onClose: () => void; onAdded: (product: PurchaseProduct) => void; onCreateLocal?: () => void; onImportLocal?: () => void }
const message = (error: unknown) => (error as { response?: { data?: { message?: string } } })?.response?.data?.message || (error instanceof Error ? error.message : "Catalogue unavailable");
export function PharmacyCatalogueDiscovery(props: Props) {
  const scope = authScopeKey(useAuthStore(state => state.user));
  return <CatalogueSession key={`${scope}:${props.locationId}`} {...props} />;
}
function CatalogueSession({ locationId, inventoryMode = "tracked", initialSearch = "", onClose, onAdded, onCreateLocal, onImportLocal }: Props) {
  const [search, setSearch] = useState(initialSearch.slice(0, 100)), [cursor, setCursor] = useState<string>();
  const [page, setPage] = useState<GlobalCataloguePage | null>(null), [selected, setSelected] = useState<GlobalCatalogueProduct | null>(null);
  const [loading, setLoading] = useState(true), [error, setError] = useState(""), [attempt, setAttempt] = useState(0), [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ genericName: "", category: "", baseUnit: "", packUnit: "", unitsPerPack: "", outerPackUnit: "", packsPerOuter: "", price: "", batchNumber: "", expiry: "", mrp: "" }), [confirmed, setConfirmed] = useState(false);
  const beginRead = useLatestRead(), lock = useRef(false), alive = useRef(true);
  const scope = authScopeKey(useAuthStore(state => state.user));
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    const request = beginRead();
    const timer = setTimeout(() => {
      void searchGlobalProducts(locationId, search, cursor, request.signal).then(result => {
        if (request.isCurrent()) { setPage(result); setError(""); setLoading(false); }
      }).catch(failure => { if (request.isCurrent()) { setError(message(failure)); setLoading(false); } });
    }, 250);
    return () => { clearTimeout(timer); beginRead(); };
  }, [locationId, search, cursor, attempt, beginRead]);
  const change = (field: keyof typeof form, value: string) => { setConfirmed(false); setForm(previous => ({ ...previous, [field]: value })); };
  async function add(event: React.FormEvent) {
    event.preventDefault();
    if (!selected || !confirmed || lock.current) return;
    const parsed = selected.alreadyAdded ? 0 : parseReceiptPaise(form.price);
    if (parsed === null) { setError("Enter a valid branch selling price with at most two decimal places"); return; }
    const sellingPricePaise = parsed;
    const mrpPaise = parseReceiptPaise(form.mrp);
    if (!selected.alreadyAdded && inventoryMode === "billing_only" && (mrpPaise === null || mrpPaise < sellingPricePaise || !form.batchNumber.trim() || !/^\d{4}-(0[1-9]|1[0-2])$/.test(form.expiry))) { setError("Enter the actual printed batch, expiry month and MRP. Selling price cannot exceed MRP."); return; }
    lock.current = true; setBusy(true); setError("");
    try {
      const unitDefinition = selected.alreadyAdded ? undefined : validatePharmacyUnits({ version: 1, baseUnit: form.baseUnit, packUnit: form.packUnit, unitsPerPack: Number(form.unitsPerPack), ...(form.outerPackUnit || form.packsPerOuter ? { outerPackUnit: form.outerPackUnit, packsPerOuter: Number(form.packsPerOuter) } : {}) });
      const product = await adoptCatalogueProduct(selected.id, { locationId, expectedRevision: selected.revision, ...(!selected.alreadyAdded ? { sellingPricePaise, category: form.category,
        unitDefinition: { baseUnit: unitDefinition!.baseUnit, packUnit: unitDefinition!.packUnit, unitsPerPack: unitDefinition!.unitsPerPack, ...(unitDefinition!.outerPackUnit ? { outerPackUnit: unitDefinition!.outerPackUnit, packsPerOuter: unitDefinition!.packsPerOuter } : {}) },
        ...(inventoryMode === "billing_only" ? { billingSupply: { batchNumber: form.batchNumber.trim(), expiry: { precision: "month" as const, value: form.expiry }, mrpPaise: mrpPaise! } } : {}),
        ...(!selected.genericName && !selected.composition ? { genericName: form.genericName } : {}) } : {}), confirmedIdentity: true });
      if (alive.current && scope === authScopeKey(useAuthStore.getState().user)) onAdded(product);
    } catch (failure) { if (alive.current && scope === authScopeKey(useAuthStore.getState().user)) setError(message(failure)); }
    finally { lock.current = false; if (alive.current) setBusy(false); }
  }
  const formId = useId();
  const options = (values: string[]) => [{ value: "", label: "Select actual value" }, ...values.map(value => ({ value, label: value }))];
  const showCdciCredit = selected?.provider === "cdci" || (!selected && page?.items.some(item => item.provider === "cdci"));
  return <Modal fitContent open presentation="sheet" onClose={onClose} busy={busy} title="Find in product catalogue" size="lg" bodyClassName={styles.dialog}>
    <div className="space-y-3">
      <p className="text-xs leading-relaxed text-text-secondary">Choose the exact brand, composition, strength, manufacturer and pack. Adding creates an empty branch product; prices, stock, batches and sale approvals are separate.</p>
      {error && (
        <Alert
          variant="error"
          title="Catalogue needs attention"
          action={!selected ? <Button size="sm" variant="outline" disabled={busy} onClick={() => { setError(""); setLoading(true); setAttempt(value => value + 1); }}>Retry search</Button> : undefined}
        >
          {error}
        </Alert>
      )}
      {!selected ? <div className="space-y-3">
        <Input size="sm" label="Search brand, generic, salt, manufacturer or barcode" value={search} maxLength={100} onChange={event => { beginRead(); setLoading(true); setPage(null); setCursor(undefined); setSearch(event.target.value); }} />
        {loading ? <div role="status" className="flex items-center gap-2 py-4 text-xs text-text-secondary"><Spinner size="sm" /><span>Searching catalogue…</span></div> : page?.items.length ? <ul className="space-y-2">{page.items.map(item => <li key={item.id} className={styles.card}>
          <div className={styles.identity}><strong>{item.name}</strong><small>{[item.genericName || item.composition, item.strength, item.dosageForm, item.manufacturer, item.marketer ? `Mkt: ${item.marketer}` : "", item.packSize].filter(Boolean).join(" · ")}</small>{item.supplierName && <small>Source supplier: {item.supplierName}</small>}<small>{item.provider} · {item.sourceId} · {item.release}{item.sourceUpdatedOn ? ` · Updated ${item.sourceUpdatedOn.slice(0, 10)}` : ""}</small></div>
          <Button size="sm" variant="outline" onClick={() => { setSelected(item); setConfirmed(false); setError(""); }}>{item.alreadyAdded ? "Use branch product" : "Review & add"}</Button>
        </li>)}</ul> : !error && <p className="py-3 text-xs text-text-secondary">{page?.ready === false ? "No authorised reference dataset is loaded for this branch." : "No matching shared products."} You can create a local product or import your own product list now. External catalogue approval is not needed for your own products.</p>}
        <div className={styles.actions}>{cursor && <Button variant="outline" size="sm" onClick={() => { setLoading(true); setCursor(undefined); }}>First page</Button>}{page?.nextCursor && <Button variant="outline" size="sm" disabled={loading} onClick={() => { setLoading(true); setCursor(page.nextCursor!); }}>More products</Button>}
          {onCreateLocal && <Button size="sm" variant="outline" onClick={onCreateLocal}>Create local medicine instead</Button>}
          {onImportLocal && <Button size="sm" variant="outline" onClick={onImportLocal}>Import my product list</Button>}</div>
        <p className="text-xs text-text-secondary">{page?.sourceNotice || "Sources require verified commercial-use permission before products can be loaded."}</p>
        {page?.sourceAttribution && <p className="text-[11px] text-text-secondary">{page.sourceAttribution}</p>}
      </div> : <form id={formId} onSubmit={add} className="space-y-3"><fieldset disabled={busy} className="space-y-3">
        <div className="space-y-1 rounded-xl border border-border/70 bg-surface-alt/40 p-3 text-xs">
          <strong className="text-sm font-semibold text-text">{selected.name}</strong>
          <p className="text-text-secondary">{[selected.genericName || selected.composition, selected.strength, selected.manufacturer, selected.marketer ? `Mkt: ${selected.marketer}` : "", selected.dosageForm, selected.packSize].filter(Boolean).join(" · ")}</p>
          {selected.composition && selected.genericName && selected.composition !== selected.genericName && <p className="text-text-secondary">Composition: {selected.composition}</p>}
          {selected.supplierName && <p className="text-text-secondary">Source supplier: {selected.supplierName}. Confirm the actual manufacturer from the pack or purchase record.</p>}
          {selected.provider === "cdci" && <p className="text-text-secondary">CDCI is a medicine reference. Confirm the physical pack and units below; this source supplies no verified pack conversion, barcode, price or stock.</p>}
          <p className="text-[11px] text-text-secondary">Source: {selected.provider} · {selected.sourceId} · {selected.release}{selected.sourceUpdatedOn ? ` · Updated ${selected.sourceUpdatedOn.slice(0, 10)}` : ""}</p>
          {selected.sourceIds?.product && <p className="text-[11px] text-text-secondary">Source refs: product {selected.sourceIds.product}{selected.sourceIds.generic ? ` · generic ${selected.sourceIds.generic}` : ""}</p>}
        </div>
        {selected.alreadyAdded ? <p className="text-xs text-text-secondary">This reference is already linked. {selected.linkedUnit && <>Existing pack: 1 {selected.linkedUnit.packUnit} = {selected.linkedUnit.unitsPerPack} {selected.linkedUnit.baseUnit}. </>}Continuing uses the existing branch product and retains its prices and units.</p> : <>
          {!selected.genericName && !selected.composition && <Input size="sm" label="Actual generic / formulation" required maxLength={500} value={form.genericName} onChange={event => change("genericName", event.target.value)} />}
          <div className={styles.fieldGrid}><Select size="sm" label="Medicine form" required value={form.category} options={options(["tablet", "capsule", "syrup", "injection", "ointment", "drops", "inhaler", "other"])} onChange={event => change("category", event.target.value)} />
            <Select size="sm" label="Base unit" required value={form.baseUnit} options={options(["tablet", "capsule", "ml", "g", "piece", "dose"])} onChange={event => change("baseUnit", event.target.value)} />
            <Select size="sm" label="Pack unit" required value={form.packUnit} options={options(["strip", "box", "bottle", "vial", "tube", "ampoule", "sachet", "pack", "piece"])} onChange={event => change("packUnit", event.target.value)} />
            <Input size="sm" label="Base units per pack" required type="number" min={1} max={1000000} step={1} value={form.unitsPerPack} onChange={event => change("unitsPerPack", event.target.value)} />
            <Select size="sm" label="Outer pack (optional)" value={form.outerPackUnit} options={[{ value: "", label: "No outer pack recorded" }, ...["strip", "box", "bottle", "vial", "tube", "ampoule", "sachet", "pack", "piece"].filter(value => value !== form.packUnit && value !== form.baseUnit).map(value => ({ value, label: value }))]} onChange={event => { change("outerPackUnit", event.target.value); if (!event.target.value) change("packsPerOuter", ""); }} />
            {form.outerPackUnit && <Input size="sm" label="Inner packs per outer pack" required type="number" min={2} max={1000000} step={1} value={form.packsPerOuter} onChange={event => change("packsPerOuter", event.target.value)} />}
            <Input size="sm" label="Branch selling price per base unit (INR)" required inputMode="decimal" value={form.price} onChange={event => change("price", event.target.value)} /></div>
          {inventoryMode === "billing_only" && <div className="space-y-3 rounded-xl border border-border/70 p-3">
            <p className="text-xs text-text-secondary">Stock is not tracked here. Copy these supply details from the actual pack for billing; no stock will be created.</p>
            <div className={styles.fieldGrid}>
              <Input size="sm" label="Printed batch number" required maxLength={100} value={form.batchNumber} onChange={event => change("batchNumber", event.target.value)} />
              <DatePicker size="sm" label="Printed expiry month" required mode="month" value={form.expiry} onChange={value => change("expiry", value)} />
              <Input size="sm" label="Printed MRP per base unit (INR)" required inputMode="decimal" value={form.mrp} onChange={event => change("mrp", event.target.value)} />
            </div>
          </div>}
        </>}
        <Checkbox label="I confirmed the exact medicine identity and actual pack conversion" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
      </fieldset>
      <div className="sticky -bottom-4 z-10 -mx-4 mt-4 flex flex-wrap justify-end gap-2 border-t border-border/80 bg-surface-elevated px-4 py-3 md:-mx-5 md:-mb-5 md:px-5">
        <Button size="sm" type="button" variant="outline" disabled={busy} onClick={() => { setSelected(null); setConfirmed(false); }}>Back to results</Button>
        <Button size="sm" type="submit" loading={busy} disabled={!confirmed}>{selected.alreadyAdded ? "Use existing branch product" : "Add empty product"}</Button>
      </div>
      </form>}
      {showCdciCredit && <p className="text-xs text-text-secondary">Reference data: <a className="underline" href="https://www.nrces.in/services/national-releases" target="_blank" rel="noopener noreferrer">Common Drug Codes for India, NRCeS / C-DAC Pune</a>. Adapted for catalogue search under <a className="underline" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>; SNOMED CT content remains subject to its affiliate terms. Source accuracy and completeness are not guaranteed.</p>}
    </div>
  </Modal>;
}
