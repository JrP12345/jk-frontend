import api from "@/lib/api";
import { readDeliveryRows } from "./pharmacyDeliveryManifest";
import { buildBillingSupplyUpdate, type BillingSupplyUpdateResult } from "./pharmacyBillingSupply";
import { parseReceiptPaise } from "./pharmacyStockReceipts";

export type CatalogueUpdateMode = "batch" | "price";
export const catalogueUpdateHeaders = {
  batch: ["barcode", "baseUnit", "batchNumber", "expiry", "mrp"],
  price: ["barcode", "baseUnit", "sellingPrice"],
} as const;

type Product = {
  id: string; locationId: string; name: string; updatedAt: string; barcodes: string[]; price: number;
  unitDefinition?: { baseUnit: string }; retailNonLot?: boolean; saleControl?: { blocked: boolean };
  billingSupply?: SupplyPayload;
};
type SupplyPayload = Extract<BillingSupplyUpdateResult, { ok: true }>["payload"]["billingSupply"];
type Update = { locationId: string; expectedCatalogueUpdatedAt: string; price?: number; billingSupply?: SupplyPayload };
export type CatalogueUpdateRow = {
  line: number; barcode: string; product?: string; medicineId?: string;
  status: "matched" | "unmatched" | "review" | "unchanged"; message: string; payload?: Update;
};

const barcodePattern = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,63}$/;

export async function previewCatalogueUpdates(text: string, mode: CatalogueUpdateMode, locationId: string, signal: AbortSignal): Promise<CatalogueUpdateRow[]> {
  const columns = catalogueUpdateHeaders[mode];
  const [headers, ...rows] = readDeliveryRows(text, columns.length, 200);
  if (!headers || headers.length !== columns.length || columns.some(key => !headers.includes(key)) || !rows.length) {
    throw Error(`Use the ${mode === "price" ? "price" : "billing batch"} template with its headers and at least one product.`);
  }
  const source = rows.map((row, index) => {
    const fields = Object.fromEntries(headers.map((header, column) => [header, row[column]?.trim() || ""]));
    return { line: index + 2, barcode: fields.barcode, baseUnit: fields.baseUnit, sellingPrice: fields.sellingPrice,
      batchNumber: fields.batchNumber, expiry: fields.expiry, mrp: fields.mrp };
  });
  const barcodes = [...new Set(source.map(row => row.barcode).filter(code => barcodePattern.test(code)))];
  const matches = new Map<string, Product[]>();
  // Keep requests and result pages bounded even for long barcode aliases.
  for (let index = 0; index < barcodes.length; index += 40) {
    const codes = barcodes.slice(index, index + 40);
    const query = new URLSearchParams({ locationId, limit: "100" });
    for (const code of codes) query.append("barcodes", code);
    const response = await api.get(`/medicines?${query}`, { signal });
    const products: Product[] = response.data?.data;
    const total = Number(response.headers?.["x-total-count"] ?? products?.length);
    if (!Array.isArray(products) || products.length > 100 || total !== products.length ||
        products.some(product => product.locationId !== locationId || !Array.isArray(product.barcodes))) {
      throw Error("Branch barcode matches were incomplete. Retry the preview.");
    }
    for (const product of products) {
      for (const code of codes) {
        if (product.barcodes.includes(code)) matches.set(code, [...(matches.get(code) ?? []), product]);
      }
    }
  }
  const claims = new Map<string, number>();
  for (const row of source) {
    const candidates = matches.get(row.barcode);
    if (candidates?.length === 1) {
      const id = candidates[0].id;
      claims.set(id, (claims.get(id) ?? 0) + 1);
    }
  }
  return source.map(row => {
    const { line, barcode } = row;
    const candidates = matches.get(barcode) ?? [];
    const product = candidates.length === 1 ? candidates[0] : undefined;
    const review = (message: string): CatalogueUpdateRow => ({ line, barcode, product: product?.name, status: "review", message });
    if (!barcodePattern.test(barcode)) return review("Enter an exact barcode.");
    if (!candidates.length) return { line, barcode, status: "unmatched", message: "Check the barcode or add the new product separately." };
    if (!product || claims.get(product.id) !== 1) return review("Several rows or products match. Resolve the duplicate before updating.");
    if (!product.unitDefinition || row.baseUnit !== product.unitDefinition.baseUnit) return review("Base unit differs from the catalogue. Review the pack and per-unit amounts.");
    if (!Number.isFinite(Date.parse(product.updatedAt))) return review("Product revision unavailable. Reload the catalogue before updating.");
    if (product.saleControl?.blocked) return review("Product is on a sale hold.");
    const unchanged = (): CatalogueUpdateRow => ({ line, barcode, product: product.name, status: "unchanged", message: "Already up to date" });
    const payload: Update = { locationId, expectedCatalogueUpdatedAt: product.updatedAt };
    if (mode === "price") {
      const proposed = parseReceiptPaise(row.sellingPrice);
      if (proposed === null) return review("Enter the selling price per base unit.");
      if (product.billingSupply && proposed > product.billingSupply.mrpPaise) return review("Selling price exceeds the current printed MRP.");
      if (proposed === Math.round(product.price * 100)) return unchanged();
      payload.price = proposed / 100;
      return { line, barcode, product: product.name, medicineId: product.id, status: "matched", payload, message: `₹${product.price} → ₹${payload.price} per ${row.baseUnit}` };
    }
    if (product.retailNonLot) return review("This merchandise is billed without batch details.");
    const proposed = buildBillingSupplyUpdate({
      locationId, batchNumber: row.batchNumber, expiry: row.expiry,
      precision: row.expiry.length === 10 ? "day" : "month", price: String(product.price), mrp: row.mrp,
    });
    if (!proposed.ok) return review(proposed.error);
    payload.billingSupply = proposed.payload.billingSupply;
    if (product.billingSupply?.batchNumber === payload.billingSupply.batchNumber &&
        product.billingSupply.expiry.precision === payload.billingSupply.expiry.precision &&
        product.billingSupply.expiry.value === payload.billingSupply.expiry.value &&
        product.billingSupply.mrpPaise === payload.billingSupply.mrpPaise) return unchanged();
    return { line, barcode, product: product.name, medicineId: product.id, status: "matched", payload,
      message: `${payload.billingSupply.batchNumber} · ${payload.billingSupply.expiry.value} · MRP ₹${payload.billingSupply.mrpPaise / 100} per ${row.baseUnit}` };
  });
}
