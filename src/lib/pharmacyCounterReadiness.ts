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

export function needsCounterProductDetails(blockers: readonly CounterSetupBlocker[] | undefined, billingOnly: boolean): boolean {
  return Boolean(blockers?.includes("units") || (billingOnly && (blockers?.includes("billing_supply") || blockers?.includes("price_mrp"))));
}
