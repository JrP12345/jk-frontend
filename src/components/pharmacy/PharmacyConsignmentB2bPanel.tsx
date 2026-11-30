"use client";

import { useCallback, useEffect, useState } from "react";
import { Alert, Badge, Button, Card, Input, Select, Spinner, Table, Textarea } from "@/components/ui";
import {
  getConsignmentCustodyReport,
  ingestB2bExchangeMessage,
  listB2bExchangeMessages,
  type B2bExchangeMessageItem,
  type ConsignmentCustodyReport,
} from "@/lib/pharmacyConsignmentB2b";
import { money } from "./pharmacyWorkspace";

export function PharmacyConsignmentB2bPanel({ locationId, canManage }: { locationId: string; canManage: boolean }) {
  const [report, setReport] = useState<ConsignmentCustodyReport | null>(null);
  const [messages, setMessages] = useState<B2bExchangeMessageItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [readError, setReadError] = useState("");
  const [notice, setNotice] = useState("");
  const [provider, setProvider] = useState<"generic_csv" | "edi_x12_850_810" | "pharmarack" | "retailio">("generic_csv");
  const [extId, setExtId] = useState("");
  const [rawText, setRawText] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setReadError("");
    try {
      const [rep, msgs] = await Promise.all([
        getConsignmentCustodyReport(locationId),
        listB2bExchangeMessages(locationId),
      ]);
      setReport(rep);
      setMessages(msgs);
    } catch (err) {
      setReadError(err instanceof Error ? err.message : "Failed to load C&F consignment & B2B exchange data.");
    } finally {
      setLoading(false);
    }
  }, [locationId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleIngest(e: React.FormEvent) {
    e.preventDefault();
    if (!extId.trim()) return;
    setError("");
    setNotice("");
    try {
      await ingestB2bExchangeMessage({
        locationId,
        provider,
        messageType: "order",
        externalMessageId: extId.trim(),
        idempotencyKey: `${provider}:${extId.trim()}`,
        rawText: rawText.trim() || undefined,
      });
      setNotice(`Ingested ${provider} order ${extId.trim()}.`);
      setExtId("");
      setRawText("");
      void load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to ingest B2B exchange message.");
    }
  }

  return (
    <div className="space-y-4 p-3 md:p-4">
      {error && <Alert variant="error">{error}</Alert>}
      {readError && <Alert variant="error" title="Could not load consignment and EDI records" action={<Button size="sm" variant="outline" onClick={() => void load()}>Retry</Button>}>{readError}</Alert>}
      {notice && <Alert variant="success">{notice}</Alert>}

      {report && (
        <div className="grid gap-2.5 sm:grid-cols-4">
          <Card className="p-3">
            <div className="text-[11px] text-text-secondary">Owned Stock Valuation</div>
            <div className="text-sm font-semibold">{money(report.ownedValuationPaise)} ({report.ownedUnits} u)</div>
          </Card>
          <Card className="p-3">
            <div className="text-[11px] text-text-secondary">C&F Consignment Custody</div>
            <div className="text-sm font-semibold">{report.consignmentUnits} units</div>
          </Card>
          <Card className="p-3">
            <div className="text-[11px] text-text-secondary">Accrued Agency Commission</div>
            <div className="text-sm font-semibold">{money(report.totalCommissionPaise)}</div>
          </Card>
          <Card className="p-3">
            <div className="text-[11px] text-text-secondary">Pending Commission</div>
            <div className="text-sm font-semibold text-primary">{money(report.pendingCommissionPaise)}</div>
          </Card>
        </div>
      )}

      {canManage && (
        <Card className="p-3">
          <h3 className="mb-2 text-xs font-semibold text-text-primary">Third-Party B2B Exchange / EDI Ingestion</h3>
          <form onSubmit={handleIngest} className="space-y-2.5">
            <div className="grid gap-2.5 sm:grid-cols-3 sm:items-end">
              <Select
                size="sm"
                label="Adapter / Provider"
                value={provider}
                onChange={e => setProvider(e.target.value as any)}
                options={[
                  { value: "generic_csv", label: "Generic CSV (Working)" },
                  { value: "edi_x12_850_810", label: "EDI X12 850/810 (Working)" },
                  { value: "pharmarack", label: "Pharmarack (Gated / Needs API)" },
                  { value: "retailio", label: "Retailio (Gated / Needs API)" },
                ]}
              />
              <Input size="sm" label="External Order / Msg ID" value={extId} onChange={e => setExtId(e.target.value)} placeholder="EDI-850-001" />
              <Button type="submit" size="sm">Ingest message</Button>
            </div>
            <Textarea
              label="CSV or EDI X12 payload"
              rows={3}
              placeholder="SKU001,10  or  PO1*1*10*EA*100**VP*SKU001~"
              value={rawText}
              onChange={e => setRawText(e.target.value)}
            />
          </form>
        </Card>
      )}

      {loading ? (
        <div className="flex justify-center py-6">
          <Spinner size="sm" label="Loading consignment and EDI records…" />
        </div>
      ) : !readError && (
        <>
          <Table variant="flat" density="compact" showColumnVisibility={false}
            columns={[
              { key: "p", header: "Principal / Manufacturer", render: r => <span className="text-xs font-medium">{r.principalName}</span> },
              { key: "m", header: "Medicine / Batch", render: r => <span className="text-xs">{r.medicineName} ({r.batchNumber})</span> },
              { key: "e", header: "Event", render: r => <Badge variant="info">{r.eventType}</Badge> },
              { key: "q", header: "Qty / Comm", render: r => <span className="text-xs">{r.quantityDelta} · {money(r.commissionPaise)}</span> },
            ]}
            data={report?.recentLedger || []} searchPlaceholder="Search custody movements"
            keyField="_id"
          />

          <Table variant="flat" density="compact" showColumnVisibility={false}
            columns={[
              { key: "ext", header: "External ID", render: m => <span className="text-xs font-medium">{m.externalMessageId} ({m.provider})</span> },
              { key: "sum", header: "Summary", render: m => <span className="text-xs">{m.payloadSummary}</span> },
              { key: "st", header: "Status", render: m => <Badge variant={m.status === "reconciled" ? "success" : "info"}>{m.status}</Badge> },
            ]}
            data={messages} searchPlaceholder="Search EDI messages"
            keyField="_id"
          />
        </>
      )}
    </div>
  );
}
