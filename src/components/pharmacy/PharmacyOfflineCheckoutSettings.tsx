"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, Button, Checkbox, Input, Select } from "@/components/ui";
import api from "@/lib/api";
import type { OrganizationMember } from "@/services/organization.service";
import { organizationPath } from "@/services/organization.service";
import { activeDrawer, type CashierDrawer } from "@/lib/pharmacyTill";
import { useAuthStore } from "@/store/authStore";
import { authScopeKey } from "@/lib/authScope";
import { cancelOfflinePreparation, openOfflineCheckout, prepareOfflineCheckout, startOfflineCheckout, synchronizePharmacyBackup } from "@/lib/pharmacyOfflineCheckout";
import { readOfflineSession, type OfflineSessionControl } from "@/lib/pharmacyOfflineSession";
import { generateLanCounterKeyPair, importLanCoordinatorReceipt, readOfflineLanCoordinatorSeed, type LanOperatorPairInput } from "@/lib/pharmacyOfflineLan";

function downloadJsonFile(filename: string, payload: unknown) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  try { link.click(); } finally { link.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000); }
}

export function PharmacyOfflineCheckoutSettings({ organizationId, locationId, disabled, canPrepare = true, onBusyChange }: {
  organizationId: string; locationId: string; disabled?: boolean; canPrepare?: boolean; onBusyChange: (busy: boolean) => void;
}) {
  const user = useAuthStore(state => state.user), owner = authScopeKey(user), alive = useRef(true), lock = useRef(false);
  const [control, setControl] = useState<OfflineSessionControl | null>(null), [ready, setReady] = useState(false);
  const [passphrase, setPassphrase] = useState(""), [reference, setReference] = useState(""), [count, setCount] = useState("100"), [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(""), [error, setError] = useState("");
  const [backup, setBackup] = useState<File | null>(null), [recoveryStatus, setRecoveryStatus] = useState("");
  const [backupStatus, setBackupStatus] = useState("");
  const [lanEnabled, setLanEnabled] = useState(false);
  const [lanOperators, setLanOperators] = useState<Array<LanOperatorPairInput & { privateKeyJwk: JsonWebKey }>>([]);
  const [lanCounterId, setLanCounterId] = useState("counter_lan_2");
  const [lanActorId, setLanActorId] = useState("");
  const [lanShiftId, setLanShiftId] = useState("");
  const [lanMembers, setLanMembers] = useState<OrganizationMember[]>([]);
  const [openDrawers, setOpenDrawers] = useState<CashierDrawer[]>([]);
  const [lanStatus, setLanStatus] = useState("");
  const [lanReceiptFile, setLanReceiptFile] = useState<File | null>(null);
  const current = () => alive.current && authScopeKey(useAuthStore.getState().user) === owner;
  useEffect(() => {
    alive.current = true;
    void readOfflineSession({ organizationId, locationId }).then(value => { if (current()) setControl(value); }).catch(failure => { if (current()) setError((failure as Error).message); }).finally(() => { if (current()) setReady(true); });
    return () => { alive.current = false; };
    // Parent form is keyed by operator and branch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [organizationId, locationId]);
  useEffect(() => {
    if (!lanEnabled || !organizationId) return;
    let active = true;
    void api
      .get(organizationPath(`/pharmacy/locations/${encodeURIComponent(locationId)}/members`, organizationId))
      .then(res => { if (active) setLanMembers((res.data?.data?.members || []) as OrganizationMember[]); })
      .catch(() => { /* optional directory */ });
    void activeDrawer(locationId, undefined, "pharmacy")
      .then(d => { if (active) setOpenDrawers(d ? [d] : []); })
      .catch(() => { /* optional drawer */ });
    return () => { active = false; };
  }, [lanEnabled, organizationId, locationId]);
  async function act(action: "prepare" | "backup" | "close" | "cancel" | "restore") {
    if (!current() || !user || lock.current || disabled) return;
    lock.current = true; setBusy(action); onBusyChange(true); setError(""); setBackupStatus("");
    let runtime: Awaited<ReturnType<typeof openOfflineCheckout>> | undefined;
    try {
      const saved = await readOfflineSession({ organizationId, locationId });
      if (action === "prepare") {
        const original = saved && saved.phase !== "closed"
          ? saved
          : await startOfflineCheckout({ organizationId, locationId }, user.id, reference, Number(count), lanEnabled && lanOperators.length ? lanOperators.map(({ privateKeyJwk: _priv, ...pub }) => pub) : undefined);
        if (current()) setControl(original);
        await prepareOfflineCheckout(original, user.id, passphrase);
      } else if (action === "restore") {
        if (!backup || backup.size > 64 * 1024 * 1024) throw new Error("Choose an encrypted recovery backup up to 64 MB.");
        const result = await synchronizePharmacyBackup({ organizationId, locationId }, await backup.text(), passphrase,
          (done, total) => { if (current()) setRecoveryStatus(`Original bills confirmed: ${done} of ${total}`); });
        if (current()) setRecoveryStatus(`${result.imported} original bills confirmed. ${result.released ? "The stopped session is reconciled." : "The original PC must still stop and reconcile its ledger before branch release."}`);
      } else if (action === "cancel") {
        if (!saved) throw new Error("Original preparation is missing.");
        await cancelOfflinePreparation(saved, user.id, reference);
      } else {
        if (!saved) throw new Error("Original protected session is missing.");
        runtime = await openOfflineCheckout(saved, user.id, passphrase);
        if (!current()) return;
        if (action === "close") { await runtime.stop(reference); await runtime.reconcile(reference); }
        else {
          const content = await runtime.ledger.exportRecoveryBackup(), link = document.createElement("a"), url = URL.createObjectURL(new Blob([content], { type: "application/json" }));
          link.href = url; link.download = `ekavyu-offline-${locationId.slice(-6)}-${saved.authorityId}.json`; document.body.append(link);
          try { link.click(); if (current()) setBackupStatus("Backup download requested. Check your browser downloads, keep a separate USB or cloud copy, and verify that file through backup recovery. A download request does not confirm a stored backup."); }
          finally { link.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000); }
        }
      }
    } catch (failure) { if (current()) setError((failure as { response?: { data?: { message?: string } } }).response?.data?.message || (failure as Error).message); }
    finally {
      runtime?.close(); lock.current = false;
      if (current()) {
        const latest = await readOfflineSession({ organizationId, locationId }).catch(() => null);
        if (current()) { setPassphrase(""); setBusy(""); setConfirmed(false); setControl(latest); onBusyChange(false); }
      }
    }
  }
  const inPreparation = Boolean(control && ["claiming", "owned", "prepared"].includes(control.phase)), issued = Boolean(control && ["active", "stopped", "closed"].includes(control.phase));
  return <section aria-label="Final offline cash billing" className="space-y-3 rounded-control border border-border p-3">
    <p className="text-sm font-semibold">Offline cash billing on this PC</p>
    <p className="text-sm text-text-secondary">One operator, reviewed ordinary medicines and tracked stock. This PC owns the branch stock and cash drawer until you stop and synchronize. Other stock changes wait until then.</p>
    {!ready && <p role="status">Opening saved offline setup…</p>}
    {control && <p className="text-sm">Session: <strong>{control.phase === "closed" ? "Reconciled" : control.phase}</strong></p>}
    {error && <Alert variant="error" title="Original offline session needs attention">{error}</Alert>}
    <Input label="Offline passphrase" type="password" autoComplete="off" minLength={12} maxLength={128} value={passphrase} disabled={Boolean(busy) || disabled} onChange={event => setPassphrase(event.target.value)} />
    <p className="text-xs text-text-secondary">Use 12–128 characters and keep it with your protected backups. It is required after restarting this browser; it is never sent to the server.</p>
    <Input label="Preparation or reconciliation review reference" value={reference} maxLength={500} disabled={Boolean(busy) || disabled} onChange={event => setReference(event.target.value)} />
    {canPrepare && (!control || control.phase === "closed") && <Input label="Numbers for the next session (1–1000)" inputMode="numeric" value={count} maxLength={4} onChange={event => setCount(event.target.value)} disabled={Boolean(busy) || disabled} />}
    {canPrepare && (!control || inPreparation || control.phase === "closed") && <>
      <Checkbox label="I confirm this is the designated PC and understand the cash-only branch ownership" checked={confirmed} disabled={Boolean(busy) || disabled} onChange={event => setConfirmed(event.target.checked)} />
      <Button type="button" size="sm" disabled={!ready || disabled || Boolean(busy) || !confirmed || passphrase.length < 12 || reference.trim().length < 3 || Boolean(control?.cancellation)} loading={busy === "prepare"} onClick={() => { void act("prepare"); }}>{inPreparation ? "Recover original preparation" : "Prepare offline cash billing"}</Button>
    </>}
    <div className="flex flex-wrap gap-2">
      {inPreparation && <Button type="button" size="sm" variant="outline" disabled={disabled || Boolean(busy) || reference.trim().length < 3} onClick={() => { void act("cancel"); }}>Cancel unactivated preparation</Button>}
      {issued && <Button type="button" size="sm" variant="outline" disabled={disabled || Boolean(busy) || passphrase.length < 12} onClick={() => { void act("backup"); }}>Download encrypted recovery backup</Button>}
      {control && ["active", "stopped"].includes(control.phase) && <Button type="button" size="sm" variant="outline" disabled={disabled || Boolean(busy) || passphrase.length < 12 || reference.trim().length < 3} loading={busy === "close"} onClick={() => { void act("close"); }}>Stop, synchronize &amp; release branch</Button>}
    </div>
    {backupStatus && <p role="status" className="text-xs text-text-secondary">{backupStatus}</p>}
    <details><summary className="cursor-pointer text-sm">Recover original bills from an encrypted backup</summary><div className="mt-3 space-y-3">
      <p className="text-xs text-text-secondary">Recovery verifies the original PC signatures and preserves invoice numbers. It never restores a writable number lease or enrolls a replacement PC.</p>
      <Input label="Encrypted recovery backup" type="file" accept=".json,application/json" disabled={Boolean(busy) || disabled} onChange={event => setBackup(event.target.files?.[0] || null)} />
      <Button type="button" size="sm" variant="outline" disabled={disabled || Boolean(busy) || !backup || backup.size > 64 * 1024 * 1024 || passphrase.length < 12} onClick={() => { void act("restore"); }}>Verify &amp; synchronize original backup</Button>
      {recoveryStatus && <p className="text-sm" role="status">{recoveryStatus}</p>}
    </div></details>
    <details><summary className="cursor-pointer text-sm">Multi-till LAN Hub pairing &amp; receipt sync</summary><div className="mt-3 space-y-2">
      <p className="text-xs text-text-secondary">Pair additional branch cashiers and INR drawers under one local LAN coordinator so multiple tills share stock and sequential invoice numbering without internet.</p>
      <Checkbox label="Enable Multi-Till LAN Hub mode for next offline session" checked={lanEnabled} disabled={Boolean(busy) || disabled} onChange={event => setLanEnabled(event.target.checked)} />
      {lanEnabled && (
        <div className="space-y-2 rounded border border-border p-2">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <Input size="sm" label="Paired Counter ID" value={lanCounterId} onChange={e => setLanCounterId(e.target.value)} />
            <Select
              size="sm"
              label="Paired cashier"
              value={lanActorId}
              onChange={e => setLanActorId(e.target.value)}
              options={[
                { value: "", label: "Select cashier" },
                ...lanMembers.map(m => ({ value: m.id, label: `${m.name} (${m.role})` })),
              ]}
            />
            <Select
              size="sm"
              label="Open INR drawer"
              value={lanShiftId}
              onChange={e => setLanShiftId(e.target.value)}
              options={[
                { value: "", label: "Select active drawer" },
                ...openDrawers.map(d => ({ value: d.id, label: `${d.drawerCode} · ${d.cashierName} (Rev ${d.revision})` })),
              ]}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="xs"
              variant="outline"
              disabled={!lanActorId.trim() || !lanShiftId.trim()}
              onClick={() => {
                void generateLanCounterKeyPair().then(kp => {
                  if (!current()) return;
                  const opId = `op_${lanOperators.length + 1}_${lanCounterId.trim()}`;
                  const drawer = openDrawers.find(d => d.id === lanShiftId.trim());
                  setLanOperators(prev => [...prev, { operatorId: opId, counterId: lanCounterId.trim(), actorId: lanActorId.trim(), shiftId: lanShiftId.trim(), expectedDrawerRevision: drawer?.revision ?? 0, publicKey: kp.publicKey, privateKeyJwk: kp.privateKeyJwk }]);
                  setLanStatus(`Paired ${lanCounterId.trim()} with fresh P-256 key.`);
                  setLanActorId("");
                  setLanShiftId("");
                });
              }}
            >
              Pair counter key &amp; drawer
            </Button>
            {lanOperators.length > 0 && (
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => {
                  downloadJsonFile(`ekavyu-lan-counters-${locationId.slice(-6)}.json`, lanOperators);
                  setLanStatus("Downloaded paired counter keys and drawer references.");
                }}
              >
                Download counter credentials
              </Button>
            )}
          </div>
          {lanOperators.length > 0 && <p className="text-xs">Paired counters: {lanOperators.map(o => o.counterId).join(", ")}</p>}
        </div>
      )}
      {control && ["active", "stopped"].includes(control.phase) && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="xs"
            variant="outline"
            disabled={Boolean(busy)}
            onClick={() => {
              setLanStatus("");
              void readOfflineLanCoordinatorSeed({ organizationId, locationId }, control.authorityId)
                .then(res => {
                  if (!current()) return;
                  downloadJsonFile(`ekavyu-lan-seed-${locationId.slice(-6)}-${control.authorityId.slice(0, 8)}.json`, res.seed);
                  setLanStatus(`LAN Coordinator seed downloaded (${Array.isArray((res.seed as any)?.operators) ? (res.seed as any).operators.length : 0} paired counters).`);
                })
                .catch(err => { if (current()) setError((err as Error).message || "LAN seed unavailable for this session."); });
            }}
          >
            Load LAN Hub seed
          </Button>
          <Input size="sm" label="LAN coordinator receipts JSON" type="file" accept=".json,application/json" disabled={Boolean(busy)} onChange={e => setLanReceiptFile(e.target.files?.[0] || null)} />
          <Button
            type="button"
            size="xs"
            variant="outline"
            disabled={!lanReceiptFile || Boolean(busy) || lanReceiptFile.size > 16 * 1024 * 1024}
            onClick={() => {
              if (!lanReceiptFile || lock.current || lanReceiptFile.size > 16 * 1024 * 1024) return;
              lock.current = true;
              setBusy("lanImport");
              setError("");
              void lanReceiptFile.text().then(async text => {
                const parsed = JSON.parse(text) as Record<string, unknown> | Array<Record<string, unknown>>;
                const rows = Array.isArray(parsed) ? parsed : [parsed];
                let countImported = 0;
                for (const row of rows) {
                  await importLanCoordinatorReceipt({ organizationId, locationId }, row);
                  countImported++;
                }
                if (current()) setLanStatus(`Imported ${countImported} LAN coordinator receipt(s).`);
              }).catch(err => {
                if (current()) setError((err as Error).message || "Failed to import LAN coordinator receipt batch.");
              }).finally(() => {
                lock.current = false;
                if (current()) setBusy("");
              });
            }}
          >
            Import LAN receipts
          </Button>
        </div>
      )}
      {lanStatus && <p role="status" className="text-xs text-text-secondary">{lanStatus}</p>}
    </div></details>
    {busy && <p role="status">{busy === "prepare" ? "Verifying and saving the original prepared stock…" : busy === "close" ? "Stopping this ledger and synchronizing its original receipts…" : busy === "backup" ? "Exporting encrypted recovery evidence…" : "Recovering the original cancellation…"}</p>}
  </section>;
}
