"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, Button, Checkbox, Input, Select, Table } from "@/components/ui";
import Modal from "@/components/queue/QueueDialog";
import { apiErrorKind, apiErrorMessage } from "@/lib/apiError";
import { authScopeKey } from "@/lib/authScope";
import { hasPharmacySettingsAccess } from "@/lib/pharmacyCapabilities";
import { parseProductReview, saveSaleReview, saveTaxReview, type ProductReview, type SaleClassification, type TaxTreatment } from "@/lib/pharmacyProductReview";
import { useAuthStore } from "@/store/authStore";
import type { Medicine } from "./pharmacyWorkspace";
import { optionalProductReviewNote } from "@/lib/pharmacyProductReview";

type ReviewKind = "sale" | "tax";
type ReviewRow = {
  id: string;
  name: string;
  review: ProductReview | null;
  unit: string;
  exclusion: string;
};
type Result = { saved: boolean; message: string };
const ordinarySchedules: ReadonlySet<string> = new Set(["general", "otc", "schedule_g"]);
const scheduleLabels: Partial<Record<SaleClassification, string>> = { general: "General", otc: "OTC", schedule_g: "Schedule G" };
const treatmentOptions = [
  { value: "", label: "Choose treatment" },
  { value: "taxable", label: "Taxable" },
  { value: "exempt", label: "Exempt" },
  { value: "nil_rated", label: "Nil rated" },
  { value: "zero_rated", label: "Zero rated" },
  { value: "non_gst", label: "Non-GST supply" },
];

function reviewRows(items: Medicine[], locationId: string): ReviewRow[] {
  return items.filter(item => item.locationId === locationId).map(item => {
    const row = { id: item.id, name: item.name, unit: item.unitDefinition?.baseUnit || "" };
    try {
      const review = parseProductReview(item, item.id, locationId);
      const exclusion = !review.scheduleType ? "Sale classification missing" :
        !ordinarySchedules.has(review.scheduleType) || review.requiresScheduleC || Boolean(review.specialtyProfile && review.specialtyProfile.mode !== "standard") ? "Restricted supply" :
        item.saleControl?.blocked ? "Product on sale hold" :
        review.referenceStatus && review.referenceStatus !== "current" ? "Source changed. Review individually." :
        !review.hasUnits ? "Selling units missing" : "";
      return { ...row, review, exclusion };
    } catch {
      return { ...row, review: null, exclusion: "Review details unavailable" };
    }
  });
}

function reviewStatus(row: ReviewRow, kind: ReviewKind, unit: string, treatment: TaxTreatment | "") {
  if (row.exclusion || !row.review) return row.exclusion || "Review details unavailable";
  const review = row.review;
  if (kind === "sale") {
    return review.dispensingRevision > 0 && review.saleReview?.scheduleType === review.scheduleType ? "Already reviewed" : "";
  }
  if (review.taxRevision > 0 && review.taxReview?.hsnCode === review.hsnCode && review.taxReview?.gstRate === review.gstRate) return "Already reviewed";
  const rate = review.gstRate;
  if (!/^\d{4}(\d{2})?(\d{2})?$/.test(review.hsnCode) || rate === undefined || rate < 0 || rate > 100) return "HSN or GST rate missing or invalid";
  if (/^300[34]/.test(review.hsnCode) && rate === 12) return "Check the GST rate in the individual review";
  if (!unit || !treatment) return "Choose the source unit and treatment";
  if (row.unit !== unit) return "Different selling unit";
  if (treatment === "taxable" ? rate <= 0 : rate !== 0) return "Rate differs from chosen tax treatment";
  return "";
}

export function PharmacyBulkProductReview({ medicines, locationId, onClose, onReviewed }: {
  medicines: Medicine[];
  locationId: string;
  onClose: () => void;
  onReviewed: () => void;
}) {
  const user = useAuthStore(state => state.user);
  const [scope] = useState(() => authScopeKey(user));
  const alive = useRef(false);
  const lock = useRef(false);
  const rows = reviewRows(medicines, locationId);
  const [kind, setKind] = useState<ReviewKind>("sale");
  const [unit, setUnit] = useState("");
  const [unitCode, setUnitCode] = useState("");
  const [treatment, setTreatment] = useState<TaxTreatment | "">("");
  const [reference, setReference] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [confirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submittedCount, setSubmittedCount] = useState(0);
  const [results, setResults] = useState<Record<string, Result>>({});
  const [stopped, setStopped] = useState(false);
  const canReview = authScopeKey(user) === scope && hasPharmacySettingsAccess(user);
  const current = () => alive.current && authScopeKey(useAuthStore.getState().user) === scope;
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  const eligibility = rows.map(row => ({ ...row, status: reviewStatus(row, kind, unit, treatment) }));
  const eligible = eligibility.filter(row => !row.status);
  const selection = eligible.filter(row => selected.includes(row.id));
  const savedCount = Object.values(results).filter(result => result.saved).length;
  const hasResults = Object.keys(results).length > 0;
  const displaySelectedCount = saving || hasResults ? submittedCount : selection.length;
  const noteOptional = selection.every(row => row.review && optionalProductReviewNote(row.review));
  const canSave = canReview && confirmed && (noteOptional || reference.trim().length >= 3) && selection.length > 0 &&
    (kind === "sale" || /^[A-Z]{3}$/.test(unitCode));
  const clearSelection = () => { setSelected([]); setConfirmed(false); };
  const resetForAnotherReview = () => {
    setResults({});
    setSelected([]);
    setConfirmed(false);
    setStopped(false);
    setSubmittedCount(0);
    setUnit("");
    setUnitCode("");
    setTreatment("");
  };
  const changeSelection = (id: string, checked: boolean) => {
    setSelected(value => checked ? [...value, id] : value.filter(selectedId => selectedId !== id));
    setConfirmed(false);
  };

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!current() || lock.current || !canSave || hasResults) return;
    lock.current = true;
    setSaving(true);
    setSubmittedCount(selection.length);
    try {
      for (const row of selection) {
        if (!current() || !row.review) break;
        const reviewReference = reference.trim();
        let result: Result;
        let pause = false;
        try {
          if (kind === "sale") {
            await saveSaleReview(row.review, { scheduleType: row.review.scheduleType as SaleClassification, reviewReference });
            result = { saved: true, message: "Saved" };
          } else {
            const tax = await saveTaxReview(row.review, { hsnCode: row.review.hsnCode, unitCode, gstRate: row.review.gstRate!,
              treatment: treatment as TaxTreatment, reviewReference });
            result = { saved: true, message: tax.gstRateAdvisory || "Saved" };
          }
        } catch (failure) {
          pause = apiErrorKind(failure) !== "validation";
          result = { saved: false, message: apiErrorMessage(failure, "Review could not be confirmed") };
        }
        if (!current()) break;
        setResults(previous => ({ ...previous, [row.id]: result }));
        if (pause) { setStopped(true); break; }
      }
    } finally {
      lock.current = false;
      if (current()) {
        setSaving(false);
        onReviewed();
      }
    }
  }

  if (!canReview) return null;
  return <Modal open title="Bulk product review" size="xl" presentation="sheet" busy={saving} onClose={onClose}
    footer={hasResults && !saving ? <>
      <Button variant="outline" onClick={resetForAnotherReview}>Review another</Button>
      <Button variant="outline" onClick={onClose}>Close</Button>
    </> :
      <Button type="submit" form="pharmacy-bulk-product-review" disabled={!canSave} loading={saving}>{selection.length === 1 ? "Save review" : selection.length ? `Save ${selection.length} reviews` : "Save reviews"}</Button>}>
    <form id="pharmacy-bulk-product-review" onSubmit={save} className="space-y-4">
      <p className="text-sm text-text-secondary">Review the loaded catalogue rows against your source. Select eligible products that you can verify together.</p>
      <fieldset disabled={saving || hasResults} className="min-w-0 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Select label="Review type" value={kind} onChange={event => { setKind(event.target.value as ReviewKind); clearSelection(); }}
            options={[{ value: "sale", label: "Sale classification" }, { value: "tax", label: "Tax classification" }]} />
          <Input label={noteOptional ? "Review note (optional)" : "Review reference"} value={reference} maxLength={500} onChange={event => setReference(event.target.value)} />
          {kind === "tax" && <>
            <Select label="Selling unit for this review" value={unit} onChange={event => { setUnit(event.target.value); clearSelection(); }}
              options={[{ value: "", label: "Choose a selling unit" }, ...[...new Set(rows.map(row => row.unit).filter(Boolean))].map(value => ({ value, label: value }))]} />
            <Input label="Document unit code" value={unitCode} maxLength={3} hint="Standard codes: TAB (tablet), CAP (capsule), NOS (piece), MLT (ml), GMS (g)."
              onChange={event => { setUnitCode(event.target.value.toUpperCase()); setConfirmed(false); }} />
            <Select label="Tax treatment" value={treatment} options={treatmentOptions}
              onChange={event => { setTreatment(event.target.value as TaxTreatment | ""); clearSelection(); }} />
          </>}
        </div>
        {!hasResults && <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" type="button" variant="outline" disabled={!eligible.length}
            onClick={() => { setSelected(eligible.map(row => row.id)); setConfirmed(false); }}>Select eligible</Button>
          <Button size="sm" type="button" variant="ghost" disabled={!selection.length} onClick={clearSelection}>Clear</Button>
          <span className="text-sm text-text-secondary">{selection.length} selected · {eligible.length} eligible</span>
        </div>}
        <Table caption="Product review values" data={eligibility} variant="flat" density="compact" searchable={false} showColumnVisibility={false}
          pagination={eligibility.length > 10} defaultRowsPerPage={10} rowsPerPageOptions={[10, 25, 50, 100]} columns={[
            { key: "selection", header: "Select", render: row => <Checkbox aria-label={`Select ${row.name}`} disabled={Boolean(row.status)}
              checked={selected.includes(row.id)} onChange={event => changeSelection(row.id, event.target.checked)} /> },
            { key: "name", header: "Product", render: row => <span className="font-medium">{row.name}</span> },
            { key: "values", header: "Review values", render: row => kind === "sale"
              ? row.review?.scheduleType && (scheduleLabels[row.review.scheduleType] || row.review.scheduleType.replaceAll("_", " ").toUpperCase())
              : <span>{[row.review?.hsnCode && `HSN ${row.review.hsnCode}`, row.review?.gstRate !== undefined && `${row.review.gstRate}% GST`, row.unit, !row.status && unitCode && `Code ${unitCode}`, !row.status && treatmentOptions.find(option => option.value === treatment)?.label].filter(Boolean).join(" · ") || "Incomplete"}</span> },
            { key: "status", header: "Result", render: row => results[row.id]?.message || row.status ||
              (saving && selected.includes(row.id) ? "Queued" : stopped && selected.includes(row.id) ? "Check before retrying" : "Eligible for review") },
          ]} />
        {!hasResults && <Checkbox checked={confirmed} disabled={!selection.length} onChange={event => setConfirmed(event.target.checked)}
          label="I reviewed the selected values against the source and confirm these classifications." />}
      </fieldset>
      {(saving || hasResults) && <p role="status" className="text-sm">{savedCount} {savedCount === 1 ? "review" : "reviews"} saved out of {displaySelectedCount} selected.</p>}
      {stopped && <Alert variant="warning" title="Review stopped">Close this dialog and check the refreshed catalogue before retrying any remaining reviews.</Alert>}
    </form>
  </Modal>;
}
