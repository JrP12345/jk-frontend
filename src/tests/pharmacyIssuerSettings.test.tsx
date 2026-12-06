import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import api from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { PharmacyIssuerSettings } from "@/components/pharmacy/PharmacyIssuerSettings";
import { parsePharmacyIssuer } from "@/lib/pharmacyIssuer";
import { datePickerInput } from "./datePickerTestUtils";

vi.mock("@/lib/api", () => ({ default: { get: vi.fn(), put: vi.fn() } }));
const profile = (locationId = "branch-a", revision = 1) => ({ organizationId: "org", locationId, revision, registration: "regular", legalName: "Recorded issuer", address: "Recorded branch address", stateCode: "27", gstin: "27ABCDE1234F1Z5", drugLicenceNumbers: ["REVIEWED-LICENCE"], drugLicences: [{ formType: "20", number: "REVIEWED-LICENCE", validUntil: "2099-12-31", stateCode: "27", status: "active" }], authorisedSignatory: "Recorded signatory", reviewReference: "Actual professional review 42", pricesIncludeTax: true, electronicReportingRequired: false, minimumHsnDigits: 6, issueSupported: true });
const response = (data: unknown) => ({ data: { data } });
const busy = vi.fn();
const form = (locationId = "branch-a") => <PharmacyIssuerSettings locationId={locationId} organizationId="org" onBusyChange={busy} />;
beforeEach(() => {
  vi.clearAllMocks();
  useAuthStore.setState({ user: { id: "owner", name: "Owner", role: "admin", email: "owner@example.test", organization_id: "org", permissions: ["MANAGE_ORGANIZATION"] } });
  vi.mocked(api.get).mockResolvedValue(response(profile()));
  vi.mocked(api.put).mockImplementation(async (_url, input) => response({ ...profile(), ...(input as object), revision: 2 }));
});
it("loads the actual branch details without silently saving or enabling access", async () => {
  render(form()); await screen.findByDisplayValue("Recorded issuer");
  expect(api.get).toHaveBeenCalledWith("/pharmacy/locations/branch-a/tax-profile?organizationId=org", expect.objectContaining({ signal: expect.any(AbortSignal) }));
  expect(screen.getByRole("button", { name: "Save branch issuer details" })).toBeDisabled(); expect(api.put).not.toHaveBeenCalled();
});
it("uses structured licence details for the printed number without requiring duplicate entry", async () => {
  vi.mocked(api.get).mockResolvedValue(response({
    ...profile(), drugLicenceNumbers: ["OLDER-PRINTED-REF", "MH-20-100"],
    drugLicences: [{ formType: "20", number: "MH-20-100", validUntil: "2099-12-31", stateCode: "27", status: "active" }],
  }));
  render(form()); await screen.findByDisplayValue("Recorded issuer");
  fireEvent.click(screen.getByRole("button", { name: "Licences" }));
  fireEvent.change(screen.getByLabelText("Licence number"), { target: { value: "MH-20-101" } });
  fireEvent.click(screen.getByRole("button", { name: "Add form licence" }));
  fireEvent.change(screen.getAllByLabelText("Licence number")[1], { target: { value: "MH-21-101" } });
  const save = screen.getByRole("button", { name: "Save branch issuer details" });
  fireEvent.click(screen.getByRole("checkbox", { name: "I confirm these branch details and the actual review reference" }));
  expect(save).toBeDisabled();
  fireEvent.change(datePickerInput(screen.getAllByLabelText("Valid until")[1]), { target: { value: "2099-12-31" } });
  fireEvent.click(screen.getByRole("checkbox", { name: "I confirm these branch details and the actual review reference" }));
  fireEvent.click(save);
  await screen.findByText(/Reviewed branch issuer details saved/);
  expect(vi.mocked(api.put).mock.calls[0][1]).toMatchObject({
    drugLicenceNumbers: ["MH-20-101", "MH-21-101", "OLDER-PRINTED-REF"],
    drugLicences: [expect.objectContaining({ number: "MH-20-101", stateCode: "27" }), expect.objectContaining({ number: "MH-21-101", validUntil: "2099-12-31", stateCode: "27" })],
  });
});
it("saves reviewed values against the loaded revision and excludes response metadata", async () => {
  render(form()); await screen.findByDisplayValue("Recorded issuer");
  fireEvent.change(screen.getByLabelText("Issuer review reference *"), { target: { value: "  Actual review 43  " } });
  fireEvent.click(screen.getByRole("checkbox", { name: "I confirm these branch details and the actual review reference" }));
  fireEvent.click(screen.getByRole("button", { name: "Save branch issuer details" }));
  await screen.findByText("Reviewed branch issuer details saved. Pharmacy access is configured separately.");
  const payload = vi.mocked(api.put).mock.calls[0][1] as Record<string, unknown>;
  expect(payload).toMatchObject({ expectedRevision: 1, reviewReference: "Actual review 43", drugLicenceNumbers: ["REVIEWED-LICENCE"] });
  for (const key of ["organizationId", "locationId", "revision", "issueSupported", "confirmedBy", "confirmedAt"]) expect(payload).not.toHaveProperty(key);
  expect(busy.mock.calls.map(([value]) => value)).toEqual([true, false]);
});
it("opens licences and keeps the draft editable when structured licence details are rejected", async () => {
  vi.mocked(api.put).mockRejectedValueOnce({ response: { status: 409, data: {
    message: "At least one structured seller drug licence (formType, number, stateCode, and validity date) is required in licensed pharmacy mode",
  } } });
  render(form());
  await screen.findByDisplayValue("Recorded issuer");
  fireEvent.change(screen.getByLabelText("Issuer review reference *"), { target: { value: "Updated review" } });
  fireEvent.click(screen.getByRole("checkbox", { name: "I confirm these branch details and the actual review reference" }));
  fireEvent.click(screen.getByRole("button", { name: "Save branch issuer details" }));
  expect(await screen.findByText(/licence entry with a form type, licence number, state code and validity date/)).toBeVisible();
  expect(screen.getByRole("button", { name: "Add form licence" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "Issuer & GST" }));
  expect(screen.getByDisplayValue("Updated review")).toBeEnabled();
});
it("requires reload after an uncertain save and uses the subsequently confirmed revision", async () => {
  vi.mocked(api.put).mockRejectedValueOnce(new Error("Connection lost")); render(form()); await screen.findByDisplayValue("Recorded issuer");
  fireEvent.click(screen.getByRole("checkbox", { name: "I confirm these branch details and the actual review reference" })); fireEvent.click(screen.getByRole("button", { name: "Save branch issuer details" }));
  await screen.findByText("Save outcome is uncertain. Reload the branch details before another save."); expect(screen.getByRole("button", { name: "Save branch issuer details" })).toBeDisabled();
  vi.mocked(api.get).mockResolvedValue(response(profile("branch-a", 2))); fireEvent.click(screen.getByRole("button", { name: "Reload issuer details" })); await screen.findByDisplayValue("Recorded issuer");
  fireEvent.click(screen.getByRole("checkbox", { name: "I confirm these branch details and the actual review reference" })); fireEvent.click(screen.getByRole("button", { name: "Save branch issuer details" }));
  await waitFor(() => expect(api.put).toHaveBeenCalledTimes(2)); expect(vi.mocked(api.put).mock.calls[1][1]).toMatchObject({ expectedRevision: 2 });
});
it("clears branch details immediately and ignores a late previous-branch response", async () => {
  let resolve!: (value: unknown) => void; vi.mocked(api.get).mockImplementationOnce(() => new Promise(yes => { resolve = yes; }));
  const view = render(form()); vi.mocked(api.get).mockResolvedValue(response({ ...profile("branch-b"), legalName: "Second issuer" })); view.rerender(form("branch-b"));
  await screen.findByDisplayValue("Second issuer"); await act(async () => resolve(response(profile())));
  expect(screen.queryByDisplayValue("Recorded issuer")).not.toBeInTheDocument(); expect(screen.getByDisplayValue("Second issuer")).toBeInTheDocument();
});
it("clears private details when account authority is revoked", async () => {
  render(form()); await screen.findByDisplayValue("Recorded issuer"); await act(async () => useAuthStore.setState({ user: { ...useAuthStore.getState().user!, permissions: [] } }));
  expect(screen.queryByDisplayValue("Recorded issuer")).not.toBeInTheDocument(); expect(screen.getByRole("button", { name: "Save branch issuer details" })).toBeDisabled(); expect(api.put).not.toHaveBeenCalled();
});
it("retains unsupported actual requirements and reports that document issue is blocked", async () => {
  vi.mocked(api.put).mockImplementation(async (_url, input) => response({ ...profile(), ...(input as object), revision: 2, issueSupported: false })); render(form()); await screen.findByDisplayValue("Recorded issuer");
  fireEvent.click(screen.getByRole("checkbox", { name: "This issuer requires electronic invoice reporting" })); fireEvent.click(screen.getByRole("checkbox", { name: "I confirm these branch details and the actual review reference" })); fireEvent.click(screen.getByRole("button", { name: "Save branch issuer details" }));
  await screen.findByText("Details saved. Document issue is blocked by the declared pricing or electronic-reporting requirements.");
});
it.each(["branch", "organization", "support flag"])("rejects an issuer response with a different %s", kind => {
  const value = { ...profile(), ...(kind === "branch" ? { locationId: "branch-b" } : kind === "organization" ? { organizationId: "foreign" } : { issueSupported: false }) };
  expect(() => parsePharmacyIssuer(value, "branch-a", "org")).toThrow(/does not match/);
});

it("supports Schedule K Item 5 clinic RMP dispensary mode without Form 20/21 licences", async () => {
  vi.mocked(api.get).mockResolvedValue(response(profile()));
  render(form());
  await screen.findByDisplayValue("Recorded issuer");

  const modeSelect = screen.getByRole("combobox", { name: "Dispensary licensing mode" });
  const hiddenMode = document.getElementById(modeSelect.id.replace(/-trigger$/, ""))!;
  fireEvent.change(hiddenMode, { target: { value: "schedule_k_practitioner" } });

  fireEvent.change(screen.getByLabelText("Medical Practitioner Reg No (NMC / State Council) *"), { target: { value: "KMC-98765" } });
  fireEvent.change(screen.getByLabelText(/Schedule K \/ clinic notes/), { target: { value: "" } });
  fireEvent.click(screen.getByRole("checkbox", { name: "I confirm these branch details and the actual review reference" }));
  fireEvent.click(screen.getByRole("button", { name: "Save branch issuer details" }));

  await screen.findByText(/Reviewed branch issuer details saved/);
  const payload = vi.mocked(api.put).mock.calls[0][1] as Record<string, unknown>;
  expect(payload).toMatchObject({
    dispensaryMode: "schedule_k_practitioner",
    medicalPractitionerRegNo: "KMC-98765",
    drugLicenceNumbers: ["Schedule K Item 5 - RMP Reg KMC-98765"],
    drugLicences: [],
  });
  expect(payload.wholesaleDrugLicenceNumbers).toBeUndefined();
});

it("clears stale structured drugLicences when switching from a licensed branch to Schedule K mode", async () => {
  vi.mocked(api.get).mockResolvedValue(
    response({
      ...profile(),
      drugLicences: [{ formType: "20", number: "MH-20-100", validUntil: "2099-12-31", stateCode: "27", status: "active" }],
    }),
  );
  render(form());
  await screen.findByDisplayValue("MH-20-100");
  const modeSelect = screen.getByRole("combobox", { name: "Dispensary licensing mode" });
  const hiddenMode = document.getElementById(modeSelect.id.replace(/-trigger$/, ""))!;
  fireEvent.change(hiddenMode, { target: { value: "schedule_k_practitioner" } });
  fireEvent.change(screen.getByLabelText("Medical Practitioner Reg No (NMC / State Council) *"), { target: { value: "KMC-55555" } });
  fireEvent.click(screen.getByRole("checkbox", { name: "I confirm these branch details and the actual review reference" }));
  fireEvent.click(screen.getByRole("button", { name: "Save branch issuer details" }));
  await screen.findByText(/Reviewed branch issuer details saved/);
  const payload = vi.mocked(api.put).mock.calls[0][1] as Record<string, unknown>;
  expect(payload.drugLicences).toEqual([]);
});

it("captures mid-year Composition to Regular ITC-01 transition metadata when changing registration", async () => {
  Element.prototype.scrollIntoView = vi.fn();
  vi.mocked(api.get).mockResolvedValue(response({ ...profile(), registration: "composition", gstin: "27ABCDE1234F1Z5" }));
  render(form());
  await screen.findByDisplayValue("Recorded issuer");

  const regCombo = screen.getByRole("combobox", { name: "GST registration *" });
  fireEvent.click(regCombo);
  fireEvent.click(await screen.findByRole("option", { name: "Regular" }));

  fireEvent.change(await screen.findByLabelText("GST ITC-01 claim ref (if Composition → Regular)"), { target: { value: "ITC01-2026-09" } });
  fireEvent.change(screen.getByLabelText("Opening stock value (INR)"), { target: { value: "1250" } });
  fireEvent.click(screen.getByRole("checkbox", { name: "I confirm these branch details and the actual review reference" }));
  fireEvent.click(screen.getByRole("button", { name: "Save branch issuer details" }));

  await screen.findByText(/Reviewed branch issuer details saved/);
  const payload = vi.mocked(api.put).mock.calls[0][1] as Record<string, unknown>;
  expect(payload).toMatchObject({
    registration: "regular",
    itc01ClaimReference: "ITC01-2026-09",
    openingStockValuePaise: 125000,
  });
});

it("retains Rule 138 statutory E-Way Bill thresholds and dispatch checks even when API integration is disabled", async () => {
  vi.mocked(api.get).mockResolvedValue(
    response({
      ...profile(),
      registration: "regular",
      gstin: "24AAACE1234F1Z5",
      stateCode: "24",
      drugLicences: [{ ...profile().drugLicences[0], stateCode: "24" }],
      complianceConfig: {
        eInvoiceMode: "manual_portal",
        eWayBillEnabled: false,
        eWayBillMode: "none",
        eWayInterstateThresholdPaise: 5000000,
        eWayIntrastateThresholdPaise: 5000000,
        enforceEwbBeforeDispatch: true,
      },
    }),
  );
  render(form());
  await screen.findByDisplayValue("Recorded issuer");

  expect(screen.getByText(/API integration disabled/i)).not.toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "E-invoice & E-way Bill" }));
  expect(screen.getByText(/API integration disabled/i)).toBeVisible();
  const intraInput = screen.getByLabelText("Intra-state threshold (INR)");
  fireEvent.change(intraInput, { target: { value: "100000" } });
  fireEvent.click(screen.getByRole("checkbox", { name: "I confirm these branch details and the actual review reference" }));
  fireEvent.click(screen.getByRole("button", { name: "Save branch issuer details" }));

  await screen.findByText(/Reviewed branch issuer details saved/);
  const payload = vi.mocked(api.put).mock.calls[0][1] as { complianceConfig: Record<string, unknown> };
  expect(payload.complianceConfig.eWayBillEnabled).toBe(false);
  expect(payload.complianceConfig.eWayIntrastateThresholdPaise).toBe(10000000);
  expect(payload.complianceConfig.enforceEwbBeforeDispatch).toBe(true);
});
