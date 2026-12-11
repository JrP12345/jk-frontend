import { parseReceiptPaise } from "./pharmacyStockReceipts";

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
const DAY_PATTERN = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export type SupplyExpiryPrecision = "month" | "day";

export function isValidSupplyExpiry(precision: SupplyExpiryPrecision, value: string): boolean {
  const clean = value.trim();
  if (precision === "month") {
    if (!MONTH_PATTERN.test(clean)) return false;
    const year = Number(clean.slice(0, 4));
    return year >= 2000 && year <= 2199;
  }
  if (!DAY_PATTERN.test(clean)) return false;
  const [year, month, day] = clean.split("-").map(Number);
  if (year < 2000 || year > 2199) return false;
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
}

export type BillingSupplyUpdateResult =
  | {
      ok: true;
      payload: {
        locationId: string;
        expectedCatalogueUpdatedAt?: string;
        price: number;
        billingSupply: {
          batchNumber: string;
          expiry: { precision: SupplyExpiryPrecision; value: string };
          mrpPaise: number;
        };
      };
    }
  | { ok: false; error: string };

export function buildBillingSupplyUpdate(input: {
  locationId: string;
  expectedCatalogueUpdatedAt?: string;
  batchNumber: string;
  precision: SupplyExpiryPrecision;
  expiry: string;
  price: string;
  mrp: string;
}): BillingSupplyUpdateResult {
  const batchNumber = input.batchNumber.trim();
  const expiryValue = input.expiry.trim();
  const pricePaise = parseReceiptPaise(input.price);
  const mrpPaise = parseReceiptPaise(input.mrp);

  if (!batchNumber) return { ok: false, error: "Enter the printed batch number from the supplied pack." };
  if (!isValidSupplyExpiry(input.precision, expiryValue)) return { ok: false, error: "Select the printed expiry month or date." };
  if (pricePaise === null || pricePaise < 0) return { ok: false, error: "Enter a non-negative selling price per base unit." };
  if (mrpPaise === null || mrpPaise < pricePaise) return { ok: false, error: "Enter MRP per base unit at or above the selling price." };

  return {
    ok: true,
    payload: {
      locationId: input.locationId,
      ...(input.expectedCatalogueUpdatedAt ? { expectedCatalogueUpdatedAt: input.expectedCatalogueUpdatedAt } : {}),
      price: pricePaise / 100,
      billingSupply: {
        batchNumber,
        expiry: { precision: input.precision, value: expiryValue },
        mrpPaise,
      },
    },
  };
}
