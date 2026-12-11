"use client";

import { useAuthStore } from "@/store/authStore";
import { organizationWorkspaceUrl } from "@/services/organization.service";
import { Sidebar, Button, Spinner, Dropdown, Avatar, useToast, EkavyuLogo, EkavyuIcon, Select, Badge, cn, ModeSwitcher, LogoLoader } from "@/components/ui";
import { useSwipeGesture } from "@/hooks/useSwipeGesture";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import StaffWorkspaceSwitcher from "@/components/auth/StaffWorkspaceSwitcher";
import { useRouter, usePathname } from "next/navigation";
import { useState, useEffect, useRef } from "react";
import { hasRoutePermission } from "@/lib/routePermissions";
import { orderNavigation } from "@/lib/navigationOrder";
import { isPharmacyWorkspace, pharmacyWorkspaceRoute } from "@/lib/workspaceProfile";
import { isCounterSalesUser } from "@/lib/pharmacyCapabilities";
import { isFocusedCounterWorkspace } from "@/lib/workspaceEntry";
import { getDisabledRouteModule, requiresTenantModules } from "@/lib/routeModules";
import dynamic from "next/dynamic";
import { useOverlayFocus } from "@/hooks/useOverlayFocus";
import { useModuleStore } from "@/store/moduleStore";
import { useLocationStore } from "@/store/locationStore";
import { useWorkflowPreferences } from "@/hooks/useWorkflowPreferences";
import { hasAnyPermission } from "@/lib/permissions";
import { WorkspaceSubscriptionNotice } from "@/components/dashboard/WorkspaceSubscriptionNotice";
import { OfflineStatusBanner } from "@/components/clinical/OfflineStatusBanner";
import { MobileBottomNav } from "@/components/dashboard";
import { useTrafficTracker } from "@/hooks/useTrafficTracker";
import DashboardLoading from "./loading";
import { PharmacySkeleton } from "@/components/pharmacy/PharmacySkeleton";
import { WorkspacePageNavigationProvider, useWorkspacePageNavigation } from "@/components/dashboard/WorkspacePageNavigation";
import AICopilotLauncher from "@/components/ai/AICopilotLauncher";
import { getAvatarInitials } from "@/components/ui/Avatar";
import { LayoutDashboard, Calendar, User, CreditCard, Bell, BarChart3, Building2, Users, FileText, Video, FlaskConical, Image as ImageIcon, Pill, Receipt, ShieldCheck, ClipboardList, Clock, MessageSquare, Settings, Activity, ChevronLeft, ChevronRight, Menu, X, LogOut, Lock } from "lucide-react";

const AuthenticatorEnrollment = dynamic(() => import("@/components/auth/AuthenticatorEnrollment").then(module => module.AuthenticatorEnrollment));

interface NavItem {
  section: string;
  label: string;
  href: string;
  icon: React.ReactNode;
  moduleKey?: string;
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return <WorkspacePageNavigationProvider><DashboardShell>{children}</DashboardShell></WorkspacePageNavigationProvider>;
}
function DashboardShell({ children }: { children: React.ReactNode }) {
  const workspaceNavigation = useWorkspacePageNavigation();
  const { user, logout, stopImpersonation, checkAuth, isLoading, isLoggingOut, authError } = useAuthStore();
  const router = useRouter();
  const pathname = usePathname();
  // Reduce pharmacy page gutters while keeping the standard dashboard navigation.
  const compactPharmacy = pathname === "/dashboard/pharmacy" && (!user || isPharmacyWorkspace(user) || isCounterSalesUser(user));
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const drawerGesture = useSwipeGesture({ axis: "x", direction: "left", enabled: mobileMenuOpen, mediaQuery: "(max-width: 1023px)", onSwipe: () => setMobileMenuOpen(false) });
  const [isExiting, setIsExiting] = useState(false);
  const drawerRef = useRef<HTMLDivElement>(null);
  useOverlayFocus(mobileMenuOpen, drawerRef, () => setMobileMenuOpen(false));
  const { locations: headerLocations, fetchLocations, activeLocationId, setActiveLocation } = useLocationStore();
  const { preferences: workflowPreferences, loading: workflowPreferencesLoading } = useWorkflowPreferences();
  const { toast } = useToast();
  const { isLoaded: modulesLoaded, fetchModules, isModuleEnabled } = useModuleStore();

  const isImpersonating = Boolean(user?.impersonatedBy && user.impersonatedBy.id);
  const isRootAdmin = user?.role === "root" && !isImpersonating;

  // Track site traffic & location attribution asynchronously
  useTrafficTracker(activeLocationId || undefined, user?.organization_id);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    // Only fetch locations if the user is operating within a location/tenant workspace
    if (!isLoading && !user?.mfaEnrollmentRequired && requiresTenantModules(user) && hasAnyPermission(user, "VIEW_LOCATIONS")) {
      if (workflowPreferencesLoading) return;
      fetchLocations().then((list) => {
        if (list.length > 0 && activeLocationId !== "all" && (!activeLocationId || !list.some((c) => c.id === activeLocationId))) {
          const focused = workflowPreferences.registration === "essential" || workflowPreferences.consultation === "focused";
          setActiveLocation(!focused || list.length === 1 ? list[0].id : null);
        }
      });
    }
  }, [user, isLoading, fetchLocations, activeLocationId, setActiveLocation, workflowPreferencesLoading, workflowPreferences.registration, workflowPreferences.consultation]);

  // Fetch module toggle states once user is loaded
  useEffect(() => {
    if (!isLoading && !user?.mfaEnrollmentRequired && requiresTenantModules(user) && !modulesLoaded) {
      fetchModules();
    }
  }, [user, isLoading, modulesLoaded, fetchModules]);

  useEffect(() => {
    if (!isLoading && isPharmacyWorkspace(user) && !pharmacyWorkspaceRoute(pathname)) { router.replace("/dashboard"); return; }
    if (!isLoading && user && !hasRoutePermission(pathname, user.role, user.permissions)) {
      if ((user.role as string) === "guest") {
        router.replace("/login");
        return;
      }
      // If user is in an impersonation session and currently on a root-only admin route,
      // smoothly redirect to tenant dashboard without firing a false-positive "Access Denied" toast
      if (isImpersonating && (pathname === "/dashboard/organizations" || pathname.startsWith("/dashboard/admin/"))) {
        router.replace("/dashboard");
        return;
      }
      toast({
        title: "Access Denied",
        description: "You do not have permission to access this page.",
        variant: "error"
      });
      router.push("/dashboard");
    }
  }, [pathname, user, isLoading, router, toast]);

  useEffect(() => {
    if (!modulesLoaded || isPharmacyWorkspace(user) && !pharmacyWorkspaceRoute(pathname)) return;

    if (getDisabledRouteModule(pathname, user, isModuleEnabled)) {
      toast({
        title: "Module Disabled",
        description: "This module is not enabled for your organization.",
        variant: "error",
      });
      router.push("/dashboard");
    }
  }, [pathname, user, modulesLoaded, isModuleEnabled, router, toast]);

  useEffect(() => {
    const handleForbidden = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: string; error?: string }>).detail;
      const message = detail?.message || "Access forbidden";

      if (detail?.error === "Module disabled" || message.toLowerCase().includes("module is not enabled")) {
        toast({
          title: "Module Disabled",
          description: message,
          variant: "error",
        });
        router.push("/dashboard");
        return;
      }

      // Check if this is a quota or subscription limitation error handled locally
      const lower = message.toLowerCase();
      if (lower.includes("quota") || lower.includes("limit") || lower.includes("subscription") || lower.includes("upgrade")) {
        return;
      }

      toast({
        title: "Access Denied",
        description: message,
        variant: "error",
      });
    };

    window.addEventListener("auth-forbidden", handleForbidden);
    return () => window.removeEventListener("auth-forbidden", handleForbidden);
  }, [router, toast]);

  useEffect(() => {
    if (!isLoading && !isLoggingOut && !user && !authError) {
      router.replace("/login");
    }
  }, [isLoading, isLoggingOut, user, authError, router]);

  const handleLogout = async () => {
    await logout();
    window.location.replace("/browse?logout=1");
  };

  const handleExitImpersonation = async () => {
    const returnPath = () => {
      try {
        const saved = JSON.parse(sessionStorage.getItem("ekavyu-platform-return-org") || "null");
        sessionStorage.removeItem("ekavyu-platform-return-org");
        if (typeof saved?.id === "string" && /^[a-f\d]{24}$/i.test(saved.id)) {
          const branch = typeof saved.branchId === "string" && /^[a-f\d]{24}$/i.test(saved.branchId) ? saved.branchId : undefined;
          return organizationWorkspaceUrl(saved.id, "overview", branch);
        }
      } catch { /* The root dashboard is safe when return context is unavailable. */ }
      return "/dashboard";
    };
    try {
      setIsExiting(true);
      await stopImpersonation();
      const restored = useAuthStore.getState().user;
      if (restored?.role !== "root" || restored.impersonatedBy) throw new Error("Platform session could not be verified");
      toast({
        title: "Returned to platform account",
        description: "You are using your administrator account again.",
        variant: "info",
      });
      router.push(returnPath());
    } catch (err: any) {
      await checkAuth();
      const currentUser = useAuthStore.getState().user;
      if (currentUser?.role === "root" && !currentUser.impersonatedBy) {
        toast({
          title: "Platform account restored",
          description: "You are using your administrator account again.",
          variant: "info",
        });
        router.push(returnPath());
      } else {
        toast({
          title: "Could not return to platform account",
          description: err.response?.data?.message || "Please try again.",
          variant: "error",
        });
      }
    } finally {
      setIsExiting(false);
    }
  };

  const hasAccess = user ? hasRoutePermission(pathname, user.role, user.permissions) : true;
  const focusedCounter = isFocusedCounterWorkspace(user);
  const canManageOrganization = hasAnyPermission(user, "MANAGE_ORGANIZATION");

  // Dedicated Navigation sets: Patients vs Platform Root Superadmin vs Clinical Operations
  const allNavItems: NavItem[] = user?.role === "patient" ? [
    { section: "My Health Care", label: "Overview", href: "/dashboard", icon: <LayoutDashboard className="w-5 h-5" /> },
    { section: "My Health Care", label: "My Appointments", href: "/dashboard/appointments", icon: <Calendar className="w-5 h-5" /> },
    { section: "My Health Care", label: "Patient Portal & Records", href: "/dashboard/patient-portal", icon: <User className="w-5 h-5" /> },
    { section: "My Health Care", label: "My Bills & Invoices", href: "/dashboard/bills", icon: <CreditCard className="w-5 h-5" /> },
    { section: "My Health Care", label: "Visit Feedback", href: "/dashboard/feedback", icon: <MessageSquare className="w-5 h-5" /> },
    { section: "Account & Settings", label: "Notifications", href: "/dashboard/notifications", icon: <Bell className="w-5 h-5" /> },
  ] : isRootAdmin ? [
    // Platform Root Superadmin Navigation (Free of tenant clinical clutter)
    { section: "Platform Console", label: "Platform Overview", href: "/dashboard", icon: <LayoutDashboard className="w-5 h-5" /> },
    { section: "Organization management", label: "Organizations", href: "/dashboard/organizations", icon: <Building2 className="w-5 h-5" /> },
    { section: "Organization management", label: "Patient relationships", href: "/dashboard/crm", icon: <MessageSquare className="w-5 h-5" /> },
    { section: "Organization management", label: "Global users", href: "/dashboard/admin/users", icon: <Users className="w-5 h-5" /> },
    { section: "Live supervision", label: "Live activity", href: "/dashboard/admin/monitor", icon: <Activity className="w-5 h-5" /> },
    { section: "Billing & revenue", label: "Plans & subscriptions", href: "/dashboard/admin/billing", icon: <CreditCard className="w-5 h-5" /> },
    { section: "Security & auditing", label: "Audit log", href: "/dashboard/audit", icon: <FileText className="w-5 h-5" /> },
    { section: "Security & auditing", label: "Platform settings", href: "/dashboard/settings", icon: <Settings className="w-5 h-5" /> },
    { section: "Utilities", label: "Notifications", href: "/dashboard/notifications", icon: <Bell className="w-5 h-5" /> },
  ] : [
    // 1. Core Workspace
    { section: "Core Workspace", label: "Overview", href: "/dashboard", icon: <LayoutDashboard className="w-5 h-5" />, moduleKey: "dashboard" },
    { section: "Reporting", label: "Analytics", href: "/dashboard/analytics", icon: <BarChart3 className="w-5 h-5" />, moduleKey: "analytics" },

    // 2. Outpatient Care (OPD)
    { section: "Outpatient (OPD)", label: "Queue Desk", href: "/dashboard/queue", icon: <Users className="w-5 h-5" />, moduleKey: "queue" },
    { section: "Outpatient (OPD)", label: "Appointments", href: "/dashboard/appointments", icon: <Calendar className="w-5 h-5" />, moduleKey: "appointments" },
    { section: "Outpatient (OPD)", label: workflowPreferences.registration === "essential" || workflowPreferences.consultation === "focused" ? "Today's patients" : "Consultations", href: "/dashboard/consultations", icon: <FileText className="w-5 h-5" />, moduleKey: "consultations" },
    { section: "Outpatient (OPD)", label: "Teleconsultation", href: "/dashboard/teleconsultation", icon: <Video className="w-5 h-5" />, moduleKey: "teleconsultation" },
    { section: "Outpatient (OPD)", label: "Patients Directory", href: "/dashboard/patients", icon: <User className="w-5 h-5" />, moduleKey: "patients" },
    { section: "Outpatient (OPD)", label: "Patient relationships", href: "/dashboard/crm", icon: <MessageSquare className="w-5 h-5" /> },

    // 3. Diagnostics & Pharmacy
    { section: "Diagnostics & Pharmacy", label: "Laboratory & LIS", href: "/dashboard/laboratory", icon: <FlaskConical className="w-5 h-5" />, moduleKey: "laboratory" },
    { section: "Diagnostics & Pharmacy", label: "Radiology & PACS", href: "/dashboard/radiology", icon: <ImageIcon className="w-5 h-5" />, moduleKey: "radiology" },
    { section: "Diagnostics & Pharmacy", label: isCounterSalesUser(user) ? "Counter sales" : "Pharmacy", href: "/dashboard/pharmacy", icon: <Pill className="w-5 h-5" />, moduleKey: "pharmacy" },

    // 4. Billing & Finance
    { section: "Billing & Finance", label: "Patient Invoicing", href: "/dashboard/billing", icon: <Receipt className="w-5 h-5" />, moduleKey: "billing" },
    { section: "Billing & Finance", label: "Insurance & Claims", href: "/dashboard/insurance", icon: <ShieldCheck className="w-5 h-5" />, moduleKey: "insurance" },
    { section: "Billing & Finance", label: "Service Catalog", href: "/dashboard/billing/services", icon: <ClipboardList className="w-5 h-5" />, moduleKey: "service-catalog" },

    // 5. Administration & Facilities
    { section: "Administration & Facilities", label: "Organization", href: "/dashboard/organizations", icon: <Building2 className="w-5 h-5" /> },
    { section: "Administration & Facilities", label: "Locations", href: "/dashboard/locations", icon: <Building2 className="w-5 h-5" />, moduleKey: "locations" },
    { section: "Administration & Facilities", label: "Team", href: "/dashboard/staff", icon: <Users className="w-5 h-5" />, moduleKey: "staff" },
    { section: "Administration & Facilities", label: "Shift Roster", href: "/dashboard/shifts", icon: <Clock className="w-5 h-5" />, moduleKey: "shifts" },
    { section: "Administration & Facilities", label: "Patient Feedback", href: "/dashboard/feedback", icon: <MessageSquare className="w-5 h-5" />, moduleKey: "feedback" },
    { section: "Account & Settings", label: "Notifications", href: "/dashboard/notifications", icon: <Bell className="w-5 h-5" />, moduleKey: "notifications" },
    { section: "Account & Settings", label: "System Settings", href: "/dashboard/settings", icon: <Settings className="w-5 h-5" />, moduleKey: "settings" }
  ];

  const filteredNavItems = (isLoading || !user)
    ? []
    : orderNavigation(allNavItems.filter((item) => {
        if (isCounterSalesUser(user) && item.href === "/dashboard/locations") return false;
        if (isPharmacyWorkspace(user) && !pharmacyWorkspaceRoute(item.href)) return false;
        // Counter staff enter straight into sales. The notification bell remains
        // available in the header, but it does not need a separate workspace page.
        if (focusedCounter && (item.href === "/dashboard" || item.href === "/dashboard/notifications")) return false;
        // Overview and Notifications are always visible to other authenticated users.
        if (item.href === "/dashboard" || item.href === "/browse" || item.href === "/dashboard/notifications") return true;

        // Patient lab reports is allowed
        if (item.href === "/dashboard/laboratory" && user.role === "patient") return true;

        // Check route permission first
        const hasPermission = hasRoutePermission(item.href, user.role, user.permissions);
        if (item.href === "/dashboard/consultations" && !hasAnyPermission(user, "VIEW_EHR", "MANAGE_CLINICAL_NOTES") && workflowPreferences.registration === "full" && workflowPreferences.consultation === "full") return false;
        if (!hasPermission) return false;

        // Platform root and portal users do not use tenant module toggles.
        if (requiresTenantModules(user) && item.moduleKey) {
          if (!isModuleEnabled(item.moduleKey)) return false;
        }

        return true;
      }), user.role, isPharmacyWorkspace(user));
  const workNavItems = filteredNavItems.filter((item) => item.href !== "/dashboard" && item.href !== "/dashboard/notifications");
  const soleWorkRoute = workNavItems.length === 1 ? workNavItems[0].href : null;
  const navigationItems = soleWorkRoute ? workNavItems : filteredNavItems;

  useEffect(() => {
    if (!user || focusedCounter || pathname !== "/dashboard" || !soleWorkRoute) return;
    if (requiresTenantModules(user) && !modulesLoaded) return;
    router.replace(soleWorkRoute);
  }, [focusedCounter, modulesLoaded, pathname, router, soleWorkRoute, user]);

  const locationSelector = user && hasAnyPermission(user, "VIEW_LOCATIONS") && user.role !== "patient" && !isRootAdmin && headerLocations.length > 1 ? <Select
    size="sm"
    aria-label="Active location"
    options={[
      { value: "all", label: "All locations" },
      ...headerLocations.map((location) => ({ value: location.id, label: location.name })),
    ]}
    value={activeLocationId || "all"}
    onChange={(event) => setActiveLocation(event.target.value)}
  /> : null;

  if (isLoggingOut) return <div role="status" aria-live="polite" className="min-h-dvh flex items-center justify-center bg-background text-text-secondary text-sm">Signing out…</div>;
  if (!user && authError) return (
    <main className="min-h-dvh bg-background p-6 flex items-center justify-center">
      <div role="alert" className="max-w-md space-y-4 text-text">
        <h1 className="text-xl font-semibold">Unable to verify your session</h1>
        <p className="text-text-secondary">{authError}</p>
        <Button loading={isLoading} onClick={() => void checkAuth()}>Try again</Button>
        {pathname === "/dashboard/pharmacy" && <a className="block text-sm font-medium text-accent underline" href="/pharmacy-offline.html">Prepare cached pharmacy draft</a>}
      </div>
    </main>
  );
  if (user?.mfaEnrollmentRequired) return <main className="min-h-dvh bg-background p-4 sm:p-8 flex items-center"><AuthenticatorEnrollment required /></main>;
  if (isPharmacyWorkspace(user) && !pharmacyWorkspaceRoute(pathname)) return <div role="status" className="min-h-dvh flex items-center justify-center">Opening pharmacy workspace...</div>;

  return (
    <div className="flex h-dvh overflow-hidden bg-background relative">
      {/* Mobile Backdrop Overlay */}
      {mobileMenuOpen && (
        <div
          className="overlay-backdrop fixed inset-0 z-[45] lg:hidden transition-opacity duration-300"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar Container — Desktop flow + Mobile Off-Canvas Drawer */}
      <div
        ref={drawerRef}
        id="dashboard-navigation"
        {...drawerGesture.handlers}
        style={{ translate: drawerGesture.offset ? `${drawerGesture.offset}px 0` : undefined, transition: drawerGesture.dragging ? "none" : undefined }}
        role={mobileMenuOpen ? "dialog" : undefined}
        aria-modal={mobileMenuOpen || undefined}
        aria-label="Workspace navigation"
        tabIndex={-1}
        className={cn(
          "fixed lg:static inset-y-0 left-0 z-50 shrink-0 h-full flex flex-col transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] [touch-action:pan-y_pinch-zoom]",
          mobileMenuOpen
            ? "translate-x-0 opacity-100 visible pointer-events-auto shadow-lg"
            : "-translate-x-full opacity-0 invisible pointer-events-none lg:translate-x-0 lg:opacity-100 lg:visible lg:pointer-events-auto"
        )}
      >
        <Sidebar
          collapsed={sidebarCollapsed && !mobileMenuOpen}
          loading={isLoading || !user}
          brand={
            sidebarCollapsed && !mobileMenuOpen ? (
              <EkavyuIcon className="h-8 w-8" />
            ) : (
              <div className="w-full">
              <div className="flex items-center justify-between w-full">
                <EkavyuLogo size="md" />
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="min-h-11 min-w-11 flex items-center justify-center rounded-lg text-text-muted hover:text-text hover:bg-surface-hover lg:hidden transition-colors cursor-pointer"
                  aria-label="Close menu drawer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              </div>
            )
          }
          items={navigationItems.map(item => ({
            ...item,
            active: pathname === item.href,
            ...(item.href === "/dashboard/pharmacy" && pathname === item.href && workspaceNavigation?.pages?.items.length ? {
              children: workspaceNavigation.pages.items.map(page => ({
                label: page.label,
                href: `/dashboard/pharmacy#${page.id}`,
                active: workspaceNavigation.pages?.active === page.id,
                onSelect: () => { workspaceNavigation.pages?.select(page.id); setMobileMenuOpen(false); },
              })),
            } : item.href === "/dashboard/pharmacy" && !isCounterSalesUser(user) ? {
              children: [{ label: "Open pharmacy", href: item.href }],
            } : {}),
          }))}
          footer={<div className="w-full">
            <div className="lg:hidden flex items-center justify-between gap-3 px-3 py-2 text-sm text-text-secondary"><span>Appearance</span><ModeSwitcher variant="icon" /></div>
            <button
              type="button"
              onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
              className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium text-text-muted hover:text-text hover:bg-surface-hover border border-border/40 hover:border-border transition-all duration-200 cursor-pointer hidden lg:flex"
              title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              {!sidebarCollapsed && <span className="tracking-tight">Collapse sidebar</span>}
              <span className={sidebarCollapsed ? "mx-auto" : ""}>
                {sidebarCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
              </span>
            </button>
          </div>}
        />
      </div>

      <div className="flex-1 flex flex-col h-dvh overflow-hidden min-w-0">
        {/* Active Impersonation Top Banner */}
        {isImpersonating && user?.impersonatedBy && (
          <div className="bg-surface/95  border-b border-warning/30 dark:border-warning/20 px-3 sm:px-6 py-2 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 shadow-2xs z-50 shrink-0 text-xs sm:text-sm font-medium animate-fade-in relative overflow-hidden ">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
              <Badge variant="warning" size="sm" dot pulse className="font-bold tracking-wide uppercase text-[10px] shrink-0">
                Impersonation
              </Badge>
              <span className="text-text truncate text-xs">
                <strong className="font-bold text-text">{user.name}</strong> <span className="text-text-muted font-normal">({user.role.toUpperCase()})</span>
              </span>
              <span className="text-text-muted text-xs hidden lg:inline truncate">
                • Session authorized by Root Superadmin <span className="font-medium text-text-secondary">({user.impersonatedBy.name || user.impersonatedBy.email || "Console"})</span>
              </span>
            </div>
            <Button
              size="xs"
              variant="outline"
              onClick={handleExitImpersonation}
              loading={isExiting}
              icon={<LogOut className="w-3.5 h-3.5 text-warning-text dark:text-warning-text" />}
              className="rounded-xl border-warning/40 hover:bg-warning/10 hover:border-warning/60 text-warning-text dark:text-warning-text font-semibold text-xs shrink-0 cursor-pointer shadow-2xs min-h-[32px]"
            >
              Exit
            </Button>
          </div>
        )}

        {/* Offline Status & Sync Alert Banner */}
        <OfflineStatusBanner />

        {/* Top Navbar */}
        <header data-app-header className="min-h-[calc(3.5rem+env(safe-area-inset-top))] pt-[calc(0.25rem+env(safe-area-inset-top))] pb-1 gap-x-2 gap-y-1 border-b border-border/80 bg-surface/90 flex flex-wrap items-center justify-between px-3 sm:px-4 md:px-6 shrink-0 z-40 relative shadow-2xs lg:min-h-[calc(4rem+env(safe-area-inset-top))]">
          <div className="order-1 flex items-center gap-2 sm:gap-3 min-w-0">
            {/* Mobile Hamburger Toggle Button */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 -ml-1 rounded-xl text-text-secondary hover:text-text hover:bg-surface-hover lg:hidden transition-colors cursor-pointer shrink-0 min-h-[44px] min-w-[44px] flex items-center justify-center active:scale-95"
              aria-label="Toggle Navigation Drawer"
              aria-expanded={mobileMenuOpen}
              aria-controls="dashboard-navigation"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <EkavyuLogo size="sm" className="lg:hidden shrink-0" />
            <p className="text-base md:text-lg font-semibold text-text capitalize hidden xl:block truncate">
              {user
                ? isRootAdmin
                  ? "Platform Superadmin Console"
                  : user.role === "admin"
                  ? "Organization Admin Dashboard"
                  : isCounterSalesUser(user) ? "Counter sales" : `${user.role.replaceAll("_", " ")} Dashboard`
                : "Clinical Workspace"}
            </p>
          </div>

          <div className="order-3 flex w-full min-w-0 items-center gap-2 empty:hidden lg:order-2 lg:ml-auto lg:w-auto">
            <StaffWorkspaceSwitcher />
            {locationSelector && <div className="min-w-0 flex-1 lg:flex-none lg:w-48 xl:w-64">{locationSelector}</div>}
          </div>

          <div className="order-2 lg:order-3 flex items-center gap-1 sm:gap-2 xl:gap-4 min-w-0 shrink-0">
            <AICopilotLauncher inline={pathname === "/dashboard/pharmacy"} />
            <NotificationBell />
            <div className="hidden lg:block"><ModeSwitcher variant="icon" /></div>
            <div className="w-px h-6 bg-border mx-0.5 sm:mx-1 md:mx-2 hidden xl:block" />
            {user ? (
              <Dropdown
                trigger={
                  <button type="button" aria-label={`Account menu: ${getAvatarInitials(user.name)} ${user.name}, ${user.role}`} className="min-h-11 min-w-11 flex items-center gap-2 hover:bg-surface-hover p-1 pr-1.5 sm:pr-2 rounded-full transition-colors shrink-0 cursor-pointer">
                    <span aria-hidden="true"><Avatar src={user.image_url} name={user.name} size="sm" status="online" /></span>{" "}
                    <div className="text-left hidden sm:block">
                      <p className="text-xs font-semibold text-text leading-tight truncate max-w-[120px]">{user.name}</p>{" "}
                      <p className="text-[10px] text-text-muted capitalize leading-tight">{isCounterSalesUser(user) ? "Counter sales" : user.role.replaceAll("_", " ")}</p>
                    </div>
                  </button>
                }
                items={[
                  ...(user.role === "patient" ? [{
                    label: "My health profile",
                    onClick: () => router.push("/dashboard/patient-portal"),
                    icon: <User className="w-4 h-4" />
                  }] : canManageOrganization ? [{
                    label: "Profile & Settings",
                    onClick: () => router.push("/dashboard/settings"),
                    icon: <User className="w-4 h-4" />
                  }, { label: "Account security", onClick: () => router.push("/dashboard/security"), icon: <Lock className="w-4 h-4" /> }] : [{
                    label: "My account & security",
                    onClick: () => router.push("/dashboard/security"),
                    icon: <Lock className="w-4 h-4" />
                  }]),
                  { divider: true, label: "" },
                  {
                    label: "Sign out",
                    onClick: handleLogout,
                    danger: true,
                    icon: <LogOut className="w-4 h-4 text-danger" />
                  }
                ]}
                align="right"
                width="w-64"
              />
            ) : (
              <div className="flex items-center gap-2 p-1 rounded-full text-xs text-text-muted">
                <div className="w-7 h-7 rounded-full bg-surface-alt border border-border flex items-center justify-center font-medium">
                  <User className="w-3.5 h-3.5 text-text-muted" />
                </div>
              </div>
            )}
          </div>
        </header>

        {/* Main Content Area — With bottom padding for persistent mobile bar */}
        <main
          role="main"
          id="main-content"
          data-app-scroll
          data-pharmacy-compact={compactPharmacy || undefined}
          className={cn("brand-essence flex-1 min-h-0 overflow-y-auto scroll-smooth w-full touch-scroll [scrollbar-gutter:stable]", compactPharmacy ? "p-2 sm:p-3 pb-[calc(8rem+env(safe-area-inset-bottom))] md:pb-4 scroll-pb-[calc(8rem+env(safe-area-inset-bottom))] md:scroll-pb-4" : "p-3 sm:p-5 md:p-6 lg:py-8 pb-[calc(8rem+env(safe-area-inset-bottom))] md:pb-8 lg:pb-8 scroll-pb-[calc(8rem+env(safe-area-inset-bottom))] md:scroll-pb-8")}
        >
          {/* This shell owns page gutters; route workspaces fill the available width. */}
          <div className="w-full min-w-0 space-y-5 sm:space-y-6" data-dashboard-content>
            {isLoading || !user ? (
              pathname === "/dashboard/pharmacy" ? <PharmacySkeleton counter={compactPharmacy} /> : <DashboardLoading />
            ) : !hasAccess ? (
              <div className="min-h-[400px] flex items-center justify-center bg-surface rounded-2xl border border-border p-6 text-center">
                <LogoLoader size="sm" label="Redirecting..." />
              </div>
            ) : (
              <>
                {user.organization_id && requiresTenantModules(user) && !["root", "guest"].includes(user.role) && !user.mfaEnrollmentRequired && (
                  <WorkspaceSubscriptionNotice key={`${user.id}:${user.organization_id}`} organizationId={user.organization_id} canManage={canManageOrganization} />
                )}
                {children}
              </>
            )}
          </div>
        </main>
      </div>

      {/* Persistent Mobile Bottom Navigation Bar */}
      <MobileBottomNav
        user={user}
        pathname={pathname}
        availableItems={navigationItems}
        onOpenMenu={() => setMobileMenuOpen(true)}
        isMenuOpen={mobileMenuOpen}
      />

    </div>
  );
}
