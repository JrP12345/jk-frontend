"use client";

import { useCallback, useEffect, useState } from "react";
import { Alert, Badge, Button, Card, CardTitle, Input, Select } from "@/components/ui";
import { apiErrorMessage } from "@/lib/apiError";
import { collectionInvoicePage, type InvoiceSummary } from "@/lib/pharmacyCollections";
import {
  createCourierShipment,
  handoverCourierShipment,
  listCourierShipments,
  resolveCourierFailure,
  verifyPackCourierShipment,
  type CourierShipmentItem,
} from "@/lib/pharmacyWholesale";
import { money } from "./pharmacyWorkspace";

interface Props {
  locationId: string;
  canSell: boolean;
  defaultInvoiceId?: string;
  defaultRecipientName?: string;
}

export function PharmacyCourierDispatchPanel({
  locationId,
  canSell,
  defaultInvoiceId = "",
  defaultRecipientName = "",
}: Props) {
  const [shipments, setShipments] = useState<CourierShipmentItem[]>([]);
  const [recentInvoices, setRecentInvoices] = useState<InvoiceSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [provider, setProvider] = useState<"manual" | "shiprocket" | "delhivery" | "dunzo">("manual");
  const [awbNumber, setAwbNumber] = useState("");
  const [prevDefaultInvoiceId, setPrevDefaultInvoiceId] = useState(defaultInvoiceId);
  const [invoiceId, setInvoiceId] = useState(defaultInvoiceId);
  if (defaultInvoiceId !== prevDefaultInvoiceId) {
    setPrevDefaultInvoiceId(defaultInvoiceId);
    setInvoiceId(defaultInvoiceId);
  }
  const [prevDefaultRecipientName, setPrevDefaultRecipientName] = useState(defaultRecipientName);
  const [recipientName, setRecipientName] = useState(defaultRecipientName);
  if (defaultRecipientName !== prevDefaultRecipientName) {
    setPrevDefaultRecipientName(defaultRecipientName);
    setRecipientName(defaultRecipientName);
  }
  const [recipientPincode, setRecipientPincode] = useState("");
  const [handoverRef, setHandoverRef] = useState("");

  useEffect(() => {
    let active = true;
    void Promise.all([
      listCourierShipments(locationId),
      collectionInvoicePage(locationId).catch(() => ({ items: [] as InvoiceSummary[], nextCursor: null })),
    ])
      .then(([rows, invPage]) => {
        if (!active) return;
        setError("");
        setShipments(rows);
        setRecentInvoices(invPage.items);
      })
      .catch(err => { if (active) setError(apiErrorMessage(err, "Could not load courier dispatches.")); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [locationId]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [rows, invPage] = await Promise.all([
        listCourierShipments(locationId),
        collectionInvoicePage(locationId).catch(() => ({ items: [] as InvoiceSummary[], nextCursor: null })),
      ]);
      setShipments(rows);
      setRecentInvoices(invPage.items);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not load courier dispatches."));
    } finally {
      setLoading(false);
    }
  }, [locationId]);

  async function handleBook(e: React.FormEvent) {
    e.preventDefault();
    if (!awbNumber.trim() || !recipientName.trim() || !recipientPincode.trim()) {
      setError("AWB number, recipient name, and pincode are required.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const created = await createCourierShipment({
        locationId,
        provider,
        awbNumber: awbNumber.trim(),
        recipientName: recipientName.trim(),
        recipientPincode: recipientPincode.trim(),
        ...(invoiceId.trim() ? { invoiceId: invoiceId.trim() } : {}),
      });
      setNotice(`Booked courier shipment ${created.awbNumber} (${created.provider}).`);
      setAwbNumber("");
      void load();
    } catch (err) {
      setError(apiErrorMessage(err, "Courier shipment booking failed."));
    } finally {
      setBusy(false);
    }
  }

  async function runAction(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await work();
      void load();
    } catch (err) {
      setError(apiErrorMessage(err, "Courier status update failed."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card padding="md" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <CardTitle>Courier Booking, Wave-Pick &amp; RTO Dispatch</CardTitle>
          <p className="text-xs text-text-secondary">
            Unified AWB dispatch tracking synced with invoice/challan dispatch state and FEFO restock on RTO.
          </p>
        </div>
        <Button size="xs" variant="outline" loading={loading} onClick={() => { void load(); }}>
          Refresh dispatches
        </Button>
      </div>

      {error && <Alert variant="error">{error}</Alert>}
      {notice && <Alert variant="success">{notice}</Alert>}

      {canSell && (
        <form onSubmit={handleBook} className="grid grid-cols-1 gap-2.5 sm:grid-cols-6 sm:items-end">
          <Select
            size="sm"
            label="Provider"
            value={provider}
            onChange={e => setProvider(e.target.value as "manual" | "shiprocket" | "delhivery" | "dunzo")}
            options={[
              { value: "manual", label: "Manual AWB" },
              { value: "shiprocket", label: "Shiprocket" },
              { value: "delhivery", label: "Delhivery" },
              { value: "dunzo", label: "Dunzo" },
            ]}
          />
          <Input size="sm" label="AWB / LR *" value={awbNumber} onChange={e => setAwbNumber(e.target.value)} placeholder="AWB-2026-01" />
          <Input size="sm" label="Recipient *" value={recipientName} onChange={e => setRecipientName(e.target.value)} placeholder="Buyer / Patient" />
          <Input size="sm" label="Pincode *" value={recipientPincode} onChange={e => setRecipientPincode(e.target.value)} placeholder="380015" />
          <Select
            size="sm"
            label="Linked invoice (opt)"
            value={invoiceId}
            onChange={e => setInvoiceId(e.target.value)}
            options={[
              { value: "", label: "No linked invoice" },
              ...(invoiceId && !recentInvoices.some(inv => inv.id === invoiceId)
                ? [{ value: invoiceId, label: "Selected B2B invoice" }]
                : []),
              ...recentInvoices.map(inv => ({ value: inv.id, label: `${inv.invoiceNumber} (${money(inv.totalAmount)})` })),
            ]}
          />
          <Button type="submit" size="sm" loading={busy}>Book courier</Button>
        </form>
      )}

      {canSell && (
        <Input
          size="sm"
          label="Rider handover ref (used on Handover action)"
          value={handoverRef}
          onChange={e => setHandoverRef(e.target.value)}
          placeholder="RIDER-BAG-01"
        />
      )}

      {!shipments.length ? (
        <p className="text-xs text-text-secondary">{loading ? "Loading dispatches..." : "No courier dispatches recorded at this branch."}</p>
      ) : (
        <div className="space-y-2">
          {shipments.map(s => (
            <div key={s._id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 px-3 py-2 text-xs">
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <strong>{s.awbNumber}</strong>
                  <Badge variant={s.status === "delivered" ? "success" : ["failed", "rto", "cancelled"].includes(s.status) ? "danger" : "info"}>
                    {s.status}
                  </Badge>
                  <span className="text-text-secondary">{s.provider}</span>
                  {s.waveCode && <Badge variant="neutral">Wave {s.waveCode}</Badge>}
                  {s.returnRestocked && <Badge variant="success">Restocked</Badge>}
                </div>
                <p className="text-[11px] text-text-secondary">
                  {s.recipientName} · PIN {s.recipientPincode}
                  {s.pickLines.length > 0 ? ` · ${s.pickLines.map(p => `${p.medicineName} (${p.binLocation} x${p.quantity})`).join(", ")}` : ""}
                </p>
              </div>
              {canSell && (
                <div className="flex flex-wrap gap-1.5">
                  {s.status === "picking" && (
                    <Button
                      size="xs"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => {
                        void runAction(async () => {
                          await verifyPackCourierShipment(s._id, locationId);
                          setNotice(`Verified pack for ${s.awbNumber}.`);
                        });
                      }}
                    >
                      Pack verify
                    </Button>
                  )}
                  {["packed", "handover_ready"].includes(s.status) && (
                    <Button
                      size="xs"
                      disabled={busy}
                      onClick={() => {
                        void runAction(async () => {
                          await handoverCourierShipment(s._id, {
                            locationId,
                            riderHandoverRef: handoverRef.trim() || `RIDER-${Date.now().toString().slice(-4)}`,
                            provider: s.provider,
                          });
                          setNotice(`Handed over ${s.awbNumber}.`);
                        });
                      }}
                    >
                      Handover
                    </Button>
                  )}
                  {!["delivered", "rto", "cancelled"].includes(s.status) && (
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={busy}
                      onClick={() => {
                        void runAction(async () => {
                          await resolveCourierFailure(s._id, {
                            locationId,
                            status: "rto",
                            returnRestocked: Boolean(s.stockDeducted),
                            remarks: "RTO closed from dispatch console",
                          });
                          setNotice(`Marked ${s.awbNumber} RTO.`);
                        });
                      }}
                    >
                      RTO restock
                    </Button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
