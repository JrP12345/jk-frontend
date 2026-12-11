"use client";
import Link from "next/link";
import { useAuthStore } from "@/store/authStore";
import { hasAnyPermission } from "@/lib/permissions";
import { hasPharmacySettingsAccess, isCounterSalesUser, pharmacyEntryPermissions } from "@/lib/pharmacyCapabilities";
export function PharmacyHome() {
  const user = useAuthStore(state => state.user);
  const owner = hasPharmacySettingsAccess(user);
  const counterOnly = isCounterSalesUser(user);
  return <section aria-label="Pharmacy workspace" className="mx-auto max-w-4xl space-y-5 p-4 sm:p-6">
    <h1 className="text-2xl font-semibold">{counterOnly ? "Counter sales" : "Pharmacy workspace"}</h1>
    <div className="grid gap-3 sm:grid-cols-2">
      {hasAnyPermission(user, ...pharmacyEntryPermissions) && <Link className="rounded-xl border border-border bg-surface p-4 font-medium" href="/dashboard/pharmacy">{counterOnly ? "Open counter sales" : "Open pharmacy"}</Link>}
      {!counterOnly && hasAnyPermission(user, "MANAGE_LOCATIONS", "VIEW_LOCATIONS") && <Link className="rounded-xl border border-border bg-surface p-4 font-medium" href="/dashboard/locations">Review branch issuer, licences and pharmacy access</Link>}
      {hasAnyPermission(user, "MANAGE_STAFF", "VIEW_STAFF") && <Link className="rounded-xl border border-border bg-surface p-4 font-medium" href="/dashboard/staff">Manage staff and branch permissions</Link>}
      {hasAnyPermission(user, "MANAGE_BILLING", "MANAGE_ORGANIZATION") && <Link className="rounded-xl border border-border bg-surface p-4 font-medium" href="/dashboard/settings/billing">Review subscription and trial</Link>}
    </div>
    {owner && <p className="text-sm text-text-secondary">In Locations, review the issuer and licences for each branch, then choose its sales channels and inventory mode. Assign staff to the branches where they work.</p>}
  </section>;
}
