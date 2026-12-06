"use client";

import { useEffect, useState } from "react";
import { Alert, Badge, Button, Checkbox, Input, Select, Spinner } from "@/components/ui";
import Modal from "@/components/queue/QueueDialog";
import { apiErrorMessage } from "@/lib/apiError";
import {
  closePharmacyRecall,
  disposePharmacyRecall,
  initiateClosedLoopRecall,
  listPharmacyRecalls,
  notifyPharmacyRecall,
  type PharmacyRecallRecord,
} from "@/lib/pharmacySaleControls";

export function PharmacyRecallWorkspace({
  locationId,
  medicineId,
  productName,
  batches,
  canManage,
  onClose,
  onChanged,
}: {
  locationId: string;
  medicineId: string;
  productName: string;
  batches: Array<{ id: string; batchNumber: string; status: string }>;
  canManage: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [recalls, setRecalls] = useState<PharmacyRecallRecord[]>([]);
  const [active, setActive] = useState<PharmacyRecallRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [batchId, setBatchId] = useState("");
  const [severity, setSeverity] = useState<"class_i" | "class_ii" | "class_iii">("class_ii");
  const [reason, setReason] = useState("");
  const [noticeReference, setNoticeReference] = useState("");
  const [confirmedInit, setConfirmedInit] = useState(false);

  const [disposeBatchId, setDisposeBatchId] = useState("");
  const [disposeQty, setDisposeQty] = useState("1");
  const [disposeRef, setDisposeRef] = useState("");
  const [closureRef, setClosureRef] = useState("");
  const [closureSummary, setClosureSummary] = useState("");
  const [confirmedClose, setConfirmedClose] = useState(false);

  useEffect(() => {
    let activeFlag = true;
    void (async () => {
      try {
        const items = await listPharmacyRecalls(locationId);
        if (!activeFlag) return;
        setRecalls(items);
        setActive(prev => {
          if (prev) return items.find(r => r.id === prev.id) || null;
          return items.length ? items.find(r => r.medicineId === medicineId && r.status !== "closed") || items[0] : null;
        });
      } catch (e) {
        if (activeFlag) setError(apiErrorMessage(e, "Recall workspace could not be loaded."));
      } finally {
        if (activeFlag) setLoading(false);
      }
    })();
    return () => {
      activeFlag = false;
    };
  }, [locationId, medicineId]);

  async function handleInitiate(e: React.FormEvent) {
    e.preventDefault();
    if (!canManage || !confirmedInit || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const created = await initiateClosedLoopRecall({
        locationId,
        medicineId,
        ...(batchId ? { batchId } : {}),
        severity,
        reason: reason.trim(),
        noticeReference: noticeReference.trim(),
        confirmed: true,
      });
      setActive(created);
      setRecalls(prev => [created, ...prev.filter(r => r.id !== created.id)]);
      setConfirmedInit(false);
      setReason("");
      setNoticeReference("");
      setNotice(`Recall ${created.recallNumber} initiated and quarantine holds applied.`);
      onChanged();
    } catch (err) {
      setError(apiErrorMessage(err, "Could not initiate recall."));
    } finally {
      setBusy(false);
    }
  }

  async function handleNotify() {
    if (!active || !canManage || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const updated = await notifyPharmacyRecall(active.id, {
        locationId,
        expectedRevision: active.revision,
        messageNote: `Urgent recall notice for ${active.productName}`,
      });
      setActive(updated);
      setRecalls(prev => prev.map(r => (r.id === updated.id ? updated : r)));
      setNotice(`Dispatched recall alerts (${updated.summary.notifiedCount} notified).`);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not dispatch recall notifications."));
    } finally {
      setBusy(false);
    }
  }

  async function handleDispose() {
    if (!active || busy || !disposeBatchId) return;
    const qty = Number(disposeQty);
    if (!Number.isSafeInteger(qty) || qty <= 0) {
      setError("Enter a valid positive whole base-unit quantity for quarantine disposal.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const updated = await disposePharmacyRecall(active.id, {
        locationId,
        expectedRevision: active.revision,
        action: "quarantine_disposal",
        batchId: disposeBatchId,
        quantity: qty,
        referenceNote: disposeRef.trim(),
      });
      setActive(updated);
      setRecalls(prev => prev.map(r => (r.id === updated.id ? updated : r)));
      setDisposeRef("");
      setNotice(`Recorded quarantine disposal of ${qty} unit(s).`);
      onChanged();
    } catch (err) {
      setError(apiErrorMessage(err, "Could not record quarantine disposal."));
    } finally {
      setBusy(false);
    }
  }

  async function handleCloseRecall() {
    if (!active || !canManage || !confirmedClose || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const closed = await closePharmacyRecall(active.id, {
        locationId,
        expectedRevision: active.revision,
        closureReference: closureRef.trim(),
        dispositionSummary: closureSummary.trim(),
        confirmedZeroRemaining: true,
      });
      setActive(closed);
      setRecalls(prev => prev.map(r => (r.id === closed.id ? closed : r)));
      setConfirmedClose(false);
      setNotice(`Recall ${closed.recallNumber} closed.`);
      onChanged();
    } catch (err) {
      setError(apiErrorMessage(err, "Could not close recall."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal fitContent open presentation="sheet" title="Closed-loop medicine recalls" description={productName} size="xl" busy={busy} onClose={onClose}>
      <div className="space-y-4 text-xs">
        {error && <Alert variant="error" title="Recall action needs attention">{error}</Alert>}
        {notice && <Alert variant="success" title="Recall updated">{notice}</Alert>}
        {loading && (
          <div role="status" className="flex items-center gap-2 text-text-secondary">
            <Spinner size="sm" />
            <span>Loading recall workflows...</span>
          </div>
        )}

        {canManage && (
          <form onSubmit={handleInitiate} className="space-y-3 rounded-xl border border-border bg-surface p-3">
            <h3 className="text-xs font-semibold text-text">Initiate new cross-branch recall for {productName}</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Select
                size="sm"
                label="Batch scope"
                value={batchId}
                onChange={e => setBatchId(e.target.value)}
                options={[
                  { value: "", label: "All batches of product" },
                  ...batches.map(b => ({ value: b.id, label: `${b.batchNumber} · ${b.status}` })),
                ]}
              />
              <Select
                size="sm"
                label="Severity"
                value={severity}
                onChange={e => setSeverity(e.target.value as "class_i" | "class_ii" | "class_iii")}
                options={[
                  { value: "class_i", label: "Class I (Critical)" },
                  { value: "class_ii", label: "Class II (Major)" },
                  { value: "class_iii", label: "Class III (Minor)" },
                ]}
              />
              <Input size="sm" label="Authority / notice reference" required minLength={3} value={noticeReference} onChange={e => setNoticeReference(e.target.value)} />
            </div>
            <Input size="sm" label="Recall reason" required minLength={3} value={reason} onChange={e => setReason(e.target.value)} />
            <Checkbox label="Confirm cross-branch quarantine hold and staff alert creation" checked={confirmedInit} onChange={e => setConfirmedInit(e.target.checked)} />
            <div className="flex justify-end">
              <Button size="sm" type="submit" disabled={!confirmedInit || busy} loading={busy}>
                Initiate recall & quarantine
              </Button>
            </div>
          </form>
        )}

        {recalls.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {recalls.map(r => (
              <Button
                key={r.id}
                size="xs"
                variant={active?.id === r.id ? "primary" : "outline"}
                onClick={() => setActive(r)}
              >
                {r.recallNumber} · {r.status.replace(/_/g, " ")}
              </Button>
            ))}
          </div>
        )}

        {active && (
          <div className="space-y-3 rounded-xl border border-border bg-surface-alt/40 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <strong className="text-xs font-semibold text-text">
                  {active.recallNumber} · {active.productName} {active.batchNumber ? `(Batch ${active.batchNumber})` : "(All batches)"}
                </strong>
                <p className="text-text-secondary">
                  Ref: {active.noticeReference} · Quarantined: {active.summary.quarantinedUnits} · Disposed: {active.summary.disposedUnits} · Supplier returned: {active.summary.supplierReturnedUnits} · Notified: {active.summary.notifiedCount}
                </p>
              </div>
              <Badge variant={active.status === "closed" ? "success" : "warning"}>{active.status.replace(/_/g, " ")}</Badge>
            </div>

            {active.branchScopes.length > 0 && (
              <div className="space-y-1">
                {active.branchScopes.map(b => (
                  <p key={`${b.locationId}:${b.medicineId}`} className="text-text-secondary">
                    <strong className="text-text">{b.branchName}</strong>: {b.quarantinedUnits} quarantined, {b.disposedUnits} disposed
                    {b.offlineNotice ? ` — ${b.offlineNotice}` : ""}
                  </p>
                ))}
              </div>
            )}

            {active.affectedSupplies.length > 0 && (
              <div className="space-y-1.5 border-t border-border/60 pt-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="text-xs font-semibold text-text">Affected supplies ({active.affectedSupplies.length})</strong>
                  {canManage && active.status !== "closed" && (
                    <Button size="xs" variant="outline" disabled={busy} onClick={() => void handleNotify()}>
                      Notify affected contacts
                    </Button>
                  )}
                </div>
                <ul className="divide-y divide-border/60 rounded-xl border border-border/70 bg-surface text-xs">
                  {active.affectedSupplies.map(s => (
                    <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                      <span>
                        {s.documentNumber} ({s.supplyType.replace(/_/g, " ")}) · {s.recipientName || "Customer"}{" "}
                        {s.recipientPhoneMasked ? `· ${s.recipientPhoneMasked}` : ""}
                      </span>
                      <Badge variant={s.notificationStatus === "acknowledged" || s.notificationStatus === "queued" ? "success" : "neutral"}>
                        {s.notificationStatus.replace(/_/g, " ")}
                      </Badge>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {active.status !== "closed" && (
              <div className="grid grid-cols-1 gap-3 border-t border-border/60 pt-3 sm:grid-cols-2">
                <div className="space-y-2 rounded-xl border border-border bg-surface p-3">
                  <strong className="block text-xs font-semibold text-text">Quarantine disposal (current branch)</strong>
                  <Select
                    size="sm"
                    label="Quarantined batch"
                    value={disposeBatchId}
                    onChange={e => setDisposeBatchId(e.target.value)}
                    options={[
                      { value: "", label: "Select batch" },
                      ...batches.filter(b => b.status === "quarantined").map(b => ({ value: b.id, label: b.batchNumber })),
                    ]}
                  />
                  <Input size="sm" type="number" min={1} label="Dispose units" value={disposeQty} onChange={e => setDisposeQty(e.target.value)} />
                  <Input size="sm" label="Destruction / disposal certificate ref" value={disposeRef} onChange={e => setDisposeRef(e.target.value)} />
                  <Button size="xs" disabled={busy || !disposeBatchId || disposeRef.trim().length < 3} onClick={() => void handleDispose()}>
                    Record quarantine disposal
                  </Button>
                </div>

                {canManage && (
                  <div className="space-y-2 rounded-xl border border-border bg-surface p-3">
                    <strong className="block text-xs font-semibold text-text">Close recall</strong>
                    <Input size="sm" label="Closure reference" value={closureRef} onChange={e => setClosureRef(e.target.value)} />
                    <Input size="sm" label="Disposition summary" value={closureSummary} onChange={e => setClosureSummary(e.target.value)} />
                    <Checkbox label="Confirm zero remaining recalled units across branches" checked={confirmedClose} onChange={e => setConfirmedClose(e.target.checked)} />
                    <Button size="xs" disabled={busy || !confirmedClose || closureRef.trim().length < 3 || closureSummary.trim().length < 3} onClick={() => void handleCloseRecall()}>
                      Close recall
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
