"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, Link2 } from "lucide-react";
import { Alert, Badge, Button, DatePicker, Input, Select, Spinner, Table } from "@/components/ui";
import Modal from "@/components/queue/QueueDialog";
import {
  listInwardChallans,
  receiveInwardChallan,
  reconcileInwardChallan,
  type InwardChallanItem,
} from "@/lib/pharmacyInwardChallans";
import {
  purchasePage,
  type PharmacyParty,
  type PurchaseDraft,
  type PurchaseProduct,
} from "@/services/pharmacyPurchase.service";
import { parseReceiptPaise } from "@/lib/pharmacyStockReceipts";
import { parseGs1Qr } from "@/lib/gs1QrParser";
import { money } from "./pharmacyWorkspace";

interface Props {
  locationId: string;
  canManage: boolean;
  canReceive: boolean;
  onOpenInvoice?: (purchaseId: string) => void;
}

interface ChallanLineForm {
  medicineId: string;
  batchNumber: string;
  expiryValue: string;
  gs1Qr: string;
  packs: string;
  looseUnits: string;
  costRupees: string;
  sellingRupees: string;
  mrpRupees: string;
}

const emptyLine = (): ChallanLineForm => ({
  medicineId: "",
  batchNumber: "",
  expiryValue: "",
  gs1Qr: "",
  packs: "1",
  looseUnits: "0",
  costRupees: "",
  sellingRupees: "",
  mrpRupees: "",
});

export function PharmacyInwardChallanPanel({ locationId, canManage, canReceive, onOpenInvoice }: Props) {
  const [statusFilter, setStatusFilter] = useState<"open" | "reconciled" | "all">("open");
  const [items, setItems] = useState<InwardChallanItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [receiveOpen, setReceiveOpen] = useState(false);
  const [reconcileTarget, setReconcileTarget] = useState<InwardChallanItem | null>(null);

  const loadChallans = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await listInwardChallans(locationId, statusFilter === "all" ? undefined : statusFilter);
      setItems(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load inward challans.");
    } finally {
      setLoading(false);
    }
  }, [locationId, statusFilter]);

  useEffect(() => {
    void loadChallans();
  }, [loadChallans]);

  return (
    <div className="space-y-3 p-3 md:p-4">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end sm:justify-between">
        <div className="w-full sm:w-48">
          <Select
            size="sm"
            label="Challan status"
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value as "open" | "reconciled" | "all")}
            options={[
              { value: "open", label: "Open (unreconciled)" },
              { value: "reconciled", label: "Reconciled" },
              { value: "all", label: "All challans" },
            ]}
          />
        </div>
        {canManage && canReceive && (
          <Button size="sm" onClick={() => setReceiveOpen(true)}>
            <Plus size={14} className="mr-1" aria-hidden="true" />
            Receive challan
          </Button>
        )}
      </div>

      {error && <Alert variant="error" title="Could not load inward challans" action={<Button size="sm" variant="outline" onClick={() => void loadChallans()}>Retry</Button>}>{error}</Alert>}

      {loading ? (
        <div className="flex items-center justify-center py-8">
          <Spinner size="sm" label="Loading inward challans…" />
        </div>
      ) : error ? null : items.length === 0 ? (
        <p className="py-6 text-center text-xs text-text-secondary">
          No {statusFilter === "all" ? "" : statusFilter} inward delivery challans found.
        </p>
      ) : (
        <Table variant="flat" density="compact" showColumnVisibility={false}
          columns={[
            {
              key: "challanNumber",
              header: "Challan",
              render: row => (
                <div>
                  <div className="font-medium text-text-primary">{row.challanNumber}</div>
                  <div className="text-[11px] text-text-secondary">{row.challanDate.slice(0, 10)}</div>
                </div>
              ),
            },
            {
              key: "supplier",
              header: "Supplier",
              render: row => <span className="text-xs text-text-primary">{row.supplierName}</span>,
            },
            {
              key: "lines",
              header: "Lines",
              render: row => (
                <span className="text-xs text-text-secondary">
                  {row.lines.length} {row.lines.length === 1 ? "lot" : "lots"}
                  {row.lines.some(line => line.gs1Scan) && (
                    <span className="block">{row.lines.filter(line => line.gs1Scan).length} with GS1 scan</span>
                  )}
                </span>
              ),
            },
            {
              key: "status",
              header: "Status",
              render: row => (
                <div className="flex flex-col gap-1">
                  <Badge variant={row.status === "reconciled" ? "success" : "warning"}>
                    {row.status === "reconciled" ? "Reconciled" : "Open"}
                  </Badge>
                  {row.linkedPurchaseInvoiceNumber && (
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      className="h-auto justify-start px-0 py-0 text-left text-[11px] underline"
                      onClick={() => row.linkedPurchaseId && onOpenInvoice?.(row.linkedPurchaseId)}
                    >
                      Inv {row.linkedPurchaseInvoiceNumber}
                    </Button>
                  )}
                </div>
              ),
            },
            {
              key: "actions",
              header: "",
              render: row =>
                row.status === "open" && canManage ? (
                  <Button size="sm" variant="secondary" onClick={() => setReconcileTarget(row)}>
                    <Link2 size={13} className="mr-1" aria-hidden="true" />
                    Reconcile
                  </Button>
                ) : null,
            },
          ]}
          data={items} searchPlaceholder="Search received challans"
          keyField="id"
        />
      )}

      {receiveOpen && (
        <ReceiveChallanModal
          locationId={locationId}
          onClose={() => setReceiveOpen(false)}
          onSaved={() => {
            setReceiveOpen(false);
            void loadChallans();
          }}
        />
      )}

      {reconcileTarget && (
        <ReconcileChallanModal
          locationId={locationId}
          challan={reconcileTarget}
          onClose={() => setReconcileTarget(null)}
          onReconciled={() => {
            setReconcileTarget(null);
            void loadChallans();
          }}
        />
      )}
    </div>
  );
}

function ReceiveChallanModal({
  locationId,
  onClose,
  onSaved,
}: {
  locationId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [suppliers, setSuppliers] = useState<PharmacyParty[]>([]);
  const [products, setProducts] = useState<PurchaseProduct[]>([]);
  const [supplierId, setSupplierId] = useState("");
  const [challanNumber, setChallanNumber] = useState("");
  const [challanDate, setChallanDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<ChallanLineForm[]>([emptyLine()]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [idemKey] = useState(() => `inward-challan-${crypto.randomUUID()}`);

  useEffect(() => {
    void (async () => {
      try {
        const [partyRes, prodRes] = await Promise.all([
          purchasePage<PharmacyParty>("parties", locationId),
          purchasePage<PurchaseProduct>("purchase-products", locationId),
        ]);
        const partyList = partyRes.items.filter(p => p.kinds.includes("supplier"));
        setSuppliers(partyList);
        setProducts(prodRes.items as PurchaseProduct[]);
        if (partyList[0]) setSupplierId(partyList[0].id);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load suppliers and medicines.");
      }
    })();
  }, [locationId]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError("");
    if (!supplierId || !challanNumber.trim()) {
      setError("Supplier and challan number are required.");
      return;
    }
    const parsedLines = lines.map(l => ({
      medicineId: l.medicineId,
      batchNumber: l.batchNumber.trim(),
      ...(l.gs1Qr.trim() ? { gs1Qr: l.gs1Qr.trim() } : {}),
      expiry: {
        precision: (l.expiryValue.trim().length === 7 ? "month" : "day") as "day" | "month",
        value: l.expiryValue.trim(),
      },
      packs: Number(l.packs || 0),
      looseUnits: Number(l.looseUnits || 0),
      costTotalPaise: parseReceiptPaise(l.costRupees || "0") ?? 0,
      sellingPricePaise: parseReceiptPaise(l.sellingRupees || "0") ?? 0,
      ...(l.mrpRupees.trim() ? { mrpPaise: parseReceiptPaise(l.mrpRupees) ?? undefined } : {}),
    }));
    if (parsedLines.some(l => !l.medicineId || !l.batchNumber || !l.expiry.value || l.packs + l.looseUnits <= 0)) {
      setError("Each line requires a medicine, batch number, expiry (YYYY-MM or YYYY-MM-DD), and positive quantity.");
      return;
    }
    for (const l of parsedLines) {
      const prod = products.find(p => p.id === l.medicineId);
      const perPack = prod?.unitDefinition?.unitsPerPack || 1;
      if (l.looseUnits >= perPack) {
        setError(`Loose units for ${prod?.name || "selected medicine"} must be less than ${perPack} (${prod?.unitDefinition?.baseUnit || "units"} per ${prod?.unitDefinition?.packUnit || "pack"}).`);
        return;
      }
      if (l.gs1Qr && prod?.barcodes?.length) {
        const scannedGtin = parseGs1Qr(l.gs1Qr).gtin;
        const normalizedBarcodes = new Set(prod.barcodes.flatMap(b => /^\d{13}$/.test(b) ? [b, `0${b}`] : [b]));
        if (scannedGtin && !normalizedBarcodes.has(scannedGtin)) {
          setError(`GS1 GTIN (${scannedGtin}) does not match barcodes recorded for ${prod.name}.`);
          return;
        }
      }
    }
    setBusy(true);
    try {
      await receiveInwardChallan(
        {
          locationId,
          supplierId,
          challanNumber: challanNumber.trim(),
          challanDate,
          notes: notes.trim() || undefined,
          lines: parsedLines,
        },
        idemKey,
      );
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to receive inward challan.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal fitContent open title="Receive supplier delivery challan" onClose={onClose} size="2xl" busy={busy} footer={
      <Button type="submit" form="receive-inward-challan" size="sm" loading={busy}>Receive challan stock</Button>
    }>
      <form id="receive-inward-challan" onSubmit={handleSubmit} className="space-y-3">
        {error && <Alert variant="error">{error}</Alert>}
        <div className="grid gap-3 sm:grid-cols-3">
          <Select
            size="sm"
            label="Supplier"
            value={supplierId}
            onChange={e => setSupplierId(e.target.value)}
            options={suppliers.map(s => ({ value: s.id, label: s.name }))}
          />
          <Input
            size="sm"
            label="Challan number"
            value={challanNumber}
            onChange={e => setChallanNumber(e.target.value)}
            placeholder="DC-2026-001"
          />
          <DatePicker size="sm" label="Challan date" value={challanDate} onChange={setChallanDate} />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-text-secondary">Received lots (stock enters now)</span>
            <Button type="button" size="sm" variant="secondary" onClick={() => setLines(prev => [...prev, emptyLine()])}>
              Add line
            </Button>
          </div>
          {lines.map((line, idx) => (
            <div key={idx} className="grid gap-2 rounded-lg border border-border/70 p-2.5 sm:grid-cols-4">
              <div className="sm:col-span-2">
                <Select
                  size="sm"
                  label="Medicine"
                  value={line.medicineId}
                  onChange={e =>
                    setLines(prev => prev.map((r, i) => (i === idx ? { ...r, medicineId: e.target.value } : r)))
                  }
                  options={[
                    { value: "", label: "Select medicine" },
                    ...products.map(p => ({ value: p.id, label: p.name })),
                  ]}
                />
              </div>
              <Input
                size="sm"
                label="GS1 / CDSCO QR"
                placeholder="Scan (01)..(10)..(17).."
                value={line.gs1Qr}
                maxLength={512}
                onChange={e => {
                  const parsed = parseGs1Qr(e.target.value);
                  setLines(prev => prev.map((r, i) => i === idx ? {
                    ...r,
                    gs1Qr: e.target.value,
                    batchNumber: parsed.batchNumber || r.batchNumber,
                    expiryValue: parsed.expiry?.value || r.expiryValue,
                  } : r));
                }}
              />
              <Input
                size="sm"
                label="Batch"
                value={line.batchNumber}
                onChange={e =>
                  setLines(prev => prev.map((r, i) => (i === idx ? { ...r, batchNumber: e.target.value } : r)))
                }
              />
              <Input
                size="sm"
                label="Expiry (YYYY-MM or YYYY-MM-DD)"
                value={line.expiryValue}
                onChange={e =>
                  setLines(prev => prev.map((r, i) => (i === idx ? { ...r, expiryValue: e.target.value } : r)))
                }
                placeholder="2028-06"
              />
              <Input
                size="sm"
                label="Packs"
                type="number"
                min={0}
                value={line.packs}
                onChange={e => setLines(prev => prev.map((r, i) => (i === idx ? { ...r, packs: e.target.value } : r)))}
              />
              <Input
                size="sm"
                label="Loose units"
                type="number"
                min={0}
                value={line.looseUnits}
                onChange={e =>
                  setLines(prev => prev.map((r, i) => (i === idx ? { ...r, looseUnits: e.target.value } : r)))
                }
              />
              <Input
                size="sm"
                label="Line cost (₹)"
                value={line.costRupees}
                onChange={e =>
                  setLines(prev => prev.map((r, i) => (i === idx ? { ...r, costRupees: e.target.value } : r)))
                }
              />
              <Input
                size="sm"
                label="Selling/unit (₹)"
                value={line.sellingRupees}
                onChange={e =>
                  setLines(prev => prev.map((r, i) => (i === idx ? { ...r, sellingRupees: e.target.value } : r)))
                }
              />
              <Input
                size="sm"
                label="MRP/unit (₹, optional)"
                value={line.mrpRupees}
                onChange={e =>
                  setLines(prev => prev.map((r, i) => (i === idx ? { ...r, mrpRupees: e.target.value } : r)))
                }
              />
            </div>
          ))}
        </div>

        <Input size="sm" label="Notes" value={notes} onChange={e => setNotes(e.target.value)} />

      </form>
    </Modal>
  );
}

function ReconcileChallanModal({
  locationId,
  challan,
  onClose,
  onReconciled,
}: {
  locationId: string;
  challan: InwardChallanItem;
  onClose: () => void;
  onReconciled: () => void;
}) {
  const [invoices, setInvoices] = useState<PurchaseDraft[]>([]);
  const [purchaseId, setPurchaseId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    void (async () => {
      try {
        const res = await purchasePage<PurchaseDraft>("purchases", locationId, {
          status: "posted",
          supplierId: challan.supplierId,
        });
        setInvoices(res.items);
        if (res.items[0]) setPurchaseId(res.items[0].id);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load posted supplier invoices.");
      }
    })();
  }, [locationId, challan.supplierId]);

  async function handleConfirm() {
    if (!purchaseId) {
      setError("Select a posted supplier invoice to link.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await reconcileInwardChallan(challan.id, {
        locationId,
        purchaseId,
        expectedChallanRevision: challan.revision,
      });
      onReconciled();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to reconcile inward challan.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal fitContent open title={`Reconcile ${challan.challanNumber}`} onClose={onClose} size="md">
      <div className="space-y-3">
        {error && <Alert variant="error">{error}</Alert>}
        <p className="text-xs text-text-secondary">
          Link this challan to a posted consolidated tax invoice from <strong>{challan.supplierName}</strong>. Stock was
          already received on the challan and will not be duplicated.
        </p>
        <Select
          size="sm"
          label="Posted supplier invoice"
          value={purchaseId}
          onChange={e => setPurchaseId(e.target.value)}
          options={[
            { value: "", label: invoices.length ? "Select posted invoice" : "No posted invoices for supplier" },
            ...invoices.map(inv => ({
              value: inv.id,
              label: `${inv.supplierInvoiceNumber} · ${money(inv.statedTotalPaise / 100)}`,
            })),
          ]}
        />
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" size="sm" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" size="sm" disabled={busy || !purchaseId} onClick={handleConfirm}>
            {busy ? "Reconciling..." : "Confirm reconcile"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
