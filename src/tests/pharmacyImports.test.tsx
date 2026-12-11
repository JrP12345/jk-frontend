import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import api from "@/lib/api";
import { PharmacyImports } from "@/components/pharmacy/PharmacyImports";
import { parseImportView, type ImportView } from "@/lib/pharmacyImports";
import { readPharmacyImportFile, splitCatalogueFile } from "@/lib/pharmacyImportFile";
import { useAuthStore } from "@/store/authStore";
import { strToU8, zipSync } from "fflate";
import { webcrypto } from "node:crypto";

vi.mock("@/lib/api", () => ({ default: { get: vi.fn(), post: vi.fn() } }));
const locationId = "a".repeat(24), importId = "b".repeat(24);
const fields = ["sourceId", "name", "genericName", "category", "scheduleType", "baseUnit", "packUnit", "unitsPerPack", "sellingPrice"];
const response = (data: unknown) => ({ data: { data } });
function fixture(count = 1, posted = 0): ImportView {
  const rows = Array.from({ length: count }, (_, index) => ({ sourceLine: index + 2, sourceId: `source-${index}`, sourceKey: (index + 1).toString(16).padStart(64, "0"), fields: { sourceId: `source-${index}`, name: "Reviewed product" }, error: null }));
  return { id: importId, locationId, kind: "catalogue", digest: "d".repeat(64), fileHash: "e".repeat(64), sourceReference: "Actual source file", reviewReference: "Reviewed source count",
    rows, units: rows.map((row, index) => ({ sourceKey: row.sourceKey, sourceLines: [row.sourceLine], status: index < posted ? "posted" : "unprocessed", error: null, result: index < posted ? { medicineId: "f".repeat(24), stockQuantity: 0 } : null })),
    counts: { posted, invalid: 0, failed: 0, unprocessed: count - posted }, totals: { basis: "valid_preview_rows", validRows: count, invalidRows: 0, acquisitionPaise: 0, duesPaise: 0, baseQuantities: [] } };
}
function sourceFile(bytes?: Uint8Array) {
  const text = fields.join(",") + "\n001,Product,Formulation,tablet,general,tablet,strip,10,0.29";
  const file = new File(["source"], "actual-source.csv", { type: "text/csv" });
  Object.defineProperty(file, "arrayBuffer", { value: async () => (bytes || new TextEncoder().encode(text)).buffer });
  return file;
}
beforeEach(() => {
  vi.clearAllMocks(); sessionStorage.clear(); Element.prototype.scrollIntoView = vi.fn();
  useAuthStore.setState({ user: { id: "owner", name: "Owner", email: "owner@example.test", role: "admin", organization_id: "org", permissions: ["MANAGE_ORGANIZATION"] } });
  vi.mocked(api.get).mockResolvedValue(response({ items: [], nextCursor: null }));
  vi.mocked(api.post).mockImplementation(async url => response(String(url).endsWith("/inspect") ? { headers: fields, fields, optionalFields: [], rowCount: 1 } : fixture()));
});

it("reuses the file mapping and resumes an interrupted multi-batch import from its saved review", async () => {
  const originalDigest = Object.getOwnPropertyDescriptor(crypto, "subtle");
  Object.defineProperty(crypto, "subtle", { configurable: true, value: webcrypto.subtle });
  try {
    const csv = [fields.map(field => field === "name" ? "shopName" : field).join(","),
      ...Array.from({ length: 201 }, (_, index) => `item-${index},Product ${index},Formulation,tablet,general,tablet,strip,10,1`)].join("\n");
    const firstSaved = fixture(200, 200);
    const second = { ...fixture(), id: "c".repeat(24), digest: "a".repeat(64) };
    vi.mocked(api.get).mockImplementation(async url => response(String(url).includes(`/imports/${importId}`) ? firstSaved : { items: [], nextCursor: null }));
    vi.mocked(api.post).mockImplementation(async (url, body) => {
      if (String(url).endsWith("/inspect")) return response({ headers: fields.map(field => field === "name" ? "shopName" : field), fields, optionalFields: [], rowCount: 200 });
      const { csv: batchCsv } = body as { csv: string };
      return response(batchCsv.includes("item-200,") ? second : firstSaved);
    });

    const initial = renderImport();
    fireEvent.change(screen.getByLabelText("Source CSV or values-only Excel"), { target: { files: [sourceFile(new TextEncoder().encode(csv))] } });
    await screen.findByText(/201 source rows/);
    fireEvent.click(screen.getByRole("combobox", { name: "Product name *" }));
    fireEvent.click(await screen.findByRole("option", { name: "shopName" }));
    fireEvent.change(screen.getByLabelText("Catalogue file reference *"), { target: { value: "Actual source file" } });
    fireEvent.change(screen.getByLabelText("Note (optional)"), { target: { value: "Reviewed source count" } });
    fireEvent.click(screen.getByRole("button", { name: "Preview source import" }));
    await screen.findByText(/200 of 201 products posted/);
    initial.unmount();

    renderImport();
    await screen.findByText(/Choose the original file to resume/);
    fireEvent.change(screen.getByLabelText("Source CSV or values-only Excel"), { target: { files: [sourceFile(new TextEncoder().encode(csv))] } });
    fireEvent.click(await screen.findByRole("button", { name: "Review next batch" }));
    await waitFor(() => expect(screen.getByText(/Batch 2 of 2/)).toBeVisible());
    expect(api.post).toHaveBeenLastCalledWith("/pharmacy/imports/preview", expect.objectContaining({
      csv: expect.stringContaining("item-200,"),
      mapping: expect.objectContaining({ name: "shopName" }),
      sourceReference: "Actual source file",
    }), expect.anything());
    expect(screen.getByRole("button", { name: "Add reviewed products" })).toBeDisabled();
  } finally {
    if (originalDigest) Object.defineProperty(crypto, "subtle", originalDigest);
    else Reflect.deleteProperty(crypto, "subtle");
  }
});
async function reviewed() {
  fireEvent.change(screen.getByLabelText("Source CSV or values-only Excel"), { target: { files: [sourceFile()] } });
  await screen.findByText("actual-source.csv: 1 source rows.");
  fireEvent.change(screen.getByLabelText("Catalogue file reference *"), { target: { value: "Actual source file" } });
  fireEvent.change(screen.getByLabelText("Note (optional)"), { target: { value: "Reviewed source count" } });
  fireEvent.click(screen.getByRole("button", { name: "Preview source import" }));
  await screen.findByRole("button", { name: /Add reviewed products/ });
}
const renderImport = () => render(<PharmacyImports locationId={locationId} allowedKinds={["catalogue"]} onCommitted={vi.fn()} />);
it.each(["none", "first", "last"])("imports and enables all 500 products with one confirmation (lost response: %s)", async lostResponse => {
  const originalDigest = Object.getOwnPropertyDescriptor(crypto, "subtle");
  Object.defineProperty(crypto, "subtle", { configurable: true, value: webcrypto.subtle });
  const counts = new Map<string, number>();
  const secondId = "c".repeat(24);
  const thirdId = "d".repeat(24);
  const enabledView = (id: string, count: number) => ({ ...fixture(count, counts.get(id) || 0), id, enableForBilling: true,
    sourceReference: "products.xlsx", reviewReference: "Catalogue import: products.xlsx" });
  vi.mocked(api.get).mockImplementation(async url => response(String(url).includes(`/imports/${thirdId}`) ? enabledView(thirdId, 100) : String(url).includes(`/imports/${secondId}`) ? enabledView(secondId, 200) : String(url).includes(`/imports/${importId}`) ? enabledView(importId, 200) : { items: [], nextCursor: null }));
  vi.mocked(api.post).mockImplementation(async (url, body) => {
    const input = body as { csv?: string; sourceKeys?: string[]; enableForBilling?: boolean };
    if (String(url).endsWith("/inspect")) return response({ headers: fields, fields, optionalFields: [], rowCount: 200 });
    if (String(url).endsWith("/preview")) {
      expect(input.enableForBilling).toBe(true);
      return response(input.csv?.includes("item-400") ? enabledView(thirdId, 100) : input.csv?.includes("item-200") ? enabledView(secondId, 200) : enabledView(importId, 200));
    }
    const id = String(url).includes(thirdId) ? thirdId : String(url).includes(secondId) ? secondId : importId;
    counts.set(id, (counts.get(id) || 0) + (input.sourceKeys?.length || 0));
    if (lostResponse === "first" && id === importId && counts.get(id) === 10 || lostResponse === "last" && id === thirdId && counts.get(id) === 100) throw Object.assign(new Error("Response lost after commit"), { code: "ECONNABORTED" });
    return response(enabledView(id, id === thirdId ? 100 : 200));
  });
  try {
    render(<PharmacyImports locationId={locationId} allowedKinds={["catalogue"]} onCommitted={vi.fn()} billingOnly simpleBilling canReviewProducts />);
    const rows = Array.from({ length: 500 }, (_, index) => [`item-${index}`, `Product ${index}`, "Formulation", "other", "general", "piece", "piece", "1", "12.50"]);
    fireEvent.change(screen.getByLabelText("Source CSV or values-only Excel"), { target: { files: [excelFile([fields, ...rows])] } });
    await screen.findByText(/500 source rows/);
    fireEvent.click(screen.getByRole("button", { name: "Preview source import" }));
    const post = await screen.findByRole("button", { name: "Import & enable for billing" });
    expect(post).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: /I confirm the product identities, selling units, prices and HSN\/GST/ }));
    fireEvent.click(post);
    await screen.findByText("Imported products enabled for billing");
    expect(screen.getByText(/500 of 500 products posted/)).toBeVisible();
    expect(counts.get(importId)).toBe(200); expect(counts.get(secondId)).toBe(200); expect(counts.get(thirdId)).toBe(100);
    expect(api.post.mock.calls.filter(([url]) => String(url).endsWith("/commit"))).toHaveLength(50);
    expect(screen.queryByText("Next, check counter readiness")).not.toBeInTheDocument();
  } finally {
    if (originalDigest) Object.defineProperty(crypto, "subtle", originalDigest);
    else Reflect.deleteProperty(crypto, "subtle");
  }
});
it("uses the catalogue filename and allows preview without a typed review note", async () => {
  vi.mocked(api.post).mockImplementation(async url => response(String(url).endsWith("/inspect") ? { headers: fields, fields, optionalFields: [], rowCount: 1 } : { ...fixture(), sourceReference: "actual-source.csv", reviewReference: "Catalogue import: actual-source.csv" }));
  renderImport();
  fireEvent.change(screen.getByLabelText("Source CSV or values-only Excel"), { target: { files: [sourceFile()] } });
  await screen.findByText("actual-source.csv: 1 source rows.");
  expect(screen.getByLabelText("Catalogue file reference *")).toHaveValue("actual-source.csv");
  expect(screen.getByLabelText("Note (optional)")).not.toBeRequired();
  fireEvent.click(screen.getByRole("button", { name: "Preview source import" }));
  await screen.findByRole("button", { name: /Add reviewed products/ });
  expect(api.post).toHaveBeenLastCalledWith("/pharmacy/imports/preview", expect.objectContaining({ sourceReference: "actual-source.csv", reviewReference: "Catalogue import: actual-source.csv" }), expect.anything());
});

it("offers a blank own-product template without fetching or creating medicine records", () => {
  renderImport();
  const template = screen.getByRole("link", { name: "Download blank product CSV template" });
  expect(template).toHaveAttribute("href", "/templates/pharmacy-products.csv");
  expect(template).toHaveAttribute("download");
  expect(screen.getByRole("link", { name: "Download Excel template" })).toHaveAttribute("href", "/templates/pharmacy-products.xlsx");
  expect(screen.getByText(/No external catalogue subscription is needed/)).toBeInTheDocument();
  expect(api.post).not.toHaveBeenCalled();
});

it("asks for product confirmation rather than physical stock for catalogue imports", async () => {
  renderImport(); await reviewed();
  expect(screen.getByRole("checkbox", { name: /product identities, pack conversions, selling prices/ })).not.toBeChecked();
  expect(screen.queryByRole("checkbox", { name: /physical stock/ })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Add reviewed products" })).toBeDisabled();
});

function excelFile(rows: string[][]) {
  const sheet = rows.map((cells, index) => `<row r="${index + 1}">${cells.map((value, column) => `<c r="${String.fromCharCode(65 + column)}${index + 1}" t="inlineStr"><is><t>${value}</t></is></c>`).join("")}</row>`).join("");
  const bytes = zipSync({ "xl/workbook.xml": strToU8('<workbook xmlns:r="rel"><sheets><sheet name="Products" r:id="rId1"/></sheets></workbook>'),
    "xl/_rels/workbook.xml.rels": strToU8('<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>'),
    "xl/worksheets/sheet1.xml": strToU8(`<worksheet><sheetData>${sheet}</sheetData></worksheet>`) });
  const file = new File([bytes], "products.xlsx"); Object.defineProperty(file, "arrayBuffer", { value: async () => bytes.buffer });
  return file;
}

it("converts a values-only Excel list into the same server-reviewed catalogue import without posting products", async () => {
  renderImport();
  const file = excelFile([fields, ["0001", "Synthetic product", "Synthetic salt", "tablet", "general", "tablet", "strip", "10", "0.29"]]);
  fireEvent.change(screen.getByLabelText("Source CSV or values-only Excel"), { target: { files: [file] } });
  await screen.findByText("products.xlsx: 1 source rows.");
  expect(api.post).toHaveBeenCalledTimes(1); expect(api.post).toHaveBeenCalledWith("/pharmacy/imports/inspect", expect.objectContaining({ kind: "catalogue", csv: expect.stringContaining('"0001","Synthetic product"') }), expect.anything());
  expect(screen.queryByRole("button", { name: /Add reviewed products/ })).not.toBeInTheDocument();
});

it("splits a 500-product Excel upload into three review batches without losing source IDs", async () => {
  const rows = Array.from({ length: 500 }, (_, index) => {
    const id = String(index + 1).padStart(5, "0");
    return [id, `Product ${id}`, "Formulation", "other", "general", "piece", "piece", "1", "12.50"];
  });
  const csv = await readPharmacyImportFile(excelFile([fields, ...rows]), true);
  const { rowCount, batches } = splitCatalogueFile(csv);
  expect(rowCount).toBe(500);
  expect(batches.map(batch => batch.split("\r\n").length - 1)).toEqual([200, 200, 100]);
  expect(batches.flatMap(batch => batch.split("\r\n").slice(1).map(line => line.split(",")[0]))).toEqual(rows.map(([id]) => `"${id}"`));
});

it("requires review and explicit confirmation before posting only the server-selected source keys", async () => {
  const openCatalogue = vi.fn();
  render(<PharmacyImports locationId={locationId} allowedKinds={["catalogue"]} onCommitted={vi.fn()} onOpenCatalogue={openCatalogue} billingOnly />);
  await reviewed();
  expect(api.post).toHaveBeenCalledTimes(2);
  const post = screen.getByRole("button", { name: "Add reviewed products" }); expect(post).toBeDisabled();
  fireEvent.click(screen.getByRole("checkbox"));
  vi.mocked(api.post).mockResolvedValueOnce(response(fixture(1, 1))); fireEvent.click(post);
  await screen.findByText(/1 posted, 0 invalid/);
  expect(api.post).toHaveBeenLastCalledWith(`/pharmacy/imports/${importId}/commit`, { locationId, expectedDigest: "d".repeat(64), sourceKeys: [fixture().units[0].sourceKey], confirmedSource: true }, expect.anything());
  expect(screen.getByText("Import complete. All rows have been posted.")).toBeVisible();
  expect(screen.getByText("Next, check counter readiness")).toBeVisible();
  vi.mocked(api.get).mockResolvedValueOnce(response([{ id: "f".repeat(24), locationId, stockQuantity: 0, counterSetupBlockers: ["tax_review"] }]));
  fireEvent.click(screen.getByRole("button", { name: "Check batch readiness" }));
  expect(await screen.findByText(/0 product checks clear · 1 need setup or review/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Open catalogue" }));
  expect(openCatalogue).toHaveBeenCalledOnce();
  expect(screen.queryByRole("button", { name: /Add reviewed products/ })).not.toBeInTheDocument();
});
it("keeps the reviewed source after an uncertain post and retries identical source identities", async () => {
  renderImport(); await reviewed(); fireEvent.click(screen.getByRole("checkbox"));
  vi.mocked(api.get).mockResolvedValueOnce(response(fixture()));
  vi.mocked(api.post).mockRejectedValueOnce({ response: { data: { message: "Source result uncertain; check the saved import" } } });
  fireEvent.click(screen.getByRole("button", { name: "Add reviewed products" })); await screen.findByText("Source result uncertain; check the saved import");
  const original = vi.mocked(api.post).mock.calls[2][1];
  vi.mocked(api.post).mockResolvedValueOnce(response(fixture(1, 1))); fireEvent.click(screen.getByRole("button", { name: "Add reviewed products" }));
  await screen.findByText(/1 posted, 0 invalid/); expect(vi.mocked(api.post).mock.calls[3][1]).toEqual(original);
});
it("recovers committed products when the posting response is lost", async () => {
  renderImport(); await reviewed();
  vi.mocked(api.post).mockRejectedValueOnce(new Error("Connection lost"));
  vi.mocked(api.get).mockResolvedValueOnce(response(fixture(1, 1)));
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: "Add reviewed products" }));
  expect(await screen.findByText("Import complete. All rows have been posted.")).toBeVisible();
  expect(api.post).toHaveBeenCalledTimes(3);
});
it("posts the reviewed batch in bounded chunks from one confirmation", async () => {
  vi.mocked(api.post).mockImplementation(async url => response(String(url).endsWith("/inspect") ? { headers: fields, fields, optionalFields: [], rowCount: 1 } : fixture(11)));
  renderImport(); await reviewed(); fireEvent.click(screen.getByRole("checkbox"));
  vi.mocked(api.post).mockResolvedValueOnce(response(fixture(11, 10))).mockResolvedValueOnce(response(fixture(11, 11)));
  fireEvent.click(screen.getByRole("button", { name: "Add reviewed products" }));
  await screen.findByText(/11 posted/);
  expect((vi.mocked(api.post).mock.calls[2][1] as { sourceKeys: string[] }).sourceKeys).toHaveLength(10);
  expect((vi.mocked(api.post).mock.calls[3][1] as { sourceKeys: string[] }).sourceKeys).toEqual([fixture(11).units[10].sourceKey]);
});
it("recovers an existing actor-bound manifest after reload through saved history", async () => {
  vi.mocked(api.get).mockImplementation(async url => response(String(url).includes(`/imports/${importId}`) ? fixture(1, 1) : { items: [{ id: importId, kind: "catalogue", createdAt: "2026-10-21T12:00:00Z" }], nextCursor: null }));
  renderImport();
  fireEvent.click(await screen.findByRole("button", { name: /Catalogue products/ }));
  await screen.findByText(/1 posted, 0 invalid/); expect(api.post).not.toHaveBeenCalled();
  expect(api.get).toHaveBeenCalledWith(`/pharmacy/imports/${importId}?locationId=${locationId}`, expect.anything());
});
it("discards a late private preview on branch changes", async () => {
  let finish!: (value: ReturnType<typeof response>) => void;
  vi.mocked(api.post).mockImplementation(async url => String(url).endsWith("/inspect") ? response({ headers: fields, fields, optionalFields: [], rowCount: 1 }) : new Promise(resolve => { finish = resolve; }));
  const view = renderImport();
  fireEvent.change(screen.getByLabelText("Source CSV or values-only Excel"), { target: { files: [sourceFile()] } }); await screen.findByText("actual-source.csv: 1 source rows.");
  fireEvent.change(screen.getByLabelText("Catalogue file reference *"), { target: { value: "Actual source file" } }); fireEvent.change(screen.getByLabelText("Note (optional)"), { target: { value: "Reviewed source count" } });
  fireEvent.click(screen.getByRole("button", { name: "Preview source import" })); await waitFor(() => expect(api.post).toHaveBeenCalledTimes(2));
  view.rerender(<PharmacyImports locationId={"c".repeat(24)} allowedKinds={["catalogue"]} onCommitted={vi.fn()} />);
  await act(async () => finish(response(fixture())));
  expect(screen.queryByRole("button", { name: /Add reviewed products/ })).not.toBeInTheDocument(); expect(screen.getByLabelText("Catalogue file reference *")).toHaveValue("");
});
it("clears the previous valid file before rejecting invalid UTF-8 or an oversized replacement", async () => {
  renderImport(); fireEvent.change(screen.getByLabelText("Source CSV or values-only Excel"), { target: { files: [sourceFile()] } }); await screen.findByText("actual-source.csv: 1 source rows.");
  fireEvent.change(screen.getByLabelText("Source CSV or values-only Excel"), { target: { files: [sourceFile(new Uint8Array([0xff, 0xff]))] } });
  await screen.findByText("Save the source as UTF-8 CSV before importing."); expect(screen.queryByText("actual-source.csv: 1 source rows.")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Preview source import" })).toBeDisabled();
});
it("shows export failure without losing source review or starting another posting", async () => {
  renderImport(); await reviewed(); vi.mocked(api.get).mockRejectedValueOnce({ response: { data: { message: "Import export permission changed" } } });
  fireEvent.click(screen.getByRole("button", { name: "Download reconciliation CSV" }));
  await screen.findByText("Import export permission changed"); expect(screen.getByText("Actual source file")).toBeInTheDocument(); expect(api.post).toHaveBeenCalledTimes(2);
});
it("rejects branch mismatches, missing units and inconsistent reconciliation counts", () => {
  expect(() => parseImportView({ ...fixture(), locationId: "c".repeat(24) }, locationId)).toThrow();
  expect(() => parseImportView({ ...fixture(), units: [] }, locationId)).toThrow();
  expect(() => parseImportView({ ...fixture(), counts: { posted: 1, invalid: 0, failed: 0, unprocessed: 1 } }, locationId)).toThrow();
});

it("includes optional batch, expiry and MRP headers in the product template and accepts them in Excel catalogue import", async () => {
  const { readFileSync } = await import("node:fs");
  const { resolve } = await import("node:path");
  const header = readFileSync(resolve(process.cwd(), "public/templates/pharmacy-products.csv"), "utf8").trim();
  const cols = header.split(",");
  for (const col of ["batchNumber", "expiryPrecision", "expiry", "mrp"]) expect(cols).toContain(col);

  const importFields = [...fields, "batchNumber", "expiryPrecision", "expiry", "mrp"];
  vi.mocked(api.post).mockImplementation(async url => response(String(url).endsWith("/inspect")
    ? { headers: importFields, fields: importFields, optionalFields: ["batchNumber", "expiryPrecision", "expiry", "mrp"], rowCount: 1 }
    : fixture()));
  renderImport();
  const excelCell = (idx: number) => idx < 26 ? String.fromCharCode(65 + idx) : `A${String.fromCharCode(65 + idx - 26)}`;
  const rows = [
    importFields,
    ["0001", "Dolo 650", "Paracetamol", "tablet", "otc", "tablet", "strip", "15", "2.20", "BATCH-XLS", "month", "2099-12", "12.50"],
  ];
  const sheet = rows.map((cells, r) => `<row r="${r + 1}">${cells.map((v, c) => `<c r="${excelCell(c)}${r + 1}" t="inlineStr"><is><t>${v}</t></is></c>`).join("")}</row>`).join("");
  const bytes = zipSync({
    "xl/workbook.xml": strToU8('<workbook xmlns:r="rel"><sheets><sheet name="Products" r:id="rId1"/></sheets></workbook>'),
    "xl/_rels/workbook.xml.rels": strToU8('<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>'),
    "xl/worksheets/sheet1.xml": strToU8(`<worksheet><sheetData>${sheet}</sheetData></worksheet>`),
  });
  const file = new File([bytes], "products-with-batch.xlsx");
  Object.defineProperty(file, "arrayBuffer", { value: async () => bytes.buffer });
  fireEvent.change(screen.getByLabelText("Source CSV or values-only Excel"), { target: { files: [file] } });
  await screen.findByText("products-with-batch.xlsx: 1 source rows.");
  fireEvent.change(screen.getByLabelText("Catalogue file reference *"), { target: { value: "Actual source file" } });
  fireEvent.change(screen.getByLabelText("Note (optional)"), { target: { value: "Reviewed source count" } });
  fireEvent.click(screen.getByRole("button", { name: "Preview source import" }));
  await screen.findByRole("button", { name: /Add reviewed products/ });
  expect(api.post).toHaveBeenLastCalledWith("/pharmacy/imports/preview", expect.objectContaining({
    csv: expect.stringContaining('"BATCH-XLS","month","2099-12","12.50"'),
    mapping: expect.objectContaining({ batchNumber: "batchNumber", expiryPrecision: "expiryPrecision", expiry: "expiry", mrp: "mrp" }),
  }), expect.anything());
});
