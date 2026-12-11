"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, Button, DatePicker, Input, Select } from "@/components/ui";
import Modal from "@/components/queue/QueueDialog";
import api from "@/lib/api";
import { apiErrorMessage } from "@/lib/apiError";
import { authScopeKey } from "@/lib/authScope";
import { buildBillingSupplyUpdate, type SupplyExpiryPrecision } from "@/lib/pharmacyBillingSupply";
import { useAuthStore } from "@/store/authStore";
import type { Medicine } from "./pharmacyWorkspace";

interface Props {
  medicine: Medicine;
  locationId: string;
  onClose: () => void;
  onSaved: () => void;
}

/** Focused sheet for setting printed batch, expiry, retail rate, and MRP on billing-only SKUs. */
export function PharmacyBillingSupplyModal({ medicine, locationId, onClose, onSaved }: Props) {
  const user = useAuthStore(state => state.user);
  const [scope] = useState(() => authScopeKey(user));
  const alive = useRef(false);
  const lock = useRef(false);

  const [batchNumber, setBatchNumber] = useState(() => medicine.billingSupply?.batchNumber || "");
  const [precision, setPrecision] = useState<SupplyExpiryPrecision>(() => medicine.billingSupply?.expiry.precision || "month");
  const [expiry, setExpiry] = useState(() => medicine.billingSupply?.expiry.value || "");
  const [price, setPrice] = useState(() => String(medicine.price));
  const [mrp, setMrp] = useState(() =>
    medicine.billingSupply ? String(medicine.billingSupply.mrpPaise / 100) : String(medicine.price),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  const unit = medicine.unitDefinition;
  const baseUnit = unit?.baseUnit || "base unit";
  const description = unit
    ? `${medicine.name} · 1 ${unit.packUnit} = ${unit.unitsPerPack} ${unit.baseUnit}`
    : medicine.name;

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current || !alive.current || authScopeKey(useAuthStore.getState().user) !== scope) return;

    const validated = buildBillingSupplyUpdate({
      locationId: medicine.locationId || locationId,
      expectedCatalogueUpdatedAt: medicine.updatedAt,
      batchNumber,
      precision,
      expiry,
      price,
      mrp,
    });
    if (!validated.ok) {
      setError(validated.error);
      return;
    }

    lock.current = true;
    setSaving(true);
    setError("");
    try {
      await api.put(`/medicines/${medicine.id}`, validated.payload);
      if (alive.current && authScopeKey(useAuthStore.getState().user) === scope) {
        onSaved();
      }
    } catch (failure) {
      if (alive.current && authScopeKey(useAuthStore.getState().user) === scope) {
        setError(apiErrorMessage(failure, "Supply details could not be saved."));
      }
    } finally {
      lock.current = false;
      if (alive.current) setSaving(false);
    }
  }

  return (
    <Modal
      open
      presentation="sheet"
      size="md"
      title="Billing-only supply details"
      description={description}
      busy={saving}
      onClose={onClose}
      footer={
        <>
          <Button type="button" size="sm" variant="outline" disabled={saving} onClick={onClose}>Cancel</Button>
          <Button type="submit" size="sm" form="pharmacy-billing-supply-form" loading={saving}>Save supply details</Button>
        </>
      }
    >
      <form id="pharmacy-billing-supply-form" onSubmit={submit} noValidate className="space-y-3">
        <p className="text-xs leading-relaxed text-text-secondary">
          Record the batch, expiry, and MRP from the pack being supplied. Update whenever the active batch changes.
        </p>
        {error && <Alert variant="error" title="Check supply details">{error}</Alert>}
        <fieldset disabled={saving} className="space-y-3">
          <Input
            autoFocus
            label="Supply batch number *"
            maxLength={100}
            value={batchNumber}
            onChange={event => { setBatchNumber(event.target.value); setError(""); }}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              label="Printed expiry precision"
              value={precision}
              onChange={event => {
                setPrecision(event.target.value === "day" ? "day" : "month");
                setExpiry("");
                setError("");
              }}
              options={[{ value: "month", label: "Month" }, { value: "day", label: "Day" }]}
            />
            <DatePicker
              label="Printed supply expiry *"
              mode={precision === "month" ? "month" : "date"}
              value={expiry}
              onChange={value => { setExpiry(value); setError(""); }}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label={`Selling price per ${baseUnit} (INR) *`}
              inputMode="decimal"
              value={price}
              onChange={event => { setPrice(event.target.value); setError(""); }}
            />
            <Input
              label="MRP per base unit (INR) *"
              inputMode="decimal"
              value={mrp}
              onChange={event => { setMrp(event.target.value); setError(""); }}
            />
          </div>
        </fieldset>
      </form>
    </Modal>
  );
}
