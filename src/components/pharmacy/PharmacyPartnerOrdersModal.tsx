"use client";

import { useCallback, useEffect, useState } from "react";
import { Inbox } from "lucide-react";
import { Alert, Badge, Button, Select, Spinner, Table } from "@/components/ui";
import Modal from "@/components/queue/QueueDialog";
import { searchWholesaleCustomers, type WholesaleCustomer } from "@/lib/pharmacyWholesale";
import {
  acceptPartnerOrder,
  convertPartnerOrder,
  listPartnerOrders,
  rejectPartnerOrder,
  type PartnerOrderItem,
} from "@/lib/pharmacyPartnerOrders";

export function PharmacyPartnerOrdersButton({ locationId }: { locationId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="xs" variant="outline" onClick={() => setOpen(true)}>
        <Inbox size={13} className="mr-1" aria-hidden="true" />
        Partner PO queue
      </Button>
      {open && <PartnerOrdersModal locationId={locationId} onClose={() => setOpen(false)} />}
    </>
  );
}

function PartnerOrdersModal({ locationId, onClose }: { locationId: string; onClose: () => void }) {
  const [items, setItems] = useState<PartnerOrderItem[]>([]);
  const [customers, setCustomers] = useState<WholesaleCustomer[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [customerIdOverride, setCustomerIdOverride] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const [orders, custRes] = await Promise.all([
        listPartnerOrders(locationId),
        searchWholesaleCustomers(locationId, "").catch(() => ({ items: [] as WholesaleCustomer[] })),
      ]);
      setItems(orders);
      setCustomers(custRes.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load partner purchase orders.");
    } finally {
      setLoading(false);
    }
  }, [locationId]);

  useEffect(() => {
    let active = true;
    void Promise.all([
      listPartnerOrders(locationId),
      searchWholesaleCustomers(locationId, "").catch(() => ({ items: [] as WholesaleCustomer[] })),
    ])
      .then(([orders, custRes]) => {
        if (!active) return;
        setError("");
        setItems(orders);
        setCustomers(custRes.items);
      })
      .catch(err => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load partner purchase orders.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [locationId]);

  async function handleAccept(row: PartnerOrderItem) {
    setBusyId(row.id);
    setError("");
    setNotice("");
    try {
      const res = await acceptPartnerOrder(row.id, locationId, { reserveStock: true });
      setNotice(`Accepted ${row.buyerOrderNumber} (${res.reservationsCount ?? 0} soft reservations, ${res.backordersCount ?? 0} backorders).`);
      void load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not accept partner order.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleReject(row: PartnerOrderItem) {
    setBusyId(row.id);
    setError("");
    setNotice("");
    try {
      await rejectPartnerOrder(row.id, locationId, "Declined by supplier branch");
      setNotice(`Rejected ${row.buyerOrderNumber} and released any held stock.`);
      void load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reject partner order.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleConvert(row: PartnerOrderItem) {
    setBusyId(row.id);
    setError("");
    setNotice("");
    try {
      const res = await convertPartnerOrder(row.id, {
        locationId,
        ...(customerIdOverride.trim() ? { customerId: customerIdOverride.trim() } : {}),
      });
      setNotice(`Converted ${row.buyerOrderNumber} into invoice ${res.invoiceNumber}.`);
      void load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not convert partner order to invoice.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Modal fitContent open title="Incoming Ekavyu B2B partner orders" onClose={onClose} size="2xl">
      <div className="space-y-3">
        {notice && <Alert variant="success">{notice}</Alert>}
        {error && <Alert variant="error" title="Partner order action issue" action={<Button size="sm" variant="outline" onClick={() => void load()}>Retry</Button>}>{error}</Alert>}
        <Select
          size="sm"
          label="Override buyer customer (when not auto-linked)"
          value={customerIdOverride}
          onChange={e => setCustomerIdOverride(e.target.value)}
          options={[
            { value: "", label: "Auto-match by linked organization or GSTIN" },
            ...customers.map(c => ({ value: c.id, label: `${c.name}${c.gstin ? ` · ${c.gstin}` : ""}` })),
          ]}
        />
        {loading ? (
          <div className="flex justify-center py-6">
            <Spinner size="sm" label="Loading partner orders…" />
          </div>
        ) : items.length === 0 ? (
          <p className="py-6 text-center text-xs text-text-secondary">
            No cross-organization partner purchase orders received yet.
          </p>
        ) : (
          <Table variant="flat" density="compact" showColumnVisibility={false}
            columns={[
              {
                key: "order",
                header: "Buyer PO",
                render: row => (
                  <div>
                    <div className="font-medium text-text-primary">{row.buyerOrderNumber}</div>
                    <div className="text-[11px] text-text-secondary">{row.createdAt.slice(0, 10)}</div>
                  </div>
                ),
              },
              {
                key: "buyer",
                header: "Buyer",
                render: row => (
                  <div className="text-xs">
                    <div>{row.buyerPartyName}</div>
                    <div className="text-[11px] text-text-secondary">{row.buyerGstin || ""}</div>
                  </div>
                ),
              },
              {
                key: "items",
                header: "Requested items",
                render: row => (
                  <div className="text-[11px] text-text-secondary">
                    {row.lines.map(l => `${l.medicineName} (${l.quantity} ${l.unitLabel})`).join(", ")}
                  </div>
                ),
              },
              {
                key: "status",
                header: "Status",
                render: row => (
                  <Badge variant={row.status === "converted" ? "success" : row.status === "rejected" ? "danger" : "info"}>
                    {row.status}
                  </Badge>
                ),
              },
              {
                key: "actions",
                header: "Actions",
                render: row => (
                  <div className="flex flex-wrap gap-1">
                    {row.status === "received" && (
                      <Button size="xs" variant="secondary" disabled={busyId === row.id} onClick={() => { void handleAccept(row); }}>
                        Accept
                      </Button>
                    )}
                    {["received", "accepted"].includes(row.status) && (
                      <>
                        <Button size="xs" disabled={busyId === row.id} onClick={() => { void handleConvert(row); }}>
                          Convert
                        </Button>
                        <Button size="xs" variant="outline" disabled={busyId === row.id} onClick={() => { void handleReject(row); }}>
                          Reject
                        </Button>
                      </>
                    )}
                  </div>
                ),
              },
            ]}
            data={items} searchPlaceholder="Search partner orders"
            keyField="id"
          />
        )}
      </div>
    </Modal>
  );
}
