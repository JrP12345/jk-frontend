"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, Badge, Button, Input, Select, DatePicker } from "@/components/ui";
import type { TransportMode } from "@/lib/pharmacyWholesaleCompliance";
import { readTransferCompliance, transferComplianceCommand, transferComplianceJson, transferError, type TransferComplianceState } from "@/lib/pharmacyTransfers";
import { triggerBlobDownload } from "@/lib/pharmacyWholesaleInvoice";

export function PharmacyTransferCompliance({
  locationId,
  transferId,
  canEdit,
  transferStatus = "approved",
}: {
  locationId: string;
  transferId: string;
  canEdit: boolean;
  transferStatus?: "draft" | "approved" | "in_transit" | "closed" | "cancelled";
}) {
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
  const [partBReasonCode, setPartBReasonCode] = useState<"1" | "2" | "3" | "4" | "5">("4");
  const [extFromPlace, setExtFromPlace] = useState("");
  const [extFromState, setExtFromState] = useState("");
  const [extRemarks, setExtRemarks] = useState("");
  const [cancelReasonCode, setCancelReasonCode] = useState<"1" | "2" | "3" | "4">("1");
  const [cancelRemarks, setCancelRemarks] = useState("");
  const alive = useRef(false);
  const lock = useRef(false);
  const [pending, setPending] = useState<{ operation: string; input: object; key: string } | null>(null);
  useEffect(() => {
    alive.current = true;
    void readTransferCompliance(locationId, transferId).then(row => {
      if (!alive.current) return;
      setData(row); setVehicle(row.dispatch?.vehicleNo || ""); setDistance(row.dispatch?.distanceKm?.toString() || "");
      setMode(row.dispatch?.transportMode || "road"); setConsignmentRef(row.dispatch?.consignmentRef || ""); setConsignmentDate(row.dispatch?.consignmentDate || "");
      setExtFromPlace(row.dispatch?.shippingCity || ""); setExtFromState(row.dispatch?.shippingStateCode || "");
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

  const preDispatch = transferStatus === "approved";
  const inTransit = transferStatus === "in_transit";

  return <div className="space-y-3 rounded-xl border border-border/70 p-3">
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className="font-semibold">Transfer clearance ({data?.documentNumber || "-"})</span>
      <Button size="xs" variant="ghost" disabled={busy} onClick={async () => {
        try { const row = await readTransferCompliance(locationId, transferId); if (alive.current) { setData(row); setError(""); } }
        catch (failure) { if (alive.current) setError(transferError(failure)); }
      }}>Refresh clearance</Button>
      {data?.eInvoice?.applicable && (
        <Badge variant={data.eInvoice.status === "irn_generated" && data.eInvoice.verificationStatus === "verified" ? "success" : "warning"}>
          IRN {data.eInvoice.status.replaceAll("_", " ")}
        </Badge>
      )}
      {data?.eWayBill?.applicable && (
        <Badge variant={data.eWayBill.status === "generated" ? "success" : data.eWayBill.status === "cancelled" ? "danger" : "warning"}>
          EWB {data.eWayBill.status.replaceAll("_", " ")}
        </Badge>
      )}
    </div>
    {error && <Alert variant="error">{error}</Alert>}
    {!data && !error && <p className="text-xs text-text-secondary">Loading clearance…</p>}
    {pending && <Button size="xs" loading={busy} onClick={() => void send(pending.operation, pending.input)}>Retry clearance</Button>}
    {data && <>
      {data.eInvoice?.irn && (
        <p className="break-all text-[11px] text-text-secondary">
          IRN: <strong>{data.eInvoice.irn}</strong> · Ack: {data.eInvoice.ackNo || "-"} ({data.eInvoice.ackDt || "-"})
        </p>
      )}
      {data.eWayBill?.ewbNo && (
        <p className="text-[11px] text-text-secondary">
          EWB: <strong>{data.eWayBill.ewbNo}</strong> · Valid till: {data.eWayBill.validUntil || "-"}
          {data.eWayBill.vehicleNo ? ` · Veh ${data.eWayBill.vehicleNo}` : ""}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {data.eInvoice?.applicable && <Button size="xs" variant="outline" onClick={() => void download("einvoice")}>IRP JSON</Button>}
        {data.eWayBill?.applicable && <Button size="xs" variant="outline" onClick={() => void download("ewb")}>EWB JSON</Button>}
      </div>
      {canEdit && <fieldset disabled={busy || Boolean(pending)} className="space-y-3">
        <p className="text-xs text-text-secondary">
          {inTransit
            ? "Transfer is in transit: Part-B conveyance updates, reconciliation, and 8h validity extension remain active."
            : "Save transport details, then generate or record portal clearance before physical dispatch."}
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          <Select size="sm" label="Transfer transport mode" value={mode} onChange={e => setMode(e.target.value as TransportMode)} options={[{ value: "road", label: "Road" }, { value: "rail", label: "Rail" }, { value: "air", label: "Air" }, { value: "ship", label: "Ship" }]} />
          <Input size="sm" label="Transfer vehicle" value={vehicle} onChange={e => setVehicle(e.target.value.toUpperCase())} />
          <Input size="sm" label="Distance (km)" type="number" min="1" step="1" value={distance} onChange={e => setDistance(e.target.value)} />
          {mode !== "road" && <>
            <Input size="sm" label="Transport document" value={consignmentRef} onChange={e => setConsignmentRef(e.target.value)} />
            <DatePicker size="sm" label="Transport document date" value={consignmentDate} onChange={setConsignmentDate} disabled={busy || Boolean(pending)} />
          </>}
        </div>
        {preDispatch && (
          <Button size="xs" variant="outline" onClick={() => void send("dispatch", { expectedDispatchRevision: data.dispatch?.revision || 0, mode: "delivery", status: "packed", transportMode: mode, ...(mode === "road" ? { vehicleNo: vehicle } : { consignmentRef, consignmentDate }), ...(distance ? { distanceKm: Number(distance) } : {}) })}>
            Save transport
          </Button>
        )}
        {preDispatch && data.eInvoice?.applicable && data.eInvoice.status !== "irn_generated" && <div className="space-y-2 border-t border-border/60 pt-3">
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
          {preDispatch && (!data.eWayBill.ewbNo || data.eWayBill.status === "cancelled") && (
            <>
              <div className="grid gap-2 sm:grid-cols-3">
                <Input size="sm" label="Transfer E-Way Bill" maxLength={12} value={ewbNo} onChange={e => setEwbNo(e.target.value.replace(/\D/g, "").slice(0, 12))} />
                <Input size="sm" label="EWB generation date" placeholder="DD/MM/YYYY HH:mm:ss" value={ewbDate} onChange={e => setEwbDate(e.target.value)} />
                <Input size="sm" label="EWB valid until" placeholder="DD/MM/YYYY HH:mm:ss" value={validUntil} onChange={e => setValidUntil(e.target.value)} />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="xs" disabled={ewbNo.length !== 12 || !ewbDate.trim()} onClick={() => void send("ewb_manual", { ewbNo, ewbDate: ewbDate.trim(), ...(validUntil.trim() ? { validUntil: validUntil.trim() } : {}), transportMode: mode, ...(mode === "road" ? { vehicleNo: vehicle } : { consignmentRef, consignmentDate }) })}>Record EWB</Button>
                {(data.eWayBill.providerMode === "gsp_api" || data.eWayBill.providerMode === "irp_integrated") && (
                  <>
                    <Button size="xs" variant="outline" onClick={() => void send("ewb_generate", {})}>Generate EWB</Button>
                    <Button size="xs" variant="outline" onClick={() => void send("ewb_reconcile", {})}>Reconcile EWB</Button>
                  </>
                )}
              </div>
            </>
          )}
          {data.eWayBill.ewbNo && ["generated", "part_b_pending"].includes(data.eWayBill.status) && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-end gap-2">
                <Select
                  size="sm"
                  label="Part B reason"
                  value={partBReasonCode}
                  onChange={e => setPartBReasonCode(e.target.value as "1" | "2" | "3" | "4" | "5")}
                  options={[
                    { value: "4", label: "First Time" },
                    { value: "1", label: "Breakdown" },
                    { value: "2", label: "Transshipment" },
                    { value: "3", label: "Others" },
                    { value: "5", label: "Natural Calamities" },
                  ]}
                />
                <Button size="xs" variant="outline" onClick={() => void send("ewb_part_b", { transportMode: mode, reasonCode: partBReasonCode, ...(mode === "road" ? { vehicleNo: vehicle } : { consignmentRef, consignmentDate }) })}>
                  Sync Part-B
                </Button>
                <Button size="xs" variant="outline" onClick={() => void send("ewb_reconcile", {})}>
                  Reconcile EWB
                </Button>
              </div>
              <div className="grid gap-2 sm:grid-cols-3">
                <Input size="sm" label="Transit place (for extension)" value={extFromPlace} onChange={e => setExtFromPlace(e.target.value)} />
                <Input size="sm" label="Transit state code" maxLength={2} value={extFromState} onChange={e => setExtFromState(e.target.value.replace(/\D/g, "").slice(0, 2))} />
                <Input size="sm" label="Extension remarks" maxLength={50} value={extRemarks} onChange={e => setExtRemarks(e.target.value)} />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="xs"
                  variant="outline"
                  disabled={!extFromPlace.trim() || extFromState.length !== 2 || extRemarks.trim().length < 3}
                  onClick={() => void send("ewb_extend", { transportMode: mode, fromPlace: extFromPlace.trim(), fromStateCode: extFromState, remainingDistance: Math.max(1, Number(distance || 50)), extnRsnCode: "3", extnRemarks: extRemarks.trim(), ...(mode === "road" ? { vehicleNo: vehicle } : { consignmentRef, consignmentDate }), ...(validUntil.trim() ? { validUntil: validUntil.trim(), manualPortalConfirmed: true } : {}) })}
                >
                  Extend EWB Validity
                </Button>
                {preDispatch && (
                  <>
                    <Select size="sm" aria-label="Cancel reason" value={cancelReasonCode} onChange={e => setCancelReasonCode(e.target.value as "1" | "2" | "3" | "4")} options={[{ value: "1", label: "1 Duplicate" }, { value: "2", label: "2 Order cancelled" }, { value: "3", label: "3 Data entry" }, { value: "4", label: "4 Others" }]} />
                    <Input size="sm" placeholder="Cancel remarks (min 3)" maxLength={50} value={cancelRemarks} onChange={e => setCancelRemarks(e.target.value)} />
                    <Button size="xs" variant="danger" disabled={cancelRemarks.trim().length < 3} onClick={() => void send("ewb_cancel", { cancelReasonCode, cancelRemarks: cancelRemarks.trim(), ...(data.eWayBill?.providerMode === "manual_portal" ? { manualPortalConfirmed: true } : {}) })}>
                      Cancel EWB
                    </Button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>}
      </fieldset>}
    </>}
  </div>;
}
