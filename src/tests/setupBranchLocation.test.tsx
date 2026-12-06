import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useSetupBranchLocation } from "@/hooks/useSetupBranchLocation";
import { useLocationStore } from "@/store/locationStore";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const initial = useLocationStore.getState();
afterEach(() => {
  useLocationStore.setState(initial);
  router.replace.mockReset();
});

it("synchronizes the setup branch once and leaves setup when the user changes branches", async () => {
  useLocationStore.setState({
    activeLocationId: "branch-b",
    isLoaded: true,
    locations: [{ id: "branch-a", name: "Branch A" }, { id: "branch-b", name: "Branch B" }],
  });
  const { result } = renderHook(() => useSetupBranchLocation("branch-a", "/dashboard/pharmacy"));
  await waitFor(() => expect(result.current.ready).toBe(true));
  expect(useLocationStore.getState().activeLocationId).toBe("branch-a");
  act(() => useLocationStore.getState().setActiveLocation("branch-b"));
  expect(result.current.ready).toBe(false);
  expect(useLocationStore.getState().activeLocationId).toBe("branch-b");
  expect(router.replace).toHaveBeenCalledWith("/dashboard/pharmacy");
});

it("leaves a foreign branch unavailable without selecting it", () => {
  useLocationStore.setState({ isLoaded: true, activeLocationId: "branch-a", locations: [{ id: "branch-a", name: "Branch A" }] });
  const { result } = renderHook(() => useSetupBranchLocation("foreign", "/dashboard/appointments"));
  expect(result.current.unavailable).toBe(true);
  expect(result.current.ready).toBe(false);
  expect(useLocationStore.getState().activeLocationId).toBe("branch-a");
});
