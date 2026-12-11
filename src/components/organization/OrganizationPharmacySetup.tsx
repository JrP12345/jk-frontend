"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { RotateCw } from "lucide-react";
import { Alert, Badge, Button, Card, CardContent, CardHeader, CardTitle, LoadingState, Select } from "@/components/ui";
import { buttonClassName } from "@/components/ui/Button";
import { PharmacyCapabilitySettings } from "@/components/pharmacy/PharmacyCapabilitySettings";
import api from "@/lib/api";
import { authScopeKey } from "@/lib/authScope";
import { hasAnyPermission } from "@/lib/permissions";
import { validSingleChoice } from "@/lib/locationWorkflow";
import { useAuthStore } from "@/store/authStore";
import { organizationPath, type OrganizationRecord } from "@/services/organization.service";

interface Branch { id: string; name: string; isActive?: boolean; organizationId?: string; address?: string; city?: string; isPublished?: boolean }
type Section = "locations" | "subscription" | "configuration" | "members";
type Workspace = "inventory" | "counter" | "sales" | "appointments";
type BranchAction = "issuer" | "retail";
type SetupAction = { title: string; description: string; label?: string; section?: Section; branch?: BranchAction; workspace?: Workspace };

const setupSteps = {
  inactive: { title: "Organization suspended", description: "An authorized platform administrator can reactivate this organization." },
  subscription: { title: "Commercial access needs attention", description: "Review the subscription and access for this branch.", label: "Review subscription", section: "subscription" },
  modules: { title: "A required module is disabled", description: "Review the modules for this organization.", label: "Review modules", section: "configuration" },
  issuer: { title: "Set up billing details", description: "Enter the business details and licence forms for this branch.", label: "Review issuer", branch: "issuer" },
  enable_retail: { title: "Enable the retail counter", description: "Choose whether to bill from the catalogue or track stock and batches as you sell.", label: "Enable retail counter", branch: "retail" },
  optional_retail: { title: "Retail counter is off", description: "This branch uses stock or wholesale workflows. Retail setup is optional.", label: "Review branch settings", section: "locations" },
  counter_access: { title: "Counter access is missing", description: "Review the administrator's counter role and branch assignment.", label: "Review team access", section: "members" },
  counter_offline: { title: "Counter is assigned to an offline device", description: "Check the counter for the designated device and reconciliation status.", label: "Check counter", workspace: "counter" },
  product: { title: "Prepare a product for billing", description: "Add or import products in the catalogue. Check Counter setup for the remaining steps on the products you want to sell.", label: "Prepare first product", workspace: "inventory" },
  first_bill: { title: "Make your first bill", description: "A product is ready for the counter. Add it to a bill and choose a payment method.", label: "Open counter", workspace: "counter" },
  clinical_team: { title: "Assign a doctor to this location", description: "Add an active doctor and review their hours for this branch.", label: "Set up clinical team", section: "members" },
  first_visit: { title: "Run your first clinic visit", description: "Register or find a patient, check them in, and complete the consultation.", label: "Open appointments", workspace: "appointments" },
  diagnostics: { title: "Choose the diagnostic services for this branch", description: "Review the Laboratory and Radiology modules and configure the services you offer.", label: "Review modules", section: "configuration" },
  service_setup: { title: "Review this branch's services", description: "Choose the modules that apply to this location.", label: "Review modules", section: "configuration" },
  complete: { title: "First operation recorded", description: "Manage the branch or add staff when needed.", label: "Review team", section: "members" },
} satisfies Record<string, SetupAction>;
const pharmacyComplete: SetupAction = {
  title: "First bill recorded",
  description: "Open Sales & collections to find the saved bill, see its payments, and print it.",
  label: "View sales & collections",
  workspace: "sales",
};
type Step = keyof typeof setupSteps;
interface Props {
  organization: OrganizationRecord;
  initialBranchId?: string;
  onNavigate: (section: Section) => void;
  onOpenWorkspace?: (destination: Workspace, branchId: string) => void;
}

export function setupWorkspacePath(destination: Workspace, locationId: string) {
  const location = encodeURIComponent(locationId);
  return destination === "appointments" ? `/dashboard/appointments?setupLocationId=${location}`
    : `/dashboard/pharmacy?setup=${destination}&setupLocationId=${location}`;
}

export function OrganizationPharmacySetup(props: Props) {
  const user = useAuthStore(state => state.user);
  return <SetupProgress key={`${props.organization.id}:${authScopeKey(user)}:${props.initialBranchId || ""}`} {...props} />;
}

function SetupProgress({ organization, initialBranchId, onNavigate, onOpenWorkspace }: Props) {
  const user = useAuthStore(state => state.user);
  const manageable = hasAnyPermission(user, "MANAGE_ORGANIZATION");
  const canRead = manageable && hasAnyPermission(user, "VIEW_LOCATIONS", "MANAGE_LOCATIONS");
  const pharmacy = organization.workspaceProfile === "pharmacy";
  const [branches, setBranches] = useState<Branch[] | null>(null);
  const [branchId, setBranchId] = useState(initialBranchId || "");
  const [revision, setRevision] = useState(0);
  const [branchError, setBranchError] = useState(false);
  const [readiness, setReadiness] = useState<{ locationId: string; revision: number; step: Step } | null>(null);
  const [failed, setFailed] = useState("");
  const [branchAction, setBranchAction] = useState<BranchAction | null>(null);

  useEffect(() => {
    if (!canRead) return;
    const controller = new AbortController();
    void api.get(organizationPath("/onboarding/locations", organization.id), { signal: controller.signal }).then(response => {
      if (controller.signal.aborted) return;
      const rows: Branch[] = response.data?.data;
      if (!Array.isArray(rows) || rows.some(branch => !branch.id || branch.organizationId && branch.organizationId !== organization.id)) throw new Error("Invalid branch scope");
      const active = rows.filter(branch => branch.isActive !== false);
      setBranches(active);
      setBranchId(previous => validSingleChoice(active, branch => branch.id, previous));
      setBranchError(false);
    }).catch(() => { if (!controller.signal.aborted) setBranchError(true); });
    return () => controller.abort();
  }, [canRead, organization.id, revision]);

  const selected = branches?.find(branch => branch.id === branchId);
  const selectedId = selected?.id;
  useEffect(() => {
    if (!canRead || !selectedId) return;
    const controller = new AbortController();
    void api.get(organizationPath(`/onboarding/locations/${encodeURIComponent(selectedId)}/readiness`, organization.id), { signal: controller.signal }).then(response => {
      if (controller.signal.aborted) return;
      const row = response.data?.data;
      if (row?.organizationId !== organization.id || row.locationId !== selectedId ||
        row.profile !== (pharmacy ? "pharmacy" : "clinic") || typeof row.step !== "string" || !Object.hasOwn(setupSteps, row.step)) throw new Error("Readiness could not be verified");
      setReadiness({ locationId: selectedId, revision, step: row.step as Step });
    }).catch(() => { if (!controller.signal.aborted) setFailed(selectedId); });
    return () => controller.abort();
  }, [canRead, selectedId, organization.id, pharmacy, revision]);

  if (!canRead) return null;
  function refresh() { setFailed(""); setBranchError(false); setRevision(value => value + 1); }
  const step = readiness?.locationId === selectedId && readiness?.revision === revision ? readiness.step : undefined;
  const action: SetupAction | undefined = step === "complete" && pharmacy && hasAnyPermission(user, "PHARMACY_VIEW_SALES", "MANAGE_ORGANIZATION")
    ? pharmacyComplete
    : step ? setupSteps[step] : undefined;
  const { section, workspace, branch, label } = action || {};
  const canFollowSection = section === "subscription" ? hasAnyPermission(user, "MANAGE_BILLING")
    : section === "members" ? hasAnyPermission(user, "VIEW_STAFF", "MANAGE_STAFF") : Boolean(section);

  return <Card>
    <CardHeader className="flex flex-row items-center justify-between gap-3">
      <CardTitle as="h2">{pharmacy ? "Pharmacy setup" : "Branch setup"}</CardTitle>
      <Button variant="outline" size="sm" aria-label="Refresh branch setup" onClick={refresh} icon={<RotateCw className="h-4 w-4" />} />
    </CardHeader>
    <CardContent className="space-y-4">
      <Badge variant="success" size="sm">Workspace created</Badge>
      {branchError ? <Alert variant="error" title="Branches could not be loaded" action={<Button size="sm" onClick={refresh}>Retry</Button>}>Check your connection and try again.</Alert>
        : !branches ? <LoadingState label="Loading branches" /> : !branches.length
          ? <Alert title="Add an active branch" action={<Button onClick={() => onNavigate("locations")}>Open locations</Button>}>Setup continues once this organization has a branch.</Alert>
          : branches.length > 1 && <Select label={pharmacy ? "Review pharmacy branch" : "Review branch"} value={branchId}
            options={[{ value: "", label: "Choose a branch" }, ...branches.map(item => ({ value: item.id, label: item.name }))]}
            onChange={event => { setBranchId(event.target.value); setFailed(""); }} />}
      {selected && !branchError && <section className="space-y-3 rounded-lg border border-border p-3 sm:p-4" aria-live="polite">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm text-text-secondary">{selected.name}</p>
          {selected.isPublished !== undefined && <Badge variant="neutral" size="sm">{selected.isPublished ? "Public page published" : "Public page hidden"}</Badge>}
        </div>
        {failed === selected.id ? <Alert variant="error" title="Branch checks unavailable" action={<Button size="sm" onClick={refresh}>Retry</Button>}>
          Readiness could not be verified.
        </Alert> : !action ? <LoadingState label="Checking branch readiness" /> : <>
          <h3 className="font-semibold text-text">{action.title}</h3>
          <p className="text-sm text-text-secondary">{action.description}</p>
          {section && canFollowSection && <Button size="sm" onClick={() => onNavigate(section)}>{label}</Button>}
          {section && !canFollowSection && <p className="text-sm text-text-secondary">Ask an administrator with access to this setting.</p>}
          {branch && <Button size="sm" onClick={() => setBranchAction(branch)}>{label}</Button>}
          {workspace && (onOpenWorkspace
            ? <Button size="sm" onClick={() => onOpenWorkspace(workspace, selected.id)}>{label}</Button>
            : <Link className={buttonClassName({ size: "sm" })} href={setupWorkspacePath(workspace, selected.id)}>{label}</Link>)}
        </>}
      </section>}
      {branchAction && selected && <PharmacyCapabilitySettings location={selected} organizationId={organization.id} setupAction={branchAction}
        setupIssuerDefaults={{ legalName: organization.name, address: selected.address || "", city: selected.city || organization.city }}
        onClose={() => { setBranchAction(null); refresh(); }} onSaved={() => {}} />}
    </CardContent>
  </Card>;
}
