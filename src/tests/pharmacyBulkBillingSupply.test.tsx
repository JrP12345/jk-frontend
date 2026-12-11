import { datePickerInput } from "./datePickerTestUtils";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import api from "@/lib/api";
import { PharmacyInventory } from "@/components/pharmacy/PharmacyInventory";
import { PharmacyCatalogueUpdateFile } from "@/components/pharmacy/PharmacyCatalogueUpdateFile";
import { useAuthStore } from "@/store/authStore";
import type { Medicine } from "@/components/pharmacy/pharmacyWorkspace";

vi.mock("@/lib/api", () => ({ default: { put: vi.fn(), get: vi.fn() } }));

const locationId = "a".repeat(24);
const baseMed = (key: string, name: string, extra: Partial<Medicine> = {}): Medicine => ({
  id: key.repeat(24),
  locationId,
  name,
  genericName: name,
  scheduleType: "general",
  price: 10,
  stockQuantity: 0,
  unitDefinition: { version: 1, baseUnit: "tablet", packUnit: "strip", unitsPerPack: 10 },
  ...extra,
});
const onSaved = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  Element.prototype.scrollIntoView = vi.fn();
  useAuthStore.setState({
    user: {
      id: "owner",
      role: "admin",
      name: "Owner",
      email: "owner@example.test",
      organization_id: "org",
      permissions: ["MANAGE_ORGANIZATION", "PHARMACY_MANAGE_CATALOG"],
    },
  });
});
afterEach(cleanup);

it("previews repeat-delivery matches and posts only explicitly confirmed existing products", async () => {
  const product = baseMed("b", "Matched item", { barcodes: ["0001"] });
  const updatedAt = "2026-12-10T10:00:00.000Z";
  vi.mocked(api.get).mockResolvedValue({ data: { data: [{ ...product, updatedAt }] } });
  vi.mocked(api.put).mockResolvedValue({ data: { data: {} } });
  render(<PharmacyCatalogueUpdateFile locationId={locationId} disabled={false} onBusy={vi.fn()} onSaved={onSaved} />);
  const file = new File(["actual source"], "repeat.csv");
  const csv = "barcode,baseUnit,batchNumber,expiry,mrp\n0001,tablet,LOT-9,2099-12,12\n0002,tablet,LOT-8,2099-12,12";
  Object.defineProperty(file, "arrayBuffer", { value: async () => new TextEncoder().encode(csv).buffer });
  fireEvent.change(screen.getByLabelText("Catalogue update Excel or CSV"), { target: { files: [file] } });
  const save = await screen.findByRole("button", { name: "Save 1 matched product" });
  expect(save).toBeDisabled();
  expect(api.put).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("checkbox", { name: /I verified the matched products/ }));
  fireEvent.click(save);
  expect(await screen.findByText(/1 matched for update.*1 unmatched.*1 saved/)).toBeVisible();
  expect(api.put).toHaveBeenCalledOnce();
  expect(api.put).toHaveBeenCalledWith(`/medicines/${product.id}`, {
    locationId, expectedCatalogueUpdatedAt: updatedAt,
    billingSupply: { batchNumber: "LOT-9", expiry: { precision: "month", value: "2099-12" }, mrpPaise: 1200 },
  }, { signal: expect.any(AbortSignal) });
});

it("bulk-fills missing billing-only batch, expiry and MRP, enforces MRP >= price, and saves sequentially via PUT /medicines/:id", async () => {
  const missingOne = baseMed("b", "Calpol 650");
  const missingTwo = baseMed("c", "Crocin Advance", { price: 15 });
  const unitless = baseMed("d", "No units", { unitDefinition: undefined });
  const noop = () => {};

  render(
    <PharmacyInventory
      medicines={[missingOne, missingTwo, unitless]}
      billingOnly
      search=""
      filter="all"
      reading={false}
      loaded
      error={null}
      total={3}
      page={1}
      pages={1}
      busy={false}
      actionable
      onSearch={noop}
      onFilter={noop}
      onPage={noop}
      onRetry={noop}
      actionsFor={() => []}
      importDisabled={false}
      bulkSupply={{ locationId, onSaved }}
    />,
  );

  fireEvent.click(screen.getByRole("button", { name: "Bulk batch & MRP" }));
  const dialog = within(screen.getByRole("dialog", { name: "Bulk batch & MRP" }));

  expect(dialog.getAllByRole("checkbox", { name: "Select No units" })[0]).toBeDisabled();
  fireEvent.click(dialog.getByRole("button", { name: "Select missing" }));
  fireEvent.change(dialog.getByLabelText("Apply batch to selected"), { target: { value: "BATCH-01" } });
  fireEvent.change(datePickerInput(dialog.getByLabelText("Apply expiry to selected")), { target: { value: "2099-12" } });
  fireEvent.click(dialog.getByRole("button", { name: "Apply to selected" }));

  expect(dialog.getAllByLabelText("Batch for Calpol 650")[0]).toHaveValue("BATCH-01");
  expect(dialog.getAllByLabelText("Batch for Crocin Advance")[0]).toHaveValue("BATCH-01");
  expect(dialog.getAllByLabelText("MRP for Calpol 650")[0]).toHaveValue("10");
  expect(dialog.getAllByLabelText("MRP for Crocin Advance")[0]).toHaveValue("15");

  fireEvent.click(dialog.getByRole("checkbox", { name: /I verified printed batch, expiry and MRP/ }));
  vi.mocked(api.put).mockResolvedValue({ data: { data: {} } });
  fireEvent.click(dialog.getByRole("button", { name: "Save 2 supplies" }));

  expect(await dialog.findByText("2 supplies saved out of 2 selected.")).toBeVisible();
  expect(api.put).toHaveBeenCalledTimes(2);
  expect(api.put).toHaveBeenNthCalledWith(1, `/medicines/${missingOne.id}`, {
    locationId,
    price: 10,
    billingSupply: { batchNumber: "BATCH-01", expiry: { precision: "month", value: "2099-12" }, mrpPaise: 1000 },
  });
  expect(api.put).toHaveBeenNthCalledWith(2, `/medicines/${missingTwo.id}`, {
    locationId,
    price: 15,
    billingSupply: { batchNumber: "BATCH-01", expiry: { precision: "month", value: "2099-12" }, mrpPaise: 1500 },
  });
  expect(onSaved).toHaveBeenCalledOnce();
});

it("preserves existing day-precision expiry when quick-filling only batch, and marks paused rows", async () => {
  const dayItem = baseMed("e", "Day expiry item", {
    billingSupply: { batchNumber: "OLD-B", expiry: { precision: "day", value: "2099-05-10" }, mrpPaise: 1200 },
  });
  const second = baseMed("f", "Second missing item");
  const noop = () => {};

  render(
    <PharmacyInventory
      medicines={[dayItem, second]}
      billingOnly
      search=""
      filter="all"
      reading={false}
      loaded
      error={null}
      total={2}
      page={1}
      pages={1}
      busy={false}
      actionable
      onSearch={noop}
      onFilter={noop}
      onPage={noop}
      onRetry={noop}
      actionsFor={() => []}
      importDisabled={false}
      bulkSupply={{ locationId, onSaved }}
    />,
  );

  fireEvent.click(screen.getByRole("button", { name: "Bulk batch & MRP" }));
  const dialog = within(screen.getByRole("dialog", { name: "Bulk batch & MRP" }));
  fireEvent.click(dialog.getByRole("button", { name: "Select all" }));
  fireEvent.change(dialog.getByLabelText("Apply batch to selected"), { target: { value: "BATCH-NEW" } });
  fireEvent.click(dialog.getByRole("button", { name: "Apply to selected" }));

  expect(dialog.getAllByLabelText("Batch for Day expiry item")[0]).toHaveValue("BATCH-NEW");
  expect(datePickerInput(dialog.getAllByLabelText("Expiry for Day expiry item")[0])).toHaveValue("2099-05-10");

  fireEvent.change(datePickerInput(dialog.getAllByLabelText("Expiry for Second missing item")[0]), { target: { value: "2099-11" } });
  fireEvent.click(dialog.getByRole("checkbox", { name: /I verified printed batch, expiry and MRP/ }));
  vi.mocked(api.put).mockRejectedValueOnce({ response: { status: 500, data: { message: "Server unavailable" } } });
  fireEvent.click(dialog.getByRole("button", { name: "Save 2 supplies" }));

  expect(await dialog.findByText("Update paused")).toBeVisible();
  expect(dialog.getAllByText("Check before retrying")[0]).toBeVisible();
});

it("exposes spreadsheet selling-price updates on tracked branches without billing-batch fields", async () => {
  const updatedAt = "2026-12-10T10:00:00.000Z";
  const item = baseMed("g", "Tracked item", { stockQuantity: 5, barcodes: ["0007"] });
  vi.mocked(api.get).mockResolvedValue({ data: { data: [{ ...item, updatedAt }] } });
  vi.mocked(api.put).mockResolvedValue({ data: { data: {} } });
  const noop = () => {};

  render(
    <PharmacyInventory
      medicines={[item]}
      billingOnly={false}
      search=""
      filter="all"
      reading={false}
      loaded
      error={null}
      total={1}
      page={1}
      pages={1}
      busy={false}
      actionable
      onSearch={noop}
      onFilter={noop}
      onPage={noop}
      onRetry={noop}
      actionsFor={() => []}
      importDisabled={false}
      bulkPrice={{ locationId, onSaved }}
    />,
  );

  expect(screen.queryByRole("button", { name: "Bulk batch & MRP" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Bulk price updates" }));
  const dialog = within(screen.getByRole("dialog", { name: "Bulk price updates" }));
  expect(dialog.getByRole("combobox", { name: "Spreadsheet action" })).toHaveTextContent("Update selling prices");
  expect(dialog.queryByRole("option", { name: "Update billing batches" })).not.toBeInTheDocument();

  const file = new File(["price source"], "prices.csv");
  const csv = "barcode,baseUnit,sellingPrice\n0007,tablet,12";
  Object.defineProperty(file, "arrayBuffer", { value: async () => new TextEncoder().encode(csv).buffer });
  fireEvent.change(dialog.getByLabelText("Catalogue update Excel or CSV"), { target: { files: [file] } });
  const save = await dialog.findByRole("button", { name: "Save 1 matched product" });
  expect(save).toBeDisabled();
  fireEvent.click(dialog.getByRole("checkbox", { name: /I verified the matched products/ }));
  fireEvent.click(save);
  expect(await dialog.findByText(/1 matched for update.*1 saved/)).toBeVisible();
  expect(api.put).toHaveBeenCalledWith(`/medicines/${item.id}`, {
    locationId,
    expectedCatalogueUpdatedAt: updatedAt,
    price: 12,
  }, { signal: expect.any(AbortSignal) });
});
