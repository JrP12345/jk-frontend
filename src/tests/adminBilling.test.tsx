import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AdminBillingPage from "@/app/(dashboard)/dashboard/admin/billing/page";
import { ToastProvider } from "@/components/ui";
import { billingService, type SaaSPlan } from "@/services/billing.service";

const plan: SaaSPlan = { id: "pro", name: "Professional", slug: "professional", description: "For growing practices", monthlyPrice: 999, annualPrice: 9990, currency: "INR", trialDays: 15, status: "active", displayOrder: 1, isPopular: false, limits: { maxLocations: 2, maxDoctors: 5, maxStaff: 10, maxPatients: 1000, maxAppointments: 2000, maxStorageMB: 2048 }, features: { analytics: true, auditLogs: false, multiBranch: true, dataExport: true, apiAccess: false, aiFeatures: false } };
const trial = { id: "sub-trial", organizationId: { id: "org-trial", name: "Willow Clinic", city: "Surat" }, planId: plan, billingCycle: "annual", status: "trialing", trialEndsAt: "2026-11-01T00:00:00Z" };
const active = { ...trial, id: "sub-active", organizationId: { id: "org-active", name: "Aurora Health", city: "Mumbai" }, status: "active", currentPeriodEnd: "2027-10-01T00:00:00Z" };
const mount = () => render(<ToastProvider><AdminBillingPage /></ToastProvider>);
const subscriptions = async () => {
  fireEvent.click(await screen.findByRole("tab", { name: "Subscriptions" }));
  return screen.getByRole("article", { name: "Subscription for Willow Clinic" });
};

beforeEach(() => {
  HTMLElement.prototype.scrollIntoView = vi.fn();
  vi.spyOn(billingService, "adminGetPlans").mockResolvedValue([plan]);
  vi.spyOn(billingService, "adminGetSubscriptions").mockResolvedValue([trial, active]);
  vi.spyOn(billingService, "adminGetPaymentReviews").mockResolvedValue([]);
  vi.spyOn(billingService, "adminGetRazorpayConfig").mockResolvedValue({ keyId: "rzp_test_fixture", keySecret: "", webhookSecret: "" });
  vi.spyOn(billingService, "adminUpsertPlan").mockResolvedValue({});
  vi.spyOn(billingService, "adminExtendTrial").mockResolvedValue({});
  vi.spyOn(billingService, "adminActivateSubscription").mockResolvedValue({});
  vi.spyOn(billingService, "adminSaveRazorpayConfig").mockResolvedValue({});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("Platform billing workspace", () => {
  it("creates a published pharmacy product plan with INR rates and explicit trial terms", async () => {
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Create plan", exact: true }));
    const dialog = screen.getByRole("dialog", { name: "Create plan" });
    fireEvent.click(within(dialog).getByRole("combobox", { name: "Plan pricing model" }));
    fireEvent.click(screen.getByRole("option", { name: "Standalone pharmacy" }));
    fireEvent.change(within(dialog).getByLabelText("Plan Name *"), { target: { value: "Synthetic pharmacy product" } });
    fireEvent.change(within(dialog).getByLabelText("Slug Identifier *"), { target: { value: "synthetic-pharmacy" } });
    fireEvent.change(within(dialog).getByLabelText("Description"), { target: { value: "Synthetic configured pharmacy trial" } });
    fireEvent.change(within(dialog).getByLabelText("Monthly standalone pharmacy (INR)"), { target: { value: "499.99" } });
    fireEvent.change(within(dialog).getByLabelText("Default Trial Days"), { target: { value: "7" } });
    expect(within(dialog).getByRole("combobox", { name: "Pharmacy trial availability" })).toHaveTextContent("Root-assisted only");
    expect(within(dialog).getByText(/1 pharmacy.*5 staff.*7 days/)).toHaveTextContent("499.99");
    fireEvent.click(within(dialog).getByRole("combobox", { name: "Pharmacy trial availability" }));
    fireEvent.click(screen.getByRole("option", { name: "Public signup and Root-assisted" }));
    fireEvent.submit(within(dialog).getByLabelText("Plan Name *").closest("form")!);
    await waitFor(() => expect(billingService.adminUpsertPlan).toHaveBeenCalledWith(expect.objectContaining({ commercialFamily: "location_products", legacyTier: "starter", currency: "INR", trialDays: 7, selfServicePharmacy: true, rootOnlyPharmacy: false, standalonePharmacyOnly: true, limits: expect.objectContaining({ maxLocations: 1, maxDoctors: 0 }), commercialPricing: expect.objectContaining({ revision: 1, monthly: expect.objectContaining({ pharmacyPaise: 49999, additionalPharmacyPaise: null }) }) })));
    expect(within(dialog).queryByLabelText("Monthly Price (INR) *")).not.toBeInTheDocument();
  });
  it("supports keyboard navigation across all three billing sections without saving", async () => {
    mount();
    expect(screen.getByRole("status", { name: "Loading platform billing" })).toBeInTheDocument();
    const plans = await screen.findByRole("tab", { name: "Plans" });
    fireEvent.keyDown(plans, { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: "Subscriptions" })).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(screen.getByRole("tab", { name: "Subscriptions" }), { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: "Gateway" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("button", { name: "Save Gateway Keys" })).toHaveAttribute("type", "submit");
    expect(billingService.adminSaveRazorpayConfig).not.toHaveBeenCalled();
    expect(billingService.adminActivateSubscription).not.toHaveBeenCalled();
  });

  it("preserves plan fields while saving an edited price and an accessible feature switch", async () => {
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Edit plan: Professional" }));
    const dialog = screen.getByRole("dialog", { name: "Edit plan" });
    fireEvent.change(within(dialog).getByLabelText(/Monthly Price/), { target: { value: "1499" } });
    expect(within(dialog).getByLabelText(/Slug Identifier/)).toHaveAttribute("readonly");
    fireEvent.click(within(dialog).getByText("Advanced settings"));
    fireEvent.click(within(dialog).getByRole("switch", { name: "Clinical AI Features" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Save plan" }));
    await waitFor(() => expect(billingService.adminUpsertPlan).toHaveBeenCalledExactlyOnceWith({ ...plan, monthlyPrice: 1499, features: { ...plan.features, aiFeatures: true } }));
  });

  it("requires plan identity fields before creating a new plan", async () => {
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Create plan" }));
    const dialog = screen.getByRole("dialog", { name: "Create plan" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save plan" }));
    expect(billingService.adminUpsertPlan).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByLabelText(/Plan Name/), { target: { value: "New practice" } });
    expect(within(dialog).getByLabelText(/Slug Identifier/)).toHaveValue("new-practice");
    fireEvent.change(within(dialog).getByLabelText("Description"), { target: { value: "Single clinic" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save plan" }));
    await waitFor(() => expect(billingService.adminUpsertPlan).toHaveBeenCalledWith(expect.objectContaining({ name: "New practice", slug: "new-practice", monthlyPrice: 1999, annualPrice: 19990 })));
  });

  it("keeps the draft and shows the server field error after a duplicate slug", async () => {
    vi.mocked(billingService.adminUpsertPlan).mockRejectedValueOnce({ response: { status: 409, data: {
      message: "That slug is already used.", details: { fields: { slug: "Choose a unique slug." } },
    } } });
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Create plan", exact: true }));
    const dialog = screen.getByRole("dialog", { name: "Create plan" });
    fireEvent.change(within(dialog).getByLabelText(/Plan Name/), { target: { value: "Professional" } });
    fireEvent.change(within(dialog).getByLabelText("Description"), { target: { value: "Retained draft" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save plan" }));
    expect(await within(dialog).findByText("Choose a unique slug.")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Description")).toHaveValue("Retained draft");
  });

  it("searches subscriptions locally and extends only the selected trial after confirmation", async () => {
    mount();
    await subscriptions();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search organization subscriptions" }), { target: { value: "Willow" } });
    expect(screen.queryByRole("article", { name: "Subscription for Aurora Health" })).not.toBeInTheDocument();
    const row = screen.getByRole("article", { name: "Subscription for Willow Clinic" });
    fireEvent.click(within(row).getByRole("button", { name: "Extend Trial" }));
    let dialog = screen.getByRole("dialog", { name: "Extend Free Trial Period" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(billingService.adminExtendTrial).not.toHaveBeenCalled();
    fireEvent.click(within(row).getByRole("button", { name: "Extend Trial" }));
    dialog = screen.getByRole("dialog", { name: "Extend Free Trial Period" });
    fireEvent.change(within(dialog).getByLabelText("Additional Trial Days"), { target: { value: "21" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirm Extension" }));
    await waitFor(() => expect(billingService.adminExtendTrial).toHaveBeenCalledExactlyOnceWith("sub-trial", 21, {
      expectedStatus: "trialing", expectedEnd: trial.trialEndsAt,
    }));
  });

  it("shows the paid access target and refreshes before retrying an uncertain extension", async () => {
    vi.mocked(billingService.adminExtendTrial).mockRejectedValueOnce(new Error("offline"));
    mount();
    await subscriptions();
    fireEvent.click(within(screen.getByRole("article", { name: "Subscription for Aurora Health" })).getByRole("button", { name: "Extend access" }));
    const dialog = screen.getByRole("dialog", { name: "Extend access period" });
    expect(within(dialog).getByText("Aurora Health")).toBeInTheDocument();
    expect(within(dialog).getByText(/Proposed end date/)).toBeInTheDocument();
    const submit = within(dialog).getByRole("button", { name: "Confirm Extension" });
    fireEvent.change(within(dialog).getByLabelText("Additional access days"), { target: { value: "365.5" } });
    expect(submit).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("Additional access days"), { target: { value: "15" } });
    fireEvent.click(submit);
    await within(dialog).findByText(/review the current end date/);
    expect(submit).toBeDisabled();
    expect(billingService.adminExtendTrial).toHaveBeenCalledExactlyOnceWith("sub-active", 15, {
      expectedStatus: "active", expectedEnd: active.currentPeriodEnd,
    });
    expect(billingService.adminGetSubscriptions).toHaveBeenCalledTimes(2);
  });

  it("requires a reason for a manual grant and preserves its target plan and billing cycle", async () => {
    mount();
    const row = await subscriptions();
    expect(within(screen.getByRole("article", { name: "Subscription for Aurora Health" })).queryByRole("button", { name: "Grant access" })).not.toBeInTheDocument();
    fireEvent.click(within(row).getByRole("button", { name: "Grant access" }));
    const dialog = screen.getByRole("dialog", { name: "Grant manual subscription access" });
    const submit = within(dialog).getByRole("button", { name: "Grant access" });
    expect(submit).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("Reason for manual grant"), { target: { value: "  Approved service exception  " } });
    fireEvent.click(submit);
    await waitFor(() => expect(billingService.adminActivateSubscription).toHaveBeenCalledExactlyOnceWith("sub-trial", "professional", "annual", "Approved service exception"));
  });

  it("keeps the manual grant dialog open after failure and blocks a missing plan slug", async () => {
    vi.mocked(billingService.adminActivateSubscription).mockRejectedValue(new Error("unavailable"));
    mount();
    fireEvent.click(within(await subscriptions()).getByRole("button", { name: "Grant access" }));
    const dialog = screen.getByRole("dialog", { name: "Grant manual subscription access" });
    fireEvent.change(within(dialog).getByLabelText("Reason for manual grant"), { target: { value: "Approved service exception" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Grant access" }));
    await screen.findByText("Grant failed");
    expect(dialog).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    vi.mocked(billingService.adminGetSubscriptions).mockResolvedValue([{ ...trial, planId: { ...plan, slug: "" } }]);
    fireEvent.click(screen.getByRole("button", { name: "Refresh platform billing" }));
    await waitFor(() => expect(billingService.adminGetSubscriptions).toHaveBeenCalledTimes(2));
    fireEvent.click(within(screen.getByRole("article", { name: "Subscription for Willow Clinic" })).getByRole("button", { name: "Grant access" }));
    const missing = screen.getByRole("dialog", { name: "Grant manual subscription access" });
    fireEvent.change(within(missing).getByLabelText("Reason for manual grant"), { target: { value: "Approved service exception" } });
    expect(within(missing).getByRole("button", { name: "Grant access" })).toBeDisabled();
    expect(billingService.adminActivateSubscription).toHaveBeenCalledTimes(1);
  });

  it("masks gateway secrets and submits only through the explicit gateway save action", async () => {
    mount();
    fireEvent.click(await screen.findByRole("tab", { name: "Gateway" }));
    const keySecret = screen.getByLabelText("Razorpay Key Secret (RAZORPAY_KEY_SECRET)");
    const webhookSecret = screen.getByLabelText("Razorpay Webhook Secret (RAZORPAY_WEBHOOK_SECRET)");
    expect(keySecret).toHaveAttribute("type", "password");
    expect(webhookSecret).toHaveAttribute("type", "password");
    fireEvent.click(screen.getByRole("button", { name: "Show Razorpay key secret" }));
    expect(keySecret).toHaveAttribute("type", "text");
    expect(billingService.adminSaveRazorpayConfig).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Hide Razorpay key secret" }));
    fireEvent.change(keySecret, { target: { value: "fixture-key-secret" } });
    fireEvent.change(webhookSecret, { target: { value: "fixture-webhook-secret" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Gateway Keys" }));
    await waitFor(() => expect(billingService.adminSaveRazorpayConfig).toHaveBeenCalledExactlyOnceWith({ keyId: "rzp_test_fixture", keySecret: "fixture-key-secret", webhookSecret: "fixture-webhook-secret" }));
    expect(billingService.adminActivateSubscription).not.toHaveBeenCalled();
  });

  it("renders captured-payment review details without granting access or recording a refund", async () => {
    vi.mocked(billingService.adminGetPaymentReviews).mockResolvedValue([{ _id: "review", organizationId: trial.organizationId, planId: plan, amount: 999, razorpayOrderId: "order_fixture", razorpayPaymentId: "pay_fixture" }]);
    const refund = vi.spyOn(billingService, "adminRefundPayment");
    mount();
    await subscriptions();
    expect(screen.getByRole("heading", { name: "Captured payments requiring review (1)" })).toBeInTheDocument();
    expect(screen.getByText(/order_fixture/)).toBeInTheDocument();
    expect(refund).not.toHaveBeenCalled();
    expect(billingService.adminActivateSubscription).not.toHaveBeenCalled();
  });

  it("keeps gateway edits available when the save request fails", async () => {
    vi.mocked(billingService.adminSaveRazorpayConfig).mockRejectedValue(new Error("unavailable"));
    mount();
    fireEvent.click(await screen.findByRole("tab", { name: "Gateway" }));
    const keyId = screen.getByLabelText("Razorpay Key ID (RAZORPAY_KEY_ID)");
    fireEvent.change(keyId, { target: { value: "rzp_test_edited_fixture" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Gateway Keys" }));
    await screen.findByText("Error Saving Config");
    expect(keyId).toHaveValue("rzp_test_edited_fixture");
    expect(billingService.adminGetRazorpayConfig).toHaveBeenCalledTimes(1);
    expect(billingService.adminSaveRazorpayConfig).toHaveBeenCalledTimes(1);
  });

  it("retries an unavailable plan list without reloading the gateway or presenting empty plans", async () => {
    vi.mocked(billingService.adminGetPlans).mockRejectedValueOnce(new Error("offline"));
    mount();
    await screen.findByText("Plans unavailable");
    expect(screen.queryByText("No plans configured yet")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create plan" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Retry plans" }));
    expect(await screen.findByRole("button", { name: "Edit plan: Professional" })).toBeInTheDocument();
    expect(billingService.adminGetRazorpayConfig).toHaveBeenCalledTimes(1);
  });

  it("keeps the last plan list available for reference when a refresh fails", async () => {
    mount();
    await screen.findByRole("button", { name: "Edit plan: Professional" });
    vi.mocked(billingService.adminGetPlans).mockRejectedValueOnce(new Error("offline"));
    fireEvent.click(screen.getByRole("button", { name: "Refresh platform billing" }));
    await screen.findByText("Plans could not be refreshed");
    expect(screen.getByRole("heading", { name: "Professional" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create plan" })).toBeDisabled();
  });

  it("keeps plans and subscriptions usable when gateway configuration cannot be read", async () => {
    vi.mocked(billingService.adminGetRazorpayConfig).mockRejectedValueOnce(new Error("offline"));
    mount();
    expect(await screen.findByRole("button", { name: "Edit plan: Professional" })).toBeEnabled();
    await subscriptions();
    fireEvent.click(screen.getByRole("tab", { name: "Gateway" }));
    await screen.findByText("Gateway configuration unavailable");
    fireEvent.click(screen.getByRole("button", { name: "Retry gateway" }));
    expect(await screen.findByRole("button", { name: "Save Gateway Keys" })).toBeEnabled();
    expect(billingService.adminGetPlans).toHaveBeenCalledTimes(1);
  });

  it("preserves a gateway draft when another section is refreshed", async () => {
    mount();
    fireEvent.click(await screen.findByRole("tab", { name: "Gateway" }));
    const keyId = await screen.findByLabelText("Razorpay Key ID (RAZORPAY_KEY_ID)");
    fireEvent.change(keyId, { target: { value: "rzp_test_edited_fixture" } });
    fireEvent.click(screen.getByRole("tab", { name: "Plans" }));
    fireEvent.click(screen.getByRole("button", { name: "Refresh platform billing" }));
    await waitFor(() => expect(billingService.adminGetPlans).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole("tab", { name: "Gateway" }));
    expect(screen.getByLabelText("Razorpay Key ID (RAZORPAY_KEY_ID)")).toHaveValue("rzp_test_edited_fixture");
    expect(billingService.adminGetRazorpayConfig).toHaveBeenCalledTimes(1);
  });
});
