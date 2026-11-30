"use client";

import { useCallback, useEffect, useState } from "react";
import { Alert, Badge, Button, Card, Input, Select, Spinner, Table } from "@/components/ui";
import {
  createCourierShipment,
  handoverShipment,
  listCompoundingFormulas,
  listCourierShipments,
  listFranchiseAgreements,
  listLtcCycles,
  produceCompoundingBatch,
  reconcileFranchiseRoyalty,
  resolveShipmentFailure,
  verifyPackShipment,
  type CompoundingFormulaItem,
  type CourierShipmentItem,
  type FranchiseAgreementItem,
  type LtcCycleItem,
} from "@/lib/pharmacyPhase7";
import { PharmacyInternationalPanel } from "./PharmacyInternationalPanel";

export function PharmacySpecialtyPanel({ locationId, canManage, canManageCatalog, canManageFranchise }: { locationId: string; canManage: boolean; canManageCatalog: boolean; canManageFranchise: boolean }) {
  const [shipments, setShipments] = useState<CourierShipmentItem[]>([]);
  const [agreements, setAgreements] = useState<FranchiseAgreementItem[]>([]);
  const [formulas, setFormulas] = useState<CompoundingFormulaItem[]>([]);
  const [ltcRows, setLtcRows] = useState<LtcCycleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [readError, setReadError] = useState("");
  const [notice, setNotice] = useState("");
  const [awb, setAwb] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [recipientPincode, setRecipientPincode] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setReadError("");
    try {
      const [s, f, comp, ltc] = await Promise.all([
        listCourierShipments(locationId),
        listFranchiseAgreements(locationId),
        listCompoundingFormulas(locationId),
        listLtcCycles(locationId),
      ]);
      setShipments(s);
      setAgreements(f);
      setFormulas(comp);
      setLtcRows(ltc);
    } catch (err) {
      setReadError(err instanceof Error ? err.message : "Failed to load specialty, courier & franchise records.");
    } finally {
      setLoading(false);
    }
  }, [locationId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleBookManual(e: React.FormEvent) {
    e.preventDefault();
    if (!awb.trim() || !recipientName.trim() || !recipientPincode.trim()) return;
    setError("");
    try {
      await createCourierShipment({
        locationId,
        provider: "manual",
        awbNumber: awb.trim(),
        recipientName: recipientName.trim(),
        recipientPincode: recipientPincode.trim(),
      });
      setAwb("");
      setRecipientName("");
      setRecipientPincode("");
      void load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to book shipment.");
    }
  }

  async function handleProduce(formula: CompoundingFormulaItem) {
    setError("");
    setNotice("");
    try {
      const res = await produceCompoundingBatch({
        id: formula._id,
        locationId,
        batchNumber: `CMP-${Date.now().toString().slice(-5)}`,
        producedQty: 1,
      });
      setNotice(`Produced compounded batch ${res.batchNumber}.`);
      void load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to produce compounded batch.");
    }
  }

  return (
    <div className="space-y-4 p-3 md:p-4">
      {error && <Alert variant="error">{error}</Alert>}
      {readError && <Alert variant="error" title="Could not load specialty records" action={<Button size="sm" variant="outline" onClick={() => void load()}>Retry</Button>}>{readError}</Alert>}
      {notice && <Alert variant="success">{notice}</Alert>}

      <PharmacyInternationalPanel locationId={locationId} canManage={canManageFranchise} />

      {canManage && (
        <Card className="p-3">
          <h3 className="mb-2 text-xs font-semibold text-text-primary">Book Manual Courier / Hyperlocal Dispatch</h3>
          <form onSubmit={handleBookManual} className="grid gap-2.5 sm:grid-cols-4 sm:items-end">
            <Input size="sm" label="AWB / Tracking #" value={awb} onChange={e => setAwb(e.target.value)} />
            <Input size="sm" label="Recipient" value={recipientName} onChange={e => setRecipientName(e.target.value)} />
            <Input size="sm" label="Pincode" value={recipientPincode} onChange={e => setRecipientPincode(e.target.value)} />
            <Button type="submit" size="sm">Book dispatch</Button>
          </form>
        </Card>
      )}

      {loading ? (
        <div className="flex justify-center py-6">
          <Spinner size="sm" label="Loading specialty records…" />
        </div>
      ) : !readError && (
        <>
          <div className="space-y-2">
            <h4 className="text-xs font-semibold text-text-primary">Compounding (503A/503B) Approved Formulations & BOM</h4>
            <Table variant="flat" density="compact" showColumnVisibility={false} emptyMessage="No approved formulas recorded."
              columns={[
                { key: "name", header: "Formula", render: f => <span className="text-xs font-medium">{f.formulaName} ({f.beyondUseHours}h BUD)</span> },
                { key: "ing", header: "Ingredients", render: f => <span className="text-xs text-text-secondary">{f.ingredients.map(i => `${i.medicineName} ×${i.qtyPerBatch}`).join(", ")}</span> },
                {
                  key: "val",
                  header: "Validation",
                  render: f => (
                    <Badge variant={f.professionalValidation?.validated ? "success" : "warning"}>
                      {f.professionalValidation?.validated ? "Validated" : "Pending validation"}
                    </Badge>
                  ),
                },
                {
                  key: "act",
                  header: "",
                  render: f =>
                    canManageCatalog ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={!f.professionalValidation?.validated}
                        onClick={() => void handleProduce(f)}
                      >
                        Produce batch
                      </Button>
                    ) : null,
                },
              ]}
              data={formulas} searchPlaceholder="Search formulas"
              keyField="_id"
            />
          </div>

          <div className="space-y-2">
            <h4 className="text-xs font-semibold text-text-primary">Long-Term Care (LTC) Resident Medication Cycles</h4>
            <Table variant="flat" density="compact" showColumnVisibility={false} emptyMessage="No resident cycles recorded."
              columns={[
                { key: "res", header: "Resident", render: l => <span className="text-xs font-medium">{l.residentName} ({l.residentCode})</span> },
                { key: "med", header: "Medicine", render: l => <span className="text-xs">{l.medicineName} ×{l.quantity}</span> },
                { key: "cyc", header: "Cycle", render: l => <Badge variant="info">Cycle #{l.cycleNumber} · {l.cycleDays}d</Badge> },
              ]}
              data={ltcRows} searchPlaceholder="Search resident cycles"
              keyField="_id"
            />
          </div>

          <Table variant="flat" density="compact" showColumnVisibility={false} emptyMessage="No dispatches recorded."
            columns={[
              { key: "awb", header: "AWB", render: s => <span className="text-xs font-medium">{s.awbNumber} ({s.provider})</span> },
              { key: "rec", header: "Recipient", render: s => <span className="text-xs">{s.recipientName} · {s.recipientPincode}</span> },
              { key: "status", header: "Status", render: s => <Badge variant="info">{s.status}</Badge> },
              {
                key: "act",
                header: "",
                render: s =>
                  canManage ? (
                    <div className="flex flex-wrap gap-1">
                      {s.status === "picking" && (
                        <Button size="sm" variant="secondary" onClick={() => void verifyPackShipment(s._id, locationId).then(() => load())}>
                          Pack verify
                        </Button>
                      )}
                      {s.status === "packed" && (
                        <Button size="sm" onClick={() => void handoverShipment(s._id, locationId, `RIDER-${s.awbNumber.slice(-4)}`).then(() => load())}>
                          Handover
                        </Button>
                      )}
                      {["booked", "in_transit"].includes(s.status) && (
                        <Button size="sm" variant="outline" onClick={() => void resolveShipmentFailure(s._id, locationId, "rto").then(() => load())}>
                          Mark RTO
                        </Button>
                      )}
                    </div>
                  ) : null,
              },
            ]}
            data={shipments} searchPlaceholder="Search dispatches"
            keyField="_id"
          />

          <Table variant="flat" density="compact" showColumnVisibility={false} emptyMessage="No franchise agreements."
            columns={[
              { key: "code", header: "Franchise Agreement", render: f => <span className="text-xs font-medium">{f.agreementCode}</span> },
              { key: "royalty", header: "Royalty / Rebate", render: f => <span className="text-xs">{f.royaltyBps / 100}% / {f.pooledRebateBps / 100}%</span> },
              { key: "gov", header: "Catalog Lock", render: f => <Badge variant={f.catalogLocked ? "success" : "neutral"}>{f.catalogLocked ? "Locked" : "Open"}</Badge> },
              {
                key: "act",
                header: "",
                render: f =>
                  canManageFranchise ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        void reconcileFranchiseRoyalty(f._id, locationId, new Date().toISOString().slice(0, 7)).then(r => {
                          setNotice(`Reconciled ${r.periodLabel}: Royalty ₹${(r.royaltyPaise / 100).toFixed(2)}`);
                        })
                      }
                    >
                      Reconcile
                    </Button>
                  ) : null,
              },
            ]}
            data={agreements} searchPlaceholder="Search agreements"
            keyField="_id"
          />
        </>
      )}
    </div>
  );
}
