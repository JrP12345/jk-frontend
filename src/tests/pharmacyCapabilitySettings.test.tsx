import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import api from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { pharmacyActions } from "@/lib/pharmacyCapabilities";
import { PharmacyCapabilitySettings } from "@/components/pharmacy/PharmacyCapabilitySettings";
import { authScopeKey } from "@/lib/authScope";
import { stockCountStorageKey } from "@/lib/pharmacyStockReconciliation";

vi.mock("@/lib/api", () => ({ default: { get: vi.fn(), patch: vi.fn() } }));
const caps = (revision = 0) => ({ locationId: "clinic", enabled: true, moduleEnabled: true, revision, mode: "legacy_included",
  actions: Object.fromEntries(pharmacyActions.map(action => [action, action === "manageSettings"])) });
const response = (data: unknown) => ({ data: { data } });
it("saves routine settings without requiring a change note", async () => {
  const onSaved = vi.fn(); mount(onSaved);
  const save = await screen.findByRole("button", { name: "Save pharmacy settings" });
  await waitFor(() => expect(save).toBeEnabled());
  expect(screen.getByLabelText("Change note (optional)")).not.toBeRequired();
  fireEvent.click(save);
  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
  expect(api.patch).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ reviewReference: "" }));
});
it("switches the location default on and off through the mode selector", async () => {
  const onSaved = vi.fn(); mount(onSaved);
  fireEvent.click(await screen.findByRole("combobox", { name: "Branch inventory mode" }));
  fireEvent.click(screen.getByRole("option", { name: "Simple catalogue & billing" }));
  fireEvent.change(screen.getByLabelText("Change note (optional)"), { target: { value: "Simple branch setup" } });
  fireEvent.click(screen.getByRole("button", { name: "Save pharmacy settings" }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
  expect(api.patch).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ inventoryMode: "billing_only", generalMerchandiseWithoutBatch: true }));
});
it("shows the effect of disabling simple billing and sends the explicit false default", async () => {
  vi.mocked(api.get).mockResolvedValue(response({ ...caps(3), inventoryMode: "billing_only", generalMerchandiseWithoutBatch: true }));
  const onSaved = vi.fn(); mount(onSaved);
  fireEvent.click(await screen.findByRole("combobox", { name: "Branch inventory mode" }));
  fireEvent.click(screen.getByRole("option", { name: "Billing with batch details" }));
  expect(screen.getByText(/Existing batch-free products keep their classification/)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Change note (optional)"), { target: { value: "Batch branch setup" } });
  fireEvent.click(screen.getByRole("button", { name: "Save pharmacy settings" }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
  expect(api.patch).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ inventoryMode: "billing_only", generalMerchandiseWithoutBatch: false }));
});
it("loads and saves the location simple billing default", async () => {
  vi.mocked(api.get).mockResolvedValue(response({ ...caps(3), inventoryMode: "billing_only", generalMerchandiseWithoutBatch: true }));
  vi.mocked(api.patch).mockResolvedValue(response({ ...caps(4), inventoryMode: "billing_only", generalMerchandiseWithoutBatch: true }));
  const onSaved = vi.fn(); mount(onSaved);
  expect(await screen.findByRole("combobox", { name: "Branch inventory mode" })).toHaveTextContent("Simple catalogue & billing");
  fireEvent.change(screen.getByLabelText("Change note (optional)"), { target: { value: "Branch operating decision" } });
  fireEvent.click(screen.getByRole("button", { name: "Save pharmacy settings" }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
  expect(api.patch).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ inventoryMode: "billing_only", generalMerchandiseWithoutBatch: true }));
});
const mount = (onSaved = vi.fn(), onClose = vi.fn()) => render(<PharmacyCapabilitySettings location={{ id: "clinic", name: "Existing clinic" }} organizationId="org" onSaved={onSaved} onClose={onClose} />);
beforeEach(() => {
  Object.defineProperty(Element.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
  vi.clearAllMocks();
  sessionStorage.clear();
  useAuthStore.setState({ user: { id: "manager", name: "Manager", email: "manager@example.test", role: "branch_manager", organization_id: "org", permissions: ["PHARMACY_MANAGE_SETTINGS"] } });
  vi.mocked(api.get).mockResolvedValue(response(caps()));
  vi.mocked(api.patch).mockResolvedValue(response(caps(1)));
});

it("saves an optional change note against the existing location and revision", async () => {
  const onSaved = vi.fn(), onClose = vi.fn(); mount(onSaved, onClose);
  const toggle = await screen.findByRole("checkbox", { name: "Enable pharmacy at this location" });
  expect(screen.getByRole("button", { name: "Save pharmacy settings" })).toBeEnabled();
  fireEvent.click(toggle); fireEvent.change(screen.getByLabelText("Change note (optional)"), { target: { value: "  Local review 42  " } });
  fireEvent.click(screen.getByRole("button", { name: "Save pharmacy settings" }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce()); expect(onClose).toHaveBeenCalledOnce();
  expect(api.patch).toHaveBeenCalledWith("/pharmacy/locations/clinic/settings?organizationId=org", { enabled: false, inventoryMode: "tracked", expectedRevision: 0, reviewReference: "Local review 42" });
});
it("unlocks issuer administration for pharmacy settings owners and keeps it hidden for non-settings staff", async () => {
  const first = mount();
  await screen.findByRole("checkbox", { name: "Enable pharmacy at this location" });
  expect(screen.getByRole("button", { name: "Review issuer and licence details" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Designated billing PC" })).toBeInTheDocument();
  first.unmount();

  useAuthStore.setState({ user: { ...useAuthStore.getState().user!, role: "cashier", permissions: ["PHARMACY_VIEW_STOCK"] } });
  mount();
  await screen.findByRole("checkbox", { name: "Enable pharmacy at this location" });
  expect(screen.queryByRole("button", { name: "Review issuer and licence details" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Designated billing PC" })).not.toBeInTheDocument();
});

it("opens the existing branch PC settings for an owner without nesting forms or writing branch capability", async () => {
  useAuthStore.setState({ user: { ...useAuthStore.getState().user!, permissions: ["MANAGE_ORGANIZATION"] } });
  mount(); fireEvent.click(await screen.findByRole("button", { name: "Designated billing PC" }));
  const section = screen.getByRole("region", { name: "Designated pharmacy PC" }); expect(section.closest("form")).toBeNull();
  await waitFor(() => expect(api.get).toHaveBeenCalledWith("/pharmacy/locations/clinic/offline-device?organizationId=org", expect.anything()));
  expect(api.patch).not.toHaveBeenCalled();
});
it("loads and saves the whole branch billing-only setting with its current revision", async () => {
  vi.mocked(api.get).mockResolvedValue(response({ ...caps(3), inventoryMode: "billing_only" }));
  const onSaved = vi.fn(); mount(onSaved);
  expect(await screen.findByRole("combobox", { name: "Branch inventory mode" })).toHaveTextContent("Billing with batch details");
  fireEvent.change(screen.getByLabelText("Change note (optional)"), { target: { value: "Branch operating decision" } });
  fireEvent.click(screen.getByRole("button", { name: "Save pharmacy settings" }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
  expect(api.patch).toHaveBeenCalledWith(expect.any(String), { enabled: true, inventoryMode: "billing_only", expectedRevision: 3, reviewReference: "Branch operating decision" });
});
it("opens owner issuer review for the same branch without changing its capability or creating a location", async () => {
  useAuthStore.setState({ user: { ...useAuthStore.getState().user!, permissions: ["MANAGE_ORGANIZATION"] } });
  vi.mocked(api.get).mockImplementation(async url => response(String(url).includes("/tax-profile") ? null : caps()));
  mount(); fireEvent.click(await screen.findByRole("button", { name: "Review issuer and licence details" }));
  await waitFor(() => expect(api.get).toHaveBeenCalledWith("/pharmacy/locations/clinic/tax-profile?organizationId=org", expect.anything()));
  const issuer = screen.getByRole("form", { name: "Branch issuer and licence details" });
  expect(issuer.parentElement?.closest("form")).toBeNull(); expect(api.patch).not.toHaveBeenCalled();
});
it("opens invoice numbering in the existing owner settings without nesting forms or changing branch access", async () => {
  useAuthStore.setState({ user: { ...useAuthStore.getState().user!, permissions: ["MANAGE_ORGANIZATION"] } });
  vi.mocked(api.get).mockImplementation(async url => response(String(url).includes("/invoice-numbering") ? { organizationId: "org", locationId: "clinic", revision: 0,
    financialYear: "2026-27", configuration: null, nextNumber: null, preview: null } : caps()));
  mount(); fireEvent.click(await screen.findByRole("button", { name: "Configure invoice numbering" }));
  await screen.findByText("This branch currently uses system numbering.");
  expect(api.get).toHaveBeenCalledWith("/pharmacy/locations/clinic/invoice-numbering?organizationId=org", expect.anything());
  expect(screen.getByRole("form", { name: "Branch invoice numbering" }).parentElement?.closest("form")).toBeNull(); expect(api.patch).not.toHaveBeenCalled();
});
it("requires reload after a conflict and uses the refreshed revision for the next save", async () => {
  vi.mocked(api.patch).mockRejectedValueOnce({ response: { status: 409, data: { message: "Reload newer settings" } } });
  mount(); await screen.findByRole("checkbox", { name: "Enable pharmacy at this location" });
  fireEvent.change(screen.getByLabelText("Change note (optional)"), { target: { value: "Review 42" } }); fireEvent.click(screen.getByRole("button", { name: "Save pharmacy settings" }));
  await screen.findByText("Reload newer settings"); expect(screen.getByRole("button", { name: "Save pharmacy settings" })).toBeDisabled();
  vi.mocked(api.get).mockResolvedValue(response(caps(3)));
  fireEvent.click(screen.getByRole("button", { name: "Reload settings" })); await screen.findByRole("checkbox", { name: "Enable pharmacy at this location" });
  fireEvent.change(screen.getByLabelText("Change note (optional)"), { target: { value: "Review 43" } }); fireEvent.click(screen.getByRole("button", { name: "Save pharmacy settings" }));
  await waitFor(() => expect(api.patch).toHaveBeenCalledTimes(2));
  expect(vi.mocked(api.patch).mock.calls[1][1]).toMatchObject({ expectedRevision: 3 });
});
it("disables saving when settings are unavailable or malformed", async () => {
  vi.mocked(api.get).mockResolvedValue(response({ enabled: true })); mount();
  await screen.findByText("Settings unavailable"); expect(screen.getByRole("button", { name: "Save pharmacy settings" })).toBeDisabled();
  expect(api.patch).not.toHaveBeenCalled();
});
it("does not save after the effective account loses the settings permission", async () => {
  mount(); await screen.findByRole("checkbox", { name: "Enable pharmacy at this location" });
  fireEvent.change(screen.getByLabelText("Change note (optional)"), { target: { value: "Review 42" } });
  await act(async () => useAuthStore.setState({ user: { ...useAuthStore.getState().user!, permissions: [] } }));
  fireEvent.click(screen.getByRole("button", { name: "Save pharmacy settings" })); expect(api.patch).not.toHaveBeenCalled();
});

it("pauses a billing-only branch through the existing settings command before opening its physical count", async () => {
  useAuthStore.setState({ user: { ...useAuthStore.getState().user!, permissions: ["PHARMACY_MANAGE_SETTINGS", "MANAGE_MEDICINES"] } });
  let enabled = true;
  vi.mocked(api.get).mockImplementation(async url => response(String(url).includes("stock-reconciliation") ? { locationId: "clinic", snapshotHash: "a".repeat(64), revision: 4, products: [] } : { ...caps(enabled ? 3 : 4), inventoryMode: "billing_only", enabled }));
  vi.mocked(api.patch).mockImplementation(async () => { enabled = false; return response({ ...caps(4), inventoryMode: "billing_only", enabled }); });
  mount();
  expect(await screen.findByRole("button", { name: "Pause branch & count stock" })).toBeEnabled();
  fireEvent.change(screen.getByLabelText("Change note (optional)"), { target: { value: "Physical count review" } });
  fireEvent.click(screen.getByRole("button", { name: "Pause branch & count stock" }));
  await screen.findByRole("dialog", { name: "Reconcile physical stock" });
  expect(api.patch).toHaveBeenCalledWith(expect.any(String), { enabled: false, inventoryMode: "billing_only", expectedRevision: 3, reviewReference: "Physical count review" });
  await waitFor(() => expect(screen.getByRole("button", { name: "Close count" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Close count" }));
  await screen.findByRole("button", { name: "Count stock & enable tracking" });
  expect(api.patch).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("checkbox", { name: "Enable pharmacy at this location" })).not.toBeChecked();
});

it("keeps recovery accessible after a committed count has already changed the branch to tracked mode", async () => {
  useAuthStore.setState({ user: { ...useAuthStore.getState().user!, permissions: ["PHARMACY_MANAGE_SETTINGS", "MANAGE_MEDICINES"] } });
  sessionStorage.setItem(stockCountStorageKey(authScopeKey(useAuthStore.getState().user), "clinic"), "earlier-count-reference");
  vi.mocked(api.get).mockResolvedValue(response({ ...caps(4), inventoryMode: "tracked" }));
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "Check earlier physical count" }));
  await screen.findByRole("dialog", { name: "Reconcile physical stock" });
  expect(api.patch).not.toHaveBeenCalled();
});

it("opens pharmacist registrations for organization managers inside branch settings and returns on close", async () => {
  useAuthStore.setState({ user: { ...useAuthStore.getState().user!, permissions: ["MANAGE_ORGANIZATION"] } });
  vi.mocked(api.get).mockImplementation(async url => response(String(url).includes("/members") ? { members: [] } : caps()));
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "Pharmacist registrations" }));
  const dialog = await screen.findByRole("dialog", { name: "Pharmacist registrations" });
  expect(api.patch).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole("button", { name: "Close", exact: true }));
  await screen.findByRole("dialog", { name: "Pharmacy settings" });
});

it("enables outbound wholesale billing and sends wholesaleEnabled when toggled", async () => {
  const onSaved = vi.fn(), onClose = vi.fn();
  mount(onSaved, onClose);
  const wholesaleToggle = await screen.findByRole("checkbox", { name: "Enable outbound wholesale / B2B billing" });
  expect(wholesaleToggle).not.toBeChecked();
  fireEvent.click(wholesaleToggle);
  fireEvent.change(screen.getByLabelText("Change note (optional)"), { target: { value: "Wholesale 20B/21B check" } });
  fireEvent.click(screen.getByRole("button", { name: "Save pharmacy settings" }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
  expect(api.patch).toHaveBeenCalledWith("/pharmacy/locations/clinic/settings?organizationId=org", {
    enabled: true,
    wholesaleEnabled: true,
    inventoryMode: "tracked",
    expectedRevision: 0,
    reviewReference: "Wholesale 20B/21B check",
  });
});

it("keeps form controls accessible and offers direct issuer shortcut when saving wholesale fails with 409 GST eligibility error", async () => {
  useAuthStore.setState({ user: { ...useAuthStore.getState().user!, permissions: ["MANAGE_ORGANIZATION"] } });
  vi.mocked(api.get).mockImplementation(async url => response(String(url).includes("/tax-profile") ? null : caps()));
  vi.mocked(api.patch).mockRejectedValueOnce({
    response: { status: 409, data: { message: "Wholesale B2B GST invoicing requires a Regular GST registration (Composition and Unregistered profiles are ineligible)." } },
  });
  mount();
  const wholesaleToggle = await screen.findByRole("checkbox", { name: "Enable outbound wholesale / B2B billing" });
  fireEvent.click(wholesaleToggle);
  fireEvent.change(screen.getByLabelText("Change note (optional)"), { target: { value: "Enable wholesale" } });
  fireEvent.click(screen.getByRole("button", { name: "Save pharmacy settings" }));
  await screen.findByText("Branch issuer update required");
  expect(screen.getByRole("checkbox", { name: "Enable outbound wholesale / B2B billing" })).toBeChecked();
  fireEvent.click(screen.getByRole("button", { name: "Open issuer and licence details" }));
  await waitFor(() => expect(api.get).toHaveBeenCalledWith("/pharmacy/locations/clinic/tax-profile?organizationId=org", expect.anything()));
  expect(screen.getByRole("form", { name: "Branch issuer and licence details" })).toBeInTheDocument();
});

it("supports distributor-only branch mode (retailEnabled: false) and blocks disabling both retail and wholesale", async () => {
  vi.mocked(api.get).mockResolvedValue(response({ ...caps(1), retailEnabled: true, wholesaleEnabled: true }));
  vi.mocked(api.patch).mockResolvedValue(response({ ...caps(2), retailEnabled: false, wholesaleEnabled: true }));
  const onSaved = vi.fn();
  mount(onSaved);

  const retailToggle = await screen.findByRole("checkbox", { name: "Enable retail counter & clinical dispensing (B2C)" });
  const wholesaleToggle = screen.getByRole("checkbox", { name: "Enable outbound wholesale / B2B billing" });
  expect(retailToggle).toBeChecked();
  expect(wholesaleToggle).toBeChecked();

  // Disabling both retail and wholesale is blocked client-side
  fireEvent.click(retailToggle);
  fireEvent.click(wholesaleToggle);
  fireEvent.change(screen.getByLabelText("Change note (optional)"), { target: { value: "Review block both" } });
  fireEvent.click(screen.getByRole("button", { name: "Save pharmacy settings" }));
  expect(await screen.findByText(/Keep either retail counter\/clinical dispensing or outbound wholesale enabled/)).toBeInTheDocument();
  expect(api.patch).not.toHaveBeenCalled();

  // Re-enable wholesale only -> distributor-only mode saves retailEnabled: false
  fireEvent.click(wholesaleToggle);
  fireEvent.click(screen.getByRole("button", { name: "Save pharmacy settings" }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
  expect(api.patch).toHaveBeenCalledWith(
    "/pharmacy/locations/clinic/settings?organizationId=org",
    expect.objectContaining({ enabled: true, retailEnabled: false, inventoryMode: "tracked" }),
  );
});

it("saves a stock-only warehouse with tracked inventory and no sales channels", async () => {
  vi.mocked(api.get).mockResolvedValue(response({ ...caps(1), retailEnabled: true, wholesaleEnabled: true }));
  vi.mocked(api.patch).mockResolvedValue(response({ ...caps(2), retailEnabled: false, wholesaleEnabled: false }));
  const onSaved = vi.fn();
  mount(onSaved);
  fireEvent.click(await screen.findByRole("checkbox", { name: "Stock-only warehouse" }));
  expect(screen.queryByRole("checkbox", { name: /Enable outbound wholesale/ })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Change note (optional)"), { target: { value: "Warehouse operating review" } });
  fireEvent.click(screen.getByRole("button", { name: "Save pharmacy settings" }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
  expect(api.patch).toHaveBeenCalledWith("/pharmacy/locations/clinic/settings?organizationId=org", expect.objectContaining({
    stockOnly: true, retailEnabled: false, wholesaleEnabled: false, inventoryMode: "tracked",
  }));
});
