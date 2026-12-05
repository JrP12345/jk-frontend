"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, Badge, Button, Input, Select, DatePicker } from "@/components/ui";
import type { TransportMode } from "@/lib/pharmacyWholesaleCompliance";
import { readTransferCompliance, transferComplianceCommand, transferComplianceJson, transferError, type TransferComplianceState } from "@/lib/pharmacyTransfers";
import { triggerBlobDownload } from "@/lib/pharmacyWholesaleInvoice";

export function PharmacyTransferCompliance({ locationId, transferId, canEdit }: { locationId: string; transferId: string; canEdit: boolean }) {
  const [data, setData] = useState<TransferComplianceState | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [vehicle, setVehicle] = useState("");
  const [distance, setDistance] = useState("");
  const [mode, setMode] = useState<TransportMode>("road");
  const [consignmentRef, setConsignmentRef] = useState("");
  const [consignmentDate, setConsignmentDate] = useState("");
  const [irn, setIrn] = useState("");
  const [ackNo, setAckNo] = useState("");
  const [ackDt, setAckDt] = useState("");
  const [qr, setQr] = useState("");
  const [ewbNo, setEwbNo] = useState("");
  const [ewbDate, setEwbDate] = useState("");
  const [validUntil, setValidUntil] = useState("");
  const alive = useRef(false);
  const lock = useRef(false);
  // Retain a failed command's exact payload and key until its outcome is known.
  const [pending, setPending] = useState<{ operation: string; input: object; key: string } | null>(null);
  useEffect(() => {
    alive.current = true;
    void readTransferCompliance(locationId, transferId).then(row => {
      if (!alive.current) return;
      setData(row); setVehicle(row.dispatch?.vehicleNo || ""); setDistance(row.dispatch?.distanceKm?.toString() || "");
      setMode(row.dispatch?.transportMode || "road"); setConsignmentRef(row.dispatch?.consignmentRef || ""); setConsignmentDate(row.dispatch?.consignmentDate || "");
    }).catch(failure => { if (alive.current) setError(transferError(failure)); });
    return () => { alive.current = false; };
  }, [locationId, transferId]);

  async function send(operation: string, input: object) {
    if (!canEdit || lock.current) return;
    lock.current = true; setBusy(true); setError("");
    const command = pending || { operation, input, key: `transfer_compliance_${crypto.randomUUID()}` };
    setPending(command);
    try {
      await transferComplianceCommand(locationId, transferId, command.operation, command.input, command.key);
      if (!alive.current) return;
      setPending(null);
      const row = await readTransferCompliance(locationId, transferId);
      if (alive.current) setData(row);
    } catch (failure) {
      if (alive.current) {
        setError(transferError(failure));
        const status = (failure as { response?: { status?: number } }).response?.status;
        if (status && [400, 403, 409, 422].includes(status)) setPending(null);
      }
    } finally { lock.current = false; if (alive.current) setBusy(false); }
  }
  async function download(kind: "einvoice" | "ewb") {
    setError("");
    try {
      const result = await transferComplianceJson(locationId, transferId, kind);
      if (alive.current) triggerBlobDownload(new Blob([JSON.stringify(result.payload, null, 2)], { type: "application/json" }), result.filename);
    } catch (failure) { if (alive.current) setError(transferError(failure)); }
  }

  return <div className="space-y-3 rounded-xl border border-border/70 p-3">
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className="font-semibold">Transfer clearance</span>
      <Button size="xs" variant="ghost" disabled={busy} onClick={async () => {
        try { const row = await readTransferCompliance(locationId, transferId); if (alive.current) { setData(row); setError(""); } }
        catch (failure) { if (alive.current) setError(transferError(failure)); }
      }}>Refresh clearance</Button>
      {data?.eInvoice?.applicable && (
        <Badge variant={data.eInvoice.status === "irn_generated" && data.eInvoice.verificationStatus === "verified" ? "success" : "warning"}>
          IRN {data.eInvoice.status.replaceAll("_", " ")}
        </Badge>
      )}
      {data?.eWayBill?.applicable && <Badge variant={data.eWayBill.status === "generated" ? "success" : "warning"}>EWB {data.eWayBill.status.replaceAll("_", " ")}</Badge>}
    </div>
    {error && <Alert variant="error">{error}</Alert>}
    {!data && !error && <p className="text-xs text-text-secondary">Loading clearance…</p>}
    {pending && <Button size="xs" loading={busy} onClick={() => void send(pending.operation, pending.input)}>Retry clearance</Button>}
    {data && <>
      <div className="flex flex-wrap gap-2">
        {data.eInvoice?.applicable && <Button size="xs" variant="outline" onClick={() => void download("einvoice")}>IRP JSON</Button>}
        {data.eWayBill?.applicable && <Button size="xs" variant="outline" onClick={() => void download("ewb")}>EWB JSON</Button>}
      </div>
      {canEdit && <fieldset disabled={busy || Boolean(pending)} className="space-y-3">
        <p className="text-xs text-text-secondary">Save transport details, then record the portal acknowledgement. Stock moves only at Dispatch.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <Select size="sm" label="Transfer transport mode" value={mode} onChange={e => setMode(e.target.value as TransportMode)} options={[{ value: "road", label: "Road" }, { value: "rail", label: "Rail" }, { value: "air", label: "Air" }, { value: "ship", label: "Ship" }]} />
          <Input size="sm" label="Transfer vehicle" value={vehicle} onChange={e => setVehicle(e.target.value.toUpperCase())} />
          <Input size="sm" label="Distance (km)" type="number" min="1" step="1" value={distance} onChange={e => setDistance(e.target.value)} />
          {mode !== "road" && <>
            <Input size="sm" label="Transport document" value={consignmentRef} onChange={e => setConsignmentRef(e.target.value)} />
            <DatePicker size="sm" label="Transport document date" value={consignmentDate} onChange={setConsignmentDate} disabled={busy || Boolean(pending)} />
          </>}
        </div>
        <Button size="xs" variant="outline" onClick={() => void send("dispatch", { expectedDispatchRevision: data.dispatch?.revision || 0, mode: "delivery", status: "packed", transportMode: mode, ...(mode === "road" ? { vehicleNo: vehicle } : { consignmentRef, consignmentDate }), ...(distance ? { distanceKm: Number(distance) } : {}) })}>Save transport</Button>
        {data.eInvoice?.applicable && data.eInvoice.status !== "irn_generated" && <div className="space-y-2 border-t border-border/60 pt-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <Input size="sm" label="Transfer IRN" value={irn} onChange={e => setIrn(e.target.value)} />
            <Input size="sm" label="IRP acknowledgement" value={ackNo} onChange={e => setAckNo(e.target.value)} />
            <Input size="sm" label="IRP acknowledgement date" value={ackDt} onChange={e => setAckDt(e.target.value)} />
            <Input size="sm" label="Signed QR payload" value={qr} onChange={e => setQr(e.target.value)} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="xs" disabled={!irn || !ackNo || !ackDt || !qr} onClick={() => void send("irn_manual", { irn, ackNo, ackDt, signedQrCode: qr })}>Record IRN</Button>
            {(data.eInvoice.providerMode === "gsp_api" || data.eInvoice.status === "reconciliation_required") && <>
              <Button size="xs" variant="outline" onClick={() => void send("irn_generate", {})}>Generate IRN</Button>
              <Button size="xs" variant="outline" onClick={() => void send("irn_reconcile", {})}>Check IRP</Button>
            </>}
          </div>
        </div>}
        {data.eWayBill?.applicable && <div className="space-y-2 border-t border-border/60 pt-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <Input size="sm" label="Transfer E-Way Bill" value={ewbNo} onChange={e => setEwbNo(e.target.value)} />
            <DatePicker size="sm" label="EWB generation date" mode="datetime" value={ewbDate} onChange={setEwbDate} disabled={busy || Boolean(pending)} />
            <DatePicker size="sm" label="EWB valid until" mode="datetime" value={validUntil} onChange={setValidUntil} disabled={busy || Boolean(pending)} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="xs" disabled={!ewbNo || !ewbDate || !validUntil} onClick={() => void send("ewb_manual", { ewbNo, ewbDate: new Date(ewbDate).toISOString(), validUntil: new Date(validUntil).toISOString(), transportMode: mode, ...(mode === "road" ? { vehicleNo: vehicle } : { consignmentRef, consignmentDate }) })}>Record EWB</Button>
            {data.eWayBill.providerMode === "gsp_api" && <Button size="xs" variant="outline" onClick={() => void send("ewb_generate", {})}>Generate EWB</Button>}
          </div>
        </div>}
      </fieldset>}
    </>}
  </div>;
}
