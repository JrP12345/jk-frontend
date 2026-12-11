"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, Button, Checkbox, DatePicker, Input, Select, Table } from "@/components/ui";
import Modal from "@/components/queue/QueueDialog";
import api from "@/lib/api";
import { apiErrorKind, apiErrorMessage } from "@/lib/apiError";
import { authScopeKey } from "@/lib/authScope";
import { hasAnyPermission } from "@/lib/permissions";
import { buildBillingSupplyUpdate, type SupplyExpiryPrecision } from "@/lib/pharmacyBillingSupply";
import { useAuthStore } from "@/store/authStore";
import type { Medicine } from "./pharmacyWorkspace";
import { PharmacyCatalogueUpdateFile } from "./PharmacyCatalogueUpdateFile";

interface Props {
  medicines: Medicine[];
  locationId: string;
  onClose: () => void;
  onSaved: () => void;
}

type SupplyDraft = {
  batchNumber: string;
  precision: SupplyExpiryPrecision;
  expiry: string;
  price: string;
  mrp: string;
};

type SaveResult = { saved: boolean; message: string };

function initialDraft(medicine: Medicine): SupplyDraft {
  return {
    batchNumber: medicine.billingSupply?.batchNumber || "",
    precision: medicine.billingSupply?.expiry.precision || "month",
    expiry: medicine.billingSupply?.expiry.value || "",
    price: String(medicine.price),
    mrp: medicine.billingSupply ? String(medicine.billingSupply.mrpPaise / 100) : String(medicine.price),
  };
}

function rowExclusion(medicine: Medicine): string {
  if (medicine.retailNonLot) return "Merchandise billed without a batch";
  if (!medicine.unitDefinition) return "Selling units missing";
  if (medicine.saleControl?.blocked) return "Product on sale hold";
  return "";
}

/** Bulk batch, expiry, and MRP updater for billing-only catalogue products. */
export function PharmacyBulkBillingSupplyModal({ medicines, locationId, onClose, onSaved }: Props) {
  const user = useAuthStore(state => state.user);
  const [scope] = useState(() => authScopeKey(user));
  const alive = useRef(false);
  const lock = useRef(false);

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  const canManage = authScopeKey(user) === scope && hasAnyPermission(user, "PHARMACY_MANAGE_CATALOG", "MANAGE_MEDICINES", "MANAGE_ORGANIZATION");
  const current = () => alive.current && authScopeKey(useAuthStore.getState().user) === scope;

  const branchMedicines = medicines
    .filter(item => item.locationId === locationId)
    .sort((a, b) => {
      const aMissing = Boolean(!a.retailNonLot && a.unitDefinition && !a.saleControl?.blocked && !a.billingSupply);
      const bMissing = Boolean(!b.retailNonLot && b.unitDefinition && !b.saleControl?.blocked && !b.billingSupply);
      if (aMissing !== bMissing) return aMissing ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

  const [draftOverrides, setDraftOverrides] = useState<Record<string, Partial<SupplyDraft>>>({});
  const [selected, setSelected] = useState<string[]>([]);
  const [fillBatch, setFillBatch] = useState("");
  const [fillPrecision, setFillPrecision] = useState<SupplyExpiryPrecision>("month");
  const [fillExpiry, setFillExpiry] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sheetBusy, setSheetBusy] = useState(false);
  const [submittedCount, setSubmittedCount] = useState(0);
  const [results, setResults] = useState<Record<string, SaveResult>>({});
  const [stopped, setStopped] = useState(false);

  const draftFor = (medicine: Medicine): SupplyDraft => ({ ...initialDraft(medicine), ...draftOverrides[medicine.id] });

  const rows = branchMedicines.map(medicine => {
    const exclusion = rowExclusion(medicine);
    const draft = draftFor(medicine);
    const validation = exclusion ? null : buildBillingSupplyUpdate({ locationId, expectedCatalogueUpdatedAt: medicine.updatedAt, ...draft });
    return { medicine, id: medicine.id, name: medicine.name, exclusion, draft, validation };
  });

  const eligibleRows = rows.filter(row => !row.exclusion);
  const missingIds = eligibleRows.filter(row => !row.medicine.billingSupply).map(row => row.id);
  const selection = eligibleRows.filter(row => selected.includes(row.id));
  const savedCount = Object.values(results).filter(result => result.saved).length;
  const hasResults = Object.keys(results).length > 0;
  const displaySelectedCount = saving || hasResults ? submittedCount : selection.length;
  const allSelectedValid = selection.length > 0 && selection.every(row => row.validation?.ok);
  const canSave = canManage && confirmed && allSelectedValid && !saving && !sheetBusy;

  function patchDraft(id: string, patch: Partial<SupplyDraft>) {
    setDraftOverrides(previous => ({ ...previous, [id]: { ...previous[id], ...patch } }));
    setConfirmed(false);
  }

  function applyQuickFill() {
    const targets = selection.length > 0 ? selection : eligibleRows.filter(row => !row.medicine.billingSupply);
    if (!targets.length) return;
    if (!selection.length) setSelected(targets.map(row => row.id));
    const batch = fillBatch.trim();
    const expiry = fillExpiry.trim();
    setDraftOverrides(previous => {
      const next = { ...previous };
      for (const row of targets) {
        const currentDraft = { ...initialDraft(row.medicine), ...next[row.id] };
        next[row.id] = {
          ...next[row.id],
          ...(batch ? { batchNumber: batch } : {}),
          ...(expiry ? { precision: fillPrecision, expiry } : {}),
          ...(currentDraft.mrp.trim() ? {} : { mrp: String(row.medicine.price) }),
        };
      }
      return next;
    });
    setConfirmed(false);
  }

  function resetAfterResults() {
    setResults({});
    setSelected([]);
    setConfirmed(false);
    setStopped(false);
    setSubmittedCount(0);
    setDraftOverrides({});
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!current() || lock.current || !canSave || hasResults) return;
    lock.current = true;
    setSaving(true);
    setSubmittedCount(selection.length);
    try {
      for (const row of selection) {
        if (!current()) break;
        const checked = row.validation;
        if (!checked || !checked.ok) {
          setResults(previous => ({ ...previous, [row.id]: { saved: false, message: checked && !checked.ok ? checked.error : "Check details" } }));
          continue;
        }
        let result: SaveResult;
        let pause = false;
        try {
          await api.put(`/medicines/${row.id}`, checked.payload);
          result = { saved: true, message: "Saved" };
        } catch (failure) {
          pause = apiErrorKind(failure) !== "validation";
          result = { saved: false, message: apiErrorMessage(failure, "Supply details could not be saved") };
        }
        if (!current()) break;
        setResults(previous => ({ ...previous, [row.id]: result }));
        if (pause) { setStopped(true); break; }
      }
    } finally {
      lock.current = false;
      if (current()) {
        setSaving(false);
        onSaved();
      }
    }
  }

  if (!canManage) return null;

  return (
    <Modal
      open
      title="Bulk batch & MRP"
      description="Set printed batch number, expiry, and MRP for multiple billing-only products at once."
      size="xl"
      presentation="sheet"
      busy={saving || sheetBusy}
      onClose={onClose}
      footer={
        hasResults && !saving ? (
          <>
            <Button type="button" variant="outline" onClick={resetAfterResults}>Continue updating</Button>
            <Button type="button" variant="outline" onClick={onClose}>Close</Button>
          </>
        ) : (
          <Button type="submit" form="pharmacy-bulk-billing-supply" disabled={!canSave} loading={saving}>
            {selection.length === 1 ? "Save 1 supply" : selection.length ? `Save ${selection.length} supplies` : "Save supplies"}
          </Button>
        )
      }
    >
      <details className="mb-4 rounded-xl border border-border/70 bg-surface-alt/40 p-3">
        <summary className="cursor-pointer text-sm font-semibold">Update from Excel or CSV</summary>
        <div className="pt-3"><PharmacyCatalogueUpdateFile locationId={locationId} disabled={saving} onBusy={setSheetBusy} onSaved={onSaved} /></div>
      </details>
      <form id="pharmacy-bulk-billing-supply" onSubmit={save} className="space-y-4">
        <fieldset disabled={saving || sheetBusy || hasResults} className="min-w-0 space-y-3">
          <div className="grid gap-2 rounded-xl border border-border/70 bg-surface-alt/40 p-3 sm:grid-cols-[minmax(0,1fr)_130px_minmax(0,1fr)_auto] sm:items-end">
            <Input
              size="sm"
              label="Apply batch to selected"
              maxLength={100}
              value={fillBatch}
              onChange={event => setFillBatch(event.target.value)}
            />
            <Select
              size="sm"
              label="Apply expiry precision"
              value={fillPrecision}
              onChange={event => {
                setFillPrecision(event.target.value === "day" ? "day" : "month");
                setFillExpiry("");
              }}
              options={[{ value: "month", label: "Month" }, { value: "day", label: "Day" }]}
            />
            <DatePicker
              size="sm"
              label="Apply expiry to selected"
              mode={fillPrecision === "month" ? "month" : "date"}
              value={fillExpiry}
              onChange={setFillExpiry}
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!fillBatch.trim() && !fillExpiry.trim()}
              onClick={applyQuickFill}
            >
              Apply to selected
            </Button>
          </div>

          {!hasResults && (
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" type="button" variant="outline" disabled={!missingIds.length}
                onClick={() => { setSelected(missingIds); setConfirmed(false); }}>Select missing</Button>
              <Button size="sm" type="button" variant="outline" disabled={!eligibleRows.length}
                onClick={() => { setSelected(eligibleRows.map(row => row.id)); setConfirmed(false); }}>Select all</Button>
              <Button size="sm" type="button" variant="ghost" disabled={!selection.length}
                onClick={() => { setSelected([]); setConfirmed(false); }}>Clear</Button>
              <span className="text-sm text-text-secondary">{selection.length} selected · {missingIds.length} missing batch</span>
            </div>
          )}

          <Table
            caption="Bulk billing supply details"
            data={rows}
            variant="flat"
            density="compact"
            fitContent
            searchable={false}
            showColumnVisibility={false}
            pagination={rows.length > 10}
            defaultRowsPerPage={10}
            rowsPerPageOptions={[10, 25, 50, 100]}
            columns={[
              {
                key: "select",
                header: "Select",
                render: row => (
                  <Checkbox
                    aria-label={`Select ${row.name}`}
                    disabled={Boolean(row.exclusion)}
                    checked={selected.includes(row.id)}
                    onChange={event => {
                      setSelected(prev => event.target.checked ? [...prev, row.id] : prev.filter(id => id !== row.id));
                      setConfirmed(false);
                    }}
                  />
                ),
              },
              {
                key: "product",
                header: "Product",
                render: row => (
                  <div className="min-w-36">
                    <span className="block text-xs font-semibold text-text">{row.name}</span>
                    {row.medicine.unitDefinition && (
                      <span className="text-[11px] text-text-secondary">
                        1 {row.medicine.unitDefinition.packUnit} = {row.medicine.unitDefinition.unitsPerPack} {row.medicine.unitDefinition.baseUnit}
                      </span>
                    )}
                  </div>
                ),
              },
              {
                key: "batch",
                header: "Batch *",
                render: row => (
                  <Input
                    size="sm"
                    containerClassName="min-w-28"
                    aria-label={`Batch for ${row.name}`}
                    disabled={Boolean(row.exclusion)}
                    maxLength={100}
                    value={row.draft.batchNumber}
                    onChange={event => patchDraft(row.id, { batchNumber: event.target.value })}
                  />
                ),
              },
              {
                key: "expiry",
                header: "Expiry *",
                render: row => (
                  <div className="flex min-w-48 items-center gap-1.5">
                    <Select
                      size="sm"
                      aria-label={`Expiry precision for ${row.name}`}
                      disabled={Boolean(row.exclusion)}
                      value={row.draft.precision}
                      onChange={event => patchDraft(row.id, {
                        precision: event.target.value === "day" ? "day" : "month",
                        expiry: "",
                      })}
                      options={[{ value: "month", label: "Mo" }, { value: "day", label: "Day" }]}
                    />
                    <DatePicker
                      size="sm"
                      className="min-w-32 [&>label]:sr-only"
                      label={`Expiry for ${row.name}`}
                      mode={row.draft.precision === "month" ? "month" : "date"}
                      disabled={Boolean(row.exclusion)}
                      value={row.draft.expiry}
                      onChange={value => patchDraft(row.id, { expiry: value })}
                    />
                  </div>
                ),
              },
              {
                key: "mrp",
                header: "Price / MRP *",
                render: row => (
                  <div className="flex min-w-44 items-center gap-1.5">
                    <Input
                      size="sm"
                      prefix="Rate"
                      inputMode="decimal"
                      aria-label={`Price for ${row.name}`}
                      disabled={Boolean(row.exclusion)}
                      value={row.draft.price}
                      onChange={event => patchDraft(row.id, { price: event.target.value })}
                    />
                    <Input
                      size="sm"
                      prefix="MRP"
                      inputMode="decimal"
                      aria-label={`MRP for ${row.name}`}
                      disabled={Boolean(row.exclusion)}
                      value={row.draft.mrp}
                      onChange={event => patchDraft(row.id, { mrp: event.target.value })}
                    />
                  </div>
                ),
              },
              {
                key: "status",
                header: "Status",
                render: row => {
                  if (results[row.id]) return <span className="text-xs">{results[row.id].message}</span>;
                  if (stopped && selected.includes(row.id)) return <span className="text-xs text-warning-text">Check before retrying</span>;
                  if (row.exclusion) return <span className="text-xs text-text-secondary">{row.exclusion}</span>;
                  if (selected.includes(row.id) && row.validation && !row.validation.ok) {
                    return <span className="text-xs text-error-text">{row.validation.error}</span>;
                  }
                  return (
                    <span className="text-xs text-text-secondary">
                      {row.medicine.billingSupply ? `Current: ${row.medicine.billingSupply.batchNumber}` : "Missing batch & MRP"}
                    </span>
                  );
                },
              },
            ]}
          />

          {!hasResults && (
            <Checkbox
              checked={confirmed}
              disabled={!allSelectedValid}
              onChange={event => setConfirmed(event.target.checked)}
              label="I verified printed batch, expiry and MRP from the physical packs for all selected products."
            />
          )}
        </fieldset>
        {(saving || hasResults) && (
          <p role="status" className="text-sm">{savedCount} {savedCount === 1 ? "supply" : "supplies"} saved out of {displaySelectedCount} selected.</p>
        )}
        {stopped && (
          <Alert variant="warning" title="Update paused">Close and check the refreshed catalogue before retrying remaining products.</Alert>
        )}
      </form>
    </Modal>
  );
}
