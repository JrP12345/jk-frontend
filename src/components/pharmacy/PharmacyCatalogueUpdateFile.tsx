"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, Button, Checkbox, Input, Select, Table } from "@/components/ui";
import api from "@/lib/api";
import { apiErrorMessage } from "@/lib/apiError";
import { authScopeKey } from "@/lib/authScope";
import { previewCatalogueUpdates, type CatalogueUpdateMode, type CatalogueUpdateRow } from "@/lib/pharmacyCatalogueUpdates";
import { readPharmacyImportFile } from "@/lib/pharmacyImportFile";
import { useAuthStore } from "@/store/authStore";

export function PharmacyCatalogueUpdateFile({ locationId, billingOnly = true, disabled, onBusy, onSaved }:
  { locationId: string; billingOnly?: boolean; disabled: boolean; onBusy: (busy: boolean) => void; onSaved: () => void }) {
  const scope = authScopeKey(useAuthStore(state => state.user));
  const [selectedMode, setSelectedMode] = useState<CatalogueUpdateMode>(billingOnly ? "batch" : "price");
  const mode: CatalogueUpdateMode = billingOnly ? selectedMode : "price";
  const [rows, setRows] = useState<CatalogueUpdateRow[]>([]);
  const [results, setResults] = useState<Record<number, string>>({});
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [finished, setFinished] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  const ready = rows.filter(row => row.status === "matched");
  const unmatched = rows.filter(row => row.status === "unmatched").length;
  const needsReview = rows.filter(row => row.status === "review").length;
  const unchanged = rows.filter(row => row.status === "unchanged").length;
  const filename = mode === "batch" ? "pharmacy-billing-batches.csv" : "pharmacy-price-updates.csv";

  function reset() {
    setRows([]); setConfirmed(false); setError(""); setResults({}); setFinished(false);
  }

  async function work(run: (signal: AbortSignal, current: () => boolean) => Promise<void>) {
    if (active.current || disabled) return;
    const controller = new AbortController();
    active.current = controller;
    const current = () => !controller.signal.aborted && authScopeKey(useAuthStore.getState().user) === scope;
    setBusy(true); onBusy(true);
    try { await run(controller.signal, current); }
    catch (failure) { if (current()) setError(apiErrorMessage(failure, "The spreadsheet could not be processed.")); }
    finally {
      active.current = null;
      if (!controller.signal.aborted) { onBusy(false); setBusy(false); }
    }
  }

  async function read(file?: File) {
    if (!file) return;
    await work(async (signal, current) => {
      reset();
      const source = await readPharmacyImportFile(file);
      if (!current()) return;
      const review = await previewCatalogueUpdates(source, mode, locationId, signal);
      if (current()) setRows(review);
    });
  }

  async function post() {
    if (!confirmed || finished || !ready.length) return;
    await work(async (signal, current) => {
      setError("");
      try {
        for (const row of ready) {
          if (!current()) break;
          try {
            await api.put(`/medicines/${row.medicineId}`, row.payload, { signal });
            if (current()) setResults(previous => ({ ...previous, [row.line]: "Saved" }));
          } catch (failure) {
            if (current()) setResults(previous => ({ ...previous, [row.line]: apiErrorMessage(failure, "Check the catalogue before retrying.") }));
            throw Error("Updates paused. Check the saved results and upload the file again to verify current prices and batches before retrying.");
          }
        }
      } finally {
        if (current()) { setFinished(true); setConfirmed(false); onSaved(); }
      }
    });
  }

  return <section aria-label="Catalogue updates from spreadsheet" className="space-y-3">
    <div className="flex flex-wrap items-end gap-3">
      <Select label="Spreadsheet action" size="sm" disabled={busy || disabled} value={mode} options={[
        ...(billingOnly ? [{ value: "batch", label: "Update billing batches" }] : []),
        { value: "price", label: "Update selling prices" },
      ]} onChange={event => { setSelectedMode(event.target.value === "price" || !billingOnly ? "price" : "batch"); reset(); }} />
      <a className="pb-2 text-sm font-medium text-accent underline" href={`/templates/${filename}`} download>Download template</a>
    </div>
    <p className="text-xs text-text-secondary">Use one row per existing product, with its catalogue barcode as text and its base unit. Enter amounts per base unit.{mode === "batch" ? " Use printed expiry as YYYY-MM or YYYY-MM-DD." : ""}</p>
    <Input key={mode} label="Catalogue update Excel or CSV" size="sm" type="file" accept=".xlsx,.csv" disabled={disabled || busy} onChange={event => {
      const file = event.target.files?.[0]; event.target.value = ""; void read(file);
    }} />
    {busy && !rows.length && <p role="status" className="text-xs">Checking the file against this branch’s catalogue…</p>}
    {error && <Alert variant="warning" title="Catalogue updates need attention">{error}</Alert>}
    {rows.length > 0 && <>
      <p role="status" className="text-sm">{ready.length} matched for update · {unmatched} unmatched · {needsReview} need review{unchanged > 0 && ` · ${unchanged} already up to date`}{finished && ` · ${Object.values(results).filter(value => value === "Saved").length} saved`}</p>
      <Table caption="Catalogue update preview" data={rows} keyField="line" variant="flat" density="compact" searchable={false} showColumnVisibility={false} pagination={rows.length > 10}
        columns={[
          { key: "line", header: "Row" },
          { key: "barcode", header: "Barcode" },
          { key: "product", header: "Product", render: row => row.product || "No verified match" },
          { key: "message", header: "Update", render: row => results[row.line] || (finished && row.status === "matched" ? "Not attempted" : row.message) },
        ]} />
      {!finished && <>
        <Checkbox checked={confirmed} disabled={!ready.length || busy || disabled} onChange={event => setConfirmed(event.target.checked)}
          label="I verified the matched products and per-unit values against the source." />
        <Button type="button" size="sm" disabled={!confirmed || !ready.length || busy || disabled} loading={busy} onClick={() => { void post(); }}>
          Save {ready.length} matched {ready.length === 1 ? "product" : "products"}
        </Button>
      </>}
    </>}
  </section>;
}
