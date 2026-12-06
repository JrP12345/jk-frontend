import api from "@/lib/api";

export interface PartnerOrderLine {
  lineId: string;
  medicineName: string;
  genericName?: string;
  strength?: string;
  quantity: number;
  unitLabel: string;
  hsnCode?: string;
}

export interface PartnerOrderItem {
  id: string;
  buyerPartyName: string;
  buyerGstin?: string;
  buyerOrderNumber: string;
  status: "received" | "accepted" | "rejected" | "converted";
  lines: PartnerOrderLine[];
  notes?: string;
  createdAt: string;
}

export async function listPartnerOrders(locationId: string, status?: string) {
  const query = new URLSearchParams({ locationId, ...(status ? { status } : {}) });
  const res = await api.get(`/pharmacy/wholesale/partner-orders?${query}`);
  return (res.data?.data?.items || []) as PartnerOrderItem[];
}

export async function acceptPartnerOrder(
  id: string,
  locationId: string,
  options?: { reserveStock?: boolean; validHours?: number; notes?: string },
) {
  const res = await api.post(`/pharmacy/wholesale/partner-orders/${encodeURIComponent(id)}/accept`, {
    locationId,
    ...(options || {}),
  });
  return res.data?.data as PartnerOrderItem & { reservationsCount?: number; backordersCount?: number };
}

export async function rejectPartnerOrder(id: string, locationId: string, reason?: string) {
  const res = await api.post(`/pharmacy/wholesale/partner-orders/${encodeURIComponent(id)}/reject`, {
    locationId,
    ...(reason ? { reason } : {}),
  });
  return res.data?.data as PartnerOrderItem;
}

export async function convertPartnerOrder(
  id: string,
  payload: { locationId: string; customerId?: string; priceBasis?: string },
) {
  const res = await api.post(`/pharmacy/wholesale/partner-orders/${encodeURIComponent(id)}/convert`, payload);
  return res.data?.data as { invoiceId: string; invoiceNumber: string; totalPaise: number };
}

export async function pushOrderToPartner(orderId: string, locationId: string) {
  const res = await api.post(`/pharmacy/purchase-orders/${encodeURIComponent(orderId)}/push-to-partner`, {
    locationId,
  });
  return res.data?.data as { id: string; buyerOrderNumber: string; status: string; linesCount: number };
}

export async function managePartnerLink(payload: {
  locationId: string;
  partyId: string;
  targetOrganizationId?: string;
  targetLocationId?: string;
  action: "request" | "accept" | "revoke";
}) {
  const res = await api.post("/pharmacy/partner-links", payload);
  return res.data?.data as {
    partyId: string;
    linkedOrganizationId?: string;
    linkedLocationId?: string;
    partnerLinkStatus: "pending" | "active" | "revoked";
  };
}
