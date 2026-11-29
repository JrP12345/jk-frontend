import api from "@/lib/api";

export interface ConsignmentCustodyReport {
  ownedUnits: number;
  ownedValuationPaise: number;
  consignmentUnits: number;
  totalCommissionPaise: number;
  settledCommissionPaise: number;
  pendingCommissionPaise: number;
  principals: Array<{ principalId: string; principalName: string; units: number }>;
  recentLedger: Array<{
    _id: string;
    principalName: string;
    medicineName: string;
    batchNumber: string;
    eventType: string;
    quantityDelta: number;
    commissionPaise: number;
    settledPaise: number;
    createdAt: string;
  }>;
}

export interface B2bExchangeMessageItem {
  _id: string;
  provider: string;
  messageType: string;
  externalMessageId: string;
  status: string;
  payloadSummary: string;
  createdAt: string;
}

export async function getConsignmentCustodyReport(locationId: string) {
  const res = await api.get(`/pharmacy/consignment/report?locationId=${encodeURIComponent(locationId)}`);
  return res.data?.data as ConsignmentCustodyReport;
}

export async function listB2bExchangeMessages(locationId: string) {
  const res = await api.get(`/pharmacy/b2b-exchange/messages?locationId=${encodeURIComponent(locationId)}`);
  return (res.data?.data?.items || []) as B2bExchangeMessageItem[];
}

export async function ingestB2bExchangeMessage(payload: {
  locationId: string;
  provider: "generic_json" | "generic_csv" | "edi_x12_850_810" | "pharmarack" | "retailio";
  messageType: "order" | "ack" | "invoice" | "dispatch" | "grn";
  externalMessageId: string;
  idempotencyKey: string;
  partnerName?: string;
  rawText?: string;
}) {
  const res = await api.post("/pharmacy/b2b-exchange/ingest", payload);
  return res.data?.data as B2bExchangeMessageItem;
}
