import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ConsultationsPage from "@/app/(dashboard)/dashboard/consultations/page";
import { ToastProvider } from "@/components/ui";
const fixture = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), push: vi.fn(), user: { id: "doctor", role: "doctor", organization_id: "org", permissions: ["VIEW_EHR", "VIEW_APPOINTMENTS", "MANAGE_CLINICAL_NOTES", "MANAGE_APPOINTMENTS"] } }));
vi.mock("@/lib/api", () => ({ default: { get: fixture.get, put: fixture.put } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: fixture.push }) }));
vi.mock("@/store/authStore", () => ({ useAuthStore: () => ({ user: fixture.user }) }));
vi.mock("@/store/locationStore", () => ({ useLocationStore: () => ({ activeLocationId: "branch" }) }));
vi.mock("@/hooks/useWorkflowPreferences", () => ({ useWorkflowPreferences: () => ({ preferences: { registration: "full", consultation: "full" }, loading: false }) }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });
describe("Consultation role loading", () => {
  it.each(["checked-in", "in-consultation"])("recovers from lost confirmation when the visit is %s", async status => {
    fixture.user.role = "doctor";
    const visit = { id: "visit", status: "confirmed", patientId: { id: "patient", name: "Scheduled patient" } };
    fixture.get.mockImplementation(async (path: string) => {
      if (path.includes("daily-summary")) return { data: { data: { appointments: 1, byStatus: {} } } };
      if (path === "/appointments/visit") return { data: { data: { ...visit, status } } };
      if (path.includes("status=confirmed")) return { data: { data: [visit] } };
      return { data: { data: [{ ...visit, status: "checked-in" }] } };
    });
    fixture.put.mockImplementation(async (_path, payload) => {
      if (payload.status === "in-consultation") throw new Error("Connection interrupted");
    });
    render(<ToastProvider><ConsultationsPage /></ToastProvider>);
    fireEvent.click(screen.getByRole("tab", { name: /Scheduled/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Start consultation" }));
    fireEvent.click(screen.getByRole("button", { name: "Mark arrival and start" }));

    if (status === "checked-in") {
      expect(await screen.findByText("Start the consultation from Waiting.")).toBeInTheDocument();
      expect(screen.getByRole("tab", { name: /Waiting/ })).toHaveAttribute("aria-selected", "true");
      expect(fixture.push).not.toHaveBeenCalled();
    } else {
      await waitFor(() => expect(fixture.push).toHaveBeenCalledWith("/dashboard/consultations/visit"));
    }
    expect(fixture.put.mock.calls).toEqual([
      ["/appointments/visit/status", { status: "checked-in" }],
      ["/appointments/visit/status", { status: "in-consultation" }],
    ]);
  });

  it("shows the waiting patient while dashboard counts are still loading", async () => {
    fixture.user.role = "doctor";
    fixture.get.mockImplementation(async (path: string) => {
      if (path.includes("daily-summary")) return new Promise(() => {});
      return { data: { data: [{ id: "visit", status: "checked-in", appointmentTime: new Date().toISOString(), patientId: { id: "patient", name: "Waiting patient" }, doctorId: { id: "doctor", name: "Assigned doctor" } }] } };
    });
    render(<ToastProvider><ConsultationsPage /></ToastProvider>);
    expect(await screen.findByRole("heading", { name: "Waiting patient" })).toBeInTheDocument();
    expect(fixture.get.mock.calls.some(([path]) => path.includes("daily-summary"))).toBe(true);
  });

  it.each(["doctor", "family_member"])("loads %s records without staff directory or patient selector access", async role => {
    fixture.user.role = role;
    fixture.get.mockImplementation(async (path: string) => {
      if (path.includes("/staff") || path.startsWith("/patients")) throw { response: { status: 403 } };
      return { data: { data: path.includes("daily-summary") ? { appointments: 1, byStatus: { "checked-in": 1 } } : [{ id: "visit", status: "checked-in", appointmentTime: new Date().toISOString(), patientId: { id: "patient", name: "Authorized patient" }, doctorId: { id: "doctor", name: "Assigned doctor" } }] }, headers: { "x-total-pages": "2" } };
    });
    render(<ToastProvider><ConsultationsPage /></ToastProvider>);
    expect(await screen.findByRole("heading", { name: "Authorized patient" })).toBeInTheDocument();
    await waitFor(() => expect(fixture.get).toHaveBeenCalled());
    expect(fixture.get.mock.calls.some(([path]) => path.includes("/staff") || path.startsWith("/patients"))).toBe(false);
    if (role === "family_member") expect(fixture.get.mock.calls.some(([path]) => path.includes("daily-summary"))).toBe(false);
  });
});
