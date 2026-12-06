"use client";
import { useEffect, useRef, useState } from "react";
import { Alert, Button, Input, Select, Checkbox, Table } from "@/components/ui";
import { authScopeKey } from "@/lib/authScope";
import { catalogueBatchProgress, catalogueImportFingerprint, readCatalogueImportProgress, type CatalogueImportProgress } from "@/lib/pharmacyCatalogueImportProgress";
import { useAuthStore } from "@/store/authStore";
import { downloadImport, importError, inspectImport, listImports, pharmacyImportLabels, postImportChunk, previewImport, readImport, type ImportInspection, type ImportView, type PharmacyImportKind } from "@/lib/pharmacyImports";
import styles from "./PharmacyWorkspace.module.css";
import { readPharmacyImportFile, splitCatalogueFile } from "@/lib/pharmacyImportFile";

const fieldLabel = (field: string) => ({ sourceId: "Actual source row ID", medicineId: "Existing product ID", partyId: "Existing party ID", sourceDate: "Actual source date (YYYY-MM-DD)",
  baseUnit: "Base unit", packUnit: "Pack unit", unitsPerPack: "Units per pack", packs: "Full packs", looseUnits: "Loose base units", batchNumber: "Printed batch", expiryPrecision: "Printed expiry precision (day/month)",
  expiry: "Printed expiry (YYYY-MM-DD / YYYY-MM)", purchaseTotal: "Total acquisition cost (INR)", sellingPrice: "Selling price per base unit (INR)", mrp: "MRP per base unit (INR)", amount: "Actual due (INR)",
  name: "Product name", genericName: "Generic/formulation", composition: "Composition", category: "Medicine form", scheduleType: "Source schedule classification", barcode: "Barcode", manufacturer: "Manufacturer", marketer: "Marketer", strength: "Strength", hsnCode: "HSN code", gstRate: "GST rate (%)", taxTreatment: "Tax treatment", reorderLevel: "Reorder level", rackLocation: "Rack / shelf" }[field] || field);
const currency = (paise: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(paise / 100);
interface Props { locationId: string; allowedKinds: PharmacyImportKind[]; onCommitted: () => void }
export function PharmacyImports(props: Props) {
  const user = useAuthStore(state => state.user);
  return <ImportSession key={`${authScopeKey(user)}:${props.locationId}:${props.allowedKinds.join(",")}`} {...props} />;
}
function ImportSession({ locationId, allowedKinds, onCommitted }: Props) {
  const user = useAuthStore(state => state.user), scope = authScopeKey(user);
  const [kind, setKind] = useState<PharmacyImportKind>(allowedKinds[0] || "catalogue"), [csv, setCsv] = useState(""), [fileName, setFileName] = useState("");
  const [inspection, setInspection] = useState<ImportInspection | null>(null), [mapping, setMapping] = useState<Record<string, string>>({});
  const [fileVersion, setFileVersion] = useState(0);
  const [batches, setBatches] = useState<string[]>([]), [batchIndex, setBatchIndex] = useState(0);
  const [fileInfo, setFileInfo] = useState<{ fingerprint: string; rowCount: number }>();
  const progressKey = `pharmacy-catalogue-import:${scope}:${locationId}`;
  const [savedProgress, setSavedProgress] = useState(() => allowedKinds.includes("catalogue") ? readCatalogueImportProgress(progressKey) : null);
  const [sourceReference, setSourceReference] = useState(""), [reviewReference, setReviewReference] = useState("");
  const [view, setView] = useState<ImportView | null>(null), [confirmed, setConfirmed] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [history, setHistory] = useState<Awaited<ReturnType<typeof listImports>>>({ items: [], nextCursor: null });
  const alive = useRef(true), lock = useRef(false), request = useRef<AbortController | null>(null);
  const current = () => alive.current && authScopeKey(useAuthStore.getState().user) === scope;
  useEffect(() => {
    alive.current = true;
    const controller = new AbortController(); request.current = controller;
    void listImports(locationId, undefined, controller.signal).then(result => { if (!controller.signal.aborted) setHistory(result); })
      .catch(async failure => { const message = await importError(failure); if (!controller.signal.aborted) setError(message); });
    return () => { alive.current = false; controller.abort(); request.current?.abort(); };
  }, [locationId]);
  async function perform(work: (signal: AbortSignal) => Promise<void>) {
    if (!current() || lock.current) return;
    lock.current = true; setBusy(true); setError("");
    const controller = new AbortController(); request.current?.abort(); request.current = controller;
    try { await work(controller.signal); }
    catch (failure) { const message = await importError(failure); if (current()) setError(message); }
    finally { lock.current = false; if (current()) setBusy(false); }
  }
  function newFile() { setBatches([]); setBatchIndex(0); setFileInfo(undefined); setView(null); setConfirmed(false); setCsv(""); setFileName(""); setInspection(null); setMapping({}); setSourceReference(""); setReviewReference(""); setError(""); setFileVersion(value => value + 1); }
  function sameCatalogue(info = fileInfo) {
    return info && savedProgress && info.fingerprint === savedProgress.fingerprint && info.rowCount === savedProgress.rowCount ? savedProgress : null;
  }
  function saveProgress(progress: CatalogueImportProgress) {
    setSavedProgress(progress);
    if (!progress.fingerprint) return;
    try {
      const fullyPosted = Object.values(progress.progress).reduce((count, batch) => count + batch.posted, 0) === progress.rowCount;
      if (fullyPosted) sessionStorage.removeItem(progressKey);
      else sessionStorage.setItem(progressKey, JSON.stringify(progress));
    } catch { /* Saved imports provide a server-backed recovery path. */ }
  }
  function recordBatch(result: ImportView, index = batchIndex) {
    setView(result);
    if (result.kind !== "catalogue" || !fileInfo || batches.length < 2) return;
    const previous = sameCatalogue();
    saveProgress({
      ...fileInfo, batchCount: batches.length, batchIndex: index,
      mapping, sourceReference: result.sourceReference, reviewReference: result.reviewReference,
      progress: { ...previous?.progress, [index]: catalogueBatchProgress(result) },
    });
  }
  async function chooseFile(file: File | undefined) {
    if (!file) return;
    await perform(async signal => {
      setCsv(""); setFileName(""); setInspection(null); setMapping({}); setView(null); setConfirmed(false);
      setBatches([]); setBatchIndex(0); setFileInfo(undefined);
      const text = await readPharmacyImportFile(file, kind === "catalogue");
      const catalogue = kind === "catalogue" ? splitCatalogueFile(text) : undefined;
      const parts = catalogue?.batches || [text];
      const info = catalogue && {
        rowCount: catalogue.rowCount,
        fingerprint: parts.length > 1 ? await catalogueImportFingerprint(text) : "",
      };
      if (!current()) return;
      const resume = info?.fingerprint && savedProgress?.batchCount === parts.length ? sameCatalogue(info) : null;
      const index = resume?.batchIndex ?? 0;
      const result = await inspectImport(locationId, kind, parts[index], signal);
      if (!current()) return;
      setBatches(parts); setBatchIndex(index); setFileInfo(info); setCsv(parts[index]); setFileName(file.name); setInspection(result);
      const suggestedMapping = Object.fromEntries(result.fields.filter(field => result.headers.includes(field)).map(field => [field, field]));
      setMapping(resume?.mapping ?? suggestedMapping);
      if (!resume) {
        if (parts.length > 1) setSavedProgress(null);
        return;
      }
      setSourceReference(resume.sourceReference);
      setReviewReference(resume.reviewReference);
      const saved = await readImport(locationId, resume.progress[index].id, signal);
      if (!current()) return;
      if (saved.kind !== "catalogue" || saved.sourceReference !== resume.sourceReference || saved.reviewReference !== resume.reviewReference) throw new Error("The saved batch no longer matches this source file.");
      setView(saved);
      saveProgress({ ...resume, progress: { ...resume.progress, [index]: catalogueBatchProgress(saved) } });
    });
  }
  function previewBatch(batch: string, signal: AbortSignal) {
    const mappedColumns = Object.fromEntries(Object.entries(mapping).filter(([, column]) => Boolean(column)));
    return previewImport({ locationId, kind, csv: batch, mapping: mappedColumns, sourceReference, reviewReference }, signal);
  }
  async function preview(event: React.FormEvent) {
    event.preventDefault();
    await perform(async signal => {
      const result = await previewBatch(csv, signal);
      if (current()) { recordBatch(result); setConfirmed(false); }
    });
  }
  async function nextBatch() {
    const nextIndex = batchIndex + 1;
    const nextCsv = batches[nextIndex];
    if (!nextCsv) return;
    await perform(async signal => {
      const result = await previewBatch(nextCsv, signal);
      if (!current()) return;
      setCsv(nextCsv); setBatchIndex(nextIndex); setConfirmed(false);
      recordBatch(result, nextIndex);
    });
  }
  async function open(id: string, keepFile = false) {
    await perform(async signal => {
      const result = await readImport(locationId, id, signal);
      if (!current()) return;
      if (keepFile) recordBatch(result);
      else { newFile(); setView(result); }
      setKind(result.kind); setConfirmed(false);
    });
  }
  async function check() { if (view) await open(view.id, true); }
  async function post(all = false) {
    if (!view || !confirmed) return;
    const sourceKeys = [...view.units.filter(unit => unit.status === "unprocessed"), ...view.units.filter(unit => unit.status === "failed")].slice(0, 10).map(unit => unit.sourceKey);
    await perform(async signal => {
      let result = view;
      try {
        result = await postImportChunk(view, sourceKeys, signal);
        if (current()) recordBatch(result);
        while (all && current() && !signal.aborted && result.counts.unprocessed > 0) {
          const next = result.units.filter(unit => unit.status === "unprocessed").slice(0, 10).map(unit => unit.sourceKey);
          const remaining = result.counts.unprocessed;
          result = await postImportChunk(result, next, signal);
          if (current()) recordBatch(result);
          if (result.counts.unprocessed >= remaining) break;
        }
      } catch (failure) {
        if (!current() || signal.aborted) return;
        const saved = await readImport(locationId, view.id, signal).catch(() => null);
        if (!current()) return;
        if (!saved || saved.digest !== view.digest || saved.id !== view.id) {
          setConfirmed(false);
          setError("Posting could not be confirmed. Use Check saved import to see which rows were saved before retrying.");
          return;
        }
        recordBatch(saved);
        if (saved.counts.posted > view.counts.posted) onCommitted();
        if (saved.counts.unprocessed === 0 && saved.counts.failed === 0) return;
        if (saved.counts.posted > result.counts.posted) {
          setError(`Recovered saved progress. ${saved.counts.posted} posted, ${saved.counts.unprocessed} still unprocessed. Continue with this import.`);
          return;
        }
        throw failure;
      }
      if (current()) onCommitted();
    });
  }
  async function download() {
    if (!view) return;
    await perform(async signal => {
      const blob = await downloadImport(view, signal);
      if (!current()) return;
      const url = URL.createObjectURL(blob), anchor = document.createElement("a");
      try { anchor.href = url; anchor.download = "pharmacy-import-reconciliation.csv"; anchor.click(); } finally { URL.revokeObjectURL(url); }
    });
  }
  if (!allowedKinds.length) return <p>Current import source permissions are required.</p>;
  const pending = view?.units.filter(unit => ["unprocessed", "failed"].includes(unit.status)).length || 0;
  const activeProgress = sameCatalogue();
  const fileTotals = Object.values(activeProgress?.progress || {}).reduce(
    (total, batch) => ({ posted: total.posted + batch.posted, needsReview: total.needsReview + batch.needsReview }),
    { posted: 0, needsReview: 0 },
  );
  const savedPosted = Object.values(savedProgress?.progress || {}).reduce((count, batch) => count + batch.posted, 0);
  const nextBatchAvailable = batchIndex + 1 < batches.length;
  const postBatchAvailable = view?.kind === "catalogue" && view.counts.unprocessed > 10;
  return <section aria-label="Reviewed pharmacy CSV import" className="space-y-4">
    <p className="text-sm text-text-secondary">Catalogue files can contain up to 10,000 rows, reviewed in batches of up to 200. Opening stock and dues accept up to 200 rows per file. Catalogue products start with zero stock.</p>
    {kind === "catalogue" && !fileName && !view && savedProgress && savedPosted < savedProgress.rowCount && <p className="text-sm">
        Last checked {savedPosted} of {savedProgress.rowCount} products posted.
        {" "}Choose the original file to resume with its saved mapping and references.
      </p>}
    {batches.length > 1 && <div role="status" className="space-y-1 text-sm">
      <p className="font-medium">Batch {batchIndex + 1} of {batches.length} · {fileTotals.posted} of {fileInfo?.rowCount} products posted</p>
      <p>{fileTotals.needsReview} need review · {(fileInfo?.rowCount ?? 0) - fileTotals.posted - fileTotals.needsReview} waiting to post</p>
    </div>}
    {kind === "catalogue" && !view && <div className="space-y-2 text-sm">
      <p>Start with your pharmacy export or a supplier list you have permission to use. No external catalogue subscription is needed for your own products.</p>
      <a className="font-medium text-accent underline" href="/templates/pharmacy-products.csv" download>Download blank product CSV template</a>
      <p className="text-text-secondary">Fill in actual product details, a stable source row ID, pack conversion and selling price per base unit. Use the source schedule classification; do not guess it. Import only products you need. Stock, batches and dispensing or tax approvals are recorded separately.</p>
    </div>}
    {error && <Alert variant="error" title="Import needs attention">{error}</Alert>}
    {!view ? <form onSubmit={preview} className="space-y-4"><fieldset disabled={busy} className="space-y-4">
      <Select label="Import kind" value={kind} onChange={event => { setKind(event.target.value as PharmacyImportKind); newFile(); }} options={allowedKinds.map(value => ({ value, label: pharmacyImportLabels[value] }))} />
      <Input label="Source CSV or values-only Excel" type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" key={`${kind}:${fileVersion}`} onChange={event => { void chooseFile(event.target.files?.[0]); }} />
      {fileName && <p>{fileName}: {fileInfo?.rowCount ?? inspection?.rowCount} source rows.</p>}
      <Input label={kind === "catalogue" ? "Catalogue file reference *" : "Actual source/count reference *"} value={sourceReference} maxLength={50}
        hint={kind === "catalogue" ? "An identifier for this export. Keep it when resuming the same file." : undefined}
        onChange={event => setSourceReference(event.target.value)} required />
      <Input label={kind === "catalogue" ? "Review note *" : "Source review reference *"} value={reviewReference} maxLength={200}
        hint={kind === "catalogue" ? "Record what you checked against the source catalogue." : undefined}
        onChange={event => setReviewReference(event.target.value)} required />
      {inspection && <div className={styles.fieldGrid}>{inspection.fields.map(field => <Select key={field} label={`${fieldLabel(field)}${inspection.optionalFields.includes(field) ? " (optional)" : " *"}`} value={mapping[field] || ""}
        onChange={event => setMapping(previous => ({ ...previous, [field]: event.target.value }))} options={[{ value: "", label: "Select CSV column" }, ...inspection.headers.map(header => ({ value: header, label: header }))]} />)}</div>}
      <Button type="submit" loading={busy} disabled={!csv || !inspection || !sourceReference.trim() || reviewReference.trim().length < 3 || inspection.fields.some(field => !inspection.optionalFields.includes(field) && !mapping[field])}>Preview source import</Button>
    </fieldset></form> : <div className="space-y-4">
      <div className={styles.rowHeading}><div><strong>{pharmacyImportLabels[view.kind]}</strong><p>{view.sourceReference}</p><p className="text-sm">Review: {view.reviewReference}</p></div><Button variant="outline" disabled={busy} onClick={newFile}>Start another file</Button></div>
      <p role="status">{view.counts.posted} posted, {view.counts.invalid} invalid, {view.counts.failed} failed or needing review, {view.counts.unprocessed} unprocessed source units.</p>
      <p className="text-sm">Totals cover {view.totals.validRows} valid preview rows; {view.totals.invalidRows} rows are excluded. {view.kind === "opening_stock" ? `Acquisition cost ${currency(view.totals.acquisitionPaise)}. ${view.totals.baseQuantities.map(item => `${item.quantity} ${item.baseUnit}`).join("; ")}` : view.kind.endsWith("dues") ? `Actual opening dues ${currency(view.totals.duesPaise)}.` : "Products are created with zero stock; dispensing and tax approvals remain separate."}</p>
      {view.kind === "opening_stock" && <p className="text-sm">Each product and all its opening lots post together. Review every lot in that product group; any invalid lot prevents the whole group from posting.</p>}
      <Table
        variant="flat"
        density="compact"
        fitContent
        searchable={false}
        showColumnVisibility={false}
        pagination={view.rows.length > 25}
        defaultRowsPerPage={25}
        rowsPerPageOptions={[25, 50, 100]}
        keyField="sourceLine"
        data={view.rows}
        columns={[
          { key: "sourceLine", header: batches.length > 1 ? "Line in batch" : "Source line", render: row => <span className="text-xs tabular-nums">{row.sourceLine}</span> },
          { key: "sourceId", header: "Actual source ID", render: row => <span className="text-xs">{row.sourceId || "Missing"}</span> },
          ...(view.kind === "catalogue" ? [{ key: "product", header: "Product", render: (row: ImportView["rows"][number]) => <span className="text-xs">{row.fields.name || "Missing name"}</span> }] : []),
          {
            key: "state",
            header: "State",
            render: row => {
              const unit = view.units.find(item => item.sourceKey === row.sourceKey)!;
              return <span className="text-xs">{unit.status}</span>;
            },
          },
          {
            key: "review",
            header: "Review/error",
            render: row => {
              const unit = view.units.find(item => item.sourceKey === row.sourceKey)!;
              return (
                <span className="text-xs">
                  {row.error || unit.error || (unit.status === "posted" ? "Original source result recorded" : unit.status === "invalid" ? "Another row in this product group needs review" : "Reviewed source; awaiting posting")}
                </span>
              );
            },
          },
        ]}
      />
      {pending > 0 && <Checkbox label={view.kind === "catalogue" ? "I confirm the product identities, pack conversions and selling prices match my source. Add products with zero stock." : "I confirm these valid sources match the reviewed physical stock or actual opening dues. Post only valid source units."} checked={confirmed} disabled={busy} onChange={event => setConfirmed(event.target.checked)} />}
      {pending === 0 && <p role="status">{nextBatchAvailable ? "This batch is finished. Review the next batch to continue." :
        view.counts.invalid || view.counts.failed || fileTotals.needsReview ? "Posting is finished. Review rows marked for attention." : "Import complete. All rows have been posted."}</p>}
      <div className={styles.actions}>
        {postBatchAvailable && <Button disabled={busy || !confirmed} loading={busy} onClick={() => { void post(true); }}>Post reviewed batch</Button>}
        {pending > 0 && <Button variant={postBatchAvailable ? "outline" : "primary"} disabled={busy || !confirmed} loading={busy && !postBatchAvailable} onClick={() => { void post(); }}>Post next {Math.min(10, pending)} source units</Button>}
        {nextBatchAvailable && <Button variant={view.counts.unprocessed > 0 ? "outline" : "primary"} disabled={busy || view.counts.unprocessed > 0} onClick={() => { void nextBatch(); }}>Review next batch</Button>}
        <Button variant="outline" disabled={busy} onClick={() => { void check(); }}>Check saved import</Button><Button variant="outline" disabled={busy} onClick={() => { void download(); }}>Download reconciliation CSV</Button></div>
      <p className="text-sm text-text-secondary">After a connection failure, check this saved import before retrying. Posted source facts cannot be overwritten by changing the file, mapping or review reference. Use the existing reviewed stock/credit correction workflow for a posted error.</p>
    </div>}
    <details><summary>Saved imports for this operator</summary><div className="space-y-2 pt-2">{history.items.length ? history.items.map(item => <Button key={item.id} variant="outline" size="sm" disabled={busy} onClick={() => { void open(item.id); }}>{pharmacyImportLabels[item.kind]} — {new Date(item.createdAt).toLocaleString()}</Button>) : <p>No saved imports on this page.</p>}
      <div className={styles.actions}><Button variant="outline" size="sm" disabled={busy} onClick={() => { void perform(async signal => { const result = await listImports(locationId, undefined, signal); if (current()) setHistory(result); }); }}>Reload saved imports</Button>
        {history.nextCursor && <Button variant="outline" size="sm" disabled={busy} onClick={() => { void perform(async signal => { const result = await listImports(locationId, history.nextCursor!, signal); if (current()) setHistory(result); }); }}>Older imports</Button>}</div>
    </div></details>
  </section>;
}
