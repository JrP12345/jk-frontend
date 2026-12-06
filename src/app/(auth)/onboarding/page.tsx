"use client";

import { Suspense } from "react";
import { redirect, useSearchParams } from "next/navigation";
import { OrganizationSetupRequest } from "@/components/organization/OrganizationSetupRequest";
import { Spinner } from "@/components/ui";
import { useAuthStore } from "@/store/authStore";

function LoadingSetup() {
  return <div className="flex min-h-dvh items-center justify-center"><Spinner label="Loading setup" /></div>;
}

function OnboardingEntry() {
  const searchParams = useSearchParams();
  const { user, isLoading } = useAuthStore();
  if (isLoading) return <LoadingSetup />;
  if (user?.role === "root") redirect("/dashboard/organizations?create=1");
  return <OrganizationSetupRequest planKey={searchParams.get("plan") || ""} />;
}

export default function OnboardingPage() {
  return <Suspense fallback={<LoadingSetup />}><OnboardingEntry /></Suspense>;
}
