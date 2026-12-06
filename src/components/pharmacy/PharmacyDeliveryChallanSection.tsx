"use client";

import { useCallback, useState } from "react";
import { Download, FileCheck2, RefreshCw, RotateCcw, SlidersHorizontal, Truck } from "lucide-react";
import { Alert, Badge, Button, Card, CardTitle, Checkbox, Input, Select } from "@/components/ui";
import { apiErrorMessage } from "@/lib/apiError";
import { formatCurrency } from "@/lib/currency";
import type { WholesaleCustomer, WholesaleQuoteInput } from "@/lib/pharmacyWholesale";
import { triggerBlobDownload } from "@/lib/pharmacyWholesaleInvoice";
import { sendDeliveryChallanWhatsApp } from "@/lib/pharmacyWhatsapp";
import {
  cancelEwayBill,
  convertChallanToInvoice,
  extendEwayBill,
  fetchChallanPdfBlob,
  fetchEwbJson,
  generateEwayBill,
  issueDeliveryChallan,
  listDeliveryChallans,
  reconcileEwayBill,
  recordManualEwayBill,
  returnDeliveryChallan,
  updateChallanDispatch,
  updateEwayBillPartB,
  type ChallanMovementReason,
  type DispatchStatus,
  type TransportMode,
  type WholesaleDeliveryChallan,
} from "@/lib/pharmacyWholesaleCompliance";

const errMsg = (err: unknown, fallback: string) => apiErrorMessage(err, fallback);

const inr = (paise: number) =>
  formatCurrency(paise / 100, "INR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function PharmacyDeliveryChallanSection({
  locationId,
  selectedCustomer,
  draftQuoteInput,
  sellerRevision,
  canSellWholesale,
  onConvertedInvoice,
  onChallanChanged,
}: {
  locationId: string;
  selectedCustomer: WholesaleCustomer | null;
  draftQuoteInput: WholesaleQuoteInput | null;
  sellerRevision: number;
  canSellWholesale: boolean;
  onConvertedInvoice: (invoiceId: string, convertedDoc?: unknown) => void;
  onChallanChanged?: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [challans, setChallans] = useState<WholesaleDeliveryChallan[]>([]);
  const [loadedOnce, setLoadedOnce] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reason, setReason] = useState<ChallanMovementReason>("sale_on_approval");
  const [reasonNotes, setReasonNotes] = useState("");
  const [returnTargetId, setReturnTargetId] = useState<string | null>(null);
  const [returnReason, setReturnReason] = useState("");
  const [returnEwbNo, setReturnEwbNo] = useState("");
  const [convertTargetId, setConvertTargetId] = useState<string | null>(null);
  const [convertTermsDays, setConvertTermsDays] = useState("");
  const [convertOverrideRef, setConvertOverrideRef] = useState("");
  const [convertOverrideReason, setConvertOverrideReason] = useState("");
  const [partialTargetId, setPartialTargetId] = useState<string | null>(null);
  const [partialQtys, setPartialQtys] = useState<Record<string, string>>({});
  const [partialReturnReason, setPartialReturnReason] = useState("");
  const [dispatchTargetId, setDispatchTargetId] = useState<string | null>(null);
  const [dispMode, setDispMode] = useState<"delivery" | "counter_pickup">("delivery");
  const [dispStatus, setDispStatus] = useState<DispatchStatus>("dispatched");
  const [dispTransMode, setDispTransMode] = useState<TransportMode>("road");
  const [dispVehicleNo, setDispVehicleNo] = useState("");
  const [dispTransporterName, setDispTransporterName] = useState("");
  const [dispTransporterId, setDispTransporterId] = useState("");
  const [dispConsignmentRef, setDispConsignmentRef] = useState("");
  const [dispDistanceKm, setDispDistanceKm] = useState("");
  const [dispPkgCount, setDispPkgCount] = useState("");
  const [dispPackingNotes, setDispPackingNotes] = useState("");
  const [manualEwbNo, setManualEwbNo] = useState("");
  const [manualEwbDate, setManualEwbDate] = useState("");
  const [manualEwbValidUntil, setManualEwbValidUntil] = useState("");
  const [extFromPlace, setExtFromPlace] = useState("");
  const [extFromState, setExtFromState] = useState("");
  const [extRemarks, setExtRemarks] = useState("");
  const [extValidUntil, setExtValidUntil] = useState("");
  const [extManualConfirmed, setExtManualConfirmed] = useState(false);
  const [cancelReasonCode, setCancelReasonCode] = useState<"1" | "2" | "3" | "4">("1");
  const [cancelRemarks, setCancelRemarks] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await listDeliveryChallans(locationId);
      setChallans(res.items);
      setLoadedOnce(true);
    } catch {
      // Keep UI quiet unless action fails
    } finally {
      setLoading(false);
    }
  }, [locationId]);

  function toggleExpanded() {
    const next = !expanded;
    setExpanded(next);
    if (next && !loadedOnce && !loading) {
      void load();
    }
  }

  async function handleIssueChallan() {
    if (!draftQuoteInput || !selectedCustomer || busy || !canSellWholesale) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const ch = await issueDeliveryChallan(
        {
          ...draftQuoteInput,
          expectedCustomerRevision: selectedCustomer.revision,
          expectedProfileRevision: sellerRevision,
          movementReason: reason,
          ...(reasonNotes.trim() ? { reasonNotes: reasonNotes.trim() } : {}),
        },
        `whl_chl_${crypto.randomUUID()}`,
      );
      setNotice(`Rule 55 Delivery Challan ${ch.challanNumber} issued and stock deducted.`);
      setReasonNotes("");
      setExpanded(true);
      await load();
      onChallanChanged?.();
    } catch (err) {
      setError(errMsg(err, "Delivery challan could not be issued."));
    } finally {
      setBusy(false);
    }
  }

  function openDispatchPanel(ch: WholesaleDeliveryChallan) {
    if (dispatchTargetId === ch.id) {
      setDispatchTargetId(null);
      return;
    }
    setDispatchTargetId(ch.id);
    setReturnTargetId(null);
    setConvertTargetId(null);
    const d = ch.dispatch;
    setDispMode(d?.mode || "delivery");
    setDispStatus(d?.status || "not_dispatched");
    setDispTransMode(d?.transportMode || ch.eWayBill?.transMode || "road");
    setDispVehicleNo(d?.vehicleNo || ch.eWayBill?.vehicleNo || "");
    setDispTransporterName(d?.transporterName || ch.eWayBill?.transporterName || "");
    setDispTransporterId(d?.transporterId || ch.eWayBill?.transporterId || "");
    setDispConsignmentRef(d?.consignmentRef || ch.eWayBill?.transDocNo || "");
    setDispDistanceKm(d?.distanceKm !== undefined ? String(d.distanceKm) : (ch.eWayBill?.distanceKm !== undefined ? String(ch.eWayBill.distanceKm) : ""));
    setDispPkgCount(d?.packageCount !== undefined ? String(d.packageCount) : "");
    setDispPackingNotes(d?.packingNotes || "");
    setManualEwbNo(ch.eWayBill?.ewbNo || "");
    setManualEwbDate(ch.eWayBill?.ewbDate || "");
    setManualEwbValidUntil(ch.eWayBill?.validUntil || "");
  }

  async function handleSaveDispatch(ch: WholesaleDeliveryChallan) {
    if (busy || !canSellWholesale) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const dist = dispDistanceKm.trim() ? Number(dispDistanceKm) : undefined;
      const pkgs = dispPkgCount.trim() ? Number(dispPkgCount) : undefined;
      await updateChallanDispatch(ch.id, {
        locationId,
        expectedDispatchRevision: ch.dispatch?.revision ?? 0,
        mode: dispMode,
        status: dispStatus,
        transportMode: dispTransMode,
        ...(dispVehicleNo.trim() ? { vehicleNo: dispVehicleNo.trim().toUpperCase() } : {}),
        ...(dispTransporterName.trim() ? { transporterName: dispTransporterName.trim() } : {}),
        ...(dispTransporterId.trim() ? { transporterId: dispTransporterId.trim().toUpperCase() } : {}),
        ...(dispConsignmentRef.trim() ? { consignmentRef: dispConsignmentRef.trim() } : {}),
        ...(dist !== undefined && Number.isSafeInteger(dist) && dist >= 0 ? { distanceKm: dist } : {}),
        ...(pkgs !== undefined && Number.isSafeInteger(pkgs) && pkgs >= 1 ? { packageCount: pkgs } : {}),
        ...(dispPackingNotes.trim() ? { packingNotes: dispPackingNotes.trim() } : {}),
      });
      setNotice(`Dispatch & transport details saved for challan ${ch.challanNumber}.`);
      setDispatchTargetId(null);
      await load();
      onChallanChanged?.();
    } catch (err) {
      setError(errMsg(err, "Challan dispatch details could not be updated."));
    } finally {
      setBusy(false);
    }
  }

  async function handleGenerateChallanEwb(ch: WholesaleDeliveryChallan) {
    if (busy || !canSellWholesale) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await generateEwayBill("challan", ch.id, locationId, `chl_ewb_${crypto.randomUUID()}`);
      setNotice(
        res.eWayBill.ewbNo
          ? `E-Way Bill ${res.eWayBill.ewbNo} generated for challan ${ch.challanNumber}.`
          : `E-Way Bill status updated for challan ${ch.challanNumber}: ${res.eWayBill.status}.`,
      );
      await load();
    } catch (err) {
      setError(errMsg(err, "Challan E-Way Bill generation failed."));
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveManualChallanEwb(ch: WholesaleDeliveryChallan) {
    if (busy || !canSellWholesale || !manualEwbNo.trim() || !manualEwbDate.trim()) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await recordManualEwayBill("challan", ch.id, {
        locationId,
        ewbNo: manualEwbNo.trim(),
        ewbDate: manualEwbDate.trim(),
        ...(manualEwbValidUntil.trim() ? { validUntil: manualEwbValidUntil.trim() } : {}),
        transportMode: dispTransMode,
        ...(dispVehicleNo.trim() ? { vehicleNo: dispVehicleNo.trim().toUpperCase() } : {}),
        ...(dispTransporterId.trim() ? { transporterId: dispTransporterId.trim().toUpperCase() } : {}),
        ...(dispConsignmentRef.trim() ? { consignmentRef: dispConsignmentRef.trim() } : {}),
      });
      setNotice(`Portal E-Way Bill ${res.eWayBill.ewbNo || manualEwbNo.trim()} saved on challan ${ch.challanNumber}.`);
      await load();
    } catch (err) {
      setError(errMsg(err, "Manual E-Way Bill details could not be saved."));
    } finally {
      setBusy(false);
    }
  }

  async function handleReconcileChallanEwb(ch: WholesaleDeliveryChallan) {
    if (busy || !canSellWholesale) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const res = await reconcileEwayBill("challan", ch.id, locationId);
      setNotice(
        res.reconciled && res.eWayBill.ewbNo
          ? `Reconciled active E-Way Bill ${res.eWayBill.ewbNo} on challan ${ch.challanNumber}.`
          : `No active portal E-Way Bill returned for challan ${ch.challanNumber}.`,
      );
      await load();
    } catch (err) {
      setError(errMsg(err, "Challan E-Way Bill reconciliation failed."));
    } finally {
      setBusy(false);
    }
  }

  async function handleSyncChallanPartB(ch: WholesaleDeliveryChallan) {
    if (busy || !canSellWholesale) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await updateEwayBillPartB("challan", ch.id, {
        locationId,
        transportMode: dispTransMode,
        ...(dispVehicleNo.trim() ? { vehicleNo: dispVehicleNo.trim().toUpperCase() } : {}),
        ...(dispConsignmentRef.trim() ? { consignmentRef: dispConsignmentRef.trim() } : {}),
        ...(dispTransporterId.trim() ? { transporterId: dispTransporterId.trim().toUpperCase() } : {}),
        ...(dispTransporterName.trim() ? { transporterName: dispTransporterName.trim() } : {}),
      });
      setNotice(`Part B conveyance updated on challan ${ch.challanNumber}.`);
      await load();
    } catch (err) {
      setError(errMsg(err, "Challan Part B update failed."));
    } finally {
      setBusy(false);
    }
  }

  async function handleExtendChallanEwb(ch: WholesaleDeliveryChallan) {
    if (busy || !canSellWholesale) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const res = await extendEwayBill("challan", ch.id, {
        locationId,
        transportMode: dispTransMode,
        ...(dispVehicleNo.trim() ? { vehicleNo: dispVehicleNo.trim().toUpperCase() } : {}),
        ...(dispConsignmentRef.trim() ? { consignmentRef: dispConsignmentRef.trim() } : {}),
        fromPlace: extFromPlace.trim(),
        fromStateCode: extFromState.trim(),
        remainingDistance: Math.max(1, Number(dispDistanceKm || 50)),
        extnRsnCode: "3",
        extnRemarks: extRemarks.trim(),
        ...(extValidUntil.trim() ? { validUntil: extValidUntil.trim() } : {}),
        ...(ch.eWayBill?.providerMode === "manual_portal" ? { manualPortalConfirmed: extManualConfirmed } : {}),
      });
      setNotice(`Extended validity on challan ${ch.challanNumber} to ${res.eWayBill.validUntil || "portal value"}.`);
      await load();
    } catch (err) {
      setError(errMsg(err, "Challan E-Way Bill extension failed."));
    } finally {
      setBusy(false);
    }
  }

  async function handleCancelChallanEwb(ch: WholesaleDeliveryChallan) {
    if (busy || !canSellWholesale || cancelRemarks.trim().length < 3) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await cancelEwayBill("challan", ch.id, {
        locationId,
        cancelReasonCode,
        cancelRemarks: cancelRemarks.trim(),
        ...(ch.eWayBill?.providerMode === "manual_portal" ? { manualPortalConfirmed: true } : {}),
      });
      setNotice(`E-Way Bill cancelled on challan ${ch.challanNumber}.`);
      setCancelRemarks("");
      await load();
    } catch (err) {
      setError(errMsg(err, "Challan E-Way Bill cancellation failed."));
    } finally {
      setBusy(false);
    }
  }

  function openPartialPanel(ch: WholesaleDeliveryChallan) {
    if (partialTargetId === ch.id) {
      setPartialTargetId(null);
      return;
    }
    const seed: Record<string, string> = {};
    for (const line of ch.lines) {
      const rem = line.remainingQuantity ?? Math.max(0, line.quantity - (line.convertedQuantity || 0) - (line.returnedQuantity || 0));
      if (rem > 0) seed[line.lineId] = String(rem);
    }
    setPartialQtys(seed);
    setPartialReturnReason("");
    setPartialTargetId(ch.id);
    setConvertTargetId(null);
    setDispatchTargetId(null);
    setReturnTargetId(null);
  }

  function collectPartialLines(ch: WholesaleDeliveryChallan): Array<{ lineId: string; quantity: number }> | null {
    const out: Array<{ lineId: string; quantity: number }> = [];
    for (const line of ch.lines) {
      const rem = line.remainingQuantity ?? Math.max(0, line.quantity - (line.convertedQuantity || 0) - (line.returnedQuantity || 0));
      const raw = (partialQtys[line.lineId] || "0").trim();
      if (!raw || raw === "0") continue;
      const qty = Number(raw);
      if (!Number.isSafeInteger(qty) || qty < 1 || qty > rem) {
        setError(`Quantity for ${line.description} must be a whole number between 1 and ${rem}.`);
        return null;
      }
      out.push({ lineId: line.lineId, quantity: qty });
    }
    if (!out.length) {
      setError("Enter at least 1 unit on a remaining challan line.");
      return null;
    }
    return out;
  }

  async function handlePartialConvert(ch: WholesaleDeliveryChallan) {
    if (busy || !canSellWholesale) return;
    const selectedLines = collectPartialLines(ch);
    if (!selectedLines) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await convertChallanToInvoice(
        ch.id,
        {
          locationId,
          ...(ch.revision !== undefined ? { expectedChallanRevision: ch.revision } : {}),
          expectedProfileRevision: sellerRevision,
          expectedCustomerRevision:
            selectedCustomer?.id === ch.buyerId
              ? selectedCustomer.revision
              : (ch.buyerRevision ?? ch.buyerSnapshot?.revision ?? 0),
          includeDocument: true,
          lines: selectedLines,
        },
        `whl_pconv_${crypto.randomUUID()}`,
      );
      setNotice(
        `Challan ${ch.challanNumber} partially converted to B2B Invoice ${res.invoiceNumber} (${res.challanStatus || "partial"}).`,
      );
      setPartialTargetId(null);
      await load();
      if (res.document) onConvertedInvoice(res.invoiceId, res.document);
      else onConvertedInvoice(res.invoiceId);
    } catch (err) {
      setError(errMsg(err, "Partial challan conversion failed."));
    } finally {
      setBusy(false);
    }
  }

  async function handlePartialReturn(ch: WholesaleDeliveryChallan) {
    if (busy || !canSellWholesale || partialReturnReason.trim().length < 3) return;
    const selectedLines = collectPartialLines(ch);
    if (!selectedLines) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await returnDeliveryChallan(
        ch.id,
        {
          locationId,
          ...(ch.revision !== undefined ? { expectedChallanRevision: ch.revision } : {}),
          reason: partialReturnReason.trim(),
          ...(returnEwbNo.trim() ? { returnEwbNo: returnEwbNo.trim() } : {}),
          lines: selectedLines,
        },
        `whl_pret_${crypto.randomUUID()}`,
      );
      setNotice(`Returned selected quantities on Challan ${res.challanNumber} (${res.status}) and restored stock.`);
      setPartialTargetId(null);
      setPartialReturnReason("");
      setReturnEwbNo("");
      await load();
      onChallanChanged?.();
    } catch (err) {
      setError(errMsg(err, "Partial challan restock return failed."));
    } finally {
      setBusy(false);
    }
  }

  async function handleConvert(ch: WholesaleDeliveryChallan) {
    if (busy || !canSellWholesale) return;
    const parsedTerms =
      convertTargetId === ch.id && convertTermsDays.trim() ? Number(convertTermsDays) : undefined;
    if (parsedTerms !== undefined && (!Number.isSafeInteger(parsedTerms) || parsedTerms < 1 || parsedTerms > 365)) {
      setError("Credit terms must be a whole number of days between 1 and 365.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await convertChallanToInvoice(
        ch.id,
        {
          locationId,
          ...(ch.revision !== undefined ? { expectedChallanRevision: ch.revision } : {}),
          expectedProfileRevision: sellerRevision,
          expectedCustomerRevision:
            selectedCustomer?.id === ch.buyerId
              ? selectedCustomer.revision
              : (ch.buyerRevision ?? ch.buyerSnapshot?.revision ?? 0),
          ...(parsedTerms !== undefined ? { paymentTermsDays: parsedTerms } : {}),
          ...(convertTargetId === ch.id && convertOverrideRef.trim()
            ? {
                creditOverrideReference: convertOverrideRef.trim(),
                ...(convertOverrideReason.trim() ? { creditOverrideReason: convertOverrideReason.trim() } : {}),
              }
            : {}),
          includeDocument: true,
        },
        `whl_conv_${crypto.randomUUID()}`,
      );
      setNotice(`Challan ${ch.challanNumber} converted to B2B Invoice ${res.invoiceNumber} without duplicate stock deduction.`);
      setConvertTargetId(null);
      setConvertTermsDays("");
      setConvertOverrideRef("");
      setConvertOverrideReason("");
      await load();
      if (res.document) onConvertedInvoice(res.invoiceId, res.document);
      else onConvertedInvoice(res.invoiceId);
    } catch (err) {
      setError(errMsg(err, "Challan conversion failed. Check buyer/seller revisions or credit policy."));
    } finally {
      setBusy(false);
    }
  }

  async function handleReturnChallan(ch: WholesaleDeliveryChallan) {
    if (busy || returnReason.trim().length < 3) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await returnDeliveryChallan(
        ch.id,
        {
          locationId,
          ...(ch.revision !== undefined ? { expectedChallanRevision: ch.revision } : {}),
          reason: returnReason.trim(),
          ...(returnEwbNo.trim() ? { returnEwbNo: returnEwbNo.trim() } : {}),
        },
        `whl_cret_${crypto.randomUUID()}`,
      );
      setNotice(`Delivery Challan ${res.challanNumber} marked returned and stock restored.`);
      setReturnTargetId(null);
      setReturnReason("");
      setReturnEwbNo("");
      await load();
      onChallanChanged?.();
    } catch (err) {
      setError(errMsg(err, "Could not return delivery challan."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card padding="md" className="space-y-3" aria-label="CGST Rule 55 Delivery Challans">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <CardTitle className="text-sm">CGST Rule 55 Delivery Challans</CardTitle>
          <p className="text-xs text-text-secondary">
            Only for legally permitted non-sale / provisional movements (sale on approval, quantity unknown, job work, exhibition, intra-state transfer).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="neutral">{loadedOnce ? `${challans.length} challans` : "Rule 55"}</Badge>
          <Button size="xs" variant="outline" onClick={toggleExpanded}>
            {expanded ? "Collapse" : "Manage Challans"}
          </Button>
        </div>
      </div>

      {error && <Alert variant="error" title="Delivery challan error">{error}</Alert>}
      {notice && <Alert variant="success" title="Delivery challan updated">{notice}</Alert>}

      {expanded && canSellWholesale && (!selectedCustomer || !selectedCustomer.wholesaleEligible || !draftQuoteInput) && (
        <Alert variant="info" title="Select buyer & items above to issue a challan">
          A Rule 55 Delivery Challan uses the eligible B2B buyer and products currently added to the Wholesale B2B Tax Invoice grid above. Choose a buyer and add items there, then choose the movement reason and click Issue Rule 55 Challan here.
        </Alert>
      )}

      {canSellWholesale && draftQuoteInput && selectedCustomer?.wholesaleEligible && expanded && (
        <div className="grid grid-cols-1 gap-2 rounded-xl border border-border/70 bg-surface-alt/30 p-3 text-xs sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <Select
            size="sm"
            label="Permitted Rule 55 Movement Reason *"
            value={reason}
            onChange={e => setReason(e.target.value as ChallanMovementReason)}
            options={[
              { value: "sale_on_approval", label: "Sale on approval (convertible to Invoice)" },
              { value: "quantity_unknown", label: "Quantity unknown at removal (convertible)" },
              { value: "stock_transfer_same_state", label: "Intra-state stock transfer (same PAN)" },
              { value: "job_work", label: "Goods sent for job work (Sec 143)" },
              { value: "exhibition_or_testing", label: "Exhibition / clinical sample / testing" },
            ]}
          />
          <Input
            size="sm"
            label="Challan notes (optional)"
            placeholder="e.g. Sent on approval pending inspection"
            value={reasonNotes}
            onChange={e => setReasonNotes(e.target.value)}
          />
          <Button size="sm" variant="outline" loading={busy} onClick={() => { void handleIssueChallan(); }}>
            Issue Rule 55 Challan
          </Button>
        </div>
      )}

      {expanded && (
        <div className="space-y-2 text-xs">
          <div className="flex justify-end">
            <Button size="xs" variant="ghost" loading={loading} onClick={() => { void load(); }}>
              Refresh challans
            </Button>
          </div>
          {challans.length === 0 ? (
            <p className="text-text-muted">No delivery challans issued for this branch yet.</p>
          ) : (
            challans.map(ch => (
              <div key={ch.id} className="space-y-2 rounded-lg border border-border/70 p-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <strong>{ch.challanNumber}</strong> · {ch.buyerSnapshot?.name} ·{" "}
                    <span className="text-text-secondary">{ch.movementReason.replaceAll("_", " ")}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <strong className="tabular-nums">{inr(ch.remainingSummary?.remainingEstimatedPayablePaise ?? ch.calculation?.totals?.payablePaise ?? ch.totals?.payablePaise ?? 0)}</strong>
                    <Badge variant={ch.status === "converted" ? "success" : ch.status === "returned" ? "neutral" : ch.status === "partial" ? "warning" : "info"}>
                      {ch.status}
                    </Badge>
                    <Button
                      size="xs"
                      variant="outline"
                      icon={<Download size={12} />}
                      onClick={() => {
                        void fetchChallanPdfBlob(ch.id, locationId).then(({ blob, fileName }) => triggerBlobDownload(blob, fileName));
                      }}
                    >
                      Challan PDF
                    </Button>
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={busy}
                      onClick={() => {
                        setError("");
                        setNotice("");
                        void sendDeliveryChallanWhatsApp(
                          ch.id,
                          { locationId, confirmed: true },
                          `chl_wa_${crypto.randomUUID()}`,
                        )
                          .then(res => setNotice(`WhatsApp delivery queued for challan ${res.documentNumber || ch.challanNumber}.`))
                          .catch(err => setError(errMsg(err, "Could not queue challan WhatsApp share.")));
                      }}
                    >
                      WhatsApp
                    </Button>
                    {(ch.eWayBill?.applicable || ch.eWayBill?.ewbNo) && (
                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() => {
                          void fetchEwbJson("challan", ch.id, locationId).then(res => {
                            const blob = new Blob([JSON.stringify(res.payload, null, 2)], { type: "application/json" });
                            triggerBlobDownload(blob, res.filename);
                          });
                        }}
                      >
                        EWB JSON
                      </Button>
                    )}
                    {canSellWholesale && ["open", "dispatched", "partial"].includes(ch.status) && (
                      <Button
                        size="xs"
                        variant={dispatchTargetId === ch.id ? "secondary" : "outline"}
                        icon={<Truck size={12} />}
                        disabled={busy}
                        onClick={() => openDispatchPanel(ch)}
                      >
                        Dispatch / EWB
                      </Button>
                    )}
                    {canSellWholesale && ch.convertible && ["open", "dispatched", "partial"].includes(ch.status) && (
                      <>
                        <Button
                          size="xs"
                          variant={convertTargetId === ch.id ? "secondary" : "outline"}
                          icon={<SlidersHorizontal size={12} />}
                          disabled={busy}
                          onClick={() => {
                            setConvertTargetId(prev => (prev === ch.id ? null : ch.id));
                            setDispatchTargetId(null);
                            setReturnTargetId(null);
                            setPartialTargetId(null);
                          }}
                        >
                          Terms
                        </Button>
                        <Button size="xs" icon={<FileCheck2 size={12} />} disabled={busy} onClick={() => { void handleConvert(ch); }}>
                          {ch.status === "partial" ? "Convert Remaining" : "Convert to Invoice"}
                        </Button>
                      </>
                    )}
                    {canSellWholesale && ["open", "dispatched", "partial"].includes(ch.status) && (
                      <>
                        <Button
                          size="xs"
                          variant={partialTargetId === ch.id ? "secondary" : "outline"}
                          disabled={busy}
                          onClick={() => openPartialPanel(ch)}
                        >
                          Partial
                        </Button>
                        <Button size="xs" variant="outline" icon={<RotateCcw size={12} />} disabled={busy} onClick={() => { setReturnTargetId(prev => (prev === ch.id ? null : ch.id)); setDispatchTargetId(null); setConvertTargetId(null); setPartialTargetId(null); }}>
                          {ch.status === "partial" ? "Return Remaining" : "Return"}
                        </Button>
                      </>
                    )}
                  </div>
                </div>
                {ch.remainingSummary && ch.status === "partial" && (
                  <p className="text-[11px] text-text-secondary">
                    Remaining open: {ch.remainingSummary.remainingTotalUnits} unit(s) · Converted: {ch.remainingSummary.convertedTotalUnits} · Returned: {ch.remainingSummary.returnedTotalUnits}
                  </p>
                )}
                {partialTargetId === ch.id && (
                  <div className="space-y-2 border-t border-border/60 pt-2">
                    <p className="text-[11px] font-medium text-text-secondary">
                      Select base units per line to convert to a B2B Tax Invoice or return into stock:
                    </p>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {ch.lines
                        .filter(l => (l.remainingQuantity ?? Math.max(0, l.quantity - (l.convertedQuantity || 0) - (l.returnedQuantity || 0))) > 0)
                        .map(line => {
                          const rem = line.remainingQuantity ?? Math.max(0, line.quantity - (line.convertedQuantity || 0) - (line.returnedQuantity || 0));
                          return (
                            <Input
                              key={line.lineId}
                              size="sm"
                              label={`${line.description} (Rem: ${rem} ${line.unitSnapshot?.baseUnit || "u"})`}
                              type="number"
                              min="0"
                              max={rem}
                              step="1"
                              value={partialQtys[line.lineId] ?? "0"}
                              onChange={e => setPartialQtys(prev => ({ ...prev, [line.lineId]: e.target.value }))}
                            />
                          );
                        })}
                    </div>
                    <div className="flex flex-wrap items-end gap-2">
                      <div className="min-w-[14rem] flex-1">
                        <Input
                          size="sm"
                          label="Return reason (for partial return)"
                          placeholder="e.g. Buyer retained partial approval qty"
                          value={partialReturnReason}
                          onChange={e => setPartialReturnReason(e.target.value)}
                        />
                      </div>
                      {ch.convertible && (
                        <Button size="xs" loading={busy} onClick={() => { void handlePartialConvert(ch); }}>
                          Convert Selected Qty
                        </Button>
                      )}
                      <Button
                        size="xs"
                        variant="outline"
                        loading={busy}
                        disabled={partialReturnReason.trim().length < 3}
                        onClick={() => { void handlePartialReturn(ch); }}
                      >
                        Return Selected Qty
                      </Button>
                    </div>
                  </div>
                )}
                {ch.conversions && ch.conversions.length > 0 && (
                  <p className="text-[11px] text-text-secondary">
                    Converted invoices: {ch.conversions.map(c => c.invoiceNumber).join(", ")}
                  </p>
                )}
                {ch.dispatch && (ch.dispatch.vehicleNo || ch.dispatch.transporterName || ch.dispatch.status !== "not_dispatched") && (
                  <p className="text-text-secondary">
                    Dispatch: <strong>{ch.dispatch.status.replaceAll("_", " ")}</strong>
                    {ch.dispatch.transportMode ? ` · ${ch.dispatch.transportMode.toUpperCase()}` : ""}
                    {ch.dispatch.vehicleNo ? ` · Veh ${ch.dispatch.vehicleNo}` : ""}
                    {ch.dispatch.consignmentRef ? ` · LR ${ch.dispatch.consignmentRef}` : ""}
                    {ch.eWayBill?.ewbNo ? ` · EWB ${ch.eWayBill.ewbNo}${ch.eWayBill.validUntil ? ` (valid till ${ch.eWayBill.validUntil})` : ""}` : ch.eWayBill?.applicable ? ` · EWB ${ch.eWayBill.status}` : ""}
                  </p>
                )}
                {ch.convertedInvoiceNumber && (
                  <p className="text-text-secondary">Converted to Tax Invoice: <strong>{ch.convertedInvoiceNumber}</strong></p>
                )}
                {convertTargetId === ch.id && (
                  <div className="grid grid-cols-1 gap-2 border-t border-border/60 pt-2 sm:grid-cols-3">
                    <Input
                      size="sm"
                      label="Credit terms (days)"
                      type="number"
                      min="1"
                      max="365"
                      step="1"
                      placeholder="Buyer default"
                      value={convertTermsDays}
                      onChange={e => setConvertTermsDays(e.target.value)}
                    />
                    <Input
                      size="sm"
                      label="Credit override ref (optional)"
                      placeholder="Approval ref if cap exceeded"
                      value={convertOverrideRef}
                      onChange={e => setConvertOverrideRef(e.target.value)}
                    />
                    <Input
                      size="sm"
                      label="Credit override reason (optional)"
                      placeholder="Commercial reason"
                      value={convertOverrideReason}
                      onChange={e => setConvertOverrideReason(e.target.value)}
                    />
                  </div>
                )}
                {dispatchTargetId === ch.id && (
                  <div className="space-y-2 border-t border-border/60 pt-2">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                      <Select
                        size="sm"
                        label="Fulfilment mode"
                        value={dispMode}
                        onChange={e => setDispMode(e.target.value as "delivery" | "counter_pickup")}
                        options={[
                          { value: "delivery", label: "Delivery" },
                          { value: "counter_pickup", label: "Counter pickup" },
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
                        value={dispTransMode}
                        onChange={e => setDispTransMode(e.target.value as TransportMode)}
                        options={[
                          { value: "road", label: "Road" },
                          { value: "rail", label: "Rail" },
                          { value: "air", label: "Air" },
                          { value: "ship", label: "Ship" },
                        ]}
                      />
                      <Input size="sm" label="Vehicle No" value={dispVehicleNo} onChange={e => setDispVehicleNo(e.target.value)} />
                      <Input size="sm" label="Transporter name" value={dispTransporterName} onChange={e => setDispTransporterName(e.target.value)} />
                      <Input size="sm" label="Transporter GSTIN / ID" value={dispTransporterId} onChange={e => setDispTransporterId(e.target.value)} />
                      <Input size="sm" label="LR / Consignment No" value={dispConsignmentRef} onChange={e => setDispConsignmentRef(e.target.value)} />
                      <div className="grid grid-cols-2 gap-1.5">
                        <Input size="sm" label="Distance (km)" type="number" min="0" value={dispDistanceKm} onChange={e => setDispDistanceKm(e.target.value)} />
                        <Input size="sm" label="Packages" type="number" min="1" value={dispPkgCount} onChange={e => setDispPkgCount(e.target.value)} />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-end gap-2">
                      <div className="min-w-[14rem] flex-1">
                        <Input size="sm" label="Packing / cold-chain notes" value={dispPackingNotes} onChange={e => setDispPackingNotes(e.target.value)} />
                      </div>
                      <Button size="xs" loading={busy} onClick={() => { void handleSaveDispatch(ch); }}>
                        Save challan dispatch
                      </Button>
                    </div>
                    {(ch.eWayBill?.applicable || ch.eWayBill?.ewbNo) && (
                      <div className="space-y-2 rounded-lg border border-border/60 bg-surface-alt/20 p-2">
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-4 sm:items-end">
                          <Input size="sm" label="Portal EWB No *" maxLength={12} value={manualEwbNo} onChange={e => setManualEwbNo(e.target.value.replace(/\D/g, "").slice(0, 12))} />
                          <Input size="sm" label="EWB Date *" placeholder="DD/MM/YYYY HH:mm:ss" value={manualEwbDate} onChange={e => setManualEwbDate(e.target.value)} />
                          <Input size="sm" label="Valid Until" placeholder="DD/MM/YYYY HH:mm:ss" value={manualEwbValidUntil} onChange={e => setManualEwbValidUntil(e.target.value)} />
                          <div className="flex flex-wrap gap-1.5">
                            <Button size="xs" variant="outline" loading={busy} disabled={manualEwbNo.length !== 12 || !manualEwbDate.trim()} onClick={() => { void handleSaveManualChallanEwb(ch); }}>
                              Save Portal EWB
                            </Button>
                            {(ch.eWayBill?.providerMode === "gsp_api" || ch.eWayBill?.providerMode === "irp_integrated") && !ch.eWayBill?.ewbNo && (
                              <>
                                <Button size="xs" loading={busy} onClick={() => { void handleGenerateChallanEwb(ch); }}>
                                  Generate API EWB
                                </Button>
                                <Button size="xs" variant="outline" icon={<RefreshCw size={12} />} loading={busy} onClick={() => { void handleReconcileChallanEwb(ch); }}>
                                  Reconcile EWB
                                </Button>
                              </>
                            )}
                            {ch.eWayBill?.ewbNo && ["generated", "part_b_pending"].includes(ch.eWayBill.status) && (
                              <Button size="xs" variant="outline" loading={busy} onClick={() => { void handleSyncChallanPartB(ch); }}>
                                Sync Part-B
                              </Button>
                            )}
                          </div>
                        </div>
                        {ch.eWayBill?.ewbNo && ch.eWayBill.status === "generated" && (
                          <div className="grid grid-cols-1 gap-2 border-t border-border/50 pt-2 sm:grid-cols-4 sm:items-end">
                            <Input size="sm" label="Transit place (Extend)" value={extFromPlace} onChange={e => setExtFromPlace(e.target.value)} />
                            <Input size="sm" label="State code" maxLength={2} value={extFromState} onChange={e => setExtFromState(e.target.value.replace(/\D/g, "").slice(0, 2))} />
                            <Input size="sm" label="Extend remarks *" maxLength={50} value={extRemarks} onChange={e => setExtRemarks(e.target.value)} />
                            <div className="flex flex-wrap items-center gap-1.5">
                              {ch.eWayBill.providerMode === "manual_portal" && (
                                <Input size="sm" label="New Valid Until *" placeholder="DD/MM/YYYY HH:mm:ss" value={extValidUntil} onChange={e => setExtValidUntil(e.target.value)} />
                              )}
                              <Button
                                size="xs"
                                variant="outline"
                                loading={busy}
                                disabled={!extFromPlace.trim() || extFromState.length !== 2 || extRemarks.trim().length < 3 || (ch.eWayBill.providerMode === "manual_portal" && !extValidUntil.trim())}
                                onClick={() => { void handleExtendChallanEwb(ch); }}
                              >
                                Extend Validity
                              </Button>
                            </div>
                            {ch.eWayBill.providerMode === "manual_portal" && (
                              <div className="sm:col-span-4">
                                <Checkbox label="Confirm challan EWB extension was completed on NIC portal (-8h/+8h window)" checked={extManualConfirmed} onChange={e => setExtManualConfirmed(e.target.checked)} />
                              </div>
                            )}
                          </div>
                        )}
                        {ch.eWayBill?.ewbNo && ["generated", "part_b_pending"].includes(ch.eWayBill.status) && !["dispatched", "in_transit", "delivered"].includes(ch.dispatch?.status || "") && (
                          <div className="grid grid-cols-1 gap-2 border-t border-border/50 pt-2 sm:grid-cols-4 sm:items-end">
                            <Select size="sm" label="Cancel reason" value={cancelReasonCode} onChange={e => setCancelReasonCode(e.target.value as "1" | "2" | "3" | "4")} options={[{ value: "1", label: "1 Duplicate" }, { value: "2", label: "2 Order Cancelled" }, { value: "3", label: "3 Data Entry" }, { value: "4", label: "4 Others" }]} />
                            <div className="sm:col-span-2">
                              <Input size="sm" label="Cancel remarks *" maxLength={50} value={cancelRemarks} onChange={e => setCancelRemarks(e.target.value)} />
                            </div>
                            <Button size="xs" variant="danger" loading={busy} disabled={cancelRemarks.trim().length < 3} onClick={() => { void handleCancelChallanEwb(ch); }}>
                              Cancel EWB
                            </Button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
                {returnTargetId === ch.id && (
                  <div className="grid grid-cols-1 gap-2 border-t border-border/60 pt-2 sm:grid-cols-[1fr_12rem_auto_auto] sm:items-end">
                    <Input size="sm" label="Return / restock reason *" value={returnReason} onChange={e => setReturnReason(e.target.value)} />
                    <Input size="sm" label="Return EWB No (optional)" maxLength={12} value={returnEwbNo} onChange={e => setReturnEwbNo(e.target.value.replace(/\D/g, "").slice(0, 12))} />
                    <Button size="xs" loading={busy} disabled={returnReason.trim().length < 3} onClick={() => { void handleReturnChallan(ch); }}>
                      Confirm Restock Return
                    </Button>
                    <Button size="xs" variant="ghost" onClick={() => setReturnTargetId(null)}>Cancel</Button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </Card>
  );
}
