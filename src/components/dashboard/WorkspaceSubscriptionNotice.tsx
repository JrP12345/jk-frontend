"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Alert } from "@/components/ui";
import api from "@/lib/api";

export function WorkspaceSubscriptionNotice({ organizationId, canManage }: { organizationId: string; canManage: boolean }) {
  const [status, setStatus] = useState("");

  useEffect(() => {
    const request = new AbortController();
    function read() {
      void api.get("/billing/workspace-status", { signal: request.signal }).then(({ data }) => {
        if (!request.signal.aborted && data?.data?.organizationId === organizationId) setStatus(data.data.status);
      }).catch(() => { /* Keep the dashboard usable if the status check is unavailable. */ });
    }
    read();
    window.addEventListener("focus", read);
    return () => {
      request.abort();
      window.removeEventListener("focus", read);
    };
  }, [organizationId]);

  if (status !== "expired") return null;
  return <Alert variant="warning" title="Organization subscription expired">
    <p>New activity that requires an active plan is paused.</p>
    {canManage
      ? <Link href="/dashboard/settings/billing" className="mt-1 inline-flex min-h-11 items-center font-medium text-accent underline">Review subscription</Link>
      : <p>Contact your organization administrator to restore access.</p>}
  </Alert>;
}
