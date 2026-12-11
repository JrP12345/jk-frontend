const labels = {
  sale_hold: "Sale hold",
  units: "Selling units and pack size",
  restricted: "Use an authorized supply workflow",
  sale_review: "Sale classification review",
  tax_review: "HSN, document unit and GST review",
  billing_supply: "Billing batch, expiry and MRP",
  price_mrp: "Selling price exceeds recorded MRP",
} as const;

export type CounterSetupBlocker = keyof typeof labels;

export function counterSetupMessages(blockers: readonly CounterSetupBlocker[] | undefined, billingOnly: boolean): string[] {
  return (blockers ?? [])
    .filter(blocker => billingOnly || (blocker !== "billing_supply" && blocker !== "price_mrp"))
    .flatMap(blocker => Object.hasOwn(labels, blocker) ? [labels[blocker]] : []);
}

const compactLabels: Record<CounterSetupBlocker, string> = {
  sale_hold: "Sale hold",
  units: "Set selling units",
  restricted: "Use clinic / Rx workflow",
  sale_review: "Approve sale review",
  tax_review: "Complete HSN & GST",
  billing_supply: "Add batch & MRP",
  price_mrp: "MRP below selling price",
};

export function counterSetupHint(blockers: readonly CounterSetupBlocker[] | undefined, billingOnly: boolean): string {
  for (const blocker of blockers ?? []) {
    if (!billingOnly && (blocker === "billing_supply" || blocker === "price_mrp")) continue;
    if (Object.hasOwn(compactLabels, blocker)) return compactLabels[blocker];
  }
  return "";
}

export function needsCounterProductDetails(blockers: readonly CounterSetupBlocker[] | undefined, billingOnly: boolean): boolean {
  return Boolean(blockers?.includes("units") || (billingOnly && (blockers?.includes("billing_supply") || blockers?.includes("price_mrp"))));
}
