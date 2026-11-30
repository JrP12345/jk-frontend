import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { PharmacyInwardChallanPanel } from "@/components/pharmacy/PharmacyInwardChallanPanel";
import api from "@/lib/api";
import { orderLocationId, orderProduct, orderSupplier } from "./fixtures/pharmacyPurchaseOrder";

vi.mock("@/lib/api", () => ({ default: { get: vi.fn(), post: vi.fn() } }));

it("sends the inward GS1 scan with the received lot and shows its saved evidence", async () => {
  const scan = "(01)08901234567890(10)TEST-LOT(17)281231(21)SCAN-001";
  let items: unknown[] = [];
  vi.mocked(api.get).mockImplementation(async path => ({
    data: { data: { items: String(path).startsWith("/pharmacy/parties") ? [orderSupplier]
      : String(path).startsWith("/pharmacy/purchase-products") ? [orderProduct] : items, nextCursor: null } },
  }));
  vi.mocked(api.post).mockImplementation(async () => {
    items = [{
      id: "challan", challanNumber: "DC-100", challanDate: "2026-11-30",
      supplierName: orderSupplier.name, status: "open", lines: [{ gs1Scan: { rawQr: scan } }],
    }];
    return { data: { data: { id: "challan", challanNumber: "DC-100" } } };
  });
  render(<PharmacyInwardChallanPanel locationId={orderLocationId} canManage canReceive />);
  fireEvent.click(screen.getByRole("button", { name: "Receive challan" }));
  const dialog = within(screen.getByRole("dialog", { name: "Receive supplier delivery challan" }));
  await dialog.findByText(orderProduct.name, { selector: "option" });
  const medicine = dialog.getByLabelText("Medicine");
  const select = document.getElementById(medicine.id.replace(/-trigger$/, ""))!;
  fireEvent.change(select, { target: { value: orderProduct.id } });
  fireEvent.change(dialog.getByLabelText("Challan number"), { target: { value: "DC-100" } });
  fireEvent.change(dialog.getByLabelText("GS1 / CDSCO QR"), { target: { value: scan } });
  expect(dialog.getByLabelText("Batch")).toHaveValue("TEST-LOT");
  expect(dialog.getByLabelText("Expiry (YYYY-MM or YYYY-MM-DD)")).toHaveValue("2028-12-31");
  fireEvent.click(dialog.getByRole("button", { name: "Receive challan stock" }));
  await waitFor(() => expect(api.post).toHaveBeenCalledWith("/pharmacy/inward-challans", expect.objectContaining({
    lines: [expect.objectContaining({
      medicineId: orderProduct.id, batchNumber: "TEST-LOT", gs1Qr: scan,
      expiry: { precision: "day", value: "2028-12-31" },
    })],
  }), expect.objectContaining({ headers: { "Idempotency-Key": expect.any(String) } })));
  expect(await screen.findAllByText("1 with GS1 scan")).not.toHaveLength(0);
});
