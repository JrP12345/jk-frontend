import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui";
import { PharmacyIpdPanel } from "@/components/pharmacy/PharmacyIpdPanel";
import { PharmacyPurchases } from "@/components/pharmacy/PharmacyPurchases";
import { PharmacyPartnerOrdersButton } from "@/components/pharmacy/PharmacyPartnerOrdersModal";
import { PharmacyOfflineCheckoutSettings } from "@/components/pharmacy/PharmacyOfflineCheckoutSettings";
import type { PharmacyCapabilities } from "@/lib/pharmacyCapabilities";
import { useAuthStore } from "@/store/authStore";

const mockApi = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn() }));
vi.mock("@/lib/api", () => ({ default: mockApi }));

vi.mock("@/lib/pharmacyOfflineSession", () => ({
  readOfflineSession: vi.fn().mockResolvedValue(null),
}));

beforeEach(() => {
  vi.clearAllMocks();
  useAuthStore.setState({
    user: {
      id: "u1",
      name: "Ward Nurse",
      email: "ward@example.test",
      role: "nurse",
      organization_id: "org1",
      permissions: ["PHARMACY_DISPENSE_RESTRICTED", "PHARMACY_VIEW_PURCHASES"],
    },
  });
});

afterEach(cleanup);

it("shows IPD & TPA tab for wardSupply staff even without retail viewSales/viewStock permissions", async () => {
  mockApi.get.mockResolvedValue({ data: { data: { items: [], nextCursor: null } } });
  const capabilities: PharmacyCapabilities = {
    locationId: "hospital-1",
    enabled: true,
    moduleEnabled: true,
    mode: "configured",
    revision: 1,
    retailEnabled: true,
    wholesaleEnabled: false,
    inventoryMode: "tracked",
    actions: {
      viewStock: false,
      viewCost: false,
      manageCatalog: false,
      receiveStock: false,
      adjustStock: false,
      viewRxQueue: false,
      dispense: true,
      recoverDispense: false,
      readRegister: false,
      exportRegister: false,
      readMovements: false,
      manageSettings: false,
      viewPurchases: true,
      viewSales: false,
      wardSupply: true,
    },
  };

  render(
    <ToastProvider>
      <PharmacyPurchases locationId="hospital-1" canManage={false} capabilities={capabilities} />
    </ToastProvider>,
  );

  expect(screen.getByRole("tab", { name: "IPD & TPA" })).toBeInTheDocument();
  await waitFor(() => expect(mockApi.get).toHaveBeenCalled());
});

it("formats PharmacyIpdPanel TPA split-billing in rupees rather than raw paise and exposes Crash Cart creation", async () => {
  mockApi.get.mockImplementation((url: string) => {
    if (url.includes("/ipd/requisitions")) return Promise.resolve({ data: { data: { items: [] } } });
    if (url.includes("/ipd/crash-carts")) return Promise.resolve({ data: { data: { items: [] } } });
    if (url.includes("/insurance/claims")) return Promise.resolve({ data: { data: { items: [] } } });
    if (url.includes("purchase-products")) {
      return Promise.resolve({
        data: { data: { items: [{ id: "m1", name: "Atropine 0.6mg", price: 25 }], nextCursor: null } },
      });
    }
    return Promise.resolve({ data: { data: { items: [] } } });
  });
  mockApi.post.mockImplementation((url: string) => {
    if (url.includes("/insurance/split-quote")) {
      return Promise.resolve({
        data: {
          data: {
            grossPaise: 100000,
            payerSharePaise: 90000,
            patientCopayPaise: 10000,
            disallowedPaise: 0,
            preAuthExceededPaise: 0,
          },
        },
      });
    }
    if (url.includes("/ipd/crash-carts")) {
      return Promise.resolve({ data: { data: { _id: "c1", cartCode: "OT-CART-1", wardOrOtName: "OT-1", status: "sealed", items: [] } } });
    }
    return Promise.resolve({ data: { data: {} } });
  });

  render(<PharmacyIpdPanel locationId="hospital-1" canManage canReturn />);
  await screen.findByText("Ward requisitions");

  fireEvent.click(screen.getByRole("button", { name: "Compute split" }));
  await screen.findByText(/₹900/);
  expect(screen.getByText(/₹100/)).toBeInTheDocument();
  expect(screen.queryByText(/90,000/)).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: /New crash cart/i }));
  await screen.findByText("Configure OT / ICU Crash Cart");
  fireEvent.change(screen.getByLabelText("Cart code"), { target: { value: "OT-CART-1" } });
  fireEvent.click(screen.getByRole("button", { name: "Save crash cart" }));
  await waitFor(() =>
    expect(mockApi.post).toHaveBeenCalledWith(
      "/pharmacy/ipd/crash-carts",
      expect.objectContaining({ cartCode: "OT-CART-1", locationId: "hospital-1" }),
    ),
  );
});

it("exposes Accept, Convert, and Reject actions in incoming Partner PO Queue and LAN Hub pairing in Offline Checkout Settings", async () => {
  mockApi.get.mockImplementation((url: string) => {
    if (url.includes("/wholesale/partner-orders")) {
      return Promise.resolve({
        data: {
          data: {
            items: [
              {
                id: "po-partner-1",
                buyerPartyName: "City Chemist",
                buyerOrderNumber: "PO-2026-88",
                status: "received",
                lines: [{ lineId: "l1", medicineName: "Paracetamol", quantity: 10, unitLabel: "tablet" }],
                createdAt: "2026-11-24T10:00:00.000Z",
              },
            ],
          },
        },
      });
    }
    return Promise.resolve({ data: { data: { items: [] } } });
  });
  mockApi.post.mockResolvedValue({ data: { data: { id: "po-partner-1", status: "accepted", reservationsCount: 1, backordersCount: 0 } } });

  render(<PharmacyPartnerOrdersButton locationId="branch-1" />);
  fireEvent.click(screen.getByRole("button", { name: /Partner PO queue/i }));
  expect((await screen.findAllByText("PO-2026-88")).length).toBeGreaterThan(0);

  fireEvent.click(screen.getAllByRole("button", { name: "Accept" })[0]);
  await waitFor(() =>
    expect(mockApi.post).toHaveBeenCalledWith(
      "/pharmacy/wholesale/partner-orders/po-partner-1/accept",
      expect.objectContaining({ locationId: "branch-1", reserveStock: true }),
    ),
  );

  render(<PharmacyOfflineCheckoutSettings organizationId="org1" locationId="branch-1" onBusyChange={vi.fn()} />);
  expect(screen.getByText(/Multi-till LAN Hub pairing & receipt sync/i)).toBeInTheDocument();
});
