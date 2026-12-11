import { beforeEach, expect, it, vi } from "vitest";
import api from "@/lib/api";
import { previewCatalogueUpdates } from "@/lib/pharmacyCatalogueUpdates";

vi.mock("@/lib/api", () => ({ default: { get: vi.fn() } }));

const locationId = "branch";
const updatedAt = "2026-12-10T10:00:00.000Z";
const product = { id: "item", locationId, updatedAt, barcodes: ["0001", "ALT1"], name: "Existing product", price: 10,
  unitDefinition: { baseUnit: "tablet" }, billingSupply: { batchNumber: "ORIGINAL", expiry: { precision: "month", value: "2099-12" }, mrpPaise: 1200 } };
const signal = new AbortController().signal;
beforeEach(() => vi.resetAllMocks());

it("matches exact branch barcodes and changes only the billing supply", async () => {
  vi.mocked(api.get).mockResolvedValue({ data: { data: [product] } });
  const rows = await previewCatalogueUpdates("barcode,baseUnit,batchNumber,expiry,mrp\n0001,tablet,LOT-9,2099-12,12\n0002,piece,LOT-1,2099-12,50", "batch", locationId, signal);
  expect(api.get).toHaveBeenCalledWith("/medicines?locationId=branch&limit=100&barcodes=0001&barcodes=0002", { signal });
  expect(rows.map(row => row.status)).toEqual(["matched", "unmatched"]);
  expect(rows[0].payload).toEqual({ locationId, expectedCatalogueUpdatedAt: updatedAt, billingSupply: {
    batchNumber: "LOT-9", expiry: { precision: "month", value: "2099-12" }, mrpPaise: 1200,
  } });
  expect(rows[1].payload).toBeUndefined();
});

it("excludes repeat aliases and different selling units, and keeps a price update separate", async () => {
  vi.mocked(api.get).mockResolvedValue({ data: { data: [product] } });
  const preview = (rows: string) => previewCatalogueUpdates("barcode,baseUnit,sellingPrice\n" + rows, "price", locationId, signal);
  const duplicates = await preview("0001,tablet,11\nALT1,tablet,12");
  expect(duplicates.map(row => row.status)).toEqual(["review", "review"]);
  expect((await preview("0001,strip,11"))[0].status).toBe("review");
  expect((await preview("0001,tablet,13"))[0].message).toMatch(/exceeds the current printed MRP/);
  expect((await preview("0001,tablet,10"))[0].status).toBe("unchanged");
  expect((await preview("0001,tablet,11"))[0].payload).toEqual({ locationId, expectedCatalogueUpdatedAt: updatedAt, price: 11 });
});

it("refuses cross-branch responses and skips batch changes for general merchandise", async () => {
  const batchFile = "barcode,baseUnit,batchNumber,expiry,mrp\n0001,tablet,LOT-9,2099-12,12";
  vi.mocked(api.get).mockResolvedValueOnce({ data: { data: [{ ...product, locationId: "other" }] } });
  await expect(previewCatalogueUpdates(batchFile, "batch", locationId, signal)).rejects.toThrow(/Branch barcode matches/);
  vi.mocked(api.get).mockResolvedValueOnce({ data: { data: [{ ...product, retailNonLot: true }] } });
  expect((await previewCatalogueUpdates(batchFile, "batch", locationId, signal))[0].status).toBe("review");
});
