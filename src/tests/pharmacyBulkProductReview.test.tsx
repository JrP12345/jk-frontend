import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import api from "@/lib/api";
import { PharmacyInventory } from "@/components/pharmacy/PharmacyInventory";
import { useAuthStore } from "@/store/authStore";
import type { Medicine } from "@/components/pharmacy/pharmacyWorkspace";

vi.mock("@/lib/api", () => ({ default: { put: vi.fn() } }));

const locationId = "a".repeat(24);
const product = (key: string, name: string, scheduleType: string): Medicine => ({
  id: key.repeat(24), locationId, name, genericName: name, scheduleType, price: 45, stockQuantity: 0,
  unitDefinition: { version: 1, baseUnit: "piece", packUnit: "pack", unitsPerPack: 1 },
});
const medicines = [
  product("b", "Cotton roll", "general"),
  product("c", "Prescription item", "schedule_h"),
  product("d", "Gauze pack", "otc"),
];
const onReviewed = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  useAuthStore.setState({ user: { id: "owner", role: "admin", name: "Owner", email: "owner@example.test",
    organization_id: "org", permissions: ["MANAGE_ORGANIZATION"] } });
});
afterEach(cleanup);

function openBulkReview(rows = medicines) {
  const noop = () => {};
  render(<PharmacyInventory medicines={rows} billingOnly search="" filter="all" reading={false}
    loaded error={null} total={rows.length} page={1} pages={1} busy={false} actionable
    onSearch={noop} onFilter={noop} onPage={noop} onRetry={noop} actionsFor={() => []} importDisabled={false}
    bulkReview={{ locationId, onReviewed }} />);
  fireEvent.click(screen.getByRole("button", { name: "Bulk product review" }));
  return within(screen.getByRole("dialog", { name: "Bulk product review" }));
}

it("previews an ordinary selection, records each outcome and leaves restricted products untouched", async () => {
  const dialog = openBulkReview();
  expect(dialog.getAllByText("Restricted supply")[0]).toBeVisible();
  fireEvent.click(dialog.getByRole("button", { name: "Select eligible" }));
  expect(dialog.getAllByRole("checkbox", { name: "Select Prescription item" })[0]).toBeDisabled();
  fireEvent.change(dialog.getByLabelText("Review note (optional)"), { target: { value: "Reviewed supplier catalogue" } });
  const save = dialog.getByRole("button", { name: "Save 2 reviews" });
  expect(save).toBeDisabled();
  fireEvent.click(dialog.getByRole("checkbox", { name: /I reviewed the selected values/ }));
  vi.mocked(api.put)
    .mockResolvedValueOnce({ data: { data: {
      id: medicines[0].id, dispensingRevision: 1, scheduleType: "general",
      dispensingReview: { scheduleType: "general", reviewReference: "Reviewed supplier catalogue", confirmedBy: "owner", confirmedAt: "2026-12-06T12:00:00Z" },
    } } })
    .mockRejectedValueOnce({ response: { status: 409, data: { message: "Classification changed. Reload before saving." } } });
  fireEvent.click(save);

  expect(await dialog.findByText("1 review saved out of 2 selected.")).toBeVisible();
  expect(dialog.getAllByText(/Classification changed/)[0]).toBeVisible();
  expect(api.put).toHaveBeenCalledTimes(2);
  expect(api.put).toHaveBeenNthCalledWith(1, `/pharmacy/medicines/${medicines[0].id}/dispensing-classification`,
    { expectedRevision: 0, scheduleType: "general", reviewReference: "Reviewed supplier catalogue" });
  expect(api.put).toHaveBeenNthCalledWith(2, `/pharmacy/medicines/${medicines[2].id}/dispensing-classification`,
    { expectedRevision: 0, scheduleType: "otc", reviewReference: "Reviewed supplier catalogue" });
  expect(onReviewed).toHaveBeenCalledOnce();
});

it("requires the document unit and treatment and skips products without recorded tax values", async () => {
  Element.prototype.scrollIntoView = vi.fn();
  const cotton = { ...medicines[0], hsnCode: "3005", gstRate: 5 };
  const dialog = openBulkReview([cotton, medicines[2]]);
  fireEvent.click(dialog.getByRole("combobox", { name: "Review type" }));
  fireEvent.click(screen.getByRole("option", { name: "Tax classification" }));
  expect(dialog.getByRole("button", { name: "Select eligible" })).toBeDisabled();
  fireEvent.click(dialog.getByRole("combobox", { name: "Selling unit for this review" }));
  fireEvent.click(screen.getByRole("option", { name: "piece" }));
  fireEvent.click(dialog.getByRole("combobox", { name: "Tax treatment" }));
  fireEvent.click(screen.getByRole("option", { name: "Taxable" }));
  fireEvent.click(dialog.getByRole("button", { name: "Select eligible" }));
  expect(dialog.getAllByText("HSN or GST rate missing or invalid")[0]).toBeVisible();
  fireEvent.change(dialog.getByLabelText("Review note (optional)"), { target: { value: "Supplier tax record" } });
  fireEvent.click(dialog.getByRole("checkbox", { name: /I reviewed the selected values/ }));
  expect(dialog.getByRole("button", { name: "Save review" })).toBeDisabled();
  fireEvent.change(dialog.getByLabelText("Document unit code"), { target: { value: "NOS" } });
  fireEvent.click(dialog.getByRole("checkbox", { name: /I reviewed the selected values/ }));
  vi.mocked(api.put).mockResolvedValueOnce({ data: { data: { id: cotton.id, taxRevision: 1, hsnCode: "3005", gstRate: 5,
    taxClassification: { hsnCode: "3005", unitCode: "NOS", gstRate: 5, treatment: "taxable", reviewReference: "Supplier tax record", confirmedBy: "owner", confirmedAt: "2026-12-06T12:00:00Z" },
  } } });
  fireEvent.click(dialog.getByRole("button", { name: "Save review" }));
  expect(await dialog.findByText("1 review saved out of 1 selected.")).toBeVisible();
  expect(api.put).toHaveBeenCalledExactlyOnceWith(`/pharmacy/medicines/${cotton.id}/tax-classification`,
    { expectedRevision: 0, hsnCode: "3005", unitCode: "NOS", gstRate: 5, treatment: "taxable", reviewReference: "Supplier tax record" });
});

it("retains the review reference and reflects updated medicines when continuing with Review another", async () => {
  Element.prototype.scrollIntoView = vi.fn();
  const tablet: Medicine = { ...product("e", "Tablets", "general"), hsnCode: "3004", gstRate: 5, unitDefinition: { version: 1, baseUnit: "tablet", packUnit: "strip", unitsPerPack: 10 } };
  const capsule: Medicine = { ...product("f", "Capsules", "general"), hsnCode: "3004", gstRate: 5, unitDefinition: { version: 1, baseUnit: "capsule", packUnit: "strip", unitsPerPack: 10 } };
  const noop = () => {};
  const ui = (rows: Medicine[]) => (
    <PharmacyInventory medicines={rows} billingOnly search="" filter="all" reading={false}
      loaded error={null} total={rows.length} page={1} pages={1} busy={false} actionable
      onSearch={noop} onFilter={noop} onPage={noop} onRetry={noop} actionsFor={() => []} importDisabled={false}
      bulkReview={{ locationId, onReviewed }} />
  );
  const view = render(ui([tablet, capsule]));
  fireEvent.click(screen.getByRole("button", { name: "Bulk product review" }));
  const dialog = within(screen.getByRole("dialog", { name: "Bulk product review" }));

  fireEvent.click(dialog.getByRole("combobox", { name: "Review type" }));
  fireEvent.click(screen.getByRole("option", { name: "Tax classification" }));
  fireEvent.change(dialog.getByLabelText("Review note (optional)"), { target: { value: "TITHAL-TAX-01" } });
  fireEvent.click(dialog.getByRole("combobox", { name: "Selling unit for this review" }));
  fireEvent.click(screen.getByRole("option", { name: "tablet" }));
  fireEvent.change(dialog.getByLabelText("Document unit code"), { target: { value: "TAB" } });
  fireEvent.click(dialog.getByRole("combobox", { name: "Tax treatment" }));
  fireEvent.click(screen.getByRole("option", { name: "Taxable" }));
  fireEvent.click(dialog.getByRole("button", { name: "Select eligible" }));
  fireEvent.click(dialog.getByRole("checkbox", { name: /I reviewed the selected values/ }));
  vi.mocked(api.put).mockResolvedValueOnce({ data: { data: {
    id: tablet.id, taxRevision: 1, hsnCode: "3004", gstRate: 5,
    taxClassification: { hsnCode: "3004", unitCode: "TAB", gstRate: 5, treatment: "taxable", reviewReference: "TITHAL-TAX-01", confirmedBy: "owner", confirmedAt: "2026-12-06T12:00:00Z" },
  } } });
  fireEvent.click(dialog.getByRole("button", { name: "Save review" }));
  expect(await dialog.findByText("1 review saved out of 1 selected.")).toBeVisible();

  view.rerender(ui([
    { ...tablet, taxRevision: 1, taxClassification: { hsnCode: "3004", unitCode: "TAB", gstRate: 5, treatment: "taxable", reviewReference: "TITHAL-TAX-01", confirmedBy: "owner", confirmedAt: "2026-12-06T12:00:00Z" } } as Medicine,
    capsule,
  ]));
  expect(dialog.getByText("1 review saved out of 1 selected.")).toBeVisible();

  fireEvent.click(dialog.getByRole("button", { name: "Review another" }));
  expect(dialog.getByLabelText("Review note (optional)")).toHaveValue("TITHAL-TAX-01");
  expect(dialog.getByLabelText("Document unit code")).toHaveValue("");
  expect(dialog.getByRole("combobox", { name: "Selling unit for this review" })).toHaveTextContent("Choose a selling unit");
  fireEvent.click(dialog.getByRole("combobox", { name: "Selling unit for this review" }));
  fireEvent.click(screen.getByRole("option", { name: "capsule" }));
  fireEvent.click(dialog.getByRole("combobox", { name: "Tax treatment" }));
  fireEvent.click(screen.getByRole("option", { name: "Taxable" }));
  expect(dialog.getAllByText("Already reviewed").length).toBeGreaterThan(0);
  expect(dialog.getByRole("button", { name: "Select eligible" })).toBeEnabled();
});
