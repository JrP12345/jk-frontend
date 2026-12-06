"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { Alert, Badge, Button, DatePicker, Input, Spinner, Table } from "@/components/ui";
import Modal from "@/components/queue/QueueDialog";
import {
  deactivateDpcoCeiling,
  listDpcoCeilingsPage,
  listNdpsRegister,
  listScheduleXRegister,
  saveDpcoCeiling,
  type DpcoCeilingItem,
  type NdpsRegisterItem,
  type ScheduleXRegisterItem,
} from "@/lib/pharmacyCompliancePhase5";
import { parseReceiptPaise } from "@/lib/pharmacyStockReceipts";
import { money } from "./pharmacyWorkspace";

const istToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const maxWithGst = (row: DpcoCeilingItem) =>
  row.maxWithGstPaise ?? Math.round(row.ceilingPricePaise * (1 + row.gstRatePercent / 100));

export function PharmacyDpcoPanel({
  locationId,
  canManage,
  canReadRegister = true,
}: {
  locationId: string;
  canManage: boolean;
  canReadRegister?: boolean;
}) {
  const [ceilings, setCeilings] = useState<DpcoCeilingItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [dpcoSearch, setDpcoSearch] = useState("");
  const [deactivatingId, setDeactivatingId] = useState<string | null>(null);
  const [sxRows, setSxRows] = useState<ScheduleXRegisterItem[]>([]);
  const [ndpsRows, setNdpsRows] = useState<NdpsRegisterItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [readError, setReadError] = useState("");
  const [registerError, setRegisterError] = useState("");
  const [registersAccessible, setRegistersAccessible] = useState(canReadRegister);
  const [addOpen, setAddOpen] = useState(false);

  const load = useCallback(async (searchOverride?: string) => {
    setLoading(true);
    setReadError("");
    setRegisterError("");
    try {
      const ceilingsRes = await listDpcoCeilingsPage(locationId, {
        search: (searchOverride ?? dpcoSearch) || undefined,
        limit: 50,
      });
      setCeilings(ceilingsRes.items);
      setNextCursor(ceilingsRes.nextCursor);
      if (!canReadRegister) {
        setRegistersAccessible(false);
        setSxRows([]);
        setNdpsRows([]);
        return;
      }
      const [sxOutcome, ndpsOutcome] = await Promise.allSettled([
        listScheduleXRegister(locationId),
        listNdpsRegister(locationId),
      ]);
      const isForbidden = (reason: unknown) =>
        (reason as { response?: { status?: number } })?.response?.status === 403;
      if (
        (sxOutcome.status === "rejected" && isForbidden(sxOutcome.reason)) ||
        (ndpsOutcome.status === "rejected" && isForbidden(ndpsOutcome.reason))
      ) {
        setRegistersAccessible(false);
        setSxRows([]);
        setNdpsRows([]);
        return;
      }
      setRegistersAccessible(true);
      const regErrs: string[] = [];
      if (sxOutcome.status === "fulfilled") {
        setSxRows(sxOutcome.value);
      } else {
        regErrs.push("Schedule X register could not be loaded.");
      }
      if (ndpsOutcome.status === "fulfilled") {
        setNdpsRows(ndpsOutcome.value);
      } else {
        regErrs.push("NDPS register could not be loaded.");
      }
      if (regErrs.length) setRegisterError(regErrs.join(" "));
    } catch (err) {
      setReadError(err instanceof Error ? err.message : "Failed to load DPCO & controlled registers.");
    } finally {
      setLoading(false);
    }
  }, [locationId, canReadRegister, dpcoSearch]);

  useEffect(() => {
    void load();
  }, [load]);

  async function loadMoreCeilings() {
    if (!nextCursor) return;
    setError("");
    try {
      const page = await listDpcoCeilingsPage(locationId, {
        search: dpcoSearch || undefined,
        cursor: nextCursor,
        limit: 50,
      });
      setCeilings(prev => {
        const seen = new Set(prev.map(item => item.id));
        return [...prev, ...page.items.filter(item => !seen.has(item.id))];
      });
      setNextCursor(page.nextCursor);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load more DPCO ceilings.");
    }
  }

  async function handleDeactivate(id: string) {
    setError("");
    setDeactivatingId(id);
    try {
      await deactivateDpcoCeiling(id, locationId);
      setCeilings(prev => prev.filter(item => item.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to deactivate ceiling price.");
    } finally {
      setDeactivatingId(null);
    }
  }

  return (
    <div className="space-y-4 p-3 md:p-4">
      {error && <Alert variant="error">{error}</Alert>}
      {readError && <Alert variant="error" title="Could not load ceiling prices" action={<Button size="sm" variant="outline" onClick={() => void load()}>Retry</Button>}>{readError}</Alert>}

      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-text-primary">NPPA DPCO 2013 Ceiling Prices</h3>
          <p className="text-[11px] text-text-secondary">
            Enforces scheduled formulation ceiling prices (excl. GST) and flags GST rate mismatches.
          </p>
        </div>
        {canManage && (
          <Button size="sm" onClick={() => setAddOpen(true)}>
            <Plus size={14} className="mr-1" aria-hidden="true" />
            Add DPCO ceiling
          </Button>
        )}
      </div>

      {loading ? (
        <div className="flex justify-center py-6">
          <Spinner size="sm" label="Loading ceiling prices…" />
        </div>
      ) : !readError && (
        <>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Input
              containerClassName="min-w-[200px] flex-1"
              size="sm"
              type="search"
              aria-label="Filter DPCO ceilings by salt or generic"
              placeholder="Filter server DPCO list by generic salt"
              value={dpcoSearch}
              onChange={e => setDpcoSearch(e.target.value)}
            />
          </div>
          <Table variant="flat" density="compact" showColumnVisibility={false} emptyMessage="No ceiling prices recorded."
            columns={[
              {
                key: "generic",
                header: "Generic / Salt",
                render: r => (
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-medium">{r.genericName}</span>
                      {!r.organizationScoped && <Badge variant="neutral" className="text-[10px]">NPPA Global</Badge>}
                    </div>
                    {(r.strength || r.dosageForm) && (
                      <div className="text-[11px] text-text-secondary">
                        {[r.strength, r.dosageForm].filter(Boolean).join(" · ")}
                      </div>
                    )}
                  </div>
                ),
              },
              { key: "ceiling", header: "Ceiling (excl. GST)", align: "right", render: r => <span className="text-xs tabular-nums">{money(r.ceilingPricePaise / 100)}</span> },
              { key: "gst", header: "GST %", align: "right", render: r => <span className="text-xs tabular-nums">{r.gstRatePercent}%</span> },
              { key: "maxGst", header: "Max retail (incl. GST)", align: "right", render: r => <span className="text-xs font-medium tabular-nums">{money(maxWithGst(r) / 100)}</span> },
              {
                key: "ref",
                header: "NPPA Ref",
                render: r => (
                  <div className="text-xs text-text-secondary">
                    <div>{r.notificationRef}</div>
                    {r.effectiveFrom && <div className="text-[11px]">w.e.f. {r.effectiveFrom}</div>}
                  </div>
                ),
              },
              ...(canManage ? [{
                key: "actions",
                header: "",
                align: "right" as const,
                render: (r: DpcoCeilingItem) => r.organizationScoped ? (
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    loading={deactivatingId === r.id}
                    disabled={Boolean(deactivatingId)}
                    onClick={() => void handleDeactivate(r.id)}
                  >
                    Deactivate
                  </Button>
                ) : null,
              }] : []),
            ]}
            data={ceilings} searchPlaceholder="Search ceiling prices"
            keyField="id"
          />
          {nextCursor && (
            <div className="flex justify-end">
              <Button type="button" size="xs" variant="outline" onClick={() => void loadMoreCeilings()}>
                Load more DPCO ceilings
              </Button>
            </div>
          )}

          {registersAccessible && (
            <>
              {registerError && <Alert variant="warning">{registerError}</Alert>}
              <div className="pt-2">
                <h4 className="mb-2 text-xs font-semibold text-text-primary">
                  Schedule X Register (Form 20F/20G · Rule 65(9) · 2-Year Retention)
                </h4>
                <Table variant="flat" density="compact" showColumnVisibility={false}
                  columns={[
                    { key: "licence", header: "Licence", render: r => <span className="text-xs font-medium">{r.sellerLicenceForm} · {r.sellerLicenceNumber}</span> },
                    { key: "med", header: "Medicine", render: r => <span className="text-xs">{r.medicineName}</span> },
                    { key: "batch", header: "Batch", render: r => <span className="text-xs">{r.batchNumber}</span> },
                    { key: "qty", header: "Qty", render: r => <span className="text-xs">{r.quantityDispensed}</span> },
                    { key: "channel", header: "Channel", render: r => <Badge variant="info">{r.channel}</Badge> },
                    { key: "retain", header: "Retain until", render: r => <span className="text-xs">{r.retentionUntil.slice(0, 10)}</span> },
                  ]}
                  data={sxRows} searchPlaceholder="Search Schedule X dispensing" emptyMessage="No Schedule X dispensing records."
                  keyField="_id"
                />
              </div>

              <div className="pt-2">
                <h4 className="mb-2 text-xs font-semibold text-text-primary">
                  NDPS Register (Form 3E / Rule 52D / Form 3F · 2-Year Retention)
                </h4>
                <Table variant="flat" density="compact" showColumnVisibility={false}
                  columns={[
                    { key: "mode", header: "NDPS Authority", render: r => <span className="text-xs font-medium">{r.ndpsAuthorityMode} · {r.ndpsLicenceNumber}</span> },
                    { key: "med", header: "Medicine", render: r => <span className="text-xs">{r.medicineName}</span> },
                    { key: "batch", header: "Batch", render: r => <span className="text-xs">{r.batchNumber}</span> },
                    { key: "qty", header: "Qty", render: r => <span className="text-xs">{r.quantityDispensed}</span> },
                    { key: "ref", header: "3E / Consignment", render: r => <span className="text-xs">{r.consignmentNoteRef || r.form3ERef || "-"}</span> },
                    { key: "retain", header: "Retain until", render: r => <span className="text-xs">{r.retentionUntil.slice(0, 10)}</span> },
                  ]}
                  data={ndpsRows} searchPlaceholder="Search NDPS dispensing" emptyMessage="No NDPS dispensing records."
                  keyField="_id"
                />
              </div>
            </>
          )}
        </>
      )}

      {addOpen && (
        <AddDpcoModal
          locationId={locationId}
          onClose={() => setAddOpen(false)}
          onSaved={() => {
            setAddOpen(false);
            void load();
          }}
        />
      )}
    </div>
  );
}

function AddDpcoModal({
  locationId,
  onClose,
  onSaved,
}: {
  locationId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [genericName, setGenericName] = useState("");
  const [strength, setStrength] = useState("");
  const [dosageForm, setDosageForm] = useState("");
  const [ceilingRupees, setCeilingRupees] = useState("");
  const [gstRatePercent, setGstRatePercent] = useState("5");
  const [notificationRef, setNotificationRef] = useState("");
  const [effectiveFrom, setEffectiveFrom] = useState(() => istToday());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const parsedCeilingPaise = parseReceiptPaise(ceilingRupees || "0") ?? 0;
  const parsedGstRate = Number(gstRatePercent || 5);
  const gstInclPreviewPaise = parsedCeilingPaise > 0 && Number.isFinite(parsedGstRate)
    ? Math.round(parsedCeilingPaise * (1 + parsedGstRate / 100))
    : 0;
  const show12PercentWarning = parsedGstRate === 12 && (!effectiveFrom || effectiveFrom >= "2025-09-22");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const ceilingPricePaise = parseReceiptPaise(ceilingRupees || "0") ?? 0;
    if (!genericName.trim() || ceilingPricePaise <= 0 || !notificationRef.trim()) {
      setError("Generic name, positive ceiling price, and NPPA notification reference are required.");
      return;
    }
    setBusy(true);
    try {
      await saveDpcoCeiling({
        locationId,
        genericName: genericName.trim(),
        ...(strength.trim() ? { strength: strength.trim() } : {}),
        ...(dosageForm.trim() ? { dosageForm: dosageForm.trim() } : {}),
        ceilingPricePaise,
        gstRatePercent: Number(gstRatePercent || 5),
        notificationRef: notificationRef.trim(),
        effectiveFrom,
      });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save DPCO ceiling.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal fitContent open title="Add NPPA DPCO ceiling price" onClose={onClose} size="md">
      <form onSubmit={handleSubmit} className="space-y-3">
        {error && <Alert variant="error">{error}</Alert>}
        {show12PercentWarning && (
          <Alert variant="warning">
            CBIC Notifications 9/2025-CT(R) &amp; 10/2025-CT(R) moved standard Chapter 30 formulations from 12% to 5% GST w.e.f. 2025-09-22. Confirm if 12% applies for an earlier notification period.
          </Alert>
        )}
        <Input size="sm" label="Generic / formulation" value={genericName} onChange={e => setGenericName(e.target.value)} />
        <div className="grid grid-cols-2 gap-2.5">
          <Input size="sm" label="Strength (optional)" placeholder="e.g. 500mg" value={strength} onChange={e => setStrength(e.target.value)} />
          <Input size="sm" label="Dosage form (optional)" placeholder="e.g. tablet" value={dosageForm} onChange={e => setDosageForm(e.target.value)} />
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <Input size="sm" label="Ceiling/unit excl. GST (₹)" value={ceilingRupees} onChange={e => setCeilingRupees(e.target.value)} />
          <Input size="sm" label="GST rate (%)" type="number" min={0} max={28} value={gstRatePercent} onChange={e => setGstRatePercent(e.target.value)} />
        </div>
        {gstInclPreviewPaise > 0 && (
          <p className="text-xs text-text-secondary">
            Max legal retail price incl. {parsedGstRate}% GST: <strong className="text-text">{money(gstInclPreviewPaise / 100)}</strong> per base unit
          </p>
        )}
        <div className="grid grid-cols-2 gap-2.5">
          <Input size="sm" label="NPPA S.O. reference" value={notificationRef} onChange={e => setNotificationRef(e.target.value)} placeholder="S.O. 1234(E)" />
          <DatePicker size="sm" label="Effective from" value={effectiveFrom} onChange={setEffectiveFrom} />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" size="sm" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={busy}>
            {busy ? "Saving..." : "Save ceiling"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
