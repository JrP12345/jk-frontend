"use client";

import { useCallback, useEffect, useState } from "react";
import { Inbox } from "lucide-react";
import { Alert, Badge, Button, Spinner, Table } from "@/components/ui";
import Modal from "@/components/queue/QueueDialog";
import { listPartnerOrders, type PartnerOrderItem } from "@/lib/pharmacyPartnerOrders";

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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setItems(await listPartnerOrders(locationId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load partner purchase orders.");
    } finally {
      setLoading(false);
    }
  }, [locationId]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Modal fitContent open title="Incoming Ekavyu B2B partner orders" onClose={onClose} size="2xl">
      <div className="space-y-3">
        {error && <Alert variant="error" title="Could not load partner orders" action={<Button size="sm" variant="outline" onClick={() => void load()}>Retry</Button>}>{error}</Alert>}
        {loading ? (
          <div className="flex justify-center py-6">
            <Spinner size="sm" label="Loading partner orders…" />
          </div>
        ) : error ? null : items.length === 0 ? (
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
                render: row => <Badge variant="info">{row.status}</Badge>,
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
