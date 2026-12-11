"use client";

import { PharmacyProductStockTools } from "@/components/pharmacy/PharmacyProductStockTools";
import { PharmacyFirstProductSetup } from "@/components/pharmacy/PharmacyFirstProductSetup";
import { PharmacyInventory } from "@/components/pharmacy/PharmacyInventory";
import type { DropdownItem } from "@/components/ui/Dropdown";
import { PharmacyStaffGuide } from "@/components/pharmacy/PharmacyStaffGuide";
import { PharmacyAlternatives } from "@/components/pharmacy/PharmacyAlternatives";
import type { StaffPickup } from "@/lib/publicPharmacy";
import { PharmacyTransfers } from "@/components/pharmacy/PharmacyTransfers";

import { Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { organizationWorkspaceUrl } from "@/services/organization.service";
import { useSetupBranchLocation } from "@/hooks/useSetupBranchLocation";
import api from "@/lib/api";
import { apiErrorMessage } from "@/lib/apiError";
import { hasAnyPermission } from "@/lib/permissions";
import { hasPharmacySettingsAccess, isCounterSalesUser, parsePharmacyCapabilities, pharmacyEntryPermissions, type PharmacyCapabilities } from "@/lib/pharmacyCapabilities";
import { authScopeKey } from "@/lib/authScope";
import { acknowledgeDispenseReference, dispenseReferenceScope, readDispenseReference, recoverPharmacyDispense, reserveDispenseReference, submitPharmacyDispense, subscribeDispenseReferences, type DispensePayload, type DispenseResult } from "@/lib/pharmacyOperations";
import { validSingleChoice } from "@/lib/locationWorkflow";
import { useLatestRead } from "@/hooks/useLatestRead";
import { useAuthStore } from "@/store/authStore";
import { useLocationStore, type LocationInfo } from "@/store/locationStore";
import { Alert, Table, Tabs, Button, Checkbox, Input, Select, useToast, Badge, ConfirmDialog, ChartContainer, DonutChart, DatePicker, Dropdown } from "@/components/ui";
import Modal from "@/components/queue/QueueDialog";
import { PharmacyAlertsCenter } from "@/components/pharmacy/PharmacyAlertsCenter";
import { PharmacyStockReceipts } from "@/components/pharmacy/PharmacyStockReceipts";
import type { PurchaseProduct } from "@/services/pharmacyPurchase.service";
import { PharmacyPurchases } from "@/components/pharmacy/PharmacyPurchases";
import { PharmacyPickups } from "@/components/pharmacy/PharmacyPickups";
import { PharmacyExternalPrescriptions } from "@/components/pharmacy/PharmacyExternalPrescriptions";
import { PharmacyPrescriptionAttachments } from "@/components/pharmacy/PharmacyPrescriptionAttachments";
import { PharmacyPrescriptionRecords } from "@/components/pharmacy/PharmacyPrescriptionRecords";
import { PharmacyCollections } from "@/components/pharmacy/PharmacyCollections";
import { PharmacyReturns } from "@/components/pharmacy/PharmacyReturns";
import { PharmacyCounter } from "@/components/pharmacy/PharmacyCounter";
import { PharmacyWholesaleSale } from "@/components/pharmacy/PharmacyWholesaleSale";
import { PharmacyProductReview } from "@/components/pharmacy/PharmacyProductReview";
import { PharmacyBillingSupplyModal } from "@/components/pharmacy/PharmacyBillingSupplyModal";
import { PharmacySaleControls } from "@/components/pharmacy/PharmacySaleControls";
import { PharmacyDocumentButton } from "@/components/pharmacy/PharmacyDocumentButton";
import { PharmacyReports } from "@/components/pharmacy/PharmacyReports";
import { PharmacyDailyOverview } from "@/components/pharmacy/PharmacyDailyOverview";
import type { PharmacyReportKind } from "@/lib/pharmacyReports";
import { PharmacyImports } from "@/components/pharmacy/PharmacyImports";
import { PharmacyCatalogueDiscovery } from "@/components/pharmacy/PharmacyCatalogueDiscovery";
import { PharmacyNavigation } from "@/components/pharmacy/PharmacyNavigation";
import { useWorkspacePageNavigation } from "@/components/dashboard/WorkspacePageNavigation";
import { PharmacyTill } from "@/components/pharmacy/PharmacyTill";
import { PharmacySkeleton } from "@/components/pharmacy/PharmacySkeleton";
import { PharmacyFinance } from "@/components/pharmacy/PharmacyFinance";
import { stockReceiptScope, readStockReceiptReference, subscribeStockReceiptReferences } from "@/lib/pharmacyStockReceipts";
import { dateLabel, lowStock, money, prepareDispense, readMedicinePage, type Medicine, type PendingPrescription, type DispenseItem, type WholesaleSchemeDefinition } from "@/components/pharmacy/pharmacyWorkspace";
import styles from "@/components/pharmacy/PharmacyWorkspace.module.css";
import { playChimeSound } from "@/utils/audioChimes";
import { parseReceiptPaise } from "@/lib/pharmacyStockReceipts";
import { RotateCw, Plus, Edit3, Trash2, Phone, Search, Building2, Upload, ClipboardCheck, Barcode, Camera, Sparkles } from "lucide-react";
import { PharmacyBarcodeScanDialog } from "@/components/pharmacy/PharmacyBarcodeScanDialog";
import { PharmacyBarcodeStickersModal, type BatchStickerSeed } from "@/components/pharmacy/PharmacyBarcodeStickersModal";

interface SchemeDraft {
  label: string;
  buyQuantity: string;
  freeQuantity: string;
  unit: "base" | "pack";
  active: boolean;
}

const blankMedicine = () => ({ name: "", genericName: "", composition: "", batchNumber: "", expiryDate: "", stockQuantity: "0", costPrice: "", price: "", wholesaleDefault: "", wholesalePtr: "", wholesalePts: "", wholesaleSchemes: [] as SchemeDraft[], manufacturer: "", marketer: "", strength: "", rackLocation: "", category: "tablet", scheduleType: "general",
  barcodes: "", reorderLevel: "20", hsnCode: "", gstRate: "", baseUnit: "", packUnit: "", unitsPerPack: "", outerPackUnit: "", packsPerOuter: "", supplyBatch: "", supplyExpiry: "", supplyPrecision: "month", supplyMrp: "", retailNonLot: false });
const medicineForms = ["tablet", "capsule", "syrup", "injection", "ointment", "drops", "inhaler", "other"];
const baseUnits = ["tablet", "capsule", "ml", "g", "piece", "dose"], packUnits = ["strip", "box", "bottle", "vial", "tube", "ampoule", "sachet", "pack", "piece"];
const blankBatch = () => ({ unlinkedInwardReason: "", batchNumber: "", expiryDate: "", quantity: "", purchaseCost: "", sellingPrice: "", mrp: "" });
const message = (error: unknown, fallback: string) => apiErrorMessage(error, fallback);
type PharmacySetupTab = "inventory" | "counter" | "sales";

export default function PharmacyPage() {
  return <Suspense fallback={<PharmacySkeleton counter={false} />}><PharmacyEntry /></Suspense>;
}

function PharmacyEntry() {
  const user = useAuthStore(state => state.user);
  const activeLocationId = useLocationStore(state => state.activeLocationId);
  const params = useSearchParams();
  const setupTab = params.get("setup");
  const setupLocationId = params.get("setupLocationId") || "";
  const setup = useSetupBranchLocation(setupLocationId, "/dashboard/pharmacy");
  const router = useRouter();
  if (setupLocationId && setup.unavailable) return <Alert variant="warning" title="Setup branch unavailable"
    action={<Button onClick={() => router.replace("/dashboard/pharmacy")}>Open pharmacy</Button>}>Choose a branch assigned to your account.</Alert>;
  if (setupLocationId && !setup.ready) return <PharmacySkeleton counter={setupTab === "counter"} />;
  return <PharmacySession key={`${authScopeKey(user)}:${activeLocationId || ""}:${setupTab || ""}:${setupLocationId}`}
    setupLocationId={setupLocationId} setupTab={setupTab === "inventory" || setupTab === "counter" || setupTab === "sales" ? setupTab : undefined} />;
}

function PharmacySession({ setupTab, setupLocationId }: { setupTab?: PharmacySetupTab; setupLocationId: string }) {
  const user = useAuthStore(state => state.user);
  const router = useRouter();
  const { locations, fetchLocations, activeLocationId, setActiveLocation, error, isLoading, isLoaded } = useLocationStore();
  const canView = Boolean(user && !["patient", "family_member", "guest"].includes(user.role)) && hasAnyPermission(user, ...pharmacyEntryPermissions);
  useEffect(() => { if (canView) void fetchLocations(); }, [canView, fetchLocations]);
  const locationId = validSingleChoice(locations, location => location.id, activeLocationId || "");
  if (!canView) return <Alert variant="warning" title="Pharmacy access required">Your account cannot view pharmacy records.</Alert>;
  if (!error && (!isLoaded || isLoading && !locations.length)) return <PharmacySkeleton counter={user?.workspaceProfile === "pharmacy" || isCounterSalesUser(user)} />;
  return <PharmacyWorkspace key={locationId} initialTab={setupTab} locationId={locationId} locations={locations} onLocationChange={id => {
    setActiveLocation(id || null);
    if (setupLocationId) router.replace("/dashboard/pharmacy");
  }} locationError={error} locationsLoading={isLoading} onRetryLocations={() => { void fetchLocations(true); }} />;
}

function PharmacyWorkspace({ locationId, locations, onLocationChange, locationError, locationsLoading, onRetryLocations, initialTab }: { locationId: string; locations: LocationInfo[]; onLocationChange: (id: string) => void; locationError: string | null; locationsLoading: boolean; onRetryLocations: () => void; initialTab?: PharmacySetupTab }) {
  const user = useAuthStore(state => state.user);
  const scope = authScopeKey(user);
  const [capabilities, setCapabilities] = useState<PharmacyCapabilities | null>(null);
  const [capabilityError, setCapabilityError] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  const [catalogueOpen, setCatalogueOpen] = useState(false);
  const canManage = Boolean(capabilities?.actions.dispense);
  const canRecover = Boolean(capabilities?.actions.recoverDispense);
  const canCatalog = Boolean(capabilities?.actions.manageCatalog);
  const canReceive = Boolean(capabilities?.actions.receiveStock);
  const canViewCost = Boolean(capabilities?.actions.viewCost);
  const canCreate = canCatalog;
  const counterOnly = isCounterSalesUser(user);
  const { toast } = useToast();
  const beginRead = useLatestRead();
  const alive = useRef(true);
  const writeLock = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const [activeTab, setActiveTab] = useState<string>(initialTab || (user?.workspaceProfile === "pharmacy" || counterOnly ? "counter" : "inventory"));
  const [reportSeed, setReportSeed] = useState<{ kind: PharmacyReportKind; date: string }>();
  const [salesDate, setSalesDate] = useState<string>();
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [catalogPage, setCatalogPage] = useState(1);
  const [catalogPages, setCatalogPages] = useState(0), [catalogTotal, setCatalogTotal] = useState<number | null>(null);
  const [pending, setPending] = useState<PendingPrescription[]>([]);
  const [reading, setReading] = useState(true);
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const [pendingLoaded, setPendingLoaded] = useState(false);
  const [dataRevision, setDataRevision] = useState(0);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [pendingError, setPendingError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => { const timer = setTimeout(() => { setQuery(search.trim()); setCatalogPage(1); }, 250); return () => clearTimeout(timer); }, [search]);
  const [filter, setFilter] = useState("all");
  const [barcodeFilter, setBarcodeFilter] = useState<"all" | "assigned" | "missing">("all");
  const [reviewStatus, setReviewStatus] = useState<"all" | "pending_any" | "pending_tax" | "pending_dispensing" | "missing_units" | "reference_drift">("all");
  const [stickerSeeds, setStickerSeeds] = useState<BatchStickerSeed[] | null>(null);
  const [medicineScanOpen, setMedicineScanOpen] = useState(false);
  const [dispenseSearch, setDispenseSearch] = useState("");
  const [showHealth, setShowHealth] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [medicineOpen, setMedicineOpen] = useState(false);
  const [supplyTarget, setSupplyTarget] = useState<Medicine | null>(null);
  const afterMedicineCreated = useRef<((name: string) => void) | undefined>(undefined);
  const [counterCatalogueRevision, setCounterCatalogueRevision] = useState(0);
  const [editingMedicine, setEditingMedicine] = useState<Medicine | null>(null);
  const [medicineForm, setMedicineForm] = useState(blankMedicine);
  const [shortbookProduct, setShortbookProduct] = useState<PurchaseProduct>();
  const [supplierReturnTarget, setSupplierReturnTarget] = useState<{ purchaseId: string; batchId: string }>();
  const [medicineTab, setMedicineTab] = useState("medicine");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [batchTarget, setBatchTarget] = useState<Medicine | null>(null);
  const [receiptTarget, setReceiptTarget] = useState<Medicine | null>(null);
  const [reviewTarget, setReviewTarget] = useState<string | null>(null);
  const [saleControlTarget, setSaleControlTarget] = useState<string | null>(null);
  const [stockTarget, setStockTarget] = useState<string | null>(null);
  const [comparisonTarget, setComparisonTarget] = useState<string | null>(null);
  const [pickupDraft, setPickupDraft] = useState<StaffPickup | null>(null), [returnInvoice, setReturnInvoice] = useState<string | null>(null);
  const consumePickupDraft = useCallback(() => setPickupDraft(null), []);
  const stockReferenceScope = stockReceiptScope(user, locationId);
  const pendingStockReceipt = useSyncExternalStore(subscribeStockReceiptReferences, () => readStockReceiptReference(stockReferenceScope), () => null);
  const [batchForm, setBatchForm] = useState(blankBatch);
  const [batchError, setBatchError] = useState("");
  const [deleting, setDeleting] = useState<Medicine | null>(null);
  const [prescription, setPrescription] = useState<PendingPrescription | null>(null);
  const [selections, setSelections] = useState<DispenseItem[]>([]);
  const [selectionStock, setSelectionStock] = useState<Medicine[]>([]), [stockLookupBusy, setStockLookupBusy] = useState(false), [stockLookupError, setStockLookupError] = useState("");
  const beginStockLookup = useLatestRead();
  const referenceScope = dispenseReferenceScope(user, locationId);
  const pendingDispenseKey = useSyncExternalStore(subscribeDispenseReferences, () => readDispenseReference(referenceScope), () => null);
  const pendingDraft = useRef<{ key: string; payload: DispensePayload } | null>(null);
  const [retryDraftKey, setRetryDraftKey] = useState<string | null>(null);
  const checkedReference = useRef<string | null>(null);
  const [dispenseResult, setDispenseResult] = useState<DispenseResult | null>(null);
  const confirmedDispense = dispenseResult?.dispenseOperation.key === pendingDispenseKey ? dispenseResult : null;
  const [recoveryMessage, setRecoveryMessage] = useState("");
  const checkedCapabilities = useRef<{ value: PharmacyCapabilities; at: number } | null>(null);
  const capabilityEpoch = useRef(0);
  const lastCatalogCriteria = useRef("");

  const fetchData = useCallback(async () => {
    const request = beginRead(); setReading(true);
    if (!locationId) { setCapabilities(null); setMedicines([]); setPending([]); setReading(false); return; }
    const criteria = JSON.stringify([catalogPage, query, filter]);
    const cached = checkedCapabilities.current;
    // Only replaceable search/page/filter reads reuse this short-lived check.
    // Refreshes, mutations and prescription events still recheck all authority.
    const catalogOnly = Boolean(cached && lastCatalogCriteria.current !== criteria && Date.now() - cached.at < 30_000);
    lastCatalogCriteria.current = criteria;
    let current: PharmacyCapabilities;
    try {
      if (catalogOnly) current = cached!.value;
      else {
        const response = await api.get(`/pharmacy/locations/${locationId}/capabilities`, { signal: request.signal });
        current = parsePharmacyCapabilities(response.data?.data, locationId);
      }
      if (!request.isCurrent()) return;
      if (!catalogOnly) checkedCapabilities.current = { value: current, at: Date.now() };
      capabilityEpoch.current += 1;
      setCapabilities(current); setCapabilityError(null);
      if (current.inventoryMode === "billing_only") setFilter("all");
      if (!current.actions.viewRxQueue) { setPending([]); setPrescription(null); }
      if (!current.actions.viewStock) { setMedicines([]); setSelectionStock([]); setStockTarget(null); }
      if (!current.actions.viewCost) {
        setMedicineForm(previous => ({ ...previous, costPrice: "" }));
        setBatchForm(previous => ({ ...previous, purchaseCost: "" }));
        setSelectionStock(previous => previous.map(medicine => { const { costPrice, ...visible } = medicine; void costPrice; return visible; }));
      }
      if (!current.actions.manageCatalog) { setMedicineOpen(false); setSupplyTarget(null); setDeleting(null); }
      if (!current.actions.receiveStock) setBatchTarget(null);
    } catch {
      if (!request.isCurrent()) return;
      checkedCapabilities.current = null;
      capabilityEpoch.current += 1;
      setCapabilities(null); setStockTarget(null); setPickupDraft(null); setReturnInvoice(null); setMedicines([]); setSelectionStock([]); setPending([]); setPrescription(null); setMedicineOpen(false); setSupplyTarget(null); setBatchTarget(null); setDeleting(null);
      setCapabilityError("Pharmacy access could not be checked. Retry before viewing records or making changes."); setReading(false); return;
    }
    const [catalog, prescriptions] = await Promise.allSettled([
      current.actions.viewStock ? readMedicinePage(locationId, request.signal, { page: catalogPage, search: query, stockFilter: current.inventoryMode === "billing_only" ? "all" : filter, barcodeFilter, reviewStatus }) : Promise.resolve({ items: [] as Medicine[], totalPages: 0, totalCount: 0, page: 1 }),
      catalogOnly ? Promise.resolve(null) : current.actions.viewRxQueue ? api.get(`/pharmacy/pending-prescriptions?locationId=${encodeURIComponent(locationId)}`, { signal: request.signal }).then(response => {
        if (!Array.isArray(response.data?.data)) throw new Error("Incomplete prescriptions");
        return response.data.data as PendingPrescription[];
      }) : Promise.resolve([] as PendingPrescription[]),
    ]);
    if (!request.isCurrent()) return;
    if (catalog.status === "rejected" && [401, 403].includes(catalog.reason?.response?.status)) {
      checkedCapabilities.current = null;
      capabilityEpoch.current += 1;
      setCapabilities(null); setStockTarget(null); setPickupDraft(null); setReturnInvoice(null); setMedicines([]); setSelectionStock([]); setPending([]); setPrescription(null); setMedicineOpen(false); setSupplyTarget(null); setBatchTarget(null); setDeleting(null);
      setCapabilityError("Pharmacy access changed. Refresh before viewing records or making changes."); setReading(false); return;
    }
    if (catalog.status === "fulfilled") { setMedicines(catalog.value.items); setCatalogPages(catalog.value.totalPages); setCatalogTotal(catalog.value.totalCount); setCatalogLoaded(true); setCatalogError(null); }
    else setCatalogError("Inventory could not be loaded. Retry before changing stock or dispensing.");
    if (prescriptions.status === "fulfilled" && prescriptions.value !== null) { setPending(prescriptions.value); setPendingLoaded(true); setPendingError(null); }
    else if (prescriptions.status === "rejected") setPendingError("Prescriptions could not be loaded. Please try again.");
    setDataRevision(previous => previous + 1);
    setReading(false);
  }, [beginRead, locationId, catalogPage, query, filter, barcodeFilter, reviewStatus]);
  useEffect(() => { void fetchData(); }, [fetchData]);

  const acceptDispenseResult = useCallback(async (result: DispenseResult, key: string) => {
    if (!alive.current || authScopeKey(useAuthStore.getState().user) !== scope || readDispenseReference(referenceScope) !== key) return;
    setDispenseResult(result); setPrescription(null); setRecoveryMessage("");
    toast({ title: "Dispense confirmed", description: `Invoice ${result.dispenseOperation.invoiceNumber}; added ${money(result.dispenseOperation.addedAmount)}.`, variant: "success" });
    await fetchData();
  }, [fetchData, referenceScope, scope, toast]);

  const recoverDispense = useCallback(async (key: string) => {
    try {
      const result = await recoverPharmacyDispense(locationId, key);
      await acceptDispenseResult(result, key);
    } catch (error) {
      if (alive.current && authScopeKey(useAuthStore.getState().user) === scope && readDispenseReference(referenceScope) === key) {
        setRecoveryMessage(message(error, "No committed result could be confirmed. Keep this reference and check again. If it remains unresolved, request review before supplying or billing again."));
      }
    }
  }, [acceptDispenseResult, locationId, referenceScope, scope]);

  const checkDispenseOutcome = useCallback(async (key: string) => {
    if (writeLock.current || !canRecover || authScopeKey(useAuthStore.getState().user) !== scope) return;
    writeLock.current = true; setBusy("recovery");
    try { await recoverDispense(key); }
    finally { writeLock.current = false; if (alive.current) setBusy(null); }
  }, [canRecover, recoverDispense, scope]);

  useEffect(() => {
    if (!pendingDispenseKey || confirmedDispense || busy || checkedReference.current === pendingDispenseKey || writeLock.current || !canRecover) return;
    checkedReference.current = pendingDispenseKey;
    void checkDispenseOutcome(pendingDispenseKey);
  }, [pendingDispenseKey, confirmedDispense, busy, canRecover, checkDispenseOutcome]);

  useEffect(() => {
    if (!locationId || !capabilities?.actions.viewRxQueue) return;
    let ws: WebSocket | undefined; let current = true;
    try {
      const apiUrl = new URL(process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api", window.location.origin);
      apiUrl.protocol = apiUrl.protocol === "https:" ? "wss:" : "ws:";
      if (!["localhost", "127.0.0.1"].includes(window.location.hostname) && ["localhost", "127.0.0.1"].includes(apiUrl.hostname)) apiUrl.hostname = window.location.hostname;
      apiUrl.pathname = "/api/clinical/ws"; apiUrl.search = new URLSearchParams({ locationId }).toString();
      ws = new WebSocket(apiUrl.toString());
      ws.onmessage = event => {
        if (!current) return;
        try {
          const data = JSON.parse(event.data);
          if (data.type === "PRESCRIPTION_ISSUED") { playChimeSound("ding-dong"); toast({ title: "New prescription", description: "The dispensing list has been updated.", variant: "info" }); void fetchData(); }
          if (data.type === "PRESCRIPTION_DISPENSED") void fetchData();
        } catch { /* A malformed event must not interrupt the stock workspace. */ }
      };
    } catch { /* Manual refresh remains available if live updates are unavailable. */ }
    return () => { current = false; ws?.close(); };
  }, [locationId, fetchData, toast, user, capabilities?.actions.viewRxQueue]);

  async function commit(kind: string, action: () => Promise<unknown>, success: string, close: () => void) {
    if (writeLock.current || !(kind === "batch" ? canReceive : canCatalog) || reading || capabilityError || authScopeKey(useAuthStore.getState().user) !== scope) return;
    writeLock.current = true; setBusy(kind);
    try {
      await action();
      if (!alive.current || authScopeKey(useAuthStore.getState().user) !== scope) return;
      close(); if (kind === "medicine" || kind === "delete") setCounterCatalogueRevision(value => value + 1);
      toast({ title: success, variant: "success" }); await fetchData();
    } catch (error) {
      if (alive.current) toast({ title: "Could not save", description: message(error, "Your changes could not be saved. Check the record before retrying."), variant: "error" });
      if (kind === "dispense" && alive.current) await fetchData();
    } finally { writeLock.current = false; if (alive.current) setBusy(null); }
  }

  function openMedicine(medicine?: Medicine, initialName = "", onCreated?: (name: string) => void) {
    afterMedicineCreated.current = onCreated;
    setEditingMedicine(medicine || null); setMedicineTab("medicine"); setErrors({});
    setMedicineForm(medicine ? { ...blankMedicine(), name: medicine.name, genericName: medicine.genericName, composition: medicine.composition || "", batchNumber: medicine.batchNumber || "", expiryDate: medicine.expiryDate?.slice(0, 10) || "", stockQuantity: String(medicine.stockQuantity), costPrice: medicine.costPrice === undefined ? "" : String(medicine.costPrice), price: String(medicine.price),
      wholesaleDefault: medicine.wholesalePricing?.defaultRatePaise === undefined ? "" : String(medicine.wholesalePricing.defaultRatePaise / 100),
      wholesalePtr: medicine.wholesalePricing?.ptrPaise === undefined ? "" : String(medicine.wholesalePricing.ptrPaise / 100),
      wholesalePts: medicine.wholesalePricing?.ptsPaise === undefined ? "" : String(medicine.wholesalePricing.ptsPaise / 100),
      wholesaleSchemes: (medicine.wholesalePricing?.schemes || []).map(scheme => ({
        label: scheme.label,
        buyQuantity: String(scheme.buyQuantity),
        freeQuantity: String(scheme.freeQuantity),
        unit: scheme.unit || "base",
        active: scheme.active !== false,
      })),
      manufacturer: medicine.manufacturer || "", marketer: medicine.marketer || "", strength: medicine.strength || "", rackLocation: medicine.rackLocation || "", category: medicine.category || "tablet", scheduleType: medicine.scheduleType || "general", barcodes: (medicine.barcodes || []).join(", "), reorderLevel: String(medicine.reorderLevel ?? 20), hsnCode: medicine.hsnCode || "", gstRate: medicine.gstRate === undefined ? "" : String(medicine.gstRate),
      supplyBatch: medicine.billingSupply?.batchNumber || "", supplyExpiry: medicine.billingSupply?.expiry.value || "", supplyPrecision: medicine.billingSupply?.expiry.precision || "month", supplyMrp: medicine.billingSupply ? String(medicine.billingSupply.mrpPaise / 100) : "", retailNonLot: medicine.retailNonLot === true,
      baseUnit: medicine.unitDefinition?.baseUnit || "", packUnit: medicine.unitDefinition?.packUnit || "", unitsPerPack: medicine.unitDefinition ? String(medicine.unitDefinition.unitsPerPack) : "", outerPackUnit: medicine.unitDefinition?.outerPackUnit || "", packsPerOuter: medicine.unitDefinition?.packsPerOuter ? String(medicine.unitDefinition.packsPerOuter) : "" } : { ...blankMedicine(), name: initialName.slice(0, 200), ...(capabilities?.inventoryMode === "billing_only" && capabilities.generalMerchandiseWithoutBatch ? { retailNonLot: true, category: "other", baseUnit: "piece", packUnit: "piece", unitsPerPack: "1" } : {}) });
    setMedicineOpen(true);
  }
  function openBatch(medicine: Medicine) {
    if (medicine.unitDefinition) { setReceiptTarget(medicine); return; }
    if (pendingStockReceipt) { toast({ title: "Resolve the pending stock receipt before receiving more stock.", variant: "warning" }); return; }
    setBatchTarget(medicine); setBatchError(""); setBatchForm({ ...blankBatch(), purchaseCost: !canViewCost || medicine.costPrice === undefined ? "" : String(medicine.costPrice), sellingPrice: String(medicine.price), mrp: String(medicine.price) });
  }
  async function editCounterProduct(id: string): Promise<boolean> {
    if (!canCatalog || !locationId) return false;
    const epoch = capabilityEpoch.current;
    const request = beginStockLookup();
    try {
      const { items } = await readMedicinePage(locationId, request.signal, { medicineIds: [id] });
      if (!request.isCurrent() || !alive.current || authScopeKey(useAuthStore.getState().user) !== scope || epoch !== capabilityEpoch.current) return false;
      const medicine = items.find(item => item.id === id && item.locationId === locationId);
      if (!medicine) throw new Error("The product is no longer available at this branch.");
      if (capabilities?.inventoryMode === "billing_only" && medicine.unitDefinition && !medicine.retailNonLot) {
        setSupplyTarget(medicine);
        return true;
      }
      openMedicine(medicine);
      setMedicineTab(!medicine.unitDefinition ? "units" : "stock");
      return true;
    } catch (error) {
      if (request.isCurrent() && alive.current && authScopeKey(useAuthStore.getState().user) === scope) {
        toast({ title: "Could not open product", description: message(error, "Refresh the catalogue and try again."), variant: "error" });
      }
      return false;
    }
  }
  function saveMedicine(event: React.FormEvent) {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!medicineForm.name.trim()) next.name = "This field is required.";
    if (!medicineForm.retailNonLot && !medicineForm.genericName.trim()) next.genericName = "This field is required.";
    if (medicineForm.expiryDate && !Number.isFinite(new Date(medicineForm.expiryDate).getTime())) next.expiryDate = "Enter a valid date.";
    const quantity = Number(medicineForm.stockQuantity), cost = Number(medicineForm.costPrice), retail = Number(medicineForm.price);
    if (!medicineForm.stockQuantity || !Number.isSafeInteger(quantity) || quantity < 0) next.stockQuantity = "Enter a whole quantity of zero or more.";
    if (canViewCost && medicineForm.costPrice.trim() && (!Number.isFinite(cost) || cost < 0)) next.costPrice = "Enter a non-negative purchase cost.";
    if (!medicineForm.price.trim() || !Number.isFinite(retail) || retail < 0) next.price = "Enter a non-negative retail price.";
    const reorderLevel = Number(medicineForm.reorderLevel), unitsPerPack = Number(medicineForm.unitsPerPack);
    if (!medicineForm.reorderLevel.trim() || !Number.isSafeInteger(reorderLevel) || reorderLevel < 0) next.reorderLevel = "Enter a non-negative whole reorder level.";
    if ((!editingMedicine || medicineForm.baseUnit) && (!medicineForm.baseUnit || !medicineForm.packUnit || !Number.isSafeInteger(unitsPerPack) || unitsPerPack < 1 || unitsPerPack > 1_000_000)) next.unitsPerPack = "Choose base and pack units with 1 to 1,000,000 base units per pack.";
    const packsPerOuter = Number(medicineForm.packsPerOuter);
    if ((medicineForm.outerPackUnit || medicineForm.packsPerOuter) && (!medicineForm.outerPackUnit || medicineForm.outerPackUnit === medicineForm.packUnit || medicineForm.outerPackUnit === medicineForm.baseUnit || !Number.isSafeInteger(packsPerOuter) || packsPerOuter < 2 || packsPerOuter * unitsPerPack > 1000000)) next.unitsPerPack = "Record a distinct outer pack with at least two inner packs and at most 1,000,000 base units.";
    const barcodes = medicineForm.barcodes.split(",").map(value => value.trim()).filter(Boolean);
    if (barcodes.length > 20 || new Set(barcodes).size !== barcodes.length || barcodes.some(value => !/^[A-Za-z0-9][A-Za-z0-9._/-]{0,63}$/.test(value))) next.barcodes = "Enter up to 20 distinct barcode aliases separated by commas.";
    if (medicineForm.hsnCode && !/^\d{4}(\d{2})?(\d{2})?$/.test(medicineForm.hsnCode)) next.hsnCode = "Enter a 4, 6 or 8 digit HSN code.";
    if (medicineForm.gstRate.trim() && (!Number.isFinite(Number(medicineForm.gstRate)) || Number(medicineForm.gstRate) < 0 || Number(medicineForm.gstRate) > 100)) next.gstRate = "Enter a tax rate from 0 to 100.";
    if (!locationId && !editingMedicine) next.name = "Choose a location before adding medicine.";
    const hasSupply = !medicineForm.retailNonLot && (capabilities?.inventoryMode === "billing_only" || Boolean(medicineForm.supplyBatch || medicineForm.supplyExpiry || medicineForm.supplyMrp));
    const mrpPaise = parseReceiptPaise(medicineForm.supplyMrp);
    if (hasSupply && (!medicineForm.supplyBatch.trim() || !medicineForm.supplyExpiry || mrpPaise === null || mrpPaise < Math.round(retail * 100))) next.supplyMrp = "Record the actual batch, printed expiry and MRP per base unit, at least the selling price.";
    const wDefault = medicineForm.wholesaleDefault.trim() ? parseReceiptPaise(medicineForm.wholesaleDefault) : undefined;
    const wPtr = medicineForm.wholesalePtr.trim() ? parseReceiptPaise(medicineForm.wholesalePtr) : undefined;
    const wPts = medicineForm.wholesalePts.trim() ? parseReceiptPaise(medicineForm.wholesalePts) : undefined;
    if (wDefault === null || wPtr === null || wPts === null) next.wholesaleDefault = "Wholesale, PTR and PTS rates must be non-negative INR amounts with at most 2 decimals.";
    const parsedSchemes: WholesaleSchemeDefinition[] = [];
    const seenSchemeLabels = new Set<string>();
    for (const draft of medicineForm.wholesaleSchemes) {
      const label = draft.label.trim();
      const buyQuantity = Number(draft.buyQuantity);
      const freeQuantity = Number(draft.freeQuantity);
      if (
        !label ||
        label.length > 40 ||
        seenSchemeLabels.has(label.toLowerCase()) ||
        !Number.isSafeInteger(buyQuantity) ||
        buyQuantity < 1 ||
        buyQuantity > 1_000_000 ||
        !Number.isSafeInteger(freeQuantity) ||
        freeQuantity < 1 ||
        freeQuantity > 1_000_000 ||
        !["base", "pack"].includes(draft.unit)
      ) {
        next.wholesaleSchemes = "Each scheme needs a unique label (1-40 chars) and whole Buy & Free quantities (1 to 1,000,000).";
        break;
      }
      seenSchemeLabels.add(label.toLowerCase());
      parsedSchemes.push({ label, buyQuantity, freeQuantity, unit: draft.unit, active: draft.active });
    }
    const hadPreviousSchemes = Boolean(editingMedicine?.wholesalePricing?.schemes?.length);
    const wholesalePricing = (wDefault !== undefined || wPtr !== undefined || wPts !== undefined || parsedSchemes.length > 0 || hadPreviousSchemes)
      ? {
          ...(wDefault !== undefined ? { defaultRatePaise: wDefault } : {}),
          ...(wPtr !== undefined ? { ptrPaise: wPtr } : {}),
          ...(wPts !== undefined ? { ptsPaise: wPts } : {}),
          ...(parsedSchemes.length > 0 || hadPreviousSchemes ? { schemes: parsedSchemes } : {}),
        }
      : undefined;
    setErrors(next);
    if (Object.keys(next).length) { setMedicineTab(next.name || next.genericName || next.batchNumber || next.expiryDate ? "medicine" : next.unitsPerPack || next.barcodes || next.hsnCode || next.gstRate ? "units" : "stock"); return; }
    const payload = { name: medicineForm.name.trim(), genericName: medicineForm.genericName.trim() || medicineForm.name.trim(), ...(medicineForm.composition.trim() ? { composition: medicineForm.composition.trim() } : {}), ...(medicineForm.batchNumber ? { batchNumber: medicineForm.batchNumber.trim() } : {}), ...(medicineForm.expiryDate ? { expiryDate: medicineForm.expiryDate } : {}),
      stockQuantity: quantity, ...(canViewCost && medicineForm.costPrice.trim() ? { costPrice: cost } : {}), price: retail, ...(wholesalePricing ? { wholesalePricing } : {}), locationId: editingMedicine?.locationId || locationId,
      manufacturer: medicineForm.manufacturer.trim(), ...(medicineForm.marketer.trim() ? { marketer: medicineForm.marketer.trim() } : {}), strength: medicineForm.strength.trim(), rackLocation: medicineForm.rackLocation.trim(), category: medicineForm.category, scheduleType: medicineForm.scheduleType, reorderLevel, barcodes,
      ...(!editingMedicine && capabilities?.inventoryMode === "billing_only" ? { retailNonLot: medicineForm.retailNonLot } : {}),
      ...(hasSupply ? { billingSupply: { batchNumber: medicineForm.supplyBatch.trim(), expiry: { precision: medicineForm.supplyPrecision, value: medicineForm.supplyExpiry }, mrpPaise } } : {}),
      ...(medicineForm.hsnCode ? { hsnCode: medicineForm.hsnCode } : {}), ...(medicineForm.gstRate.trim() ? { gstRate: Number(medicineForm.gstRate) } : {}),
      ...(medicineForm.baseUnit ? { unitDefinition: { baseUnit: medicineForm.baseUnit, packUnit: medicineForm.packUnit, unitsPerPack, ...(medicineForm.outerPackUnit ? { outerPackUnit: medicineForm.outerPackUnit, packsPerOuter } : {}) }, ...(editingMedicine ? { expectedUnitVersion: editingMedicine.unitDefinition?.version ?? 0 } : {}) } : {}) };
    const onCreated = afterMedicineCreated.current;
    void commit("medicine", () => editingMedicine ? api.put(`/medicines/${editingMedicine.id}`, payload) : api.post("/medicines", payload), editingMedicine ? "Medicine updated" : "Medicine added", () => {
      setMedicineOpen(false);
      afterMedicineCreated.current = undefined;
      if (!editingMedicine) onCreated?.(payload.name);
    });
  }
  function saveBatch(event: React.FormEvent) {
    event.preventDefault(); if (!batchTarget || pendingStockReceipt) return;
    const quantity = Number(batchForm.quantity), cost = Number(batchForm.purchaseCost), price = Number(batchForm.sellingPrice);
    const hasMrp = batchForm.mrp.trim().length > 0;
    const mrp = hasMrp ? Number(batchForm.mrp) : undefined;
    if (batchForm.unlinkedInwardReason.trim().length < 3 || !batchForm.batchNumber.trim() || !Number.isFinite(new Date(batchForm.expiryDate).getTime()) || !Number.isSafeInteger(quantity) || quantity <= 0 || !batchForm.purchaseCost || !batchForm.sellingPrice || !Number.isFinite(cost) || !Number.isFinite(price) || cost < 0 || price < 0 || (hasMrp && (!Number.isFinite(mrp) || mrp! < price))) { setBatchError("Enter a batch number, valid expiry date, whole quantity, non-negative prices (MRP >= selling price) and an unlinked inward reason."); return; }
    void commit("batch", () => api.post("/pharmacy/batches", { medicineId: batchTarget.id, locationId: batchTarget.locationId, unlinkedInwardReason: batchForm.unlinkedInwardReason.trim(), batchNumber: batchForm.batchNumber.trim(), expiryDate: batchForm.expiryDate, quantity, purchaseCost: cost, sellingPrice: price, ...(mrp !== undefined ? { mrp } : {}) }), "Batch stock added", () => setBatchTarget(null));
  }
  async function openDispense(group: PendingPrescription) {
    if (readDispenseReference(referenceScope)) return;
    setPrescription(group);
    // Do not infer quantities or substitute a similarly named formulation.
    setSelections(group.prescriptions.map(rx => ({ medicineId: medicines.find(medicine => medicine.id === rx.medicineId && medicine.stockQuantity > 0)?.id || "", quantity: 0 })));
    setSelectionStock(medicines.filter(medicine => group.prescriptions.some(rx => rx.medicineId === medicine.id)));
    setStockLookupError("");
    const request = beginStockLookup();
    const ids = [...new Set(group.prescriptions.map(rx => rx.medicineId).filter((id): id is string => Boolean(id)))].slice(0, 100);
    if (!ids.length) { setStockLookupBusy(false); return; }
    setStockLookupBusy(true);
    try {
      const result = await readMedicinePage(locationId, request.signal, { medicineIds: ids });
      if (request.isCurrent() && alive.current) {
        setSelectionStock(result.items);
        setSelections(group.prescriptions.map(rx => ({ medicineId: result.items.find(medicine => medicine.id === rx.medicineId && medicine.stockQuantity > 0)?.id || "", quantity: 0 })));
      }
    } catch { if (request.isCurrent()) setStockLookupError("Prescribed stock could not be loaded. Reopen this prescription to retry."); }
    finally { if (request.isCurrent()) setStockLookupBusy(false); }
  }
  const stockOptions = [...new Map([...selectionStock, ...medicines].map(medicine => [medicine.id, medicine])).values()];
  function selectStock(index: number, medicineId: string) {
    const next = selections.map((item, position) => position === index ? { ...item, medicineId } : item);
    setSelections(next); setSelectionStock(stockOptions.filter(medicine => next.some(item => item.medicineId === medicine.id)));
  }
  const prepared = prepareDispense(prescription?.prescriptions || [], selections, stockOptions, locationId);
  const currentPrescriptions = pending.find(group => group.encounterId === prescription?.encounterId)?.prescriptions || [];
  const prescriptionChanged = Boolean(prescription && prepared.prescriptionIds?.some(id => !currentPrescriptions.some(item => item.id === id)));
  const estimatedTotal = selections.reduce((total, item) => total + (stockOptions.find(medicine => medicine.id === item.medicineId)?.price || 0) * (Number.isFinite(item.quantity) ? item.quantity : 0), 0);
  function dispense(event: React.FormEvent) {
    event.preventDefault(); if (pendingDispenseKey || !prescription || prepared.error || prescriptionChanged || !locationId || catalogError || pendingError || reading || stockLookupBusy || stockLookupError || query !== search.trim()) return;
    const payload = { patientId: prescription.patientId.id, doctorId: prescription.doctorId.id, locationId, items: prepared.items, prescriptionIds: prepared.prescriptionIds, prescriptionAllocations: prepared.prescriptionAllocations,
      ...(/^[a-f\d]{24}$/i.test(prescription.encounterId) ? { encounterId: prescription.encounterId } : {}),
      ...(prescription.appointmentId && /^[a-f\d]{24}$/i.test(prescription.appointmentId) ? { appointmentId: prescription.appointmentId } : {}) };
    void sendDispense(payload as DispensePayload);
  }

  async function sendDispense(payload: DispensePayload, retryKey?: string) {
    if (writeLock.current || (!canManage && !(retryKey && canRecover)) || capabilityError || authScopeKey(useAuthStore.getState().user) !== scope) return;
    writeLock.current = true; setBusy("dispense");
    let key = retryKey;
    try {
      key = key || await reserveDispenseReference(referenceScope);
      if (!alive.current || authScopeKey(useAuthStore.getState().user) !== scope) {
        if (!retryKey) acknowledgeDispenseReference(referenceScope, key);
        return;
      }
      if (retryKey && (pendingDraft.current?.key !== retryKey || readDispenseReference(referenceScope) !== retryKey)) return;
      const pinnedPayload = retryKey ? pendingDraft.current!.payload : JSON.parse(JSON.stringify(payload)) as DispensePayload;
      pendingDraft.current = { key, payload: pinnedPayload };
      setRetryDraftKey(key);
      checkedReference.current = key;
      const result = await submitPharmacyDispense(pinnedPayload, key);
      await acceptDispenseResult(result, key);
    } catch (error) {
      if (alive.current && authScopeKey(useAuthStore.getState().user) === scope) {
        toast({ title: key ? "Dispense outcome not confirmed" : "Dispense not submitted", description: message(error, key ? "Keep the same reference while checking the outcome." : "The dispense reference could not be retained. Check browser storage before trying again."), variant: "warning" });
        if (key) await recoverDispense(key);
      }
    } finally { writeLock.current = false; if (alive.current) setBusy(null); }
  }

  function acknowledgeDispense() {
    if (!confirmedDispense || !pendingDispenseKey || busy) return;
    try {
      acknowledgeDispenseReference(referenceScope, pendingDispenseKey);
      pendingDraft.current = null; setRetryDraftKey(null); checkedReference.current = null; setDispenseResult(null);
    } catch { toast({ title: "Could not acknowledge dispense", description: "The reference could not be cleared. Check it again before continuing.", variant: "error" }); }
  }
  const actionable = Boolean(capabilities) && !capabilityError && catalogLoaded && !catalogError && !busy && !reading && query === search.trim();
  const selectedLocation = locations.find(location => location.id === locationId);
  // Matching and stock filters belong to the server's bounded page. Repeating a
  // substring match here hides valid multi-token, normalized and salt matches.
  const filteredMedicines = medicines;
  const filteredPending = pending.filter(group => `${group.patientId.name} ${group.patientId.phone || ""} ${group.tokenNumber || ""} ${group.prescriptions.map(rx => rx.name).join(" ")}`.toLowerCase().includes(dispenseSearch.trim().toLowerCase().replace(/^#/, "")));
  const canReviewProducts = hasPharmacySettingsAccess(user) && Boolean(capabilities?.moduleEnabled && capabilities.actions.viewStock);
  const stockActionItems = (medicine: Medicine): DropdownItem[] => [
    ...(capabilities?.inventoryMode !== "billing_only" ? [{ label: "Batches, counts & history", icon: <ClipboardCheck size={16} />, onClick: () => setStockTarget(medicine.id) }] : []),
    { label: "Compare medicine brands", icon: <Search size={16} />, onClick: () => setComparisonTarget(medicine.id) },
    ...(canReceive ? [{ label: "Add batch", icon: <Plus size={16} />, onClick: () => openBatch(medicine) }] : []),
    ...(canReviewProducts ? [{ label: "Review product", icon: <ClipboardCheck size={16} />, onClick: () => setReviewTarget(medicine.id) }] : []),
    ...(canReviewProducts ? [{ label: "Product / batch sale holds", icon: <ClipboardCheck size={16} />, onClick: () => setSaleControlTarget(medicine.id) }] : []),
    ...(canCatalog && capabilities?.inventoryMode === "billing_only" && Boolean(medicine.unitDefinition) && !medicine.retailNonLot ? [{ label: "Set batch & MRP", icon: <ClipboardCheck size={16} />, onClick: () => setSupplyTarget(medicine) }] : []),
    ...(canCatalog ? [{ label: "Edit medicine", icon: <Edit3 size={16} />, onClick: () => openMedicine(medicine) }] : []),
    ...((canCatalog || canReceive || Boolean(medicine.barcodes?.length)) ? [{ label: "Print barcode stickers", icon: <Barcode size={16} />, onClick: () => setStickerSeeds([{ medicineId: medicine.id }]) }] : []),
    ...(canCatalog ? [{ label: "Archive medicine", icon: <Trash2 size={16} />, variant: "danger" as const, onClick: () => setDeleting(medicine) }] : []),
  ];
  const canFinance = Boolean(capabilities?.actions.viewSettlements || capabilities?.actions.viewWholesale || capabilities?.actions.sellWholesale || capabilities?.actions.viewPurchases && capabilities.actions.processReturn);
  const canRecords = Boolean(capabilities?.actions.readRegister || capabilities?.actions.readFiles);
  const requestedRecordsSubTab = activeTab === "files" ? "files" : "register";
  const resolvedRecordsTab = capabilities?.actions.readRegister && capabilities?.actions.readFiles ? "Prescription records" : capabilities?.actions.readRegister ? "Prescription registers" : "Prescription files";
  const canViewPickups = Boolean(capabilities?.actions.viewSales && capabilities.retailEnabled !== false);
  const canWholesale = Boolean(capabilities?.wholesaleEnabled && (capabilities?.actions.viewWholesale || capabilities?.actions.sellWholesale));
  const activeView = (activeTab === "staff-guide" ? true : activeTab === "wholesale-sale" ? canWholesale : activeTab === "alerts" && capabilities?.inventoryMode === "billing_only" ? false : activeTab === "files" || activeTab === "register" ? canRecords : activeTab === "external-prescriptions" ? capabilities?.actions.viewExternalPrescriptions : activeTab === "transfers" ? capabilities?.actions.transferStock && capabilities?.actions.viewCost : ["reports", "daily"].includes(activeTab) ? capabilities?.actions.viewReports : activeTab === "till" ? capabilities?.actions.viewTill : activeTab === "finance" ? canFinance : activeTab === "returns" ? capabilities?.actions.viewReturns : activeTab === "counter" ? capabilities?.actions.sell : activeTab === "pickups" ? canViewPickups : activeTab === "sales" ? capabilities?.actions.viewSales : activeTab === "purchases" ? capabilities?.actions.viewPurchases : activeTab === "dispensing" ? capabilities?.actions.viewRxQueue : capabilities?.actions.viewStock) ? (activeTab === "files" ? "register" : activeTab) : capabilities?.actions.viewStock ? "inventory" : capabilities?.actions.viewExternalPrescriptions ? "external-prescriptions" : capabilities?.actions.viewRxQueue ? "dispensing" : capabilities?.actions.viewPurchases ? "purchases" : capabilities?.actions.sell ? "counter" : canWholesale ? "wholesale-sale" : capabilities?.actions.viewSales ? "sales" : capabilities?.actions.viewReturns ? "returns" : canFinance ? "finance" : capabilities?.actions.viewTill ? "till" : capabilities?.actions.viewReports ? "reports" : canRecords ? "register" : capabilities?.actions.transferStock && capabilities?.actions.viewCost ? "transfers" : "staff-guide";
  const workspaceNav = useWorkspacePageNavigation();
  const compactWorkspace = user?.workspaceProfile === "pharmacy" || counterOnly;
  const suppressGlobalHeading = compactWorkspace || Boolean(workspaceNav);
  const compactCounter = compactWorkspace && activeView === "counter";
  const locationContext = (<div className={styles.context}>{locations.length > 1 ? <Select aria-label="Pharmacy location" value={locationId} disabled={Boolean(busy)} onChange={event => onLocationChange(event.target.value)} options={[{ value: "", label: "Choose location" }, ...locations.map(location => ({ value: location.id, label: location.name }))]} /> : <><Building2 size={15} /><p>{selectedLocation?.name || (locationsLoading ? "Loading locations..." : "No location available")}</p></>}</div>);
  const refreshAction = <Button variant="ghost" size="sm" aria-label="Refresh pharmacy" className={styles.icon} disabled={reading || Boolean(busy)} onClick={fetchData}><RotateCw size={17} className={reading ? "animate-spin" : ""} /></Button>;
  const showStockTools = ["inventory", "alerts"].includes(activeView);
  const showImportTool = showStockTools || !capabilities?.actions.viewStock;
  const stockTools = <>
    {showImportTool && Boolean(capabilities?.importKinds?.length) && <Button size="sm" variant="outline" aria-label="Import products" disabled={!locationId} onClick={() => setImportOpen(true)}><Upload size={16} aria-hidden="true" /><span className="sm:hidden">Import</span><span className="hidden sm:inline">Import products</span></Button>}
    {showStockTools && canCreate && <Button size="sm" disabled={!locationId || !actionable || reading} onClick={() => openMedicine()}><Plus size={16} aria-hidden="true" />Add medicine</Button>}
    {showStockTools && canCreate && <Button size="sm" variant="outline" disabled={!locationId || !actionable || reading} onClick={() => setCatalogueOpen(true)}>Find in catalogue</Button>}
  </>;
  const canViewOrgSetup = hasAnyPermission(user, "MANAGE_ORGANIZATION");
  const setupPath = canViewOrgSetup ? organizationWorkspaceUrl(user?.organization_id, "overview", locationId) : hasPharmacySettingsAccess(user) ? "/dashboard/locations" : "";
  const inventory = <>{initialTab === "inventory" && !search.trim() && <PharmacyFirstProductSetup medicines={medicines} locationId={locationId}
    billingOnly={capabilities?.inventoryMode === "billing_only"} canChange={actionable} readRevision={dataRevision} setupPath={setupPath}
    onAdd={canCreate ? () => openMedicine() : undefined} onImport={capabilities?.importKinds?.includes("catalogue") ? () => setImportOpen(true) : undefined} onEdit={canCatalog ? openMedicine : undefined}
    onReview={canReviewProducts ? medicine => setReviewTarget(medicine.id) : undefined}
    onReceive={canReceive ? openBatch : undefined} />}
    <PharmacyInventory medicines={filteredMedicines} billingOnly={capabilities?.inventoryMode === "billing_only"} search={search} filter={filter} barcodeFilter={barcodeFilter} reviewStatus={reviewStatus} reading={reading || query !== search.trim()} loaded={catalogLoaded} error={catalogError} total={catalogTotal} page={catalogPage} pages={catalogPages} busy={Boolean(busy)} actionable={actionable && Boolean(locationId)} onSearch={setSearch} onFilter={value => { setFilter(value); setCatalogPage(1); }} onBarcodeFilter={value => { setBarcodeFilter(value); setCatalogPage(1); }} onReviewStatus={value => { setReviewStatus(value); setCatalogPage(1); }} onPage={setCatalogPage} onRetry={fetchData} actionsFor={stockActionItems} onCreate={canCreate ? () => openMedicine() : undefined} onFind={canCreate ? () => setCatalogueOpen(true) : undefined} onOpenStickers={locationId && medicines.length ? seeds => setStickerSeeds(seeds ?? medicines.slice(0, 15).map(item => ({ medicineId: item.id }))) : undefined} onImport={capabilities?.importKinds?.length ? () => setImportOpen(true) : undefined} importDisabled={!locationId}
      bulkReview={locationId && canReviewProducts ? { locationId, onReviewed: () => { setCounterCatalogueRevision(value => value + 1); void fetchData(); } } : undefined}
      bulkSupply={canCatalog && capabilities?.inventoryMode === "billing_only" && locationId ? { locationId, onSaved: () => { setCounterCatalogueRevision(value => value + 1); void fetchData(); } } : undefined}
      bulkPrice={canCatalog && capabilities?.inventoryMode !== "billing_only" && locationId ? { locationId, onSaved: () => { setCounterCatalogueRevision(value => value + 1); void fetchData(); } } : undefined}>
    {catalogLoaded && medicines.length > 0 && <details className={styles.details} onToggle={event => setShowHealth(event.currentTarget.open)}><summary>Stock on this page</summary>{showHealth && <ChartContainer title="Stock on this page" description="This overview covers the current page; Alerts lists batch expiry dates." height={180}><DonutChart height={180} data={[{ name: "In stock", value: medicines.filter(m => !lowStock(m)).length, color: "var(--chart-2)" }, { name: "Low stock", value: medicines.filter(m => lowStock(m) && m.stockQuantity > 0).length, color: "var(--chart-3)" }, { name: "Out of stock", value: medicines.filter(m => m.stockQuantity === 0).length, color: "var(--danger)" }].filter(value => value.value > 0)} /></ChartContainer>}</details>}
  </PharmacyInventory></>;
  const dispensing = !locationId ? <p className={styles.empty}>Choose a location to view and dispense prescriptions.</p> : <section className={styles.panel} aria-label="Pending prescriptions">
    <div className={`${styles.toolbar} ${styles.toolbarSingle}`}><Input type="search" aria-label="Search prescriptions" icon={<Search size={16} />} placeholder="Patient, phone, token or medicine" value={dispenseSearch} onChange={event => setDispenseSearch(event.target.value)} /></div>
    <Table<PendingPrescription> variant="flat" density="compact" fitContent searchable={false} showColumnVisibility={false} keyField="encounterId" loading={reading && !pendingLoaded} error={pendingError} onRetry={fetchData} data={filteredPending} pagination={filteredPending.length > 10} columns={[
      { key: "patient", header: "Patient", render: group => <div className={styles.identity}><strong>{group.patientId.name} {group.tokenNumber ? <Badge variant="primary">#{group.tokenNumber}</Badge> : null}</strong><small>{group.patientId.phone}</small></div> },
      { key: "doctor", header: "Doctor / visit", render: group => <div className={styles.identity}><span>{group.doctorId?.name}</span><small>{dateLabel(group.appointmentTime || "")}</small></div> },
      { key: "prescriptions", header: "Prescribed", render: group => <div className={styles.identity}><span>{group.prescriptions.length} items</span><small>{group.prescriptions.map(rx => rx.name).join(", ")}</small></div> },
      { key: "action", header: "", align: "right", render: group => canManage && <Button size="sm" disabled={!actionable || reading || Boolean(pendingError) || Boolean(pendingDispenseKey)} onClick={() => openDispense(group)}>Dispense</Button> },
    ]} renderMobileCard={group => <article className={styles.card}><div className={styles.rowHeading}><div className={styles.identity}><strong>{group.patientId.name}</strong>{group.patientId.phone && <a href={`tel:${group.patientId.phone}`} className={styles.meta}><Phone size={12} />{group.patientId.phone}</a>}</div>{group.tokenNumber ? <Badge variant="primary">#{group.tokenNumber}</Badge> : null}</div><div className={styles.meta}><span>{group.doctorId?.name}</span><span>{dateLabel(group.appointmentTime || "")}</span></div><p className={styles.meta}>{group.prescriptions.length} prescribed: {group.prescriptions.map(rx => rx.name).join(", ")}</p>{canManage && <Button size="sm" disabled={!actionable || reading || Boolean(pendingError) || Boolean(pendingDispenseKey)} onClick={() => openDispense(group)}>Dispense</Button>}</article>} emptyMessage={dispenseSearch ? "No prescriptions match this search." : "No prescriptions awaiting dispensing."} />
  </section>;

  if (locationId && !capabilities && !capabilityError) return <PharmacySkeleton counter={user?.workspaceProfile === "pharmacy" || counterOnly} />;
  return <div className={styles.workspace} data-counter-layout={compactCounter || undefined}>
    {initialTab === "counter" && <div className="flex items-center justify-between gap-3 px-3 py-2 text-sm text-text-secondary">
      <span>{selectedLocation?.name}</span>{setupPath && <Link className="min-h-11 content-center font-medium text-accent underline" href={setupPath}>Check setup progress</Link>}
    </div>}
    {suppressGlobalHeading ? <h1 className="sr-only">{compactCounter || counterOnly ? "Counter sales" : "Pharmacy"}</h1> : <div className={styles.workspaceHeading}>
    <header className={styles.header}>
      <div><h1>{counterOnly ? "Counter sales" : "Pharmacy"}</h1><p>{counterOnly ? "Create bills, collect payments and manage your cash drawer" : "Sales, inventory and branch records"}</p></div>
      <div className={styles.actions}>
        <Button variant="ghost" size="sm" aria-label="Refresh pharmacy" className={styles.icon} disabled={reading || Boolean(busy)} onClick={fetchData}><RotateCw size={17} className={reading ? "animate-spin" : ""} /></Button>
        {activeView !== "inventory" && stockTools}
      </div>
    </header>
    {locationContext}
    </div>}
    <Modal busy={importBusy} open={importOpen && Boolean(capabilities?.importKinds?.length)} presentation="sheet" onClose={() => setImportOpen(false)} title="Reviewed pharmacy import" size="lg" bodyClassName={styles.dialog}>
      {importOpen && capabilities?.importKinds?.length && <PharmacyImports locationId={locationId} allowedKinds={capabilities.importKinds} billingOnly={capabilities.actions.viewStock ? capabilities.inventoryMode === "billing_only" : undefined} simpleBilling={capabilities.inventoryMode === "billing_only" && capabilities.generalMerchandiseWithoutBatch} canReviewProducts={canReviewProducts}
        onCommitted={() => { setCounterCatalogueRevision(value => value + 1); void fetchData(); }}
        onBusyChange={setImportBusy}
        onOpenCounter={capabilities.actions.sell ? () => { setActiveTab("counter"); setImportOpen(false); } : undefined}
        onOpenCatalogue={capabilities.actions.viewStock ? () => { setActiveTab("inventory"); setImportOpen(false); } : undefined} />}
    </Modal>
    {catalogueOpen && canCreate && locationId && <PharmacyCatalogueDiscovery inventoryMode={capabilities?.inventoryMode || "tracked"} locationId={locationId} onClose={() => setCatalogueOpen(false)} onAdded={() => { setCatalogueOpen(false); void fetchData(); }} onCreateLocal={() => { setCatalogueOpen(false); openMedicine(); }} onImportLocal={capabilities?.importKinds?.includes("catalogue") ? () => { setCatalogueOpen(false); setImportOpen(true); } : undefined} />}
    {locationError && <Alert variant="error" title="Locations could not be loaded" action={<Button size="sm" variant="outline" onClick={onRetryLocations}>Retry locations</Button>}>{locationError}</Alert>}
    {capabilityError && <Alert variant="error" title="Pharmacy access unavailable" action={<Button size="sm" variant="outline" onClick={fetchData}>Retry access check</Button>}>{capabilityError}</Alert>}
    {capabilities && user?.workspaceProfile === "pharmacy" && user.role === "pharmacist" && !hasAnyPermission(user, "PHARMACY_SELL", "MANAGE_ORGANIZATION") && <Alert variant="info" title="Counter sales access is not assigned">Your current role provides inventory access. Ask the owner to assign a counter sales role in Roles & permissions if you work at the sales counter.</Alert>}
    {capabilities && !capabilities.enabled && <Alert variant="warning" title="Pharmacy is disabled here">Authorized stock and history remain available. New stock changes and prescription supply are disabled.</Alert>}
    {capabilities && capabilities.enabled && capabilities.retailEnabled === false && (
      <Alert variant="info" title={capabilities.wholesaleEnabled ? "Wholesale branch" : "Stock-only warehouse"}>Use the available purchasing and stock tools for this branch.</Alert>
    )}
    {capabilities && !capabilities.moduleEnabled && <Alert variant="warning" title="Pharmacy module disabled">Contact your organization administrator about module availability.</Alert>}
    {capabilities?.commercialEntitlement === "unavailable" && <Alert variant="warning" title="Pharmacy product unavailable">An active pharmacy product at this branch is required for new sales and stock receipts. Authorized records, recovery, collections, returns and reports remain available. Contact your organization administrator to review the subscription.</Alert>}
    <PharmacyStockReceipts medicine={receiptTarget} locationId={locationId} canReceive={canReceive} canRecover={Boolean(capabilities?.actions.readMovements)} onClose={() => setReceiptTarget(null)} onCommitted={() => { void fetchData(); }} onPrintStickers={seed => setStickerSeeds([seed])} />
    {reviewTarget && canReviewProducts && <PharmacyProductReview medicineId={reviewTarget} locationId={locationId} onClose={() => setReviewTarget(null)} onReviewed={() => { void fetchData(); }} />}
    {supplyTarget && canCatalog && (
      <PharmacyBillingSupplyModal
        key={`${scope}:${locationId}:${supplyTarget.id}`}
        medicine={supplyTarget}
        locationId={locationId}
        onClose={() => setSupplyTarget(null)}
        onSaved={() => {
          setSupplyTarget(null);
          setCounterCatalogueRevision(value => value + 1);
          toast({ title: "Billing supply updated", variant: "success" });
          void fetchData();
        }}
      />
    )}
    {comparisonTarget && capabilities?.actions.viewStock && <PharmacyAlternatives key={`${scope}:${locationId}:${comparisonTarget}`} medicineId={comparisonTarget} locationId={locationId} onClose={() => setComparisonTarget(null)} />}
    {stockTarget && capabilities?.actions.viewStock && <PharmacyProductStockTools key={`${scope}:${locationId}:${stockTarget}:${Boolean(capabilities.actions.viewCost)}`} medicineId={stockTarget} locationId={locationId} canAdjust={Boolean(capabilities?.actions.adjustStock && actionable)} canReadMovements={Boolean(capabilities?.actions.readMovements)} onClose={() => setStockTarget(null)} onChanged={() => { void fetchData(); }} onPrintStickers={seed => setStickerSeeds([seed])} />}
    {saleControlTarget && canReviewProducts && <PharmacySaleControls medicineId={saleControlTarget} locationId={locationId} onClose={() => setSaleControlTarget(null)} onChanged={() => { void fetchData(); }} />}
    {!locationId && !locationError && <p className={styles.empty}>{locations.length ? "Choose a location to view pharmacy records." : "No locations are assigned to your account. Ask your administrator to assign your pharmacy branch."}</p>}
    {canRecover && pendingDispenseKey && (confirmedDispense ? <Alert variant="success" title="Dispense confirmed" action={<Button size="sm" variant="outline" disabled={Boolean(busy)} onClick={acknowledgeDispense}>Done</Button>}>
      Invoice <strong>{confirmedDispense.dispenseOperation.invoiceNumber}</strong>. Added {money(confirmedDispense.dispenseOperation.addedAmount)}{confirmedDispense.dispenseOperation.appendedToExisting ? " to the existing bill" : " to a new bill"}. Total at posting: {money(confirmedDispense.totalAmount)}.
      <PharmacyDocumentButton invoice={confirmedDispense} />
    </Alert> : <Alert variant="warning" title="Pending dispense outcome" action={<div className={styles.actions}>
      <Button size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => { void checkDispenseOutcome(pendingDispenseKey); }}>Check outcome</Button>
      {retryDraftKey === pendingDispenseKey && <Button size="sm" disabled={Boolean(busy)} onClick={() => { if (pendingDraft.current) void sendDispense(pendingDraft.current.payload, pendingDispenseKey); }}>Retry same dispense</Button>}
    </div>}><p>{recoveryMessage || "Checking the existing dispense before allowing another bill."}</p><p className={styles.reference}>Reference: {pendingDispenseKey}</p></Alert>)}
    {catalogError && activeTab === "dispensing" && <Alert variant="error" title="Inventory unavailable" action={<Button size="sm" variant="outline" onClick={fetchData}>Retry inventory</Button>}>{catalogError}</Alert>}

    {locationId && capabilities && <PharmacyNavigation toolbarContext={suppressGlobalHeading && activeView !== "counter" && (!["sales", "inventory", "wholesale-sale", "pickups", "alerts", "returns", "daily", "reports", "purchases", "till", "finance", "transfers", "register", "files", "external-prescriptions"].includes(activeView) || locations.length > 1) ? locationContext : undefined} toolbarActions={suppressGlobalHeading && !["counter", "wholesale-sale", "sales", "inventory", "pickups", "alerts", "returns", "daily", "reports", "purchases", "till", "finance", "transfers", "register", "files", "external-prescriptions"].includes(activeView) ? <>{stockTools}{refreshAction}</> : undefined} compact={compactWorkspace} className={styles.tabs} variant="pills" activeTab={activeView} onChange={tab => { if (tab !== "sales") setSalesDate(undefined); setActiveTab(tab); }} scrollActiveIntoView={false} tabs={[
      { id: "inventory", label: capabilities.inventoryMode === "billing_only" ? "Catalogue" : "Inventory", badge: catalogLoaded ? catalogTotal ?? medicines.length : undefined, content: inventory },
      { id: "dispensing", label: "Dispense", badge: locationId && pendingLoaded ? pending.length : undefined, content: dispensing },
      { id: "alerts", label: "Alerts", content: <PharmacyAlertsCenter toolbarActions={suppressGlobalHeading ? <><div className="hidden items-center gap-2 md:flex">{stockTools}{refreshAction}</div><div className="md:hidden"><Dropdown align="right" trigger={<Button size="xs" variant="ghost" aria-label="Stock and expiry actions"><Plus size={16} aria-hidden="true" /></Button>} items={[
        ...(canCreate ? [{ label: "Add medicine", disabled: !locationId || !actionable || reading, onClick: () => openMedicine() }, { label: "Find in catalogue", disabled: !locationId || !actionable || reading, onClick: () => setCatalogueOpen(true) }] : []),
        ...(capabilities.importKinds?.length ? [{ label: "Import products", disabled: !locationId, onClick: () => setImportOpen(true) }] : []),
        { label: "Refresh alerts", disabled: reading || Boolean(busy), onClick: () => { void fetchData(); } },
      ]} /></div></> : undefined} locationId={locationId} medicines={medicines} canManage={canReceive && actionable} onOpenAddBatch={openBatch} refreshKey={dataRevision} onShortbook={capabilities?.actions.managePurchases ? medicine => { if (medicine.unitDefinition) { setShortbookProduct({ ...medicine, unitDefinition: medicine.unitDefinition }); setActiveTab("purchases"); } } : undefined} onSupplierReturn={capabilities?.actions.viewPurchases && capabilities.actions.processReturn ? source => { setSupplierReturnTarget(source); setActiveTab("finance"); } : undefined} /> },
      { id: "purchases", label: "Purchases", content: <PharmacyPurchases capabilities={capabilities} initialShortbookProduct={shortbookProduct} locationId={locationId} canViewCost={Boolean(capabilities?.actions.viewCost)} canManage={Boolean(capabilities?.actions.managePurchases)} canReceive={Boolean(capabilities?.actions.receiveStock)} onCreateProduct={canCreate ? (name, onSaved) => openMedicine(undefined, name, onSaved) : undefined} /> },
      { id: "counter", label: "Counter sale", content: <PharmacyCounter generalMerchandiseWithoutBatch={capabilities?.generalMerchandiseWithoutBatch} onViewHistory={capabilities?.actions.viewSales ? () => setActiveTab("sales") : undefined} toolbarContext={suppressGlobalHeading && locations.length > 1 ? locationContext : undefined} toolbarActions={suppressGlobalHeading ? refreshAction : undefined} initialPickup={pickupDraft} onPickupConsumed={consumePickupDraft} onPickupPrepared={() => { setPickupDraft(null); setActiveTab("pickups"); }} compact={user?.workspaceProfile === "pharmacy" || counterOnly} locationId={locationId} inventoryMode={capabilities?.inventoryMode || "tracked"} canCollect={Boolean(capabilities?.actions.collect)} canOpenTill={Boolean(capabilities?.actions.openTill)} canViewCost={Boolean(capabilities?.actions.viewCost)} canManageCatalog={canCatalog} canReceiveStock={canReceive} canReviewProducts={canReviewProducts} onCreateLocal={canCatalog ? name => openMedicine(undefined, name) : undefined} onEditProduct={canCatalog ? id => editCounterProduct(id) : undefined} catalogueEditorOpen={(medicineOpen || Boolean(supplyTarget)) && canCatalog} catalogueRevision={counterCatalogueRevision} onProductReviewed={() => { void fetchData(); }} /> },
      { id: "returns", label: "Returns", content: <PharmacyReturns initialInvoiceId={returnInvoice || undefined} locationId={locationId} canProcess={Boolean(capabilities?.actions.processReturn)} canApprove={Boolean(capabilities?.actions.approveReturn)} /> },
      { id: "daily", label: "Daily overview", content: <PharmacyDailyOverview locationId={locationId} canViewStock={Boolean(capabilities?.actions.viewStock && capabilities?.inventoryMode !== "billing_only")} canViewDrawer={Boolean(capabilities?.actions.viewTill)} onStock={() => setActiveTab("alerts")} onDrawer={() => setActiveTab("till")} onSales={capabilities.actions.viewSales ? date => { setSalesDate(date); setActiveTab("sales"); } : undefined} onReport={(kind, date) => { setReportSeed({ kind, date }); setActiveTab("reports"); }} /> },
      { id: "reports", label: "Reports & exports", content: <PharmacyReports locationId={locationId} initial={reportSeed} /> },
      { id: "till", label: "Cash drawer", content: <PharmacyTill locationId={locationId} canOpen={Boolean(capabilities?.actions.openTill)} canClose={Boolean(capabilities?.actions.closeTill)} canMove={Boolean(capabilities?.actions.moveTillCash)} compact={user?.workspaceProfile === "pharmacy" || counterOnly} /> },
      { id: "finance", label: "Finance & dues", content: <PharmacyFinance initialReturn={supplierReturnTarget} locationId={locationId} canViewSuppliers={Boolean(capabilities?.actions.viewPurchases)} canViewCustomers={Boolean(capabilities?.actions.viewReturns || capabilities?.actions.viewSettlements || capabilities?.actions.viewWholesale || capabilities?.actions.sellWholesale)} canSettle={Boolean(capabilities?.actions.settle)} canReturn={Boolean(capabilities?.actions.processReturn)} canCollect={Boolean(capabilities?.actions.collect)} canViewSales={Boolean(capabilities?.actions.viewSales)} canOpening={Boolean(capabilities?.actions.openingBalances)} /> },
      { id: "transfers", label: "Stock transfers", content: <PharmacyTransfers locationId={locationId} locations={locations} canStart={Boolean(capabilities?.enabled && capabilities.commercialEntitlement !== "unavailable")} /> },
      { id: "register", label: resolvedRecordsTab, content: <PharmacyPrescriptionRecords locationId={locationId} canReadRegister={Boolean(capabilities?.actions.readRegister)} canExportRegister={Boolean(capabilities.actions.exportRegister)} canReadFiles={Boolean(capabilities?.actions.readFiles)} canManageFiles={Boolean(capabilities.actions.manageRecords)} initialTab={requestedRecordsSubTab} /> },
      { id: "external-prescriptions", label: "Outside prescriptions", content: <PharmacyExternalPrescriptions locationId={locationId} inventoryMode={capabilities.inventoryMode || "tracked"} canSupply={Boolean(capabilities.actions.externalDispense)} canSell={Boolean(capabilities.actions.sell)} canCollect={Boolean(capabilities.actions.collect)} canOpenTill={Boolean(capabilities.actions.openTill)} canViewSales={Boolean(capabilities.actions.viewSales)} /> },
      { id: "pickups", label: "Medicine pickups", content: <PharmacyPickups onPrepare={row => { setPickupDraft(row); setActiveTab("counter"); }} onResolveBill={capabilities?.actions.viewReturns ? id => { setReturnInvoice(id); setActiveTab("returns"); } : undefined} locationId={locationId} canPrepare={Boolean(capabilities?.actions.sell)} canCollect={Boolean(capabilities?.actions.collect)} canOpenTill={Boolean(capabilities?.actions.openTill)} /> },
      { id: "sales", label: "Sales & collections", content: <PharmacyCollections locationId={locationId} initialDate={salesDate} canCollect={Boolean(capabilities?.actions.collect)} canOpenTill={Boolean(capabilities?.actions.openTill)} onNewSale={capabilities?.actions.sell ? () => setActiveTab("counter") : undefined} /> },
      { id: "wholesale-sale", label: "Wholesale sale", content: <PharmacyWholesaleSale key={`${scope}:${locationId}:${capabilities.inventoryMode || "tracked"}`} locationId={locationId} organizationId={capabilities.organizationId || user?.organization_id} inventoryMode={capabilities.inventoryMode || "tracked"} canViewCost={Boolean(capabilities?.actions.viewCost)} canOverridePrice={Boolean(capabilities?.actions.overrideWholesalePrice)} canSellWholesale={Boolean(capabilities?.actions.sellWholesale)} canManageParties={Boolean(capabilities?.actions.manageWholesaleParties)} canCollect={Boolean(capabilities?.actions.collect)} canOpenTill={Boolean(capabilities?.actions.openTill)} canViewSales={Boolean(capabilities?.actions.viewSales)} canOverrideCredit={Boolean(capabilities?.actions.overrideCreditPolicy || hasAnyPermission(user, "MANAGE_ORGANIZATION"))} /> },
      { id: "staff-guide", label: "Staff guide", content: <PharmacyStaffGuide capabilities={capabilities} onNavigate={tab => { if (tab !== "sales") setSalesDate(undefined); setActiveTab(tab); }} /> },
    ].filter(tab => tab.id === "staff-guide" ? true : tab.id === "wholesale-sale" ? canWholesale : tab.id === "alerts" && capabilities?.inventoryMode === "billing_only" ? false : tab.id === "register" ? canRecords : tab.id === "external-prescriptions" ? capabilities?.actions.viewExternalPrescriptions : tab.id === "transfers" ? capabilities?.actions.transferStock && capabilities?.actions.viewCost : ["reports", "daily"].includes(tab.id) ? capabilities?.actions.viewReports : tab.id === "till" ? capabilities?.actions.viewTill : tab.id === "finance" ? canFinance : tab.id === "returns" ? capabilities?.actions.viewReturns : tab.id === "counter" ? capabilities?.actions.sell : tab.id === "pickups" ? canViewPickups : tab.id === "sales" ? capabilities?.actions.viewSales : tab.id === "purchases" ? capabilities?.actions.viewPurchases : tab.id === "dispensing" ? capabilities?.actions.viewRxQueue : capabilities?.actions.viewStock)} />}

    <Modal open={medicineOpen} presentation="sheet" onClose={() => setMedicineOpen(false)} busy={busy === "medicine"} title={editingMedicine ? "Edit medicine" : "Add medicine"} description={editingMedicine?.name || selectedLocation?.name} size="lg" bodyClassName={styles.dialog} footer={<><Button variant="outline" size="sm" disabled={Boolean(busy)} onClick={() => setMedicineOpen(false)}>Cancel</Button><Button size="sm" type="submit" form="medicine-form" loading={busy === "medicine"}>Save medicine</Button></>}>
      <form id="medicine-form" onSubmit={saveMedicine} noValidate>
        <Tabs variant="pills" activeTab={medicineTab} onChange={setMedicineTab} scrollActiveIntoView={false} tabs={[{ id: "medicine", label: "Medicine" }, { id: "stock", label: "Stock & pricing" }, { id: "units", label: "Units & codes" }]} />
        <fieldset disabled={Boolean(busy)} className={styles.form} hidden={medicineTab !== "medicine"}>
          {!editingMedicine && capabilities?.inventoryMode === "billing_only" && medicineForm.scheduleType === "general" && <Checkbox
            label="General merchandise without batch or expiry requirements"
            checked={medicineForm.retailNonLot}
            onChange={event => setMedicineForm(previous => event.target.checked
              ? { ...previous, retailNonLot: true, category: "other", baseUnit: "piece", packUnit: "piece", unitsPerPack: "1" }
              : { ...previous, retailNonLot: false })}
          />}
          <Input label="Medicine name *" value={medicineForm.name} onChange={event => setMedicineForm({ ...medicineForm, name: event.target.value })} error={errors.name} autoComplete="off" required />
          {!medicineForm.retailNonLot && <div className={styles.fieldGrid}><Input label="Generic composition *" value={medicineForm.genericName} onChange={event => setMedicineForm({ ...medicineForm, genericName: event.target.value })} error={errors.genericName} required /><Input label="Exact composition (optional)" maxLength={500} value={medicineForm.composition} onChange={event => setMedicineForm({ ...medicineForm, composition: event.target.value })} /></div>}
          <div className={styles.fieldGrid}><Input label="Strength" maxLength={80} value={medicineForm.strength} onChange={event => setMedicineForm({ ...medicineForm, strength: event.target.value })} /><Input label="Manufacturer" maxLength={200} value={medicineForm.manufacturer} onChange={event => setMedicineForm({ ...medicineForm, manufacturer: event.target.value })} /><Input label="Marketer (optional)" maxLength={200} value={medicineForm.marketer} onChange={event => setMedicineForm({ ...medicineForm, marketer: event.target.value })} /></div>
          <div className={styles.fieldGrid}><Select label="Dosage form" value={medicineForm.category} onChange={event => setMedicineForm({ ...medicineForm, category: event.target.value })} options={medicineForms.map(value => ({ value, label: value }))} />
            <Select label="Sale restrictions" value={medicineForm.scheduleType} disabled={Boolean(editingMedicine) || medicineForm.retailNonLot} onChange={event => setMedicineForm({ ...medicineForm, scheduleType: event.target.value })} options={["general", "otc", "schedule_g", "schedule_h", "schedule_h1", "schedule_x", "narcotic"].map(value => ({ value, label: value.replaceAll("_", " ") }))} /></div>
          <p className={styles.meta}>Restricted supply needs separate classification and professional review. Existing sale restrictions are changed through that review.</p>
          {editingMedicine && (medicineForm.batchNumber || medicineForm.expiryDate) && <div className={styles.fieldGrid}><Input label="Catalog batch" value={medicineForm.batchNumber} readOnly /><Input label="Catalog expiry" value={medicineForm.expiryDate} readOnly /></div>}
        </fieldset>
        <fieldset disabled={Boolean(busy)} className={styles.form} hidden={medicineTab !== "stock"}>
          <div className={styles.fieldGrid}>{editingMedicine && canViewCost && <Input label="Purchase cost *" type="number" inputMode="decimal" step="0.01" value={medicineForm.costPrice} onChange={event => setMedicineForm({ ...medicineForm, costPrice: event.target.value })} error={errors.costPrice} />}<Input label="Retail price *" type="number" min="0" inputMode="decimal" step="0.01" value={medicineForm.price} onChange={event => setMedicineForm({ ...medicineForm, price: event.target.value })} error={errors.price} required /></div>
          {(capabilities?.wholesaleEnabled || editingMedicine?.wholesalePricing) && (<>
          {(() => {
            const baseLabel = medicineForm.baseUnit || "base unit";
            const rateUnitSuffix = `INR / ${baseLabel}`;
            const packCount = Number(medicineForm.unitsPerPack);
            const showPackPreview = Boolean(medicineForm.packUnit && medicineForm.baseUnit && Number.isSafeInteger(packCount) && packCount > 1);
            const gstPct = Number(medicineForm.gstRate);
            const gstMultiplier = Number.isFinite(gstPct) && gstPct > 0 ? 1 + gstPct / 100 : 1;
            const rawRates: Array<[string, number | null]> = [
              ["Default", parseReceiptPaise(medicineForm.wholesaleDefault)],
              ["PTR", parseReceiptPaise(medicineForm.wholesalePtr)],
              ["PTS", parseReceiptPaise(medicineForm.wholesalePts)],
            ];
            const rateEntries = rawRates.filter((entry): entry is [string, number] => entry[1] !== null && entry[1] > 0);
            const supplyMrpPaise = parseReceiptPaise(medicineForm.supplyMrp);
            const mrpCheck = supplyMrpPaise ?? parseReceiptPaise(medicineForm.price);
            const mrpCheckLabel = supplyMrpPaise !== null ? "captured MRP" : "retail price";
            const highRateEntry = mrpCheck && mrpCheck > 0
              ? rateEntries.find(([, paise]) => Math.round(paise * gstMultiplier) > mrpCheck)
              : undefined;
            return (
              <div className="space-y-2">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <Input label={`Default wholesale rate (${rateUnitSuffix})`} type="number" min="0" inputMode="decimal" step="0.01" value={medicineForm.wholesaleDefault} error={errors.wholesaleDefault} onChange={event => setMedicineForm({ ...medicineForm, wholesaleDefault: event.target.value })} />
                  <Input label={`PTR rate (${rateUnitSuffix})`} type="number" min="0" inputMode="decimal" step="0.01" value={medicineForm.wholesalePtr} onChange={event => setMedicineForm({ ...medicineForm, wholesalePtr: event.target.value })} />
                  <Input label={`PTS rate (${rateUnitSuffix})`} type="number" min="0" inputMode="decimal" step="0.01" value={medicineForm.wholesalePts} onChange={event => setMedicineForm({ ...medicineForm, wholesalePts: event.target.value })} />
                </div>
                <p className="text-[11px] leading-relaxed text-text-secondary">
                  Wholesale rates are exclusive of GST per {baseLabel}.
                  {showPackPreview && rateEntries.length > 0 && (
                    <>
                      {" "}1 {medicineForm.packUnit} ({packCount} {baseLabel}):{" "}
                      {rateEntries.map(([name, paise]) => `${name} ${money((paise * packCount) / 100)}${gstMultiplier > 1 ? ` (${money((paise * packCount * gstMultiplier) / 100)} incl. ${gstPct}% GST)` : ""}`).join(" · ")}.
                    </>
                  )}
                </p>
                {highRateEntry && (
                  <p role="alert" className="text-[11px] font-medium text-warning-text">
                    {highRateEntry[0]} incl. GST ({money((highRateEntry[1] * gstMultiplier) / 100)}/{baseLabel}) exceeds {mrpCheckLabel} ({money(mrpCheck! / 100)}/{baseLabel}); verify batch MRP allows this rate.
                  </p>
                )}
              </div>
            );
          })()}
              <div className="space-y-2 rounded-lg border border-border/70 p-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <strong className="text-xs font-semibold text-text">Wholesale trade schemes</strong>
                    <p className="text-[11px] text-text-secondary">Same-product free goods schemes (e.g. 10+2).</p>
                  </div>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    disabled={medicineForm.wholesaleSchemes.length >= 10}
                    onClick={() => setMedicineForm({
                      ...medicineForm,
                      wholesaleSchemes: [...medicineForm.wholesaleSchemes, { label: "", buyQuantity: "10", freeQuantity: "1", unit: "base", active: true }],
                    })}
                  >
                    + Add scheme
                  </Button>
                </div>
                {medicineForm.wholesaleSchemes.map((scheme, index) => (
                  <div key={index} className="grid grid-cols-2 gap-2 border-t border-border/50 pt-2 sm:grid-cols-6 sm:items-end">
                    <Input
                      size="sm"
                      label="Label"
                      maxLength={40}
                      placeholder="e.g. 10+2"
                      value={scheme.label}
                      onChange={event => setMedicineForm({
                        ...medicineForm,
                        wholesaleSchemes: medicineForm.wholesaleSchemes.map((item, idx) => idx === index ? { ...item, label: event.target.value } : item),
                      })}
                    />
                    <Input
                      size="sm"
                      label="Buy qty"
                      type="number"
                      min="1"
                      step="1"
                      value={scheme.buyQuantity}
                      onChange={event => setMedicineForm({
                        ...medicineForm,
                        wholesaleSchemes: medicineForm.wholesaleSchemes.map((item, idx) => idx === index ? { ...item, buyQuantity: event.target.value } : item),
                      })}
                    />
                    <Input
                      size="sm"
                      label="Free qty"
                      type="number"
                      min="1"
                      step="1"
                      value={scheme.freeQuantity}
                      onChange={event => setMedicineForm({
                        ...medicineForm,
                        wholesaleSchemes: medicineForm.wholesaleSchemes.map((item, idx) => idx === index ? { ...item, freeQuantity: event.target.value } : item),
                      })}
                    />
                    <Select
                      size="sm"
                      label="Scheme unit"
                      value={scheme.unit}
                      onChange={event => setMedicineForm({
                        ...medicineForm,
                        wholesaleSchemes: medicineForm.wholesaleSchemes.map((item, idx) => idx === index ? { ...item, unit: event.target.value as "base" | "pack" } : item),
                      })}
                      options={[{ value: "base", label: medicineForm.baseUnit || "base" }, { value: "pack", label: medicineForm.packUnit || "pack" }]}
                    />
                    <Checkbox
                      label="Active"
                      checked={scheme.active}
                      onChange={event => setMedicineForm({
                        ...medicineForm,
                        wholesaleSchemes: medicineForm.wholesaleSchemes.map((item, idx) => idx === index ? { ...item, active: event.target.checked } : item),
                      })}
                    />
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      onClick={() => setMedicineForm({
                        ...medicineForm,
                        wholesaleSchemes: medicineForm.wholesaleSchemes.filter((_, idx) => idx !== index),
                      })}
                    >
                      Remove
                    </Button>
                  </div>
                ))}
                {errors.wholesaleSchemes && <p className="text-xs text-danger-text">{errors.wholesaleSchemes}</p>}
              </div>
          </>)}
          {capabilities?.inventoryMode !== "billing_only" && <div className={styles.fieldGrid}><Input label="Stock quantity" type="number" value={medicineForm.stockQuantity} readOnly /><Input label="Reorder level *" type="number" min="0" step="1" value={medicineForm.reorderLevel} onChange={event => setMedicineForm({ ...medicineForm, reorderLevel: event.target.value })} error={errors.reorderLevel} /></div>}
          {!medicineForm.retailNonLot && (capabilities?.inventoryMode === "billing_only" || editingMedicine?.billingSupply) && <fieldset className={styles.form}><legend>Billing-only supply details</legend><p className={styles.meta}>Record the batch on the goods being supplied. Update these details when the supplied batch changes. This creates no stock receipt.</p><Input label="Supply batch number" maxLength={100} value={medicineForm.supplyBatch} onChange={event => setMedicineForm({ ...medicineForm, supplyBatch: event.target.value })} /><Select label="Printed expiry precision" value={medicineForm.supplyPrecision} onChange={event => setMedicineForm({ ...medicineForm, supplyPrecision: event.target.value, supplyExpiry: "" })} options={[{ value: "month", label: "Month" }, { value: "day", label: "Day" }]} /><DatePicker label="Printed supply expiry" mode={medicineForm.supplyPrecision === "month" ? "month" : "date"} value={medicineForm.supplyExpiry} onChange={value => setMedicineForm({ ...medicineForm, supplyExpiry: value })} /><Input label="MRP per base unit (INR)" inputMode="decimal" value={medicineForm.supplyMrp} error={errors.supplyMrp} onChange={event => setMedicineForm({ ...medicineForm, supplyMrp: event.target.value })} /></fieldset>}
          <Input label="Rack / shelf (optional)" maxLength={60} value={medicineForm.rackLocation} onChange={event => setMedicineForm({ ...medicineForm, rackLocation: event.target.value })} placeholder="e.g. A3 / Shelf 2" />
          <p className={styles.meta}>{capabilities?.inventoryMode === "billing_only" ? "Stock is not tracked at this branch. Catalogue selling price and actual supply details are checked when saving a bill." : "New catalogue items start with zero stock. Use Add batch to receive stock."} Prices are in INR per base unit.</p>
        </fieldset>
        <fieldset disabled={Boolean(busy)} className={styles.form} hidden={medicineTab !== "units"}>
          <div className={styles.fieldGrid}><Select label="Base unit" value={medicineForm.baseUnit} onChange={event => setMedicineForm({ ...medicineForm, baseUnit: event.target.value })} options={[{ value: "", label: "Select base unit" }, ...baseUnits.map(value => ({ value, label: value }))]} />
            <Select label="Pack unit" value={medicineForm.packUnit} onChange={event => setMedicineForm({ ...medicineForm, packUnit: event.target.value })} options={[{ value: "", label: "Select pack unit" }, ...packUnits.map(value => ({ value, label: value }))]} /></div>
          <Input label="Base units per pack" type="number" min="1" max="1000000" step="1" value={medicineForm.unitsPerPack} onChange={event => setMedicineForm({ ...medicineForm, unitsPerPack: event.target.value })} error={errors.unitsPerPack} />
          <p className={styles.meta}>Stock quantities use base units. Units can be edited only before stock or batch history exists. Existing unclassified quantities need review.</p>
          <div className={styles.fieldGrid}><Select label="Outer pack (optional)" value={medicineForm.outerPackUnit} onChange={event => setMedicineForm({ ...medicineForm, outerPackUnit: event.target.value, packsPerOuter: "" })} options={[{ value: "", label: "No outer pack" }, ...packUnits.filter(value => value !== medicineForm.packUnit && value !== medicineForm.baseUnit).map(value => ({ value, label: value }))]} /><Input label="Inner packs per outer pack" type="number" min="2" max="1000000" step="1" disabled={!medicineForm.outerPackUnit} value={medicineForm.packsPerOuter} onChange={event => setMedicineForm({ ...medicineForm, packsPerOuter: event.target.value })} /></div>
          <p className={styles.meta}>Record the printed relationship, for example 1 box = 10 strips and 1 strip = 10 tablets. No conversion factor is assumed.</p>
          <div className="flex flex-wrap items-end gap-2">
            <Input containerClassName="min-w-0 flex-1" label="Barcode aliases" placeholder="Separate aliases with commas; keep leading zeros" value={medicineForm.barcodes} onChange={event => setMedicineForm({ ...medicineForm, barcodes: event.target.value })} error={errors.barcodes} />
            <Button type="button" size="sm" variant="outline" aria-label="Scan barcode into medicine" onClick={() => setMedicineScanOpen(true)} icon={<Camera size={15} aria-hidden="true" />}>Scan</Button>
            <Button type="button" size="sm" variant="outline" onClick={() => {
              void api.post("/pharmacy/barcodes/assign", { locationId: editingMedicine?.locationId || locationId, mode: "suggest" })
                .then(res => {
                  const generated = res.data?.data?.barcode;
                  if (typeof generated === "string" && generated.trim()) {
                    const existing = medicineForm.barcodes.split(",").map(item => item.trim()).filter(Boolean);
                    if (!existing.includes(generated.trim())) setMedicineForm(prev => ({ ...prev, barcodes: [...existing, generated.trim()].join(", ") }));
                  }
                })
                .catch(err => toast({ title: "Barcode could not be allocated", description: message(err, "Try again or enter a code manually."), variant: "error" }));
            }} icon={<Sparkles size={15} aria-hidden="true" />}>Generate</Button>
          </div>
          <div className={styles.fieldGrid}><Input label="HSN code" value={medicineForm.hsnCode} error={errors.hsnCode} readOnly={Boolean(editingMedicine)} onChange={event => setMedicineForm({ ...medicineForm, hsnCode: event.target.value })} />
            <Input label="GST rate (%)" type="number" min="0" max="100" step="0.01" value={medicineForm.gstRate} error={errors.gstRate} readOnly={Boolean(editingMedicine)} onChange={event => setMedicineForm({ ...medicineForm, gstRate: event.target.value })} /></div>
          <p className={styles.meta}>Document issue requires reviewed HSN and tax classification. Existing tax details are changed through that review.</p>
        </fieldset>
      </form>
    </Modal>
    <Modal open={Boolean(batchTarget)} presentation="sheet" onClose={() => setBatchTarget(null)} busy={busy === "batch"} title="Add batch" description={batchTarget?.name} size="md" bodyClassName={styles.dialog} footer={<><Button size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => setBatchTarget(null)}>Cancel</Button><Button size="sm" form="batch-form" type="submit" loading={busy === "batch"}>Save batch</Button></>}>
      <form id="batch-form" onSubmit={saveBatch} noValidate className={styles.form}>{batchError && <Alert variant="error" title="Check batch details">{batchError}</Alert>}<fieldset disabled={Boolean(busy)} className={styles.form}><div className={styles.fieldGrid}><Input autoFocus label="Batch number *" value={batchForm.batchNumber} onChange={event => setBatchForm({ ...batchForm, batchNumber: event.target.value })} required /><DatePicker label="Expiry date *"  value={batchForm.expiryDate} onChange={value => setBatchForm({ ...batchForm, expiryDate: value })} required /></div><Input label="Unlinked inward reason *" maxLength={200} value={batchForm.unlinkedInwardReason} onChange={event => setBatchForm({ ...batchForm, unlinkedInwardReason: event.target.value })} required /><Input label="Quantity received *" type="number" min="1" step="1" inputMode="numeric" value={batchForm.quantity} onChange={event => setBatchForm({ ...batchForm, quantity: event.target.value })} required /><div className={styles.fieldGrid}><Input label="Purchase cost *" type="number" min="0" step="0.01" value={batchForm.purchaseCost} onChange={event => setBatchForm({ ...batchForm, purchaseCost: event.target.value })} required /><Input label="Selling price *" type="number" min="0" step="0.01" value={batchForm.sellingPrice} onChange={event => setBatchForm({ ...batchForm, sellingPrice: event.target.value })} required /><Input label="MRP (INR)" type="number" min="0" step="0.01" value={batchForm.mrp} onChange={event => setBatchForm({ ...batchForm, mrp: event.target.value })} /></div></fieldset></form>
    </Modal>
    <Modal open={Boolean(prescription)} presentation="sheet" onClose={() => setPrescription(null)} busy={busy === "dispense"} title="Dispense prescription" footerClassName={styles.dispenseFooter} description={prescription?.patientId.name} size="lg" bodyClassName={styles.dialog} footer={<><div className={styles.subtotal}><span>Estimated subtotal</span><strong>{money(estimatedTotal)}</strong></div><Button size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => setPrescription(null)}>Cancel</Button><Button size="sm" type="submit" form="dispense-form" loading={busy === "dispense"} disabled={Boolean(prepared.error || prescriptionChanged || catalogError || pendingError || reading || pendingDispenseKey || stockLookupBusy || stockLookupError || query !== search.trim())}>Dispense & bill</Button></>}>
      <form id="dispense-form" onSubmit={dispense} className={styles.form}><Input type="search" maxLength={100} label="Find stock by name or barcode" value={search} onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }} onChange={event => { setSearch(event.target.value); setFilter("all"); }} />{stockLookupBusy && <p role="status">Loading prescribed stock...</p>}{stockLookupError && <Alert variant="error" title="Stock lookup unavailable">{stockLookupError}</Alert>}<p className={styles.summary}>Choose stock and quantities. Unselected items stay pending.</p>{prescription?.prescriptions.map((rx, index) => <fieldset key={rx.id} className={styles.rx} disabled={Boolean(busy || pendingDispenseKey || stockLookupBusy)}><div><h3>{rx.name}</h3><p>{[rx.dosage, rx.frequency, rx.duration].filter(Boolean).join(" / ")}</p>{rx.instructions && <p>{rx.instructions}</p>}{rx.fulfillment?.mode === "quantity" ? <p>Authorized: {rx.fulfillment.authorizedQuantity} {rx.fulfillment.baseUnit}. Supplied: {rx.fulfillment.suppliedQuantity}. Remaining: {rx.fulfillment.remainingQuantity}.</p> : <p>No explicit quantity allowance. This row can be supplied once; further supply needs a new prescriber authorization.</p>}</div><div className={styles.mapping}><Select label={`Stock for ${rx.name}`} value={selections[index]?.medicineId || ""} onChange={event => selectStock(index, event.target.value)} options={[{ value: "", label: "Leave pending" }, ...stockOptions.filter(medicine => medicine.locationId === locationId).map(medicine => ({ value: medicine.id, label: `${[medicine.name, medicine.strength, medicine.genericName].filter(Boolean).join(" ? ")} / ${medicine.stockQuantity} ${medicine.unitDefinition?.baseUnit || "units"} / ${money(medicine.price)}`, disabled: medicine.stockQuantity <= 0 }))]} /><Input aria-label={`Quantity for ${rx.name}`} label="Quantity" type="number" inputMode="numeric" min="1" max={rx.fulfillment?.remainingQuantity ?? undefined} step="1" value={selections[index]?.quantity || ""} disabled={!selections[index]?.medicineId} onChange={event => setSelections(previous => previous.map((item, position) => position === index ? { ...item, quantity: Number(event.target.value) } : item))} /></div><details><summary>Original files for {rx.name}</summary><PharmacyPrescriptionAttachments sourceKind="clinic" locationId={locationId} prescriptionId={rx.id} canUpload={Boolean(capabilities?.actions.viewRxQueue && capabilities?.actions.dispense)} /></details></fieldset>)}{prescriptionChanged && <Alert variant="warning" title="Prescription changed">Close and reopen this prescription from the refreshed list before dispensing.</Alert>}{prepared.error && <p role="status" className={styles.meta}>{prepared.error}</p>}{catalogError && <Alert variant="error" title="Inventory unavailable">Close and refresh inventory before dispensing.</Alert>}</form>
    </Modal>
    <ConfirmDialog open={Boolean(deleting)} onClose={() => setDeleting(null)} loading={busy === "delete"} title="Archive medicine?" description={`Remove ${deleting?.name || "this medicine"} from the inventory catalog? Existing bills and movement history are retained. Products with remaining stock or pending receipts/transfers must be resolved first.`} variant="danger" confirmLabel="Archive medicine" onConfirm={() => { if (deleting) void commit("delete", () => api.delete(`/medicines/${deleting.id}`), "Medicine archived", () => setDeleting(null)); }} />
    <PharmacyBarcodeScanDialog
      open={medicineScanOpen}
      title="Scan barcode to assign"
      onClose={() => setMedicineScanOpen(false)}
      onDetected={code => {
        const existing = medicineForm.barcodes.split(",").map(item => item.trim()).filter(Boolean);
        if (!existing.includes(code)) setMedicineForm(previous => ({ ...previous, barcodes: [...existing, code].join(", ") }));
      }}
    />
    {stickerSeeds && (
      <PharmacyBarcodeStickersModal
        open
        locationId={locationId}
        storeName={selectedLocation?.name}
        medicines={medicines}
        initialSeeds={stickerSeeds}
        canManageCatalog={canCatalog}
        onAssigned={() => { void fetchData(); }}
        onClose={() => setStickerSeeds(null)}
      />
    )}
  </div>;
}
