"use client";

import { useState } from "react";
import { Download, FileCheck2, Package, RefreshCw, Truck } from "lucide-react";
import { Alert, Badge, Button, Card, CardTitle, Checkbox, Input, Select } from "@/components/ui";
import {
  cancelEinvoiceIrn,
  cancelEwayBill,
  extendEwayBill,
  fetchDispatchPdfBlob,
  fetchEinvoiceJson,
  fetchEwbJson,
  generateEinvoiceIrn,
  generateEwayBill,
  reconcileEinvoiceIrn,
  reconcileEwayBill,
  recordManualEinvoiceIrn,
  recordManualEwayBill,
  updateEwayBillPartB,
  updateInvoiceDispatch,
  type DispatchStatus,
  type TransportMode,
} from "@/lib/pharmacyWholesaleCompliance";
import { readCounterInvoice } from "@/lib/pharmacyCollections";
import { apiErrorMessage } from "@/lib/apiError";
import { triggerBlobDownload, type IssuedWholesaleInvoice } from "@/lib/pharmacyWholesaleInvoice";

const errMsg = (err: unknown, fallback: string) => apiErrorMessage(err, fallback);

function downloadJson(data: Record<string, unknown>, filename: string) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" });
  triggerBlobDownload(blob, filename);
}

export function PharmacyWholesaleCompliancePanel({
  invoice,
  locationId,
  canSellWholesale,
  onUpdated,
}: {
  invoice: IssuedWholesaleInvoice;
  locationId: string;
  canSellWholesale: boolean;
  onUpdated: (updated: IssuedWholesaleInvoice) => void;
}) {
  const invoiceId = invoice.id || "";
  const disp = invoice.dispatch;
  const eInv = invoice.eInvoice;
  const ewb = invoice.eWayBill;

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Dispatch form state
  const [dispMode, setDispMode] = useState<"counter_pickup" | "delivery">(disp?.mode || "counter_pickup");
  const [dispStatus, setDispStatus] = useState<DispatchStatus>(disp?.status || "not_dispatched");
  const [shipAddress, setShipAddress] = useState(disp?.shippingAddress || invoice.taxDocument.recipient.deliveryAddress || invoice.taxDocument.recipient.address || "");
  const [shipCity, setShipCity] = useState(disp?.shippingCity || invoice.taxDocument.recipient.shippingCity || "");
  const [shipPin, setShipPin] = useState(disp?.shippingPinCode || invoice.taxDocument.recipient.shippingPincode || invoice.taxDocument.recipient.pincode || "");
  const [shipState] = useState(disp?.shippingStateCode || invoice.taxDocument.placeOfSupply || "");
  const [transMode, setTransMode] = useState<TransportMode>(disp?.transportMode || "road");
  const [transName, setTransName] = useState(disp?.transporterName || "");
  const [transId, setTransId] = useState(disp?.transporterId || "");
  const [vehicleNo, setVehicleNo] = useState(disp?.vehicleNo || "");
  const [lrRef, setLrRef] = useState(disp?.consignmentRef || "");
  const [lrDate, setLrDate] = useState(disp?.consignmentDate || "");
  const [distanceKm, setDistanceKm] = useState(disp?.distanceKm !== undefined ? String(disp.distanceKm) : "");
  const [pkgCount, setPkgCount] = useState(disp?.packageCount !== undefined ? String(disp.packageCount) : "");
  const [grossWt, setGrossWt] = useState(disp?.grossWeightKg !== undefined ? String(disp.grossWeightKg) : "");
  const [packNotes, setPackNotes] = useState(disp?.packingNotes || "");

  // Manual IRN / EWB / Cancel inline drawers
  const [manualIrnOpen, setManualIrnOpen] = useState(false);
  const [manualIrn, setManualIrn] = useState("");
  const [manualAckNo, setManualAckNo] = useState("");
  const [manualAckDt, setManualAckDt] = useState("");
  const [manualQr, setManualQr] = useState("");
  const [manualSignedInvoice, setManualSignedInvoice] = useState("");
  const [reconcileWithProvider, setReconcileWithProvider] = useState(false);

  const [manualEwbOpen, setManualEwbOpen] = useState(false);
  const [manualEwbNo, setManualEwbNo] = useState("");
  const [manualEwbDt, setManualEwbDt] = useState("");
  const [manualEwbValid, setManualEwbValid] = useState("");
  const [manualEwbReconcile, setManualEwbReconcile] = useState(false);
  const [vehicleType, setVehicleType] = useState<"regular" | "over_dimensional">(disp?.vehicleType || ewb?.vehicleType || "regular");
  const [partBReasonCode, setPartBReasonCode] = useState<"1" | "2" | "3" | "4" | "5">("4");

  const [extendEwbOpen, setExtendEwbOpen] = useState(false);
  const [extnFromPlace, setExtnFromPlace] = useState(shipCity || "");
  const [extnFromState, setExtnFromState] = useState(shipState || "");
  const [extnRemDist, setExtnRemDist] = useState(distanceKm || "50");
  const [extnReasonCode, setExtnReasonCode] = useState<"1" | "2" | "3" | "4" | "5">("3");
  const [extnRemarks, setExtnRemarks] = useState("");
  const [extnValidUntil, setExtnValidUntil] = useState("");
  const [extnManualConfirmed, setExtnManualConfirmed] = useState(false);

  const [cancelOpen, setCancelOpen] = useState<"irn" | "ewb" | null>(null);
  const [cancelReasonCode, setCancelReasonCode] = useState<"1" | "2" | "3" | "4">("1");
  const [cancelRemarks, setCancelRemarks] = useState("");

  async function reloadInvoice() {
    if (!invoiceId) return;
    const fresh = await readCounterInvoice(invoiceId, locationId);
    onUpdated(fresh as unknown as IssuedWholesaleInvoice);
  }

  async function runAction(label: string, fn: () => Promise<void>) {
    if (busy || !invoiceId) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
      await reloadInvoice();
      setNotice(label);
    } catch (err) {
      setError(errMsg(err, "Compliance or dispatch update could not be completed."));
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveDispatch() {
    await runAction("Dispatch & logistics details saved.", async () => {
      await updateInvoiceDispatch(invoiceId, {
        locationId,
        expectedDispatchRevision: disp?.revision ?? 0,
        mode: dispMode,
        status: dispStatus,
        ...(shipAddress.trim() ? { shippingAddress: shipAddress.trim() } : {}),
        ...(shipCity.trim() ? { shippingCity: shipCity.trim() } : {}),
        ...(shipState.trim() ? { shippingStateCode: shipState.trim() } : {}),
        ...(shipPin.trim() ? { shippingPinCode: shipPin.trim() } : {}),
        ...(transName.trim() ? { transporterName: transName.trim() } : {}),
        ...(transId.trim() ? { transporterId: transId.trim().toUpperCase() } : {}),
        ...(dispMode === "delivery" ? { transportMode: transMode, vehicleType } : {}),
        ...(vehicleNo.trim() ? { vehicleNo: vehicleNo.trim().toUpperCase() } : {}),
        ...(lrRef.trim() ? { consignmentRef: lrRef.trim() } : {}),
        ...(lrDate.trim() ? { consignmentDate: lrDate.trim() } : {}),
        ...(distanceKm.trim() ? { distanceKm: Number(distanceKm) } : {}),
        ...(pkgCount.trim() ? { packageCount: Number(pkgCount) } : {}),
        ...(grossWt.trim() ? { grossWeightKg: Number(grossWt) } : {}),
        ...(packNotes.trim() ? { packingNotes: packNotes.trim() } : {}),
      });
    });
  }

  async function handleDownloadDispatchPdf(type: "packing" | "dispatch") {
    if (!invoiceId) return;
    setError("");
    try {
      const { blob, fileName } = await fetchDispatchPdfBlob(invoiceId, locationId, type);
      triggerBlobDownload(blob, fileName);
    } catch (err) {
      setError(errMsg(err, `Unable to download ${type} PDF.`));
    }
  }

  if (!invoiceId) return null;

  const irnBadgeVariant =
    eInv?.status === "irn_generated" && eInv?.verificationStatus === "verified"
      ? "success"
      : eInv?.status === "failed" || eInv?.status === "cancelled"
        ? "danger"
        : eInv?.status === "reconciliation_required" || eInv?.applicable
          ? "warning"
          : "neutral";

  const ewbBadgeVariant =
    ewb?.status === "generated"
      ? "success"
      : ewb?.status === "part_b_pending" || ewb?.status === "reconciliation_required"
        ? "warning"
        : ewb?.status === "failed" || ewb?.status === "cancelled"
          ? "danger"
          : ewb?.coveredByChallanEwbNo
            ? "info"
            : ewb?.applicable
              ? "warning"
              : "neutral";

  return (
    <Card padding="md" className="space-y-3 border-border" aria-label="GST compliance and dispatch controls">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle className="text-sm">GST Compliance &amp; Dispatch · {invoice.invoiceNumber}</CardTitle>
          <Badge variant={irnBadgeVariant}>
            IRN: {eInv?.status?.replaceAll("_", " ") || "not applicable"}
            {eInv?.status === "irn_generated"
              ? eInv.verificationStatus === "verified"
                ? ` (${eInv.verificationMethod === "nic_qr_signature" ? "Signed QR verified" : "IRP verified"})`
                : " (Unverified)"
              : ""}
          </Badge>
          <Badge variant={ewbBadgeVariant}>
            {ewb?.coveredByChallanEwbNo
              ? `EWB: Covered by Challan ${ewb.coveredByChallanNumber || ""} (${ewb.coveredByChallanEwbNo})`
              : `EWB: ${ewb?.status?.replaceAll("_", " ") || "not applicable"}`}
          </Badge>
          <Badge variant={disp?.status === "delivered" ? "success" : disp?.status === "dispatched" ? "info" : "neutral"}>
            Dispatch: {(disp?.status || "not_dispatched").replaceAll("_", " ")}
          </Badge>
          {(eInv?.gatewayEnvironment === "sandbox" || ewb?.gatewayEnvironment === "sandbox") && (
            <Badge variant="warning">Sandbox Test Proof</Badge>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button size="xs" variant="outline" icon={<Package size={13} />} onClick={() => { void handleDownloadDispatchPdf("packing"); }}>
            Packing Slip PDF
          </Button>
          <Button size="xs" variant="outline" icon={<Truck size={13} />} onClick={() => { void handleDownloadDispatchPdf("dispatch"); }}>
            Dispatch Note PDF
          </Button>
        </div>
      </div>

      {error && <Alert variant="error" title="Compliance / dispatch notice">{error}</Alert>}
      {notice && <Alert variant="success" title="Updated">{notice}</Alert>}

      {/* E-Invoice IRN Section */}
      {eInv?.applicable && (
        <div className="space-y-2 rounded-xl border border-border/70 bg-surface-alt/30 p-3 text-xs">
          {eInv.status === "reconciliation_required" && (
            <Alert variant="warning" title="IRP outcome uncertain - reconciliation required">
              The previous IRP submission timed out or returned an uncertain status. Click Reconcile before retrying to avoid duplicate generation.
            </Alert>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <strong>GST E-Invoice (NIC v1.03)</strong>
              {eInv.irn ? (
                <p className="break-all text-text-secondary">
                  IRN: <strong>{eInv.irn}</strong> · Ack: {eInv.ackNo || "-"} ({eInv.ackDt || "-"})
                  {eInv.verificationStatus === "verified"
                    ? ` · Verified via ${eInv.verificationMethod === "nic_qr_signature" ? "NIC Signed QR" : "IRP Reconciliation"}`
                    : " · Unverified evidence"}
                  {eInv.gatewayEnvironment === "sandbox" ? " · Sandbox environment (non-statutory test proof)" : ""}
                </p>
              ) : (
                <p className="text-text-secondary">
                  Mode: {eInv.providerMode || "manual_portal"} · {eInv.errorMessage || "IRN required before B2B dispatch."}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                size="xs"
                variant="outline"
                icon={<Download size={12} />}
                disabled={busy}
                onClick={() => {
                  void runAction("Downloaded official NIC v1.03 JSON.", async () => {
                    const res = await fetchEinvoiceJson(invoiceId, locationId);
                    downloadJson(res.payload, res.filename);
                  });
                }}
              >
                NIC JSON
              </Button>
              {canSellWholesale && (eInv.status !== "irn_generated" || eInv.verificationStatus !== "verified") && eInv.status !== "cancelled" && (
                <>
                  {(eInv.providerMode === "gsp_api" || eInv.status === "reconciliation_required") && (
                    <>
                      <Button
                        size="xs"
                        disabled={busy}
                        onClick={() => { void runAction("IRN request processed.", async () => { await generateEinvoiceIrn(invoiceId, locationId); }); }}
                      >
                        {eInv.status === "reconciliation_required" ? "Reconcile & Complete IRN" : "Generate / Retry IRN"}
                      </Button>
                      <Button
                        size="xs"
                        variant="outline"
                        icon={<RefreshCw size={12} />}
                        disabled={busy}
                        onClick={() => { void runAction("Reconciled IRN from IRP.", async () => { await reconcileEinvoiceIrn(invoiceId, locationId); }); }}
                      >
                        Reconcile
                      </Button>
                    </>
                  )}
                  <Button size="xs" variant="outline" icon={<FileCheck2 size={12} />} onClick={() => setManualIrnOpen(v => !v)}>
                    {manualIrnOpen ? "Hide Portal Entry" : "Record Portal IRN"}
                  </Button>
                </>
              )}
              {canSellWholesale && eInv.status === "irn_generated" && (
                <Button size="xs" variant="outline" disabled={busy} onClick={() => setCancelOpen(cancelOpen === "irn" ? null : "irn")}>
                  Cancel IRN (24h)
                </Button>
              )}
            </div>
          </div>

          {manualIrnOpen && (
            <div className="grid grid-cols-1 gap-2 border-t border-border/60 pt-2 sm:grid-cols-2">
              <Input size="sm" label="Genuine 64-hex IRN *" value={manualIrn} maxLength={64} onChange={e => setManualIrn(e.target.value)} />
              <Input size="sm" label="NIC Ack No *" value={manualAckNo} maxLength={40} onChange={e => setManualAckNo(e.target.value)} />
              <Input size="sm" label="NIC Ack Date/Time *" placeholder="2026-11-29 10:30:00" value={manualAckDt} onChange={e => setManualAckDt(e.target.value)} />
              <Input size="sm" label="Signed QR Payload *" value={manualQr} onChange={e => setManualQr(e.target.value)} />
              <div className="sm:col-span-2 grid grid-cols-1 gap-2 sm:grid-cols-2 sm:items-center">
                <Input size="sm" label="Signed Invoice JWS (optional)" value={manualSignedInvoice} onChange={e => setManualSignedInvoice(e.target.value)} />
                <Checkbox
                  label="Verify by reconciling with configured IRP/GSP gateway"
                  checked={reconcileWithProvider}
                  onChange={e => setReconcileWithProvider(e.target.checked)}
                />
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2">
                <Button
                  size="xs"
                  loading={busy}
                  disabled={
                    busy ||
                    (!reconcileWithProvider &&
                      (!manualIrn.trim() || !manualAckNo.trim() || !manualAckDt.trim() || !manualQr.trim()))
                  }
                  onClick={() => {
                    void runAction("Verified portal IRN recorded.", async () => {
                      await recordManualEinvoiceIrn(invoiceId, {
                        locationId,
                        irn: manualIrn.trim(),
                        ackNo: manualAckNo.trim(),
                        ackDt: manualAckDt.trim(),
                        signedQrCode: manualQr.trim(),
                        ...(manualSignedInvoice.trim() ? { signedInvoice: manualSignedInvoice.trim() } : {}),
                        ...(reconcileWithProvider ? { reconcileWithProvider: true } : {}),
                      });
                      setManualIrnOpen(false);
                    });
                  }}
                >
                  Save Verified IRN
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* E-Way Bill Section */}
      {(ewb?.applicable || ewb?.ewbNo || ewb?.coveredByChallanEwbNo) && (
        <div className="space-y-2 rounded-xl border border-border/70 bg-surface-alt/30 p-3 text-xs">
          {ewb.status === "reconciliation_required" && (
            <Alert variant="warning" title="E-Way Bill gateway outcome uncertain - reconciliation required">
              Click Reconcile EWB before generating again so a duplicate E-Way Bill is not created.
            </Alert>
          )}
          {ewb.coveredByChallanEwbNo && (
            <Alert variant="info" title="Movement covered by Delivery Challan E-Way Bill">
              Physical movement was already declared under Challan {ewb.coveredByChallanNumber || "-"} (EWB {ewb.coveredByChallanEwbNo}). Do not generate a duplicate E-Way Bill for this converted invoice.
            </Alert>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <strong>GST E-Way Bill (Rule 138)</strong>
              <p className="text-text-secondary">
                {ewb.ewbNo
                  ? `EWB No: ${ewb.ewbNo}${ewb.validUntil ? ` · Valid till: ${ewb.validUntil}` : ""}${ewb.extensionCount ? ` · Extended ${ewb.extensionCount}x` : ""}${ewb.gatewayEnvironment === "sandbox" ? " · Sandbox environment" : ""}`
                  : ewb.mandatoryReason || "E-Way Bill required prior to dispatch."}
                {ewb.errorMessage ? ` · ${ewb.errorMessage}` : ""}
              </p>
            </div>
            {!ewb.coveredByChallanEwbNo && (
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  size="xs"
                  variant="outline"
                  icon={<Download size={12} />}
                  disabled={busy}
                  onClick={() => {
                    void runAction("Downloaded NIC E-Way Bill JSON.", async () => {
                      const res = await fetchEwbJson("invoice", invoiceId, locationId);
                      downloadJson(res.payload, res.filename);
                    });
                  }}
                >
                  EWB JSON
                </Button>
                {canSellWholesale && (!ewb.ewbNo || ewb.status === "cancelled") && (
                  <>
                    {(ewb.providerMode === "gsp_api" || ewb.providerMode === "irp_integrated") && (
                      <>
                        <Button
                          size="xs"
                          disabled={busy}
                          onClick={() => {
                            void runAction("E-Way Bill generated via IRP/GSP.", async () => {
                              await generateEwayBill("invoice", invoiceId, locationId);
                            });
                          }}
                        >
                          {ewb.status === "reconciliation_required" ? "Reconcile & Complete EWB" : "Generate EWB"}
                        </Button>
                        <Button
                          size="xs"
                          variant="outline"
                          icon={<RefreshCw size={12} />}
                          disabled={busy}
                          onClick={() => {
                            void runAction("E-Way Bill reconciled from portal.", async () => {
                              await reconcileEwayBill("invoice", invoiceId, locationId);
                            });
                          }}
                        >
                          Reconcile EWB
                        </Button>
                      </>
                    )}
                    <Button size="xs" variant="outline" onClick={() => setManualEwbOpen(v => !v)}>
                      {manualEwbOpen ? "Hide Portal EWB" : "Record Portal EWB"}
                    </Button>
                  </>
                )}
                {canSellWholesale && ewb.ewbNo && ewb.status !== "cancelled" && (
                  <>
                    <Select
                      size="sm"
                      aria-label="Part B update reason"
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
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={busy}
                      onClick={() => {
                        void runAction("E-Way Bill Part-B transport updated.", async () => {
                          await updateEwayBillPartB("invoice", invoiceId, {
                            locationId,
                            transportMode: transMode,
                            vehicleType,
                            reasonCode: partBReasonCode,
                            ...(vehicleNo.trim() ? { vehicleNo: vehicleNo.trim().toUpperCase() } : {}),
                            ...(lrRef.trim() ? { consignmentRef: lrRef.trim() } : {}),
                            ...(lrDate.trim() ? { consignmentDate: lrDate.trim() } : {}),
                            ...(transId.trim() ? { transporterId: transId.trim().toUpperCase() } : {}),
                            ...(transName.trim() ? { transporterName: transName.trim() } : {}),
                          });
                        });
                      }}
                    >
                      Sync Part-B
                    </Button>
                    {ewb.status === "generated" && (
                      <Button size="xs" variant="outline" disabled={busy} onClick={() => setExtendEwbOpen(v => !v)}>
                        {extendEwbOpen ? "Hide Extend" : "Extend Validity"}
                      </Button>
                    )}
                    <Button size="xs" variant="outline" disabled={busy} onClick={() => setCancelOpen(cancelOpen === "ewb" ? null : "ewb")}>
                      Cancel EWB
                    </Button>
                  </>
                )}
              </div>
            )}
          </div>

          {manualEwbOpen && !ewb.coveredByChallanEwbNo && (
            <div className="grid grid-cols-1 gap-2 border-t border-border/60 pt-2 sm:grid-cols-3">
              <Input size="sm" label="12-digit EWB No *" maxLength={12} value={manualEwbNo} onChange={e => setManualEwbNo(e.target.value.replace(/\D/g, "").slice(0, 12))} />
              <Input size="sm" label="EWB Date/Time *" placeholder="DD/MM/YYYY HH:mm:ss" value={manualEwbDt} onChange={e => setManualEwbDt(e.target.value)} />
              <Input size="sm" label="Valid Until" placeholder="DD/MM/YYYY HH:mm:ss" value={manualEwbValid} onChange={e => setManualEwbValid(e.target.value)} />
              <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-2">
                <Checkbox
                  label="Verify by reconciling with configured GST/IRP gateway"
                  checked={manualEwbReconcile}
                  onChange={e => setManualEwbReconcile(e.target.checked)}
                />
                <Button
                  size="xs"
                  loading={busy}
                  disabled={!manualEwbReconcile && (manualEwbNo.length !== 12 || !manualEwbDt.trim())}
                  onClick={() => {
                    void runAction("Portal E-Way Bill recorded.", async () => {
                      await recordManualEwayBill("invoice", invoiceId, {
                        locationId,
                        ewbNo: manualEwbNo,
                        ewbDate: manualEwbDt.trim(),
                        ...(manualEwbValid.trim() ? { validUntil: manualEwbValid.trim() } : {}),
                        ...(vehicleNo.trim() ? { vehicleNo: vehicleNo.trim().toUpperCase() } : {}),
                        transportMode: transMode,
                        vehicleType,
                        ...(manualEwbReconcile ? { reconcileWithProvider: true } : {}),
                      });
                      setManualEwbOpen(false);
                    });
                  }}
                >
                  Save Portal EWB
                </Button>
              </div>
            </div>
          )}

          {extendEwbOpen && ewb.ewbNo && ewb.status === "generated" && (
            <div className="grid grid-cols-1 gap-2 border-t border-border/60 pt-2 sm:grid-cols-3">
              <Input size="sm" label="Current transit place *" value={extnFromPlace} maxLength={50} onChange={e => setExtnFromPlace(e.target.value)} />
              <Input size="sm" label="Current state code *" maxLength={2} value={extnFromState} onChange={e => setExtnFromState(e.target.value.replace(/\D/g, "").slice(0, 2))} />
              <Input size="sm" label="Remaining distance (km) *" type="number" min={1} value={extnRemDist} onChange={e => setExtnRemDist(e.target.value)} />
              <Select
                size="sm"
                label="Extension reason *"
                value={extnReasonCode}
                onChange={e => setExtnReasonCode(e.target.value as "1" | "2" | "3" | "4" | "5")}
                options={[
                  { value: "3", label: "3 — Transshipment" },
                  { value: "1", label: "1 — Natural Calamity" },
                  { value: "2", label: "2 — Law & Order" },
                  { value: "4", label: "4 — Accident" },
                  { value: "5", label: "5 — Others" },
                ]}
              />
              <Input size="sm" label="Extension remarks *" maxLength={50} value={extnRemarks} onChange={e => setExtnRemarks(e.target.value)} />
              {ewb.providerMode === "manual_portal" && (
                <Input size="sm" label="New Valid Until *" placeholder="DD/MM/YYYY HH:mm:ss" value={extnValidUntil} onChange={e => setExtnValidUntil(e.target.value)} />
              )}
              <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-2">
                {ewb.providerMode === "manual_portal" ? (
                  <Checkbox
                    label="Confirm validity extension was submitted on NIC EWB portal (-8h/+8h window)"
                    checked={extnManualConfirmed}
                    onChange={e => setExtnManualConfirmed(e.target.checked)}
                  />
                ) : (
                  <span className="text-text-secondary">Allowed -8h to +8h around expiry (360-day max cumulative cap).</span>
                )}
                <Button
                  size="xs"
                  loading={busy}
                  disabled={!extnFromPlace.trim() || extnFromState.length !== 2 || extnRemarks.trim().length < 3 || (ewb.providerMode === "manual_portal" && (!extnManualConfirmed || !extnValidUntil.trim()))}
                  onClick={() => {
                    void runAction("E-Way Bill validity extended.", async () => {
                      await extendEwayBill("invoice", invoiceId, {
                        locationId,
                        transportMode: transMode,
                        ...(vehicleNo.trim() ? { vehicleNo: vehicleNo.trim().toUpperCase() } : {}),
                        ...(lrRef.trim() ? { consignmentRef: lrRef.trim() } : {}),
                        ...(lrDate.trim() ? { consignmentDate: lrDate.trim() } : {}),
                        fromPlace: extnFromPlace.trim(),
                        fromStateCode: extnFromState,
                        remainingDistance: Math.max(1, Number(extnRemDist || 1)),
                        extnRsnCode: extnReasonCode,
                        extnRemarks: extnRemarks.trim(),
                        ...(extnValidUntil.trim() ? { validUntil: extnValidUntil.trim() } : {}),
                        ...(ewb.providerMode === "manual_portal" ? { manualPortalConfirmed: true } : {}),
                      });
                      setExtendEwbOpen(false);
                    });
                  }}
                >
                  Extend EWB Validity
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Cancel Reason Box */}
      {cancelOpen && (
        <div className="grid grid-cols-1 gap-2 rounded-xl border border-warning/40 bg-warning/5 p-3 text-xs sm:grid-cols-3">
          <Select
            size="sm"
            label={cancelOpen === "irn" ? "NIC IRN Cancel Reason *" : "EWB Cancel Reason *"}
            value={cancelReasonCode}
            onChange={e => setCancelReasonCode(e.target.value as "1" | "2" | "3" | "4")}
            options={[
              { value: "1", label: "1 — Duplicate" },
              { value: "2", label: "2 — Data Entry Mistake" },
              { value: "3", label: "3 — Order Cancelled" },
              { value: "4", label: "4 — Others" },
            ]}
          />
          <Input size="sm" label="Cancellation Remarks *" value={cancelRemarks} onChange={e => setCancelRemarks(e.target.value)} />
          <div className="flex items-end gap-2">
            <Button
              size="xs"
              variant="danger"
              loading={busy}
              disabled={cancelRemarks.trim().length < 3}
              onClick={() => {
                const target = cancelOpen;
                void runAction(`${target === "irn" ? "IRN" : "E-Way Bill"} cancelled.`, async () => {
                  if (target === "irn") {
                    await cancelEinvoiceIrn(invoiceId, {
                      locationId,
                      cancelReasonCode,
                      cancelRemarks: cancelRemarks.trim(),
                      manualPortalConfirmed: eInv?.providerMode !== "gsp_api",
                    });
                  } else {
                    await cancelEwayBill("invoice", invoiceId, {
                      locationId,
                      cancelReasonCode,
                      cancelRemarks: cancelRemarks.trim(),
                      manualPortalConfirmed: ewb?.providerMode === "manual_portal",
                    });
                  }
                  setCancelOpen(null);
                  setCancelRemarks("");
                });
              }}
            >
              Confirm Cancel
            </Button>
            <Button size="xs" variant="ghost" onClick={() => setCancelOpen(null)}>Close</Button>
          </div>
        </div>
      )}

      {/* Dispatch & Transport Logistics Form */}
      <div className="space-y-2 rounded-xl border border-border/70 p-3 text-xs">
        <p className="font-semibold text-text">Dispatch, Packing &amp; Carrier Tracking</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
          <Select
            size="sm"
            label="Fulfilment mode"
            value={dispMode}
            onChange={e => setDispMode(e.target.value as "counter_pickup" | "delivery")}
            options={[
              { value: "counter_pickup", label: "Counter wholesale pickup" },
              { value: "delivery", label: "Dispatched / Carrier delivery" },
            ]}
          />
          <Select
            size="sm"
            label="Dispatch status"
            value={dispStatus}
            onChange={e => setDispStatus(e.target.value as DispatchStatus)}
            options={[
              { value: "not_dispatched", label: "Not dispatched" },
              { value: "packed", label: "Packed" },
              { value: "dispatched", label: "Dispatched" },
              { value: "in_transit", label: "In transit" },
              { value: "delivered", label: "Delivered" },
            ]}
          />
          <Select
            size="sm"
            label="Transport mode"
            value={transMode}
            onChange={e => setTransMode(e.target.value as TransportMode)}
            options={[
              { value: "road", label: "Road" },
              { value: "rail", label: "Rail" },
              { value: "air", label: "Air" },
              { value: "ship", label: "Ship" },
            ]}
          />
          <Input size="sm" label="Vehicle No" placeholder="KA01AB1234" value={vehicleNo} onChange={e => setVehicleNo(e.target.value.toUpperCase())} />
          <Select
            size="sm"
            label="Vehicle type"
            value={vehicleType}
            onChange={e => setVehicleType(e.target.value as "regular" | "over_dimensional")}
            options={[
              { value: "regular", label: "Regular" },
              { value: "over_dimensional", label: "Over Dimensional (ODC)" },
            ]}
          />
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
          <Input size="sm" label="Transporter name" value={transName} onChange={e => setTransName(e.target.value)} />
          <Input size="sm" label="Transporter GSTIN / ID" maxLength={15} value={transId} onChange={e => setTransId(e.target.value.toUpperCase())} />
          <Input size="sm" label="LR / Consignment No" value={lrRef} onChange={e => setLrRef(e.target.value)} />
          <Input size="sm" label="LR Date (YYYY-MM-DD)" value={lrDate} onChange={e => setLrDate(e.target.value)} />
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-5">
          <Input size="sm" label="Ship-to city" value={shipCity} onChange={e => setShipCity(e.target.value)} />
          <Input size="sm" label="Ship-to PIN" maxLength={6} value={shipPin} onChange={e => setShipPin(e.target.value.replace(/\D/g, "").slice(0, 6))} />
          <Input size="sm" label="Distance (km)" type="number" min={0} value={distanceKm} onChange={e => setDistanceKm(e.target.value)} />
          <Input size="sm" label="Packages" type="number" min={1} value={pkgCount} onChange={e => setPkgCount(e.target.value)} />
          <Input size="sm" label="Gross weight (kg)" type="number" min={0} step="0.1" value={grossWt} onChange={e => setGrossWt(e.target.value)} />
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <Input size="sm" label="Ship-to address" value={shipAddress} onChange={e => setShipAddress(e.target.value)} />
          <Input size="sm" label="Packing / cold-chain notes" value={packNotes} onChange={e => setPackNotes(e.target.value)} />
          {canSellWholesale && (
            <Button size="sm" loading={busy} onClick={() => { void handleSaveDispatch(); }}>
              Save dispatch
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}
