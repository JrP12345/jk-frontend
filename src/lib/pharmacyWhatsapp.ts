import api from "@/lib/api";

export interface PharmacyPartyConsent {
  whatsappOptIn?: boolean;
  whatsappOptInAt?: string;
  whatsappOptInRef?: string;
  whatsappOptOut?: boolean;
  whatsappOptOutAt?: string;
}

export interface WhatsAppQueueResult {
  messageId: string;
  status: string;
  documentNumber?: string;
  reference?: string;
  phoneMasked?: string;
  deliveryConfirmed: false;
}

export async function sendRetailInvoiceWhatsApp(
  invoiceId: string,
  input: { locationId: string; confirmed: true; optInReference?: string; phone?: string },
  key: string,
): Promise<WhatsAppQueueResult> {
  const { data } = await api.post(`/pharmacy/sales/${encodeURIComponent(invoiceId)}/send-whatsapp`, input, {
    headers: { "Idempotency-Key": key },
  });
  return data.data as WhatsAppQueueResult;
}

export async function sendWholesaleInvoiceWhatsApp(
  invoiceId: string,
  input: { locationId: string; confirmed: true; optInReference?: string },
  key: string,
): Promise<WhatsAppQueueResult> {
  const { data } = await api.post(`/pharmacy/wholesale/invoices/${encodeURIComponent(invoiceId)}/send-whatsapp`, input, {
    headers: { "Idempotency-Key": key },
  });
  return data.data as WhatsAppQueueResult;
}

export async function sendDeliveryChallanWhatsApp(
  challanId: string,
  input: { locationId: string; confirmed: true; optInReference?: string },
  key: string,
): Promise<WhatsAppQueueResult> {
  const { data } = await api.post(`/pharmacy/wholesale/challans/${encodeURIComponent(challanId)}/send-whatsapp`, input, {
    headers: { "Idempotency-Key": key },
  });
  return data.data as WhatsAppQueueResult;
}

export async function sendPurchaseOrderWhatsApp(
  orderId: string,
  input: { locationId: string; expectedRevision: number; confirmed: true; optInReference?: string },
  key: string,
): Promise<WhatsAppQueueResult> {
  const { data } = await api.post(`/pharmacy/purchase-orders/${encodeURIComponent(orderId)}/supplier-whatsapp`, input, {
    headers: { "Idempotency-Key": key },
  });
  return data.data as WhatsAppQueueResult;
}

export async function savePartyWhatsAppConsent(
  partyId: string,
  input: {
    locationId: string;
    expectedRevision?: number;
    whatsappOptIn: boolean;
    whatsappOptOut?: boolean;
    consentReference?: string;
  },
) {
  const { data } = await api.put(`/pharmacy/parties/${encodeURIComponent(partyId)}/whatsapp-consent`, input);
  return data.data as { id: string; revision: number; communicationConsent?: PharmacyPartyConsent };
}
