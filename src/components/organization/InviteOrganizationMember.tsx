"use client";

import { useEffect, useRef, useState } from "react";
import api from "@/lib/api";
import { Alert, Button, Input, Select, useToast } from "@/components/ui";
import Modal from "@/components/queue/QueueDialog";
import { authScopeKey } from "@/lib/authScope";
import { useAuthStore } from "@/store/authStore";
import { organizationPath } from "@/services/organization.service";
import { isPharmacyWorkspace } from "@/lib/workspaceProfile";

export function InviteOrganizationMember({ organizationId, workspaceProfile, onClose }: { organizationId: string; workspaceProfile?: "clinic" | "pharmacy"; onClose: () => void }) {
  const { user } = useAuthStore();
  const pharmacyOnly = workspaceProfile ? workspaceProfile === "pharmacy" : organizationId === user?.organization_id && isPharmacyWorkspace(user);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState(pharmacyOnly ? "pharmacist" : "nurse");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const context = `${organizationId}:${authScopeKey(user)}`;
  const currentContext = useRef(context);
  useEffect(() => { currentContext.current = context; return () => { currentContext.current = ""; }; }, [context]);
  const { toast } = useToast();

  return <Modal open onClose={() => { if (!busy) onClose(); }} title="Invite organization member" description="Send a link to create a staff account. Use an email address that is new to Ekavyu." size="md" busy={busy} footer={<><Button variant="outline" disabled={busy} onClick={onClose}>Cancel</Button><Button type="submit" form="invite-organization-member" loading={busy}>Send invitation</Button></>}>
    <form id="invite-organization-member" className="space-y-4" onSubmit={async (event) => {
      event.preventDefault();
      if (busy) return;
      const submittedContext = context;
      setBusy(true); setError("");
      try {
        await api.post(organizationPath("/onboarding/invitations", organizationId), { email: email.trim().toLowerCase(), role });
        if (currentContext.current !== submittedContext || authScopeKey(useAuthStore.getState().user) !== authScopeKey(user)) return;
        toast({ title: "Invitation queued", description: "The email link expires in 48 hours. Membership appears after acceptance.", variant: "success" });
        onClose();
      } catch (err: unknown) {
        if (currentContext.current === submittedContext) setError((err as { response?: { data?: { message?: string } } }).response?.data?.message || "Invitation could not be sent. Please retry.");
      } finally { if (currentContext.current === submittedContext) setBusy(false); }
    }}>
      {error && <Alert variant="error" title="Invitation failed">{error}</Alert>}
      <Input label="Email" type="email" required value={email} onChange={event => setEmail(event.target.value)} disabled={busy} />
      <Select label="Role" value={role} onChange={event => setRole(event.target.value)} disabled={busy} options={(pharmacyOnly ? ["admin", "pharmacist", "cashier"] : ["admin", "doctor", "receptionist", "nurse", "lab_tech", "pharmacist", "cashier"]).map(value => ({ value, label: value.replaceAll("_", " ") }))} />
      <p className="text-sm text-text-muted">{pharmacyOnly ? "Once they accept, open Members to assign branch access. Review pharmacist registration before restricted supply." : "Once they accept, open Members to review branch access. Complete the clinical profile and assignments for doctors and receptionists."}</p>
    </form>
  </Modal>;
}
