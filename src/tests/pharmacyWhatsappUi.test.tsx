import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ToastProvider } from "@/components/ui";
import WhatsAppSettingsCard from "@/app/(dashboard)/dashboard/settings/WhatsAppSettingsCard";
import { PharmacyCustomerReminders } from "@/components/pharmacy/PharmacyCustomerReminders";
import { PharmacyDocumentButton } from "@/components/pharmacy/PharmacyDocumentButton";
import { useAuthStore } from "@/store/authStore";

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn() }));
vi.mock("@/lib/api", () => ({ default: api }));

const locationId = "1".repeat(24);
const partyId = "2".repeat(24);
const invoiceId = "3".repeat(24);
const response = (data: unknown) => ({ data: { data } });

beforeEach(() => {
  sessionStorage.clear();
  api.get.mockReset();
  api.post.mockReset();
  api.put.mockReset();
  api.patch.mockReset();
  Object.defineProperty(Element.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
});

afterEach(() => {
  vi.restoreAllMocks();
});

it("renders and updates pharmacy WhatsApp notification toggles in settings", async () => {
  useAuthStore.setState({
    user: { id: "u1", name: "Admin", email: "a@example.test", role: "admin", organization_id: "org1", permissions: ["MANAGE_ORGANIZATION"] },
  });
  api.get.mockResolvedValueOnce(
    response({
      mode: "shared",
      monthlyQuota: 500,
      creditsBalance: 450,
      creditsUsedThisMonth: 50,
      prepaidCredits: 0,
      lowBalanceThreshold: 50,
      isLowBalance: false,
      autoRechargeEnabled: false,
      autoRechargePack: "bronze",
      hasDedicatedCredentials: false,
      wabaId: null,
      phoneNumberId: null,
      notifications: {
        sendBookingConfirmation: true,
        sendAppointmentReminder: false,
        sendConsultationComplete: true,
        sendAppointmentCancellation: true,
        sendTurnApproaching: false,
        sendQueueDelayAlert: true,
        sendDisruptionAlert: true,
        sendPharmacyReceiptWhatsApp: true,
        sendPharmacyReminderWhatsApp: true,
        sendPharmacyProcurementWhatsApp: true,
      },
      availablePacks: [],
    }),
  );
  api.patch.mockResolvedValueOnce({ data: { success: true } });

  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <WhatsAppSettingsCard />
      </ToastProvider>
    </QueryClientProvider>,
  );

  const toggle = await screen.findByLabelText("Pharmacy retail & B2B bills");
  expect(toggle).toHaveAttribute("aria-checked", "true");
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-checked", "false");

  fireEvent.click(screen.getByRole("button", { name: "Save Settings" }));
  await waitFor(() =>
    expect(api.patch).toHaveBeenCalledWith(
      "/organization/whatsapp",
      expect.objectContaining({
        notifications: expect.objectContaining({ sendPharmacyReceiptWhatsApp: false }),
      }),
    ),
  );
});

it("queues WhatsApp PDF shares from PharmacyDocumentButton", async () => {
  const retailInvoice = {
    id: invoiceId,
    locationId,
    kind: "pharmacy",
    documentVersion: 1,
    invoiceType: "B2C",
    invoiceNumber: "IPUNE2627/000001",
    financialYear: "2026-27",
    invoiceSeries: "RET",
    issuedAt: "2026-10-20T10:00:00Z",
    status: "paid",
    currency: "INR",
    subtotal: 100,
    tax: 5,
    cgstTotal: 2.5,
    sgstTotal: 2.5,
    totalAmount: 105,
    amountPaid: 105,
    balanceDue: 0,
    creditedPaise: 0,
    items: [
      {
        description: "Crocin 500",
        quantity: 10,
        amount: 10,
        totalItemAmount: 105,
        hsnSacCode: "3004",
        gstRate: 5,
        unitCode: "NOS",
        baseAmountPaise: 10000,
        cgstPaise: 250,
        sgstPaise: 250,
        grossAmountPaise: 10500,
        batches: [],
      },
    ],
    taxDocument: {
      version: 1,
      kind: "tax_invoice",
      placeOfSupply: "27",
      reverseCharge: false,
      signatureMode: "manual_on_print",
      issuedAt: "2026-10-20T10:00:00Z",
      issuedBy: "u1",
      issuer: { legalName: "Ekavyu Pharmacy", address: "Pune", stateCode: "27", gstin: "27AAACE1234F1Z5", registration: "regular", authorisedSignatory: "Admin", drugLicenceNumbers: ["20-1"] },
      recipient: { name: "Meera Patient", stateCode: "27" },
    },
  };
  api.post.mockResolvedValueOnce(
    response({ messageId: "m1", status: "pending", documentNumber: "IPUNE2627/000001", deliveryConfirmed: false }),
  );

  render(
    <ToastProvider>
      <PharmacyDocumentButton invoice={retailInvoice} />
    </ToastProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Preview saved pharmacy bill" }));
  fireEvent.click(await screen.findByRole("button", { name: "Send WhatsApp" }));

  await screen.findByText(/WhatsApp delivery queued for IPUNE2627\/000001/);
  expect(api.post).toHaveBeenCalledWith(
    `/pharmacy/sales/${invoiceId}/send-whatsapp`,
    { locationId, confirmed: true },
    expect.objectContaining({ headers: { "Idempotency-Key": expect.any(String) } }),
  );
});

it("schedules customer WhatsApp refill reminder via existing reminder workflow", async () => {
  useAuthStore.setState({
    user: { id: "u1", name: "Staff", email: "s@example.test", role: "staff", organization_id: "org1", permissions: ["PHARMACY_MANAGE_CUSTOMERS", "PHARMACY_VIEW_SALES"] },
  });
  api.get.mockResolvedValue(
    response({
      locationId,
      partyId,
      customerName: "Meera Patient",
      email: "meera@example.test",
      phone: "9876501234",
      whatsappOptIn: true,
      whatsappOptOut: false,
      whatsappConfigured: true,
      archived: false,
      emailConfigured: true,
      items: [],
      nextCursor: null,
    }),
  );
  api.post.mockResolvedValueOnce(response({ id: "rem-1", locationId, partyId, channel: "whatsapp", requestKey: "k-wa-1" }));

  render(<PharmacyCustomerReminders locationId={locationId} partyId={partyId} onClose={vi.fn()} />);

  await screen.findByText(/Email recipient:/);
  const chSelect = screen.getByLabelText("Reminder channel");
  const selectInput = chSelect.getAttribute("role") === "combobox" ? document.getElementById(chSelect.id.replace(/-trigger$/, ""))! : chSelect;
  fireEvent.change(selectInput, { target: { value: "whatsapp" } });
  await screen.findByText(/WhatsApp recipient: 9876501234/);
});
