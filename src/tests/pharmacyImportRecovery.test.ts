import { afterEach, beforeEach, expect, it, vi } from "vitest";
import api from "@/lib/api";
import { postImportChunk, type ImportView } from "@/lib/pharmacyImports";

vi.mock("@/lib/api", () => ({ default: { get: vi.fn(), post: vi.fn() } }));
const response = (data: unknown) => ({ data: { data } });
const timeout = () => Object.assign(new Error("Request timed out"), { code: "ECONNABORTED" });
function view(posted = 0): ImportView {
  const rows = Array.from({ length: 20 }, (_, index) => ({ sourceLine: index + 2, sourceId: `row-${index}`, sourceKey: (index + 1).toString(16).padStart(64, "0"), fields: { name: `Product ${index}` }, error: null }));
  return { id: "a".repeat(24), locationId: "b".repeat(24), kind: "catalogue", enableForBilling: true,
    digest: "c".repeat(64), fileHash: "d".repeat(64), sourceReference: "products.xlsx", reviewReference: "Catalogue import: products.xlsx",
    rows, units: rows.map((row, index) => ({ sourceKey: row.sourceKey, sourceLines: [row.sourceLine], status: index < posted ? "posted" : "unprocessed", error: null, result: null })),
    counts: { posted, invalid: 0, failed: 0, unprocessed: 20 - posted },
    totals: { basis: "valid_preview_rows", validRows: 20, invalidRows: 0, acquisitionPaise: 0, duesPaise: 0, baseQuantities: [] } };
}
const keys = view().units.slice(0, 10).map(unit => unit.sourceKey);
beforeEach(() => { vi.resetAllMocks(); vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

it("allows a commit response slower than the global ten-second timeout", async () => {
  vi.mocked(api.post).mockImplementation(async () => new Promise(resolve => setTimeout(() => resolve(response(view(10))), 16_000)));
  const pending = postImportChunk(view(), keys);
  await vi.advanceTimersByTimeAsync(16_000);
  expect((await pending).counts.posted).toBe(10);
  expect(api.post).toHaveBeenCalledWith(expect.stringContaining("/commit"), expect.anything(), expect.objectContaining({ timeout: 60_000 }));
});

it("waits for every submitted source after timeout without resending a partly completed chunk", async () => {
  vi.mocked(api.post).mockRejectedValue(timeout());
  vi.mocked(api.get).mockResolvedValueOnce(response(view(3))).mockResolvedValueOnce(response(view(7))).mockResolvedValueOnce(response(view(10)));
  const pending = postImportChunk(view(), keys);
  await vi.advanceTimersByTimeAsync(5000);
  expect((await pending).counts).toEqual({ posted: 10, unprocessed: 10, invalid: 0, failed: 0 });
  expect(api.post).toHaveBeenCalledTimes(1);
  expect(api.get).toHaveBeenCalledTimes(3);
});

it("does not treat a pending source receipt as a completed chunk", async () => {
  const processing = view(9);
  processing.units[9].status = "unknown";
  processing.counts = { posted: 9, unprocessed: 10, failed: 1, invalid: 0 };
  vi.mocked(api.post).mockRejectedValue(timeout());
  vi.mocked(api.get).mockResolvedValueOnce(response(processing)).mockResolvedValueOnce(response(view(10)));
  const pending = postImportChunk(view(), keys);
  await vi.advanceTimersByTimeAsync(2000);
  expect((await pending).counts.posted).toBe(10);
  expect(api.post).toHaveBeenCalledTimes(1);
});

it("cancels receipt polling when the operator leaves the import", async () => {
  vi.mocked(api.post).mockRejectedValue(timeout()); vi.mocked(api.get).mockResolvedValue(response(view(3)));
  const controller = new AbortController();
  const pending = postImportChunk(view(), keys, controller.signal);
  const outcome = expect(pending).rejects.toMatchObject({ name: "AbortError" });
  await vi.advanceTimersByTimeAsync(0);
  controller.abort(); await outcome;
  await vi.advanceTimersByTimeAsync(10_000);
  expect(api.get).toHaveBeenCalledTimes(1); expect(api.post).toHaveBeenCalledTimes(1);
});

it("stops bounded reconciliation with saved progress when the server never settles", async () => {
  vi.mocked(api.post).mockRejectedValue(timeout()); vi.mocked(api.get).mockResolvedValue(response(view(3)));
  const outcome = expect(postImportChunk(view(), keys)).rejects.toThrow("server is still processing");
  await vi.advanceTimersByTimeAsync(130_000); await outcome;
  expect(api.post).toHaveBeenCalledTimes(1);
});

it("does not retry a denied import and rejects a changed manifest during recovery", async () => {
  const denied = { response: { status: 403 } };
  vi.mocked(api.post).mockRejectedValueOnce(denied);
  await expect(postImportChunk(view(), keys)).rejects.toBe(denied);
  expect(api.get).not.toHaveBeenCalled();
  vi.mocked(api.post).mockRejectedValueOnce(timeout());
  vi.mocked(api.get).mockResolvedValue(response({ ...view(10), digest: "e".repeat(64) }));
  await expect(postImportChunk(view(), keys)).rejects.toThrow("identity changed");
});
