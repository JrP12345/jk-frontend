"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Alert, Button, Select } from "@/components/ui";
import { readProductReview, type ProductReview } from "@/lib/pharmacyProductReview";
import { counterSetupMessages } from "@/lib/pharmacyCounterReadiness";
import type { Medicine } from "./pharmacyWorkspace";

interface Props {
  medicines: Medicine[];
  locationId: string;
  billingOnly: boolean;
  canChange: boolean;
  readRevision: number;
  setupPath?: string;
  onAdd?: () => void;
  onImport?: () => void;
  onEdit?: (medicine: Medicine) => void;
  onReview?: (medicine: Medicine) => void;
  onReceive?: (medicine: Medicine) => void;
}

export function PharmacyFirstProductSetup({ medicines, locationId, billingOnly, canChange, readRevision, setupPath, onAdd, onImport, onEdit, onReview, onReceive }: Props) {
  const [selectedId, setSelectedId] = useState("");
  const [checked, setChecked] = useState<{ productId: string; revision: number; review?: ProductReview }>();
  const scoped = medicines.filter(medicine => medicine.locationId === locationId);
  const selected = scoped.find(medicine => medicine.id === selectedId) || (scoped.length === 1 ? scoped[0] : undefined);
  const id = selected?.id;
  const mayReadReview = Boolean(onReview && !selected?.counterSetupBlockers);
  useEffect(() => {
    if (!id || !mayReadReview) return;
    const controller = new AbortController();
    void readProductReview(id, locationId, controller.signal).then(review => {
      if (!controller.signal.aborted) setChecked({ productId: id, revision: readRevision, review });
    }).catch(() => { if (!controller.signal.aborted) setChecked({ productId: id, revision: readRevision }); });
    return () => controller.abort();
  }, [id, locationId, mayReadReview, readRevision]);
  const review = checked?.productId === id && checked?.revision === readRevision ? checked?.review : undefined;
  const serverBlockers = selected?.counterSetupBlockers;
  const needsUnits = Boolean(selected && (!selected.unitDefinition || serverBlockers?.includes("units")));
  const needsSupply = Boolean(selected && billingOnly && !selected.retailNonLot && (serverBlockers
    ? serverBlockers.includes("billing_supply") || serverBlockers.includes("price_mrp")
    : !selected.billingSupply));
  const needsStock = Boolean(selected && !billingOnly && !selected.stockQuantity);
  const saleReviewed = serverBlockers ? !serverBlockers.includes("sale_review") : Boolean(review && review.dispensingRevision > 0 && review.saleReview?.scheduleType === review.scheduleType);
  const taxReviewed = serverBlockers ? !serverBlockers.includes("tax_review") : Boolean(review && review.taxRevision > 0 && review.taxReview?.hsnCode === review.hsnCode && review.taxReview?.gstRate === review.gstRate);
  const reviewChecked = checked?.productId === id && checked?.revision === readRevision;
  const restricted = Boolean(review?.scheduleType && !["general", "otc", "schedule_g"].includes(review.scheduleType));
  const fallbackBlockers = [
    needsUnits && "Selling units and pack size",
    needsSupply && "Billing batch, expiry and MRP",
    review && !saleReviewed && "Sale classification review",
    review && !taxReviewed && "HSN, document unit and GST review",
    restricted && "This product needs a different supply workflow",
  ].filter(Boolean);
  const blockers = serverBlockers ? counterSetupMessages(serverBlockers, billingOnly) : fallbackBlockers;
  if (needsStock) blockers.push("Stock available to sell");
  let action = setupPath ? <Link className="text-sm font-medium text-accent underline" href={setupPath}>Check setup progress</Link> : null;
  let instruction = selected ? "Check setup progress to verify whether this branch can open the counter." : "Choose a product to see what it needs before billing.";
  if (!selected && !scoped.length && (onAdd || onImport)) {
    instruction = onImport ? "Upload your shop's Excel or CSV product list, or add one product to get started." : "Enter the product name, price, and how you sell it.";
    action = <div className="flex flex-wrap gap-2">
      {onImport && <Button size="sm" disabled={!canChange} onClick={onImport}>Import product list</Button>}
      {onAdd && <Button size="sm" variant={onImport ? "outline" : "primary"} disabled={!canChange} onClick={onAdd}>Add first product</Button>}
    </div>;
  }
  return <Alert title="Prepare your first product" action={action}>
    <div className="space-y-2">
      {scoped.length > 1 && <Select label="Product to prepare" value={selectedId}
        options={[{ value: "", label: "Choose a product" }, ...scoped.map(product => ({ value: product.id, label: product.name }))]}
        onChange={event => setSelectedId(event.target.value)} />}
      {blockers.length > 0 ? <div>
        <p className="font-medium">Before this product can be billed</p>
        <ul className="list-disc pl-5">{blockers.map(blocker => <li key={String(blocker)}>{blocker}</li>)}</ul>
      </div> : <p>{instruction}</p>}
      {selected && mayReadReview && !review && <p role="status">{reviewChecked ? "Product reviews could not be checked. Open Review product to try again." : "Checking product reviews…"}</p>}
      {selected && <div className="flex flex-wrap gap-2">
        {(needsUnits || needsSupply) && onEdit && <Button size="sm" variant="outline" disabled={!canChange} onClick={() => onEdit(selected)}>Review product details</Button>}
        {(!saleReviewed || !taxReviewed) && onReview && <Button size="sm" variant="outline" disabled={!canChange} onClick={() => onReview(selected)}>Review product</Button>}
        {needsStock && onReceive && <Button size="sm" variant="outline" disabled={!canChange} onClick={() => onReceive(selected)}>Receive opening stock</Button>}
      </div>}
    </div>
  </Alert>;
}
