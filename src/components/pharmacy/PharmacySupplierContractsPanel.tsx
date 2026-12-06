"use client";

import { useState } from "react";
import { Alert, Badge, Button, Checkbox, DatePicker, Input, Select, Spinner } from "@/components/ui";
import { apiErrorMessage } from "@/lib/apiError";
import { hasAnyPermission } from "@/lib/permissions";
import { parseReceiptPaise } from "@/lib/pharmacyStockReceipts";
import {
  listSupplierContracts,
  saveSupplierContract,
  type SupplierContractItem,
} from "@/lib/pharmacySupplierRates";
import { purchasePage, type PharmacyParty } from "@/services/pharmacyPurchase.service";
import { useAuthStore } from "@/store/authStore";

function todayDateKey() {
  return new Date().toISOString().slice(0, 10);
}

export function PharmacySupplierContractsPanel({
  locationId,
  medicineId,
  medicineName,
  baseUnit,
}: {
  locationId: string;
  medicineId: string;
  medicineName: string;
  baseUnit: string;
}) {
  const user = useAuthStore(state => state.user);
  const canManage = hasAnyPermission(user, "PHARMACY_PURCHASE", "MANAGE_ORGANIZATION");

  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [contracts, setContracts] = useState<SupplierContractItem[]>([]);
  const [suppliers, setSuppliers] = useState<PharmacyParty[]>([]);

  const [supplierId, setSupplierId] = useState("");
  const [priceBasis, setPriceBasis] = useState<"contract_rate" | "pts" | "ptr" | "net_cost">("contract_rate");
  const [rateInput, setRateInput] = useState("");
  const [tolerancePct, setTolerancePct] = useState("2");
  const [validFrom, setValidFrom] = useState(todayDateKey());
  const [validUntil, setValidUntil] = useState("");
  const [contractRef, setContractRef] = useState("");
  const [organizationWide, setOrganizationWide] = useState(false);
  const [blockOverTolerance, setBlockOverTolerance] = useState(true);
  const [editingRevision, setEditingRevision] = useState<number | undefined>(undefined);

  async function loadContractsAndSuppliers() {
    setLoading(true);
    setError("");
    try {
      const [items, partyPage] = await Promise.all([
        listSupplierContracts(locationId, { medicineId }),
        purchasePage<PharmacyParty>("parties", locationId),
      ]);
      setContracts(items);
      const supplierRows = partyPage.items.filter(p => p.kinds.includes("supplier") && !p.archived);
      setSuppliers(supplierRows);
      if (!supplierId && supplierRows.length) {
        setSupplierId(supplierRows[0].id);
      }
    } catch (failure) {
      setError(apiErrorMessage(failure, "Supplier rate contracts could not be loaded."));
    } finally {
      setLoading(false);
    }
  }

  function handleToggle() {
    const next = !open;
    setOpen(next);
    if (next) {
      void loadContractsAndSuppliers();
    }
  }

  function startEdit(item: SupplierContractItem) {
    setSupplierId(item.supplierId);
    setPriceBasis(item.priceBasis);
    setRateInput((item.unitRatePaise / 100).toFixed(2));
    setTolerancePct((item.toleranceBps / 100).toFixed(2));
    setValidFrom(item.validFrom);
    setValidUntil(item.validUntil || "");
    setContractRef(item.contractReference || "");
    setOrganizationWide(item.scope === "organization");
    setBlockOverTolerance(item.blockOverTolerance);
    setEditingRevision(item.revision);
    setNotice("");
    setError("");
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!canManage || saving) return;
    const unitRatePaise = parseReceiptPaise(rateInput);
    if (!supplierId || unitRatePaise === null || unitRatePaise <= 0) {
      setError("Select a supplier and enter a valid positive contract rate.");
      return;
    }
    const pctNum = Number(tolerancePct || "0");
    if (!Number.isFinite(pctNum) || pctNum < 0 || pctNum > 100) {
      setError("Tolerance percentage must be between 0 and 100.");
      return;
    }
    const toleranceBps = Math.round(pctNum * 100);
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const saved = await saveSupplierContract({
        locationId,
        organizationWide,
        supplierId,
        medicineId,
        ...(contractRef.trim().length >= 2 ? { contractReference: contractRef.trim() } : {}),
        priceBasis,
        unitRatePaise,
        toleranceBps,
        tolerancePaise: 0,
        blockOverTolerance,
        validFrom,
        ...(validUntil ? { validUntil } : {}),
        active: true,
        ...(editingRevision !== undefined ? { expectedRevision: editingRevision } : {}),
      });
      setContracts(prev => [saved, ...prev.filter(c => c.id !== saved.id)]);
      setEditingRevision(saved.revision);
      setNotice(`Saved supplier rate contract for ${saved.supplierName}.`);
    } catch (failure) {
      setError(apiErrorMessage(failure, "Supplier rate contract could not be saved."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-2.5 border-t border-border/60 pt-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] text-text-secondary">
          Rate contracts enforce approved supplier prices and trigger supervisor review above tolerance.
        </span>
        <Button size="xs" variant="outline" onClick={handleToggle}>
          {open ? "Hide supplier contracts" : "Manage supplier contracts"}
        </Button>
      </div>

      {open && (
        <section
          aria-label="Supplier rate contracts"
          className="space-y-3 rounded-xl border border-border bg-surface p-3 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong className="font-semibold text-text">
              Rate contracts for {medicineName} (per {baseUnit})
            </strong>
            <Button size="xs" variant="outline" disabled={loading} onClick={() => void loadContractsAndSuppliers()}>
              Refresh contracts
            </Button>
          </div>

          {loading && (
            <div role="status" className="flex items-center gap-2 text-text-secondary">
              <Spinner size="sm" />
              <span>Loading supplier contracts...</span>
            </div>
          )}

          {error && <Alert variant="error" title="Contract needs attention">{error}</Alert>}
          {notice && <Alert variant="success" title="Contract saved">{notice}</Alert>}

          {!loading && contracts.length === 0 && (
            <p className="text-text-secondary">No active supplier rate contracts for {medicineName}.</p>
          )}

          {contracts.length > 0 && (
            <ul className="space-y-2">
              {contracts.map(contract => (
                <li
                  key={contract.id}
                  className="flex flex-col gap-2 rounded-lg border border-border/70 bg-surface-alt/40 p-2.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <strong className="text-xs text-text">{contract.supplierName}</strong>
                      <Badge variant="neutral">{contract.scope === "organization" ? "Org-wide" : "Branch"}</Badge>
                      <Badge variant={contract.blockOverTolerance ? "warning" : "neutral"}>
                        {contract.blockOverTolerance ? "Approval required" : "Advisory"}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-text-secondary">
                      Rate ₹{(contract.unitRatePaise / 100).toFixed(2)} / {contract.baseUnit} ({contract.priceBasis}) ·
                      Tolerance {(contract.toleranceBps / 100).toFixed(2)}% · Valid {contract.validFrom}
                      {contract.validUntil ? ` to ${contract.validUntil}` : ""}
                      {contract.contractReference ? ` · Ref ${contract.contractReference}` : ""}
                    </p>
                  </div>
                  {canManage && (
                    <Button size="xs" variant="outline" onClick={() => startEdit(contract)}>
                      Edit contract
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}

          {canManage && (
            <form onSubmit={handleSave} className="space-y-2.5 border-t border-border/60 pt-2.5">
              <strong className="block font-semibold text-text">Save or update supplier contract</strong>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <Select
                  size="sm"
                  label="Contract supplier"
                  value={supplierId}
                  onChange={e => {
                    setSupplierId(e.target.value);
                    setEditingRevision(undefined);
                  }}
                  options={[
                    { value: "", label: suppliers.length ? "Select supplier" : "No suppliers loaded" },
                    ...suppliers.map(s => ({ value: s.id, label: s.name })),
                  ]}
                />
                <Select
                  size="sm"
                  label="Price basis"
                  value={priceBasis}
                  onChange={e => setPriceBasis(e.target.value as "contract_rate" | "pts" | "ptr" | "net_cost")}
                  options={[
                    { value: "contract_rate", label: "Contract rate" },
                    { value: "pts", label: "PTS" },
                    { value: "ptr", label: "PTR" },
                    { value: "net_cost", label: "Net cost" },
                  ]}
                />
                <Input
                  size="sm"
                  label={`Contract unit rate (₹ per ${baseUnit})`}
                  placeholder="e.g. 5.00"
                  value={rateInput}
                  onChange={e => setRateInput(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                <Input
                  size="sm"
                  label="Tolerance (%)"
                  value={tolerancePct}
                  onChange={e => setTolerancePct(e.target.value)}
                />
                <DatePicker
                  size="sm"
                  label="Contract valid from"
                  value={validFrom}
                  onChange={value => setValidFrom(value)}
                />
                <DatePicker
                  size="sm"
                  label="Contract valid until"
                  value={validUntil}
                  onChange={value => setValidUntil(value)}
                />
                <Input
                  size="sm"
                  label="Contract reference"
                  value={contractRef}
                  onChange={e => setContractRef(e.target.value)}
                />
              </div>
              <div className="flex flex-wrap gap-4">
                <Checkbox
                  label="Apply across organization"
                  checked={organizationWide}
                  onChange={e => setOrganizationWide(e.target.checked)}
                />
                <Checkbox
                  label="Require supervisor approval above tolerance"
                  checked={blockOverTolerance}
                  onChange={e => setBlockOverTolerance(e.target.checked)}
                />
              </div>
              <div className="flex justify-end">
                <Button size="xs" type="submit" loading={saving} disabled={saving}>
                  Save supplier contract
                </Button>
              </div>
            </form>
          )}
        </section>
      )}
    </div>
  );
}
