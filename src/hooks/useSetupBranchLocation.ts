"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useLocationStore } from "@/store/locationStore";

export function useSetupBranchLocation(locationId: string | null, workspacePath: string) {
  const router = useRouter();
  const { locations, activeLocationId, isLoaded, error, setActiveLocation, fetchLocations } = useLocationStore();
  const location = locations.find(item => item.id === locationId);
  const applied = useRef<string | null>(null);
  useEffect(() => {
    if (!locationId) { applied.current = null; return; }
    if (!isLoaded && !error) void fetchLocations();
    if (!location) return;
    if (applied.current !== location.id) {
      applied.current = location.id;
      if (activeLocationId !== location.id) setActiveLocation(location.id);
    } else if (activeLocationId !== location.id) {
      router.replace(workspacePath);
    }
  }, [locationId, location, activeLocationId, setActiveLocation, fetchLocations, isLoaded, error, router, workspacePath]);
  return { location, ready: Boolean(location && location.id === activeLocationId), unavailable: Boolean(locationId && !location && (isLoaded || error)) };
}
