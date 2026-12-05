"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, RefreshCw } from "lucide-react";
import { Alert, Badge, Button, Card, Input, Select, Spinner, Table } from "@/components/ui";
import Modal from "@/components/queue/QueueDialog";
import {
  adjudicatePharmacyClaim,
  consumeCrashCart,
  createIpdRequisition,
  issueIpdRequisition,
  listCrashCarts,
  listIpdRequisitions,
  listPharmacyClaims,
  quotePharmacyInsuranceSplit,
  reconcileIpdDischarge,
  recordMarAdministration,
  replenishCrashCart,
  returnIpdWardStock,
  type CrashCartItem,
  type InsuranceSplitQuote,
  type IpdRequisitionItem,
  type PharmacyClaimItem,
} from "@/lib/pharmacyIpdInsurance";
import { purchasePage, type PurchaseProduct } from "@/services/pharmacyPurchase.service";
import { parseReceiptPaise } from "@/lib/pharmacyStockReceipts";
import { money } from "./pharmacyWorkspace";

function expiryStatus(expiryDate?: string): { label: string; variant: "danger" | "warning" | "neutral" } {
  if (!expiryDate) return { label: "—", variant: "neutral" };
  const ms = new Date(expiryDate).getTime() - Date.now();
  if (ms <= 0) return { label: `Expired (${expiryDate.slice(0, 10)})`, variant: "danger" };
  if (ms <= 30 * 24 * 60 * 60 * 1000) return { label: `Expiring (${expiryDate.slice(0, 10)})`, variant: "warning" };
  return { label: expiryDate.slice(0, 10), variant: "neutral" };
}

export function PharmacyIpdPanel({ locationId, canManage, canReturn }: { locationId: string; canManage: boolean; canReturn: boolean }) {
  const [reqs, setReqs] = useState<IpdRequisitionItem[]>([]);
  const [carts, setCarts] = useState<CrashCartItem[]>([]);
  const [claims, setClaims] = useState<PharmacyClaimItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [readError, setReadError] = useState("");
  const [notice, setNotice] = useState("");
  const [tpaName, setTpaName] = useState("CGHS / ECHS");
  const [copayPct, setCopayPct] = useState("10");
  const [grossRupees, setGrossRupees] = useState("1000");
  const [ceilingRupees, setCeilingRupees] = useState("");
  const [quote, setQuote] = useState<InsuranceSplitQuote | null>(null);
  const [newReqOpen, setNewReqOpen] = useState(false);
  const [marTarget, setMarTarget] = useState<IpdRequisitionItem | null>(null);
  const [consumeTarget, setConsumeTarget] = useState<CrashCartItem | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setReadError("");
    try {
      const [r, c, cl] = await Promise.all([
        listIpdRequisitions(locationId),
        listCrashCarts(locationId),
        listPharmacyClaims(locationId),
      ]);
      setReqs(r);
      setCarts(c);
      setClaims(cl);
    } catch (err) {
      setReadError(err instanceof Error ? err.message : "Failed to load IPD, crash-cart & claim records.");
    } finally {
      setLoading(false);
    }
  }, [locationId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleQuote(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      const totalPaise = parseReceiptPaise(grossRupees || "0") ?? 0;
      const preAuthCeilingPaise = ceilingRupees.trim() ? (parseReceiptPaise(ceilingRupees) ?? undefined) : undefined;
      const res = await quotePharmacyInsuranceSplit({
        locationId,
        tpaName: tpaName.trim() || "TPA",
        defaultCopayPercent: Number(copayPct || 0),
        preAuthCeilingPaise,
        lines: [{ totalPaise }],
      });
      setQuote(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to compute TPA split-billing quote.");
    }
  }

  async function handleIssueRequisition(reqItem: IpdRequisitionItem) {
    setError("");
    setNotice("");
    try {
      await issueIpdRequisition(reqItem._id, locationId);
      setNotice(`Issued ward requisition for ${reqItem.admissionRef}.`);
      void load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to issue ward requisition.");
    }
  }

  async function handleDischarge(reqItem: IpdRequisitionItem) {
    setError("");
    setNotice("");
    try {
      const res = await reconcileIpdDischarge({
        locationId,
        admissionRef: reqItem.admissionRef,
        patientId: reqItem.patientId,
      });
      setNotice(`Posted IPD discharge invoice ${res.invoiceNumber} (₹${res.totalAmount.toFixed(2)}).`);
      void load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to reconcile IPD discharge.");
    }
  }

  async function handleReplenish(cart: CrashCartItem) {
    setError("");
    setNotice("");
    try {
      await replenishCrashCart({ id: cart._id, locationId, sealNumber: `SEAL-${Date.now().toString().slice(-4)}` });
      setNotice(`Replenished & resealed ${cart.cartCode}.`);
      void load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to replenish crash cart.");
    }
  }

  async function handleClaimAction(claim: PharmacyClaimItem, status: "approved" | "settled") {
    setError("");
    setNotice("");
    try {
      await adjudicatePharmacyClaim({
        id: claim._id,
        locationId,
        status,
        approvedAmount: claim.approvedAmount ?? claim.totalClaimAmount,
      });
      setNotice(`Claim ${claim.claimNumber} marked ${status}.`);
      void load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update insurance claim.");
    }
  }

  return (
    <div className="space-y-4 p-3 md:p-4">
      {error && <Alert variant="error">{error}</Alert>}
      {readError && <Alert variant="error" title="Could not load ward and claim records" action={<Button size="sm" variant="outline" onClick={() => void load()}>Retry</Button>}>{readError}</Alert>}
      {notice && <Alert variant="success">{notice}</Alert>}

      {canManage && <Card className="p-3">
        <h3 className="mb-2 text-xs font-semibold text-text-primary">TPA / CGHS / Insurance Split-Billing Calculator</h3>
        <form onSubmit={handleQuote} className="grid gap-2.5 sm:grid-cols-5 sm:items-end">
          <Input size="sm" label="TPA / Insurer" value={tpaName} onChange={e => setTpaName(e.target.value)} />
          <Input size="sm" label="Bill total (₹)" value={grossRupees} onChange={e => setGrossRupees(e.target.value)} />
          <Input size="sm" label="Co-pay (%)" type="number" min={0} max={100} value={copayPct} onChange={e => setCopayPct(e.target.value)} />
          <Input size="sm" label="Pre-auth ceiling (₹)" value={ceilingRupees} onChange={e => setCeilingRupees(e.target.value)} placeholder="Optional" />
          <Button type="submit" size="sm">Compute split</Button>
        </form>
        {quote && (
          <div className="mt-2.5 flex flex-wrap gap-4 text-xs">
            <span>Payer share: <strong>{money(quote.payerSharePaise)}</strong></span>
            <span>Patient co-pay: <strong>{money(quote.patientCopayPaise)}</strong></span>
            {quote.preAuthExceededPaise > 0 && (
              <span className="text-danger">Pre-auth excess: {money(quote.preAuthExceededPaise)}</span>
            )}
          </div>
        )}
      </Card>}

      {loading ? (
        <div className="flex justify-center py-6">
          <Spinner size="sm" label="Loading ward and claim records…" />
        </div>
      ) : !readError && (
        <>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold text-text-primary">Ward requisitions</h4>
              {canManage && (
                <Button size="sm" onClick={() => setNewReqOpen(true)}>
                  <Plus size={14} className="mr-1" aria-hidden="true" />
                  New ward requisition
                </Button>
              )}
            </div>
            <Table variant="flat" density="compact" showColumnVisibility={false}
              columns={[
                {
                  key: "adm",
                  header: "Admission / Ward",
                  render: r => (
                    <div className="text-xs">
                      <div className="font-medium">{r.admissionRef}</div>
                      <div className="text-[11px] text-text-secondary">{r.wardName} {r.bedNumber ? `· Bed ${r.bedNumber}` : ""}</div>
                    </div>
                  ),
                },
                {
                  key: "lines",
                  header: "Ward Supply & MAR",
                  render: r => (
                    <div className="text-xs text-text-secondary">
                      {r.lines.map(l => {
                        const mar = l.marEntries.reduce((s, e) => s + e.doseQty, 0);
                        return `${l.medicineName} (Iss ${l.issuedQty}, MAR ${mar}, Ret ${l.returnedQty})`;
                      }).join("; ")}
                    </div>
                  ),
                },
                {
                  key: "status",
                  header: "Status",
                  render: r => (
                    <div className="flex flex-col gap-1">
                      <Badge variant={r.status === "issued" ? "success" : "warning"}>{r.status}</Badge>
                      {r.dischargeReconciled && <Badge variant="info">Discharged & Billed</Badge>}
                    </div>
                  ),
                },
                {
                  key: "actions",
                  header: "",
                  render: r => (
                    <div className="flex flex-wrap gap-1.5">
                      {r.status === "requested" && canManage && (
                        <Button size="sm" variant="secondary" onClick={() => void handleIssueRequisition(r)}>
                          Issue
                        </Button>
                      )}
                      {["issued", "partially_returned"].includes(r.status) && (canManage || canReturn) && (
                        <Button size="sm" variant="outline" onClick={() => setMarTarget(r)}>
                          MAR / Return
                        </Button>
                      )}
                      {["issued", "partially_returned"].includes(r.status) && !r.dischargeReconciled && canManage && (
                        <Button size="sm" onClick={() => void handleDischarge(r)}>
                          Discharge bill
                        </Button>
                      )}
                    </div>
                  ),
                },
              ]}
              data={reqs} searchPlaceholder="Search ward requisitions" emptyMessage="No ward requisitions."
              keyField="_id"
            />
          </div>

          <div className="space-y-2">
            <h4 className="text-xs font-semibold text-text-primary">OT / ICU Crash-Cart Par-Level & Expiry Monitor</h4>
            <Table variant="flat" density="compact" showColumnVisibility={false}
              columns={[
                {
                  key: "code",
                  header: "Cart / Seal",
                  render: c => (
                    <div className="text-xs">
                      <div className="font-medium">{c.cartCode} · {c.wardOrOtName}</div>
                      <div className="text-[11px] text-text-secondary">{c.sealNumber || "Unsealed"}</div>
                    </div>
                  ),
                },
                {
                  key: "items",
                  header: "Par & Expiry",
                  render: c => (
                    <div className="space-y-0.5 text-xs text-text-secondary">
                      {c.items.map((i, idx) => {
                        const exp = expiryStatus(i.expiryDate);
                        return (
                          <div key={idx} className="flex items-center gap-1.5">
                            <span>{i.medicineName}: {i.currentQty}/{i.parLevelQty}</span>
                            {exp.label !== "—" && <Badge variant={exp.variant}>{exp.label}</Badge>}
                          </div>
                        );
                      })}
                    </div>
                  ),
                },
                { key: "status", header: "Status", render: c => <Badge variant={c.status === "sealed" ? "success" : "danger"}>{c.status}</Badge> },
                {
                  key: "actions",
                  header: "",
                  render: c => (
                    <div className="flex flex-wrap gap-1.5">
                      {canManage && <Button size="sm" variant="outline" onClick={() => setConsumeTarget(c)}>
                        Consume
                      </Button>}
                      {c.status !== "sealed" && canManage && (
                        <Button size="sm" onClick={() => void handleReplenish(c)}>
                          <RefreshCw size={12} className="mr-1" aria-hidden="true" />
                          Replenish
                        </Button>
                      )}
                    </div>
                  ),
                },
              ]}
              data={carts} searchPlaceholder="Search crash carts" emptyMessage="No crash carts configured."
              keyField="_id"
            />
          </div>

          <div className="space-y-2">
            <h4 className="text-xs font-semibold text-text-primary">Insurance claims</h4>
            <Table variant="flat" density="compact" showColumnVisibility={false} emptyMessage="No pharmacy claims."
              columns={[
                { key: "num", header: "Claim #", render: cl => <span className="text-xs font-medium">{cl.claimNumber}</span> },
                { key: "payer", header: "TPA / Policy", render: cl => <span className="text-xs">{cl.payerName} · {cl.policyNumber}</span> },
                { key: "amt", header: "Claimed", render: cl => <span className="text-xs">₹{cl.totalClaimAmount.toFixed(2)}</span> },
                { key: "status", header: "Status", render: cl => <Badge variant={cl.status === "settled" ? "success" : cl.status === "rejected" ? "danger" : "info"}>{cl.status}</Badge> },
                {
                  key: "actions",
                  header: "",
                  render: cl =>
                    canManage ? (
                      <div className="flex gap-1.5">
                        {cl.status === "submitted" && (
                          <Button size="sm" variant="secondary" onClick={() => void handleClaimAction(cl, "approved")}>
                            Approve
                          </Button>
                        )}
                        {cl.status === "approved" && (
                          <Button size="sm" onClick={() => void handleClaimAction(cl, "settled")}>
                            Settle
                          </Button>
                        )}
                      </div>
                    ) : null,
                },
              ]}
              data={claims} searchPlaceholder="Search claims"
              keyField="_id"
            />
          </div>
        </>
      )}

      {newReqOpen && (
        <NewRequisitionModal
          locationId={locationId}
          onClose={() => setNewReqOpen(false)}
          onCreated={() => {
            setNewReqOpen(false);
            void load();
          }}
        />
      )}

      {marTarget && (
        <NursingMarModal
          locationId={locationId}
          requisition={marTarget}
          canRecord={canManage}
          canReturn={canReturn}
          onClose={() => setMarTarget(null)}
          onUpdated={() => {
            setMarTarget(null);
            void load();
          }}
        />
      )}

      {consumeTarget && (
        <CrashCartConsumeModal
          locationId={locationId}
          cart={consumeTarget}
          onClose={() => setConsumeTarget(null)}
          onUpdated={() => {
            setConsumeTarget(null);
            void load();
          }}
        />
      )}
    </div>
  );
}

function NewRequisitionModal({
  locationId,
  onClose,
  onCreated,
}: {
  locationId: string;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [products, setProducts] = useState<PurchaseProduct[]>([]);
  const [admissionRef, setAdmissionRef] = useState("");
  const [wardName, setWardName] = useState("ICU-1");
  const [bedNumber, setBedNumber] = useState("");
  const [medicineId, setMedicineId] = useState("");
  const [qty, setQty] = useState("1");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    void purchasePage<PurchaseProduct>("purchase-products", locationId).then(res => {
      setProducts(res.items);
      if (res.items[0]) setMedicineId(res.items[0].id);
    });
  }, [locationId]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!admissionRef.trim() || !medicineId) {
      setError("Admission reference and medicine are required.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await createIpdRequisition({
        locationId,
        admissionRef: admissionRef.trim(),
        wardName: wardName.trim() || "General Ward",
        bedNumber: bedNumber.trim() || undefined,
        lines: [{ medicineId, requestedQty: Number(qty || 1) }],
      });
      onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create ward requisition.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal fitContent open title="New IPD Ward Requisition" onClose={onClose} size="md">
      <form onSubmit={handleSubmit} className="space-y-3">
        {error && <Alert variant="error">{error}</Alert>}
        <div className="grid grid-cols-3 gap-2">
          <Input size="sm" label="Admission #" value={admissionRef} onChange={e => setAdmissionRef(e.target.value)} placeholder="IPD-2026-01" />
          <Input size="sm" label="Ward" value={wardName} onChange={e => setWardName(e.target.value)} />
          <Input size="sm" label="Bed" value={bedNumber} onChange={e => setBedNumber(e.target.value)} />
        </div>
        <div className="grid grid-cols-3 gap-2">
          <div className="col-span-2">
            <Select
              size="sm"
              label="Medicine"
              value={medicineId}
              onChange={e => setMedicineId(e.target.value)}
              options={products.map(p => ({ value: p.id, label: p.name }))}
            />
          </div>
          <Input size="sm" label="Qty" type="number" min={1} value={qty} onChange={e => setQty(e.target.value)} />
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" size="sm" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" size="sm" disabled={busy}>{busy ? "Saving..." : "Request stock"}</Button>
        </div>
      </form>
    </Modal>
  );
}

function NursingMarModal({
  locationId,
  requisition,
  canRecord,
  canReturn,
  onClose,
  onUpdated,
}: {
  locationId: string;
  requisition: IpdRequisitionItem;
  canRecord: boolean;
  canReturn: boolean;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const [lineId, setLineId] = useState(requisition.lines[0]?.lineId || "");
  const [qty, setQty] = useState("1");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function handleAction(kind: "mar" | "return") {
    setBusy(true);
    setError("");
    try {
      if (kind === "mar") {
        await recordMarAdministration({ id: requisition._id, locationId, lineId, doseQty: Number(qty || 1), notes });
      } else {
        await returnIpdWardStock({ id: requisition._id, locationId, lineId, returnQty: Number(qty || 1) });
      }
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "MAR / ward return failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal fitContent open title={`Nursing MAR · ${requisition.admissionRef}`} onClose={onClose} size="md">
      <div className="space-y-3">
        {error && <Alert variant="error">{error}</Alert>}
        <Select
          size="sm"
          label="Ward-issued medicine"
          value={lineId}
          onChange={e => setLineId(e.target.value)}
          options={requisition.lines.map(l => {
            const mar = l.marEntries.reduce((s, e) => s + e.doseQty, 0);
            const rem = l.issuedQty - l.returnedQty - mar;
            return { value: l.lineId, label: `${l.medicineName} (Remaining: ${rem})` };
          })}
        />
        <div className="grid grid-cols-2 gap-2">
          <Input size="sm" label="Dose / Return Qty" type="number" min={1} value={qty} onChange={e => setQty(e.target.value)} />
          <Input size="sm" label="MAR Notes" value={notes} onChange={e => setNotes(e.target.value)} placeholder="Bedside dose given" />
        </div>
        <div className="flex justify-end gap-2">
          {canReturn &&
          <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => void handleAction("return")}>
            Return unused
          </Button>}
          {canRecord &&
          <Button type="button" size="sm" disabled={busy} onClick={() => void handleAction("mar")}>
            Record MAR dose
          </Button>}
        </div>
      </div>
    </Modal>
  );
}

function CrashCartConsumeModal({
  locationId,
  cart,
  onClose,
  onUpdated,
}: {
  locationId: string;
  cart: CrashCartItem;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const [medicineId, setMedicineId] = useState(cart.items[0]?.medicineId || "");
  const [usedQty, setUsedQty] = useState("1");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await consumeCrashCart({ id: cart._id, locationId, medicineId, usedQty: Number(usedQty || 1) });
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to record crash-cart consumption.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal fitContent open title={`Consume from ${cart.cartCode}`} onClose={onClose} size="sm">
      <form onSubmit={handleSubmit} className="space-y-3">
        {error && <Alert variant="error">{error}</Alert>}
        <Select
          size="sm"
          label="Item"
          value={medicineId}
          onChange={e => setMedicineId(e.target.value)}
          options={cart.items.map(i => ({ value: i.medicineId, label: `${i.medicineName} (Avail: ${i.currentQty})` }))}
        />
        <Input size="sm" label="Used Qty" type="number" min={1} value={usedQty} onChange={e => setUsedQty(e.target.value)} />
        <div className="flex justify-end gap-2">
          <Button type="button" size="sm" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" size="sm" disabled={busy}>Record usage</Button>
        </div>
      </form>
    </Modal>
  );
}
