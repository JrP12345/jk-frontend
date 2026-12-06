"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Badge, Button, Card, CardTitle, Checkbox, DatePicker, EmptyState, Input, Modal, Select, Tabs } from "@/components/ui";
import { Barcode, Camera, Download, Edit3, Layers, Plus, Printer, RotateCw, Share2 } from "lucide-react";
import { authScopeKey, referenceOwnerKey } from "@/lib/authScope";
import { useLatestRead } from "@/hooks/useLatestRead";
import { readParty, type PharmacyParty } from "@/services/pharmacyPurchase.service";
import { readCounterInvoice, submitPharmacyCollection, type CollectionInput, type CounterInvoice, type InvoiceSummary } from "@/lib/pharmacyCollections";
import api from "@/lib/api";
import { apiErrorMessage } from "@/lib/apiError";
import { readPharmacyIssuer, type PharmacyIssuerProfile } from "@/lib/pharmacyIssuer";
import { looksLikeExactBarcode, normalizeBarcodeInput } from "@/lib/pharmacyBarcode";
import { prepareCounterCollection, type PaymentPart } from "@/lib/pharmacyPayment";
import { parseReceiptPaise } from "@/lib/pharmacyStockReceipts";
import {
  applyWholesaleSchemeOption,
  buildWholesaleSchemeFields,
  computeLocalWholesalePreview,
  diagnoseLocalWholesaleLines,
  recoverWholesaleInvoice,
  requestWholesaleQuote,
  resolveClientPlaceOfSupply,
  resolveLocalWholesaleRatePaise,
  resolveSchemeFreeUnits,
  searchWholesaleCustomers,
  searchWholesaleProducts,
  serializeWholesaleSchemeOption,
  submitWholesaleInvoice,
  WHOLESALE_SCHEME_PRESETS,
  type LocalWholesaleDraftLine,
  type ThirdPartyShipToInput,
  type WholesaleBatchAllocationInput,
  type WholesaleCustomer,
  type WholesaleIssueInput,
  type WholesaleIssueResult,
  type WholesalePriceBasis,
  type WholesaleProduct,
  type WholesaleQuoteInput,
  type WholesaleQuoteResult,
  type WholesaleSupplyNature,
} from "@/lib/pharmacyWholesale";
import { fetchWholesaleInvoicePdfBlob, isWholesaleB2BInvoice, triggerBlobDownload } from "@/lib/pharmacyWholesaleInvoice";
import { sendWholesaleInvoiceWhatsApp } from "@/lib/pharmacyWhatsapp";
import { useAuthStore } from "@/store/authStore";
import { PharmacyBarcodeScanDialog } from "./PharmacyBarcodeScanDialog";
import { PharmacyCollectionForm } from "./PharmacyCollectionForm";
import { PharmacyCounterPaymentEditor, type CounterPaymentAllocation } from "./PharmacyCounterPaymentEditor";
import { PharmacyDeliveryChallanSection } from "./PharmacyDeliveryChallanSection";
import { PharmacyDocumentButton } from "./PharmacyDocumentButton";
import { PharmacyDrawerGate } from "./PharmacyDrawerGate";
import { PharmacyPartnerOrdersButton } from "./PharmacyPartnerOrdersModal";
import { PharmacyAlternatives } from "./PharmacyAlternatives";
import { PharmacyPartyModal } from "./PharmacyPurchases";
import { PharmacyWholesaleCompliancePanel } from "./PharmacyWholesaleCompliancePanel";
import { PharmacyWholesaleQuotation } from "./PharmacyWholesaleQuotation";
import { PharmacyCourierDispatchPanel } from "./PharmacyCourierDispatchPanel";
import { PharmacyWholesaleRateContractsModal } from "./PharmacyWholesaleRateContractsModal";
import { money } from "./pharmacyWorkspace";
import wholesaleStyles from "./PharmacyWholesaleSale.module.css";

interface Props {
  locationId: string;
  organizationId?: string;
  inventoryMode: "tracked" | "billing_only";
  canViewCost: boolean;
  canOverridePrice: boolean;
  canSellWholesale: boolean;
  canManageParties?: boolean;
  canCollect: boolean;
  canOpenTill: boolean;
  canViewSales: boolean;
  canOverrideCredit?: boolean;
}

const inr = (paise: number) => money(paise / 100);
const errText = (err: unknown, fallback: string) => apiErrorMessage(err, fallback);

function savedPendingKey(storageKey: string): string | null {
  try {
    const val = sessionStorage.getItem(storageKey);
    return val && /^[a-zA-Z0-9_-]{8,100}$/.test(val) ? val : null;
  } catch {
    return null;
  }
}

export function PharmacyWholesaleSale({
  locationId,
  organizationId,
  inventoryMode,
  canViewCost,
  canOverridePrice,
  canSellWholesale,
  canManageParties = false,
  canCollect,
  canOpenTill,
  canViewSales,
  canOverrideCredit = false,
}: Props) {
  const user = useAuthStore(state => state.user);
  const scope = authScopeKey(user);
  const orgId = organizationId || user?.organization_id || "";
  const storageKey = `pharmacy-wholesale-sale:${referenceOwnerKey(user)}:${locationId}`;

  const [issuer, setIssuer] = useState<PharmacyIssuerProfile | null>(null);
  const [customers, setCustomers] = useState<WholesaleCustomer[]>([]);
  const [customerSearch, setCustomerSearch] = useState("");
  const [selectedCustomer, setSelectedCustomer] = useState<WholesaleCustomer | null>(null);
  const [supplyNature, setSupplyNature] = useState<WholesaleSupplyNature>("ordinary_delivery");
  const [shippingStateOverride, setShippingStateOverride] = useState("");
  const [shippingAddressOverride, setShippingAddressOverride] = useState("");
  const [shippingCityOverride, setShippingCityOverride] = useState("");
  const [shippingPinOverride, setShippingPinOverride] = useState("");
  const [tpLegalName, setTpLegalName] = useState("");
  const [tpGstin, setTpGstin] = useState("");
  const [tpAddress, setTpAddress] = useState("");
  const [tpCity, setTpCity] = useState("");
  const [tpPinCode, setTpPinCode] = useState("");
  const [tpStateCode, setTpStateCode] = useState("");
  const [tpLicenceNumber, setTpLicenceNumber] = useState("");
  const [tpLicenceFormType, setTpLicenceFormType] = useState("20B");
  const [tpDirectionRef, setTpDirectionRef] = useState("");
  const [includeDispatchOnIssue, setIncludeDispatchOnIssue] = useState(false);
  const [dispTransMode, setDispTransMode] = useState<"road" | "rail" | "air" | "ship">("road");
  const [dispTransName, setDispTransName] = useState("");
  const [dispVehicleNo, setDispVehicleNo] = useState("");
  const [dispPkgCount, setDispPkgCount] = useState("");

  const [products, setProducts] = useState<WholesaleProduct[]>([]);
  const [productSearch, setProductSearch] = useState("");
  const [scanOpen, setScanOpen] = useState(false);
  const [scanStatus, setScanStatus] = useState("");
  const [alternativeTarget, setAlternativeTarget] = useState<string | null>(null);
  const [costVisibility, setCostVisibility] = useState(false);

  const [lines, setLines] = useState<LocalWholesaleDraftLine[]>([]);
  const [batchModalLineId, setBatchModalLineId] = useState<string | null>(null);
  const [batchDraftAllocations, setBatchDraftAllocations] = useState<Record<string, string>>({});
  const [batchDraftError, setBatchDraftError] = useState("");

  const [invoiceDiscount, setInvoiceDiscount] = useState("0");
  const [roundOff, setRoundOff] = useState("0");
  const [overrideReasons, setOverrideReasons] = useState<Record<string, string>>({});
  const [buyerLedger, setBuyerLedger] = useState<Awaited<ReturnType<typeof import("@/lib/pharmacyFinance").customerStatement>> | null>(null);
  const [creditOverrideReference, setCreditOverrideReference] = useState("");
  const [creditOverrideReason, setCreditOverrideReason] = useState("");
  const [paymentTermsDays, setPaymentTermsDays] = useState("");
  const [advanceAppliedInr, setAdvanceAppliedInr] = useState("");

  // Settlement controls: receivable (credit), PDC, or immediate full / split payment
  const [settlementMode, setSettlementMode] = useState<"receivable" | "full" | "split" | "pdc">("receivable");
  const [payMethod, setPayMethod] = useState<"cash" | "upi" | "card" | "bank" | "neft_rtgs" | "cheque">("cash");
  const [payReference, setPayReference] = useState("");
  const [payChequeDate, setPayChequeDate] = useState("");
  const [payBankName, setPayBankName] = useState("");
  const [pdcNumber, setPdcNumber] = useState("");
  const [pdcDate, setPdcDate] = useState("");
  const [pdcBankName, setPdcBankName] = useState("");
  const [pdcAmountInr, setPdcAmountInr] = useState("");
  const [cashTendered, setCashTendered] = useState("");
  const [paymentConfirmed, setPaymentConfirmed] = useState(false);
  const [drawerReady, setDrawerReady] = useState(false);
  const [splitEditorOpen, setSplitEditorOpen] = useState(false);
  const [splitAllocation, setSplitAllocation] = useState<CounterPaymentAllocation | null>(null);

  const [quoting, setQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState("");
  const [serverQuote, setServerQuote] = useState<WholesaleQuoteResult | null>(null);

  const [pendingKey, setPendingKey] = useState<string | null>(() => savedPendingKey(storageKey));
  const [issuing, setIssuing] = useState(false);
  const [issueError, setIssueError] = useState("");
  const [issuedResult, setIssuedResult] = useState<WholesaleIssueResult | null>(null);
  const [issuedInvoiceDoc, setIssuedInvoiceDoc] = useState<CounterInvoice | null>(null);
  const [collectModalOpen, setCollectModalOpen] = useState(false);
  const [collectBusy, setCollectBusy] = useState(false);
  const [shareNote, setShareNote] = useState("");

  const [recentInvoices, setRecentInvoices] = useState<InvoiceSummary[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const alive = useRef(true);
  const previousLocationId = useRef(locationId);
  const productSearchInput = useRef<HTMLInputElement>(null);
  const beginCustomerRead = useLatestRead();
  const beginProductRead = useLatestRead();
  const customerSearchMounted = useRef(false);
  const productSearchMounted = useRef(false);
  const [partyModal, setPartyModal] = useState<{ mode: "new" } | { mode: "edit"; party: PharmacyParty } | null>(null);
  const [partyEditBusy, setPartyEditBusy] = useState(false);
  const [contractsOpen, setContractsOpen] = useState(false);

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  const loadRecentB2BInvoices = useCallback(async (signal?: AbortSignal) => {
    if (!canViewSales && !canSellWholesale) return;
    setHistoryLoading(true);
    try {
      const params = new URLSearchParams({ locationId, invoiceType: "B2B" });
      const res = await api.get(`/pharmacy/invoices?${params}`, { signal });
      if (!signal?.aborted && alive.current) {
        setRecentInvoices(Array.isArray(res.data?.data?.items) ? res.data.data.items.slice(0, 10) : []);
      }
    } catch {
      /* optional recent feed */
    } finally {
      if (!signal?.aborted && alive.current) setHistoryLoading(false);
    }
  }, [locationId, canViewSales, canSellWholesale]);

  useEffect(() => {
    const controller = new AbortController();
    const locationChanged = previousLocationId.current !== locationId;
    previousLocationId.current = locationId;

    void Promise.resolve().then(() => {
      if (controller.signal.aborted || !locationChanged) return;
      setIssuer(null);
      setCustomers([]);
      setProducts([]);
      setSelectedCustomer(null);
      setLines([]);
      setServerQuote(null);
      setQuoteError("");
      setIssueError("");
      setIssuedResult(null);
      setIssuedInvoiceDoc(null);
      setPendingKey(savedPendingKey(storageKey));
    });

    if (orgId) {
      readPharmacyIssuer(locationId, orgId, controller.signal)
        .then(profile => {
          if (!controller.signal.aborted && alive.current) setIssuer(profile);
        })
        .catch(() => { /* validated authoritatively on quote/issue */ });
    }
    searchWholesaleCustomers(locationId, "", controller.signal)
      .then(res => { if (!controller.signal.aborted && alive.current) setCustomers(res.items); })
      .catch(() => { /* handled cleanly by empty state */ });
    searchWholesaleProducts(locationId, "", controller.signal)
      .then(res => {
        if (!controller.signal.aborted && alive.current) {
          setProducts(res.items);
          setCostVisibility(canViewCost && res.costVisibility);
        }
      })
      .catch(() => { /* handled cleanly by empty state */ });

    void Promise.resolve().then(() => {
      if (!controller.signal.aborted) void loadRecentB2BInvoices(controller.signal);
    });

    return () => controller.abort();
  }, [locationId, orgId, canViewCost, storageKey, loadRecentB2BInvoices]);

  useEffect(() => {
    const customerId = selectedCustomer?.id;
    const defaultTerms = selectedCustomer?.creditPolicy?.termsDays ? String(selectedCustomer.creditPolicy.termsDays) : "";
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      setBuyerLedger(null);
      setPaymentTermsDays(defaultTerms);
      setAdvanceAppliedInr("");
      setCreditOverrideReference("");
      setCreditOverrideReason("");
    });
    if (!customerId || !locationId) return () => { cancelled = true; };
    import("@/lib/pharmacyFinance")
      .then(({ customerStatement }) => customerStatement(customerId, locationId))
      .then(statement => {
        if (!cancelled && alive.current) setBuyerLedger(statement);
      })
      .catch(() => {
        /* fallback safely to party master creditPolicy when statement read is unavailable */
      });
    return () => { cancelled = true; };
  }, [selectedCustomer?.id, selectedCustomer?.creditPolicy?.termsDays, locationId]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "F2") {
        event.preventDefault();
        productSearchInput.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const invalidateQuote = () => {
    setServerQuote(null);
    setQuoteError("");
    setIssueError("");
  };

  const refreshCustomers = useCallback(async (searchText: string) => {
    const request = beginCustomerRead();
    try {
      const res = await searchWholesaleCustomers(locationId, searchText, request.signal);
      if (alive.current && request.isCurrent()) setCustomers(res.items);
    } catch {
      /* ignore transient cancellation */
    }
  }, [beginCustomerRead, locationId]);

  const refreshProducts = useCallback(async (searchText: string, customerIdOverride?: string) => {
    const request = beginProductRead();
    try {
      const custId = customerIdOverride !== undefined ? customerIdOverride : selectedCustomer?.id;
      const res = await searchWholesaleProducts(locationId, searchText, request.signal, { ...(custId ? { customerId: custId } : {}) });
      if (alive.current && request.isCurrent()) {
        setProducts(res.items);
        setCostVisibility(canViewCost && res.costVisibility);
      }
    } catch {
      /* ignore transient cancellation */
    }
  }, [beginProductRead, locationId, canViewCost, selectedCustomer]);

  useEffect(() => {
    if (!customerSearchMounted.current) {
      customerSearchMounted.current = true;
      return;
    }
    const timer = setTimeout(() => {
      void refreshCustomers(customerSearch);
    }, 220);
    return () => clearTimeout(timer);
  }, [customerSearch, refreshCustomers]);

  useEffect(() => {
    if (!productSearchMounted.current) {
      productSearchMounted.current = true;
      return;
    }
    const timer = setTimeout(() => {
      void refreshProducts(productSearch);
    }, 220);
    return () => clearTimeout(timer);
  }, [productSearch, refreshProducts]);

  async function openEditSelectedBuyer() {
    if (!selectedCustomer || partyEditBusy) return;
    setPartyEditBusy(true);
    try {
      const party = await readParty(selectedCustomer.id, locationId);
      if (alive.current) setPartyModal({ mode: "edit", party });
    } catch {
      /* ignore transient load failure */
    } finally {
      if (alive.current) setPartyEditBusy(false);
    }
  }

  function addProduct(product: WholesaleProduct) {
    if (!product.eligible) return;
    invalidateQuote();
    setScanStatus("");
    const hasUsableContract = Boolean(
      product.contractRate &&
      (product.contractRate.remainingUnits === undefined || product.contractRate.remainingUnits > 0),
    );
    const defaultBasis: WholesalePriceBasis = hasUsableContract
      ? "contract"
      : product.wholesalePricing.defaultRatePaise !== undefined
        ? "wholesale_default"
        : product.wholesalePricing.ptrPaise !== undefined
          ? "ptr"
          : product.wholesalePricing.ptsPaise !== undefined
            ? "pts"
            : canOverridePrice
              ? "manual"
              : "ptr";

    setLines(prev => {
      const existing = prev.find(row => row.product.id === product.id);
      if (existing) {
        return prev.map(row =>
          row.lineId === existing.lineId ? { ...row, packs: row.packs + 1, batchAllocations: undefined } : row,
        );
      }
      const defaultRate =
        defaultBasis === "manual"
          ? (product.wholesalePricing.defaultRatePaise ?? product.wholesalePricing.ptrPaise ?? product.wholesalePricing.ptsPaise ?? product.retailPricePaise ?? product.mrpPaise ?? 0)
          : undefined;
      return [
        ...prev,
        {
          lineId: `whl_${crypto.randomUUID().slice(0, 12)}`,
          product,
          packs: 1,
          looseUnits: 0,
          priceBasis: defaultBasis,
          ...(defaultBasis === "manual" ? { manualUnitPricePaise: defaultRate } : {}),
          rateUnit: "base",
          tradeDiscountBps: defaultBasis === "contract" ? (product.contractRate?.tradeDiscountBps ?? 0) : 0,
          flatDiscountPaise: 0,
        },
      ];
    });
  }

  async function handleBarcodeScan(rawCode: string) {
    const code = normalizeBarcodeInput(rawCode);
    if (!code) return;
    const request = beginProductRead();
    setScanStatus("");
    try {
      const res = await searchWholesaleProducts(locationId, "", request.signal, { barcode: code });
      if (!alive.current || !request.isCurrent()) return;
      if (res.items.length === 1 && res.items[0].eligible) {
        addProduct(res.items[0]);
        setProductSearch("");
        setScanStatus(`Added ${res.items[0].name} (${code})`);
      } else if (res.items.length === 1) {
        setScanStatus(`${res.items[0].name} requires review or stock before wholesale billing.`);
      } else {
        setScanStatus(`No product matched barcode ${code}.`);
      }
    } catch {
      if (alive.current) setScanStatus("Barcode lookup unavailable right now.");
    }
  }

  function openBatchModal(line: LocalWholesaleDraftLine) {
    const map: Record<string, string> = {};
    const needed = resolveSchemeFreeUnits(line)?.totalQuantity ?? (line.packs * (line.product.unitDefinition?.unitsPerPack || 1) + line.looseUnits);
    if (line.batchAllocations?.length) {
      for (const alloc of line.batchAllocations) map[alloc.batchId] = String(alloc.quantity);
    } else if (line.product.eligibleBatches?.length && line.product.unitDefinition) {
      let rem = needed;
      for (const batch of line.product.eligibleBatches) {
        if (rem <= 0) break;
        const take = Math.min(rem, batch.quantity);
        map[batch.id] = String(take);
        rem -= take;
      }
    }
    setBatchDraftAllocations(map);
    setBatchDraftError("");
    setBatchModalLineId(line.lineId);
  }

  function saveBatchSelection() {
    const line = lines.find(l => l.lineId === batchModalLineId);
    if (!line?.product.unitDefinition) return;
    const totalNeeded = resolveSchemeFreeUnits(line)?.totalQuantity ?? (line.packs * line.product.unitDefinition.unitsPerPack + line.looseUnits);
    const batches = line.product.eligibleBatches || [];
    const nextAllocations: WholesaleBatchAllocationInput[] = [];
    let allocated = 0;

    for (const batch of batches) {
      const raw = (batchDraftAllocations[batch.id] || "").trim();
      if (!raw || raw === "0") continue;
      const qty = Number(raw);
      if (!Number.isSafeInteger(qty) || qty <= 0 || qty > batch.quantity) {
        setBatchDraftError(`Enter a whole quantity up to ${batch.quantity} for batch ${batch.batchNumber}.`);
        return;
      }
      allocated += qty;
      nextAllocations.push({ batchId: batch.id, quantity: qty });
    }
    if (allocated !== totalNeeded) {
      setBatchDraftError(`Allocated total (${allocated}) must equal line quantity (${totalNeeded} ${line.product.unitDefinition.baseUnit}).`);
      return;
    }
    invalidateQuote();
    setLines(prev => prev.map(r => (r.lineId === line.lineId ? { ...r, batchAllocations: nextAllocations } : r)));
    setBatchModalLineId(null);
  }

  const activeTaxContext = useMemo(() => {
    if (!selectedCustomer || !issuer?.stateCode || !selectedCustomer.stateCode) return null;
    return resolveClientPlaceOfSupply({
      sellerStateCode: issuer.stateCode,
      buyerBillingStateCode: selectedCustomer.stateCode,
      buyerShippingStateCode: selectedCustomer.shippingStateCode,
      overrideShippingStateCode: shippingStateOverride || undefined,
      supplyNature,
      thirdPartyShipStateCode: tpStateCode || undefined,
      sellerRegistration:
        issuer.registration === "composition" || issuer.registration === "unregistered"
          ? issuer.registration
          : "regular",
    });
  }, [selectedCustomer, issuer, shippingStateOverride, supplyNature, tpStateCode]);

  const thirdPartyPayload: ThirdPartyShipToInput | undefined = useMemo(
    () =>
      supplyNature === "third_party_bill_to_ship_to"
        ? {
            legalName: tpLegalName.trim(),
            ...(tpGstin.trim() ? { gstin: tpGstin.trim().toUpperCase() } : {}),
            address: tpAddress.trim(),
            ...(tpCity.trim() ? { city: tpCity.trim() } : {}),
            ...(tpPinCode.trim() ? { pincode: tpPinCode.trim() } : {}),
            stateCode: tpStateCode.trim(),
            licenceNumber: tpLicenceNumber.trim(),
            ...(tpLicenceFormType.trim() ? { licenceFormType: tpLicenceFormType.trim() } : {}),
            directionReference: tpDirectionRef.trim(),
          }
        : undefined,
    [supplyNature, tpLegalName, tpGstin, tpAddress, tpCity, tpPinCode, tpStateCode, tpLicenceNumber, tpLicenceFormType, tpDirectionRef],
  );

  const invoiceDiscountPaise = useMemo(() => parseReceiptPaise(invoiceDiscount) ?? 0, [invoiceDiscount]);
  const roundOffPaise = useMemo(() => {
    const parsed = Number(roundOff);
    return Number.isSafeInteger(parsed) && Math.abs(parsed) <= 99 ? parsed : 0;
  }, [roundOff]);

  const localPreview = useMemo(() => {
    if (!lines.length || !activeTaxContext) return null;
    return computeLocalWholesalePreview({
      lines,
      taxMode: activeTaxContext.taxMode,
      invoiceDiscountPaise,
      roundOffPaise,
      costVisibility,
    });
  }, [lines, activeTaxContext, invoiceDiscountPaise, roundOffPaise, costVisibility]);

  const localLineErrors = useMemo(() => diagnoseLocalWholesaleLines(lines), [lines]);
  const firstLocalLineError = useMemo(
    () => lines.map(line => localLineErrors[line.lineId]).find(Boolean) || "",
    [lines, localLineErrors],
  );

  const displayTotals = serverQuote?.calculation.totals || localPreview?.calculation.totals;
  const payablePaise = displayTotals?.payablePaise ?? 0;
  const activeCreditSummary = serverQuote?.buyer.creditSummary ?? buyerLedger?.creditSummary ?? null;
  const availableAdvancePaise = activeCreditSummary?.advanceBalancePaise ?? 0;
  const parsedAdvancePaise = advanceAppliedInr.trim() ? (parseReceiptPaise(advanceAppliedInr) ?? -1) : 0;
  const advanceError =
    parsedAdvancePaise < 0
      ? "Enter a valid non-negative INR advance amount."
      : parsedAdvancePaise > availableAdvancePaise
        ? `Requested advance exceeds available advance (${inr(availableAdvancePaise)}).`
        : parsedAdvancePaise > payablePaise
          ? "Advance applied cannot exceed invoice total."
          : "";
  const advanceAppliedPaise = advanceError ? 0 : parsedAdvancePaise;
  const netAfterAdvancePaise = Math.max(0, payablePaise - advanceAppliedPaise);

  // Build validated collection / PDC payload when user picks immediate settlement or PDC
  const effectivePayment = useMemo(() => {
    if (advanceError) return { valid: false as const, input: undefined, pdc: undefined, error: advanceError };
    if (settlementMode === "receivable" || !netAfterAdvancePaise) return { valid: true as const, input: undefined, pdc: undefined, error: "" };
    if (settlementMode === "pdc") {
      const pdcPaise = pdcAmountInr.trim() ? parseReceiptPaise(pdcAmountInr) : netAfterAdvancePaise;
      if (pdcNumber.trim().length < 3) return { valid: false as const, input: undefined, pdc: undefined, error: "Enter PDC cheque number (min 3 characters)." };
      if (!/^\d{4}-\d{2}-\d{2}$/.test(pdcDate.trim())) return { valid: false as const, input: undefined, pdc: undefined, error: "Enter valid post-dated cheque date." };
      if (pdcPaise === null || pdcPaise <= 0 || pdcPaise > netAfterAdvancePaise) {
        return { valid: false as const, input: undefined, pdc: undefined, error: "PDC amount must be positive and at most remaining unpaid balance." };
      }
      return {
        valid: true as const,
        input: undefined,
        pdc: {
          referenceNumber: pdcNumber.trim(),
          chequeDate: pdcDate.trim(),
          ...(pdcBankName.trim() ? { bankName: pdcBankName.trim() } : {}),
          amountPaise: pdcPaise,
          manualConfirmed: true as const,
        },
        error: "",
      };
    }
    if (!canCollect) return { valid: false as const, input: undefined, pdc: undefined, error: "Collect permission is required to record payment." };
    if (settlementMode === "split") {
      if (!splitAllocation || splitAllocation.totalPaise !== netAfterAdvancePaise) {
        return { valid: false as const, input: undefined, pdc: undefined, error: "Configure split/part payment amounts matching remaining payable total." };
      }
      const bankOnlySplit = splitAllocation.parts.length > 0 && splitAllocation.parts.every(part => ["bank", "neft_rtgs", "cheque"].includes(part.paymentMethod));
      if (!bankOnlySplit && !drawerReady) return { valid: false as const, input: undefined, pdc: undefined, error: "Open a cash drawer before collecting cash/UPI/card payment." };
      const checked = prepareCounterCollection(
        { locationId, paymentRevision: 0, balanceDue: netAfterAdvancePaise / 100, customerSnapshot: { anonymous: false } },
        splitAllocation.parts,
        splitAllocation.tender,
        false,
        true,
      );
      if (checked.problem || !checked.input) return { valid: false as const, input: undefined, pdc: undefined, error: checked.problem || "Review split payment." };
      return { valid: true as const, input: checked.input, pdc: undefined, error: "" };
    }
    // Full immediate payment
    const bankOnlyFull = ["bank", "neft_rtgs", "cheque"].includes(payMethod);
    if (!bankOnlyFull && !drawerReady) return { valid: false as const, input: undefined, pdc: undefined, error: "Open a cash drawer before collecting cash/UPI/card payment." };
    const parts: PaymentPart[] = [{
      componentId: `whl_pay_${locationId.slice(-6)}`,
      amount: (netAfterAdvancePaise / 100).toFixed(2),
      paymentMethod: payMethod,
      referenceNumber: payMethod === "cash" ? "" : payReference,
      ...(payMethod === "cheque" && payChequeDate.trim() ? { chequeDate: payChequeDate.trim() } : {}),
      ...(bankOnlyFull && payBankName.trim() ? { bankName: payBankName.trim() } : {}),
    }];
    const tender = payMethod === "cash" ? (cashTendered.trim() || (netAfterAdvancePaise / 100).toFixed(2)) : "0";
    const checked = prepareCounterCollection(
      { locationId, paymentRevision: 0, balanceDue: netAfterAdvancePaise / 100, customerSnapshot: { anonymous: false } },
      parts,
      tender,
      true,
      true,
    );
    if (checked.problem || !checked.input) return { valid: false as const, input: undefined, pdc: undefined, error: checked.problem || "Check payment details." };
    if (!paymentConfirmed) return { valid: false as const, input: undefined, pdc: undefined, error: "Confirm payment amount was received." };
    return { valid: true as const, input: checked.input, pdc: undefined, error: "" };
  }, [advanceError, settlementMode, netAfterAdvancePaise, pdcAmountInr, pdcNumber, pdcDate, pdcBankName, canCollect, drawerReady, splitAllocation, locationId, payMethod, payReference, payChequeDate, payBankName, cashTendered, paymentConfirmed]);

  const hasControlledLines = lines.some(l => ["schedule_x", "narcotic"].includes(l.product.scheduleType));
  const shippingStateMismatch = Boolean(
    supplyNature === "ordinary_delivery" &&
    selectedCustomer?.licence?.stateCode &&
    shippingStateOverride.trim() &&
    shippingStateOverride.trim() !== selectedCustomer.licence.stateCode,
  );
  const thirdPartyMissing = Boolean(
    supplyNature === "third_party_bill_to_ship_to" &&
    (!tpLegalName.trim() || !tpAddress.trim() || !tpStateCode.trim() || !tpLicenceNumber.trim() || !tpDirectionRef.trim()),
  );

  const regulatoryBlockReason = useMemo(() => {
    if (!canSellWholesale) return "Wholesale issue permission (PHARMACY_SELL_WHOLESALE) is required to issue B2B bills; quote preview remains available.";
    if (!issuer) return "Branch issuer profile is still loading or unconfigured.";
    const eInvMode = issuer.complianceConfig?.eInvoiceMode || "blocked";
    if (issuer.electronicReportingRequired && eInvMode === "blocked") {
      return "Live B2B invoice issuance is restricted because mandatory GST e-Invoicing / electronic reporting integration is not yet connected for this branch.";
    }
    if (!issuer.wholesaleSupported) return "Complete branch Regular GSTIN and wholesale Form 20B/21B licences in Tax settings before live B2B issuance.";
    if (issuer.registration === "composition" && activeTaxContext?.supplyType === "inter_state") {
      return "CGST Section 10(2)(c) prohibits inter-state outward wholesale supply by a composition taxpayer.";
    }
    if (shippingStateMismatch) {
      return `Ship-to state (${shippingStateOverride.trim()}) must match buyer drug licence premises state (${selectedCustomer?.licence?.stateCode || "unconfigured"}).`;
    }
    if (thirdPartyMissing) {
      return "Complete third-party consignee legal name, state code, delivery address, drug licence number and written buyer direction reference (Sec 10(1)(b)).";
    }
    if (hasControlledLines) return "Schedule X / narcotic wholesale supply is disabled pending regulatory validation.";
    return "";
  }, [canSellWholesale, issuer, activeTaxContext?.supplyType, shippingStateMismatch, shippingStateOverride, selectedCustomer, thirdPartyMissing, hasControlledLines]);

  const draftQuoteInput: WholesaleQuoteInput | null = useMemo(() => {
    if (!selectedCustomer || !lines.length) return null;
    return {
      locationId,
      customerId: selectedCustomer.id,
      expectedInventoryMode: inventoryMode,
      supplyNature,
      ...(thirdPartyPayload ? { thirdPartyShipTo: thirdPartyPayload } : {}),
      ...(supplyNature !== "counter_pickup" && shippingStateOverride.trim() ? { shippingStateCode: shippingStateOverride.trim() } : {}),
      ...(supplyNature !== "counter_pickup" && shippingAddressOverride.trim() ? { shippingAddress: shippingAddressOverride.trim() } : {}),
      ...(supplyNature !== "counter_pickup" && shippingCityOverride.trim() ? { shippingCity: shippingCityOverride.trim() } : {}),
      ...(supplyNature !== "counter_pickup" && shippingPinOverride.trim() ? { shippingPinCode: shippingPinOverride.trim() } : {}),
      invoiceDiscountPaise,
      roundOffPaise,
      lines: lines.map(line => ({
        lineId: line.lineId,
        medicineId: line.product.id,
        expectedUnitVersion: line.product.unitDefinition?.version || 1,
        packs: line.packs,
        looseUnits: line.looseUnits,
        ...buildWholesaleSchemeFields(line),
        ...(line.batchAllocations?.length ? { batchAllocations: line.batchAllocations } : {}),
        priceBasis: line.priceBasis,
        ...(line.priceBasis === "manual" ? { manualUnitPricePaise: line.manualUnitPricePaise ?? 0, rateUnit: line.rateUnit } : {}),
        ...(line.priceBasis === "manual" && overrideReasons[line.lineId]?.trim() ? { overrideReason: overrideReasons[line.lineId].trim() } : {}),
        tradeDiscountBps: line.tradeDiscountBps,
        discountPaise: line.flatDiscountPaise,
      })),
    };
  }, [selectedCustomer, lines, locationId, inventoryMode, supplyNature, thirdPartyPayload, shippingStateOverride, shippingAddressOverride, shippingCityOverride, shippingPinOverride, invoiceDiscountPaise, roundOffPaise, overrideReasons]);

  async function submitQuote() {
    if (!draftQuoteInput || quoting || hasControlledLines) return;
    setQuoting(true);
    setQuoteError("");
    try {
      const quote = await requestWholesaleQuote(draftQuoteInput);
      if (alive.current) setServerQuote(quote);
    } catch (failure) {
      if (alive.current) setQuoteError(errText(failure, "Could not calculate authoritative wholesale quote."));
    } finally {
      if (alive.current) setQuoting(false);
    }
  }

  async function acceptIssuedResult(result: WholesaleIssueResult) {
    try {
      sessionStorage.removeItem(storageKey);
    } catch { /* ignore storage error */ }
    setPendingKey(null);
    setIssuedResult(result);
    setShareNote("");
    setLines([]);
    setServerQuote(null);
    setSplitAllocation(null);
    setPayReference("");
    setPayChequeDate("");
    setPayBankName("");
    setPdcNumber("");
    setPdcDate("");
    setPdcBankName("");
    setPdcAmountInr("");
    setAdvanceAppliedInr("");
    setPaymentConfirmed(false);
    setCreditOverrideReference("");
    setCreditOverrideReason("");

    try {
      const fullDoc = (result.document as unknown as CounterInvoice | undefined) || (await readCounterInvoice(result.invoiceId, locationId));
      if (alive.current) setIssuedInvoiceDoc(fullDoc);
    } catch {
      /* receipt card still displays invoice number and PDF download remains available */
    }
    void refreshProducts(productSearch);
    void loadRecentB2BInvoices();
    if (selectedCustomer?.id) {
      import("@/lib/pharmacyFinance")
        .then(({ customerStatement }) => customerStatement(selectedCustomer.id, locationId))
        .then(statement => {
          if (alive.current) setBuyerLedger(statement);
        })
        .catch(() => { /* ignore */ });
    }
  }

  async function issueInvoice(existingKey?: string) {
    if (!selectedCustomer || !lines.length || !issuer || !displayTotals || issuing || regulatoryBlockReason || !effectivePayment.valid) return;

    const idempKey = existingKey || pendingKey || `whl_${crypto.randomUUID()}`;
    try {
      sessionStorage.setItem(storageKey, idempKey);
    } catch {
      setIssueError("Browser storage must be available to hold a crash-safe invoice reference.");
      return;
    }
    setPendingKey(idempKey);
    setIssuing(true);
    setIssueError("");

    const payload: WholesaleIssueInput = {
      locationId,
      customerId: selectedCustomer.id,
      expectedCustomerRevision: serverQuote?.buyer.revision ?? selectedCustomer.revision,
      expectedProfileRevision: serverQuote?.seller.revision ?? issuer.revision,
      expectedInventoryMode: inventoryMode,
      expectedTotalPaise: payablePaise,
      ...(serverQuote?.quoteHash ? { expectedQuoteHash: serverQuote.quoteHash } : {}),
      includeDocument: true,
      ...(creditOverrideReference.trim() ? { creditOverrideReference: creditOverrideReference.trim() } : {}),
      ...(creditOverrideReference.trim() && creditOverrideReason.trim() ? { creditOverrideReason: creditOverrideReason.trim() } : {}),
      ...(paymentTermsDays.trim() && Number.isSafeInteger(Number(paymentTermsDays)) && Number(paymentTermsDays) >= 1
        ? { paymentTermsDays: Number(paymentTermsDays) }
        : {}),
      ...(advanceAppliedPaise > 0 ? { advanceAppliedPaise } : {}),
      ...(effectivePayment.pdc ? { postDatedCheque: effectivePayment.pdc } : {}),
      ...(effectivePayment.input ? { payment: effectivePayment.input } : {}),
      supplyNature,
      ...(thirdPartyPayload ? { thirdPartyShipTo: thirdPartyPayload } : {}),
      ...(supplyNature !== "counter_pickup" && shippingStateOverride.trim() ? { shippingStateCode: shippingStateOverride.trim() } : {}),
      ...(supplyNature !== "counter_pickup" && shippingAddressOverride.trim() ? { shippingAddress: shippingAddressOverride.trim() } : {}),
      ...(supplyNature !== "counter_pickup" && shippingCityOverride.trim() ? { shippingCity: shippingCityOverride.trim() } : {}),
      ...(supplyNature !== "counter_pickup" && shippingPinOverride.trim() ? { shippingPinCode: shippingPinOverride.trim() } : {}),
      ...(includeDispatchOnIssue
        ? {
            dispatch: {
              mode: supplyNature === "counter_pickup" ? ("counter_pickup" as const) : ("delivery" as const),
              transportMode: dispTransMode,
              ...(dispTransName.trim() ? { transporterName: dispTransName.trim() } : {}),
              ...(dispVehicleNo.trim() ? { vehicleNo: dispVehicleNo.trim().toUpperCase() } : {}),
              ...(dispPkgCount.trim() ? { packageCount: Number(dispPkgCount) } : {}),
              ...(supplyNature === "third_party_bill_to_ship_to" && thirdPartyPayload
                ? {
                    shippingAddress: thirdPartyPayload.address,
                    ...(thirdPartyPayload.city ? { shippingCity: thirdPartyPayload.city } : {}),
                    shippingStateCode: thirdPartyPayload.stateCode,
                    ...(thirdPartyPayload.pincode ? { shippingPinCode: thirdPartyPayload.pincode } : {}),
                  }
                : supplyNature === "ordinary_delivery"
                  ? {
                      ...(shippingAddressOverride.trim() ? { shippingAddress: shippingAddressOverride.trim() } : {}),
                      ...(shippingCityOverride.trim() ? { shippingCity: shippingCityOverride.trim() } : {}),
                      ...(shippingStateOverride.trim() ? { shippingStateCode: shippingStateOverride.trim() } : {}),
                      ...(shippingPinOverride.trim() ? { shippingPinCode: shippingPinOverride.trim() } : {}),
                    }
                  : {}),
            },
          }
        : {}),
      invoiceDiscountPaise,
      roundOffPaise,
      lines: lines.map((line, index) => ({
        lineId: line.lineId,
        medicineId: line.product.id,
        expectedUnitVersion: line.product.unitDefinition?.version || 1,
        expectedStockRevision: line.product.stockRevision ?? 0,
        packs: line.packs,
        looseUnits: line.looseUnits,
        ...buildWholesaleSchemeFields(line),
        ...(line.batchAllocations?.length ? { batchAllocations: line.batchAllocations } : {}),
        priceBasis: line.priceBasis,
        ...(line.priceBasis === "manual" ? { manualUnitPricePaise: line.manualUnitPricePaise ?? 0, rateUnit: line.rateUnit } : {}),
        ...(line.priceBasis === "manual" && overrideReasons[line.lineId]?.trim() ? { overrideReason: overrideReasons[line.lineId].trim() } : {}),
        tradeDiscountBps: line.tradeDiscountBps,
        discountPaise: line.flatDiscountPaise,
        ...(localPreview?.calculation.lines[index] || serverQuote?.lines[index]
          ? { expectedLineTotalPaise: (serverQuote?.lines[index]?.lineTotalPaise ?? localPreview?.calculation.lines[index]?.grossAmountPaise) }
          : {}),
      })),
    };

    try {
      const saved = await submitWholesaleInvoice(payload, idempKey);
      if (alive.current && authScopeKey(useAuthStore.getState().user) === scope) {
        await acceptIssuedResult(saved);
      }
    } catch (failure) {
      if (alive.current) setIssueError(errText(failure, "Wholesale invoice could not be confirmed. Keep the same reference and check again."));
    } finally {
      if (alive.current) setIssuing(false);
    }
  }

  async function recoverPendingInvoice() {
    if (!pendingKey || issuing) return;
    setIssuing(true);
    setIssueError("");
    try {
      const saved = await recoverWholesaleInvoice(locationId, pendingKey);
      if (alive.current) await acceptIssuedResult(saved);
    } catch (failure) {
      if (alive.current) setIssueError(errText(failure, "No committed wholesale invoice found yet for this reference."));
    } finally {
      if (alive.current) setIssuing(false);
    }
  }

  async function handlePdfDownload(invoiceId: string, share = false) {
    setShareNote("");
    try {
      const { blob, fileName } = await fetchWholesaleInvoicePdfBlob(invoiceId, locationId);
      if (share && typeof navigator !== "undefined" && typeof navigator.share === "function") {
        const file = new File([blob], fileName, { type: "application/pdf" });
        const canShareFiles = typeof navigator.canShare === "function" ? navigator.canShare({ files: [file] }) : false;
        if (canShareFiles) {
          await navigator.share({
            files: [file],
            title: `B2B Invoice ${issuedResult?.invoiceNumber || ""}`,
            text: `B2B Tax Invoice ${issuedResult?.invoiceNumber || ""}`,
          });
          return;
        }
      }
      triggerBlobDownload(blob, fileName);
      if (share) setShareNote("PDF downloaded. Share the file via WhatsApp or email.");
    } catch {
      setShareNote("Unable to download B2B PDF right now.");
    }
  }

  async function handlePostIssueCollect(input: CollectionInput) {
    if (!issuedInvoiceDoc || collectBusy) return;
    setCollectBusy(true);
    try {
      await submitPharmacyCollection(issuedInvoiceDoc.id, input, `whl_col_${crypto.randomUUID()}`);
      const refreshed = await readCounterInvoice(issuedInvoiceDoc.id, locationId);
      if (alive.current) {
        setIssuedInvoiceDoc(refreshed);
        setIssuedResult(prev =>
          prev
            ? {
                ...prev,
                status: refreshed.status as WholesaleIssueResult["status"],
                paidPaise: Math.round((refreshed.amountPaid || 0) * 100),
                balanceDuePaise: Math.round((refreshed.balanceDue || 0) * 100),
              }
            : prev,
        );
        setCollectModalOpen(false);
        void loadRecentB2BInvoices();
      }
    } catch (failure) {
      if (alive.current) setShareNote(errText(failure, "Payment collection failed."));
    } finally {
      if (alive.current) setCollectBusy(false);
    }
  }

  const [activeTab, setActiveTab] = useState<"invoice" | "quotes" | "courier">("invoice");
  const [courierPrefill, setCourierPrefill] = useState<{ invoiceId?: string; recipientName?: string }>({});
  const batchModalLine = lines.find(l => l.lineId === batchModalLineId) || null;
  const taxMode = serverQuote?.taxContext.taxMode || activeTaxContext?.taxMode || "sgst";
  const splitPartsForEditor: PaymentPart[] = splitAllocation?.parts || [
    { componentId: crypto.randomUUID(), amount: (netAfterAdvancePaise / 100).toFixed(2), paymentMethod: "cash", referenceNumber: "" },
  ];

  return (
    <section className="space-y-4" aria-label="Wholesale B2B sales workspace">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Tabs
          activeTab={activeTab}
          onChange={id => setActiveTab(id as "invoice" | "quotes" | "courier")}
          tabs={[
            { id: "invoice", label: "B2B Invoice" },
            { id: "quotes", label: "Quotes & Backorders" },
            { id: "courier", label: "Courier & Dispatch" },
          ]}
        />
        <PharmacyPartnerOrdersButton locationId={locationId} />
      </div>
      {activeTab === "quotes" && (
        <PharmacyWholesaleQuotation
          locationId={locationId}
          organizationId={organizationId}
          inventoryMode={inventoryMode}
          canViewCost={canViewCost}
          canOverridePrice={canOverridePrice}
          onConvertedInvoice={res => {
            setIssuedResult(res);
            setActiveTab("invoice");
            void readCounterInvoice(res.invoiceId, locationId)
              .then(doc => { if (doc) setIssuedInvoiceDoc(doc); })
              .catch(() => { /* keep converted summary visible */ });
            void loadRecentB2BInvoices();
          }}
        />
      )}
      {activeTab === "courier" && (
        <PharmacyCourierDispatchPanel
          locationId={locationId}
          canSell={canSellWholesale}
          defaultInvoiceId={courierPrefill.invoiceId || issuedResult?.invoiceId || ""}
          defaultRecipientName={courierPrefill.recipientName || selectedCustomer?.name || ""}
        />
      )}
      {activeTab === "invoice" && (
      <div className="space-y-4">
      {regulatoryBlockReason && (
        <Alert variant="warning" title="Live B2B invoice issuance restricted">
          {regulatoryBlockReason}
        </Alert>
      )}

      {pendingKey && !issuedResult && (
        <Alert variant="warning" title="Pending wholesale invoice confirmation">
          <p className="text-xs">Reference: {pendingKey}. Check whether the invoice committed before retrying to prevent duplicate billing.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="xs" variant="outline" loading={issuing} onClick={() => { void recoverPendingInvoice(); }}>
              Check invoice result
            </Button>
            <Button size="xs" loading={issuing} disabled={!selectedCustomer || !lines.length} onClick={() => { void issueInvoice(pendingKey); }}>
              Retry same issue
            </Button>
            <Button
              size="xs"
              variant="ghost"
              disabled={issuing}
              onClick={() => {
                try { sessionStorage.removeItem(storageKey); } catch { /* ignore */ }
                setPendingKey(null);
                setIssueError("");
              }}
            >
              Discard reference
            </Button>
          </div>
        </Alert>
      )}

      {issuedResult && (
        <Alert variant="success" title={`B2B Tax Invoice ${issuedResult.invoiceNumber} issued`}>
          <div className="space-y-2 text-xs">
            <p>
              Total: <strong>{inr(issuedResult.totalPaise)}</strong> · Paid: <strong>{inr(issuedResult.paidPaise)}</strong> · Receivable:{" "}
              <strong>{inr(issuedResult.balanceDuePaise)}</strong>
              {issuedResult.creditDueAt ? ` · Due ${new Date(issuedResult.creditDueAt).toLocaleDateString("en-IN")}` : ""}
              {issuedResult.advanceAppliedPaise ? ` · Advance adjusted ${inr(issuedResult.advanceAppliedPaise)}` : ""}
              {issuedResult.pdcEventId ? " · Post-dated cheque recorded (pending clearance)" : ""}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {issuedInvoiceDoc && <PharmacyDocumentButton invoice={issuedInvoiceDoc} />}
              <Button size="xs" variant="outline" icon={<Download size={14} />} onClick={() => { void handlePdfDownload(issuedResult.invoiceId, false); }}>
                Download PDF
              </Button>
              <Button size="xs" variant="outline" icon={<Share2 size={14} />} onClick={() => { void handlePdfDownload(issuedResult.invoiceId, true); }}>
                Share
              </Button>
              <Button
                size="xs"
                variant="outline"
                onClick={() => {
                  setShareNote("");
                  void sendWholesaleInvoiceWhatsApp(
                    issuedResult.invoiceId,
                    { locationId, confirmed: true },
                    `whl_wa_${crypto.randomUUID()}`,
                  )
                    .then(res => {
                      if (alive.current) setShareNote(`WhatsApp queued for ${res.documentNumber || issuedResult.invoiceNumber} via outbox.`);
                    })
                    .catch(err => {
                      if (alive.current) setShareNote(errText(err, "Could not queue WhatsApp PDF share."));
                    });
                }}
              >
                Send WhatsApp
              </Button>
              {canCollect && issuedInvoiceDoc && ["unpaid", "partially_paid"].includes(issuedInvoiceDoc.status) && (
                <Button size="xs" onClick={() => setCollectModalOpen(true)}>
                  Collect receivable
                </Button>
              )}
              <Button size="xs" variant="ghost" onClick={() => { setIssuedResult(null); setIssuedInvoiceDoc(null); }}>
                Dismiss
              </Button>
            </div>
                {shareNote && <p className="text-text-secondary">{shareNote}</p>}
              </div>
            </Alert>
          )}
          {issuedInvoiceDoc && isWholesaleB2BInvoice(issuedInvoiceDoc) && (
            <PharmacyWholesaleCompliancePanel
              key={`${issuedInvoiceDoc.id || "inv"}:${issuedInvoiceDoc.dispatch?.revision ?? 0}:${issuedInvoiceDoc.eInvoice?.status || ""}:${issuedInvoiceDoc.eWayBill?.status || ""}`}
              invoice={issuedInvoiceDoc}
              locationId={locationId}
              canSellWholesale={canSellWholesale}
              onUpdated={updated => {
                setIssuedInvoiceDoc(updated as unknown as CounterInvoice);
              }}
            />
          )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Left: Customer Selection, Place of Supply & Product/Barcode Search */}
        <Card padding="md" className="space-y-4 xl:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>B2B Buyer &amp; Catalogue</CardTitle>
            <div className="flex items-center gap-1.5">
              {canManageParties && (
                <Button size="xs" variant="outline" icon={<Plus size={12} aria-hidden="true" />} onClick={() => setPartyModal({ mode: "new" })}>
                  New buyer
                </Button>
              )}
              <Badge variant={inventoryMode === "tracked" ? "info" : "neutral"}>
                {inventoryMode === "tracked" ? "Tracked stock" : "Billing-only"}
              </Badge>
            </div>
          </div>

          <div className="space-y-2.5">
            <Input
              size="sm"
              label="Find distributor / stockist / chemist / institution"
              placeholder="Search buyer name"
              value={customerSearch}
              onChange={event => {
                setCustomerSearch(event.target.value);
              }}
            />

            <Select
              size="sm"
              label="Wholesale customer *"
              value={selectedCustomer?.id || ""}
              onChange={event => {
                const match = customers.find(c => c.id === event.target.value) || null;
                setSelectedCustomer(match);
                setShippingStateOverride("");
                setShippingAddressOverride("");
                setShippingCityOverride("");
                setShippingPinOverride("");
                invalidateQuote();
              }}
              options={[
                { value: "", label: "Select B2B buyer" },
                ...customers.map(c => ({
                  value: c.id,
                  label: `${c.name} (${c.customerType}) · ${c.gstin || "Unregistered"} · State ${c.stateCode || "??"}`,
                })),
              ]}
            />

            {selectedCustomer && (
              <div className="space-y-2 rounded-xl border border-border/70 bg-surface-alt/40 p-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="font-semibold text-text">{selectedCustomer.name}</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(canManageParties || canOverridePrice) && (
                      <Button size="xs" variant="outline" onClick={() => setContractsOpen(true)}>
                        Rate contracts
                      </Button>
                    )}
                    {canManageParties && (
                      <Button size="xs" variant="ghost" icon={<Edit3 size={12} aria-hidden="true" />} loading={partyEditBusy} onClick={() => { void openEditSelectedBuyer(); }}>
                        Edit buyer
                      </Button>
                    )}
                    <Badge variant={selectedCustomer.wholesaleEligible ? "success" : "warning"}>
                      {selectedCustomer.wholesaleEligible ? "Eligible B2B" : "Needs licence/GST review"}
                    </Badge>
                  </div>
                </div>
                <p className="text-text-secondary">
                  Licence: {selectedCustomer.licence?.number || "Missing"} ({selectedCustomer.licence?.formType || "—"})
                  {selectedCustomer.licence?.validUntil ? ` · exp ${selectedCustomer.licence.validUntil}` : ""}
                </p>
                {activeCreditSummary ? (
                  <div className="space-y-1.5 rounded-lg border border-border/60 bg-surface p-2 text-[11px]">
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                      <div>
                        <span className="text-text-muted">Org due:</span>{" "}
                        <strong className="tabular-nums">{inr(activeCreditSummary.orgOutstandingPaise)}</strong>
                      </div>
                      <div>
                        <span className="text-text-muted">Avail credit:</span>{" "}
                        <strong className="tabular-nums">
                          {activeCreditSummary.availableCreditPaise !== null ? inr(activeCreditSummary.availableCreditPaise) : "No cap"}
                        </strong>
                      </div>
                      <div>
                        <span className="text-text-muted">Advance:</span>{" "}
                        <strong className="tabular-nums">{inr(activeCreditSummary.advanceBalancePaise)}</strong>
                      </div>
                      <div>
                        <span className="text-text-muted">Pending PDC:</span>{" "}
                        <strong className="tabular-nums">{inr(activeCreditSummary.pendingPdcPaise)}</strong>
                      </div>
                    </div>
                    {activeCreditSummary.orgOverdueCount > 0 && (
                      <Alert
                        variant={activeCreditSummary.blockOverdue ? "warning" : "info"}
                        title={`${activeCreditSummary.orgOverdueCount} overdue invoice(s) (${inr(activeCreditSummary.orgOverduePaise)})`}
                      >
                        {activeCreditSummary.blockOverdue
                          ? "Overdue invoices block new unpaid credit unless overridden by an authorised approver or paid immediately."
                          : "Customer has overdue invoices."}
                      </Alert>
                    )}
                  </div>
                ) : selectedCustomer.creditPolicy && (
                  <p className="text-text-secondary">
                    Credit terms: {selectedCustomer.creditPolicy.termsDays ? `Net ${selectedCustomer.creditPolicy.termsDays} days` : "On account"}
                    {selectedCustomer.creditPolicy.limitPaise != null ? ` · Limit ${inr(selectedCustomer.creditPolicy.limitPaise)}` : ""}
                    {selectedCustomer.creditPolicy.blockOverdue ? " · Blocks overdue" : ""}
                  </p>
                )}
                {!selectedCustomer.wholesaleEligible && (
                  <Alert variant="error" title="Buyer ineligible">
                    {selectedCustomer.eligibilityReasons.join(" ")}
                  </Alert>
                )}
                {shippingStateMismatch && (
                  <Alert variant="error" title="Premises licence mismatch">
                    Ship-to state ({shippingStateOverride.trim()}) must match buyer drug licence premises state ({selectedCustomer.licence?.stateCode}).
                  </Alert>
                )}
                <Select
                  size="sm"
                  label="Supply & GST rule *"
                  value={supplyNature}
                  onChange={event => {
                    invalidateQuote();
                    setSupplyNature(event.target.value as WholesaleSupplyNature);
                  }}
                  options={[
                    { value: "ordinary_delivery", label: "Ordinary delivery (Sec 10(1)(a) Ship-To / Bill-To)" },
                    { value: "third_party_bill_to_ship_to", label: "Third-party Bill-To / Ship-To (Sec 10(1)(b))" },
                    { value: "counter_pickup", label: "Ex-works / Counter pickup (Sec 10(1)(c))" },
                  ]}
                />
                {supplyNature === "ordinary_delivery" && (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <Input
                      size="sm"
                      label="Ship-to state code"
                      value={shippingStateOverride}
                      maxLength={2}
                      placeholder={selectedCustomer.shippingStateCode || selectedCustomer.stateCode || ""}
                      onChange={event => {
                        invalidateQuote();
                        setShippingStateOverride(event.target.value);
                      }}
                    />
                    <Input
                      size="sm"
                      label="Ship-to PIN code"
                      value={shippingPinOverride}
                      maxLength={6}
                      placeholder={selectedCustomer.shippingPincode || selectedCustomer.pincode || "6 digits"}
                      onChange={event => {
                        invalidateQuote();
                        setShippingPinOverride(event.target.value.replace(/\D/g, "").slice(0, 6));
                      }}
                    />
                    <Input
                      size="sm"
                      label="Ship-to city"
                      value={shippingCityOverride}
                      placeholder={selectedCustomer.shippingCity || selectedCustomer.city || ""}
                      onChange={event => {
                        invalidateQuote();
                        setShippingCityOverride(event.target.value);
                      }}
                    />
                    <Input
                      size="sm"
                      label="Ship-to address"
                      value={shippingAddressOverride}
                      placeholder={selectedCustomer.shippingAddress || selectedCustomer.address}
                      onChange={event => {
                        invalidateQuote();
                        setShippingAddressOverride(event.target.value);
                      }}
                    />
                  </div>
                )}
                {supplyNature === "third_party_bill_to_ship_to" && (
                  <div className="grid grid-cols-1 gap-2 rounded-lg border border-border/60 bg-surface p-2 sm:grid-cols-2">
                    <Input size="sm" label="Consignee legal name *" value={tpLegalName} onChange={e => { invalidateQuote(); setTpLegalName(e.target.value); }} />
                    <Input size="sm" label="Consignee state code *" maxLength={2} value={tpStateCode} onChange={e => { invalidateQuote(); setTpStateCode(e.target.value); }} />
                    <Input size="sm" label="Consignee GSTIN (optional)" maxLength={15} value={tpGstin} onChange={e => { invalidateQuote(); setTpGstin(e.target.value.toUpperCase()); }} />
                    <Input size="sm" label="Consignee DL number *" value={tpLicenceNumber} onChange={e => { invalidateQuote(); setTpLicenceNumber(e.target.value); }} />
                    <Input size="sm" label="Consignee DL form (e.g. 20B)" value={tpLicenceFormType} onChange={e => { invalidateQuote(); setTpLicenceFormType(e.target.value); }} />
                    <Input size="sm" label="Written buyer direction ref *" value={tpDirectionRef} onChange={e => { invalidateQuote(); setTpDirectionRef(e.target.value); }} />
                    <Input size="sm" label="Consignee PIN" maxLength={6} value={tpPinCode} onChange={e => { invalidateQuote(); setTpPinCode(e.target.value.replace(/\D/g, "").slice(0, 6)); }} />
                    <Input size="sm" label="Consignee city" value={tpCity} onChange={e => { invalidateQuote(); setTpCity(e.target.value); }} />
                    <Input size="sm" label="Consignee delivery address *" className="sm:col-span-2" value={tpAddress} onChange={e => { invalidateQuote(); setTpAddress(e.target.value); }} />
                  </div>
                )}
                <Checkbox
                  label="Include delivery / carrier dispatch details on issue (optional)"
                  checked={includeDispatchOnIssue}
                  onChange={e => setIncludeDispatchOnIssue(e.target.checked)}
                />
                {includeDispatchOnIssue && (
                  <div className="grid grid-cols-2 gap-2 rounded-lg border border-border/60 bg-surface p-2">
                    <Select
                      size="sm"
                      label="Transport mode"
                      value={dispTransMode}
                      onChange={e => setDispTransMode(e.target.value as "road" | "rail" | "air" | "ship")}
                      options={[
                        { value: "road", label: "Road" },
                        { value: "rail", label: "Rail" },
                        { value: "air", label: "Air" },
                        { value: "ship", label: "Ship" },
                      ]}
                    />
                    <Input size="sm" label="Vehicle No" value={dispVehicleNo} onChange={e => setDispVehicleNo(e.target.value.toUpperCase())} />
                    <Input size="sm" label="Transporter" value={dispTransName} onChange={e => setDispTransName(e.target.value)} />
                    <Input size="sm" label="Packages" type="number" min={1} value={dispPkgCount} onChange={e => setDispPkgCount(e.target.value)} />
                  </div>
                )}
                {activeTaxContext && (
                  <p className="font-medium text-text">
                    Place of Supply: State {activeTaxContext.placeOfSupplyStateCode} ({activeTaxContext.supplyBasis === "seller_location" ? "Seller location · Sec 10(1)(c)" : activeTaxContext.supplyNature === "third_party_bill_to_ship_to" ? "Bill-To · Sec 10(1)(b)" : activeTaxContext.supplyBasis === "shipping_state" ? "Ship-To · Sec 10(1)(a)" : "Bill-To · Sec 10(1)(a)"}) ·{" "}
                    {activeTaxContext.taxMode === "none"
                      ? "Bill of Supply / Non-GST (0%)"
                      : activeTaxContext.taxMode === "igst"
                        ? "Inter-state IGST"
                        : activeTaxContext.taxMode === "utgst"
                          ? "Intra-UT CGST + UTGST"
                          : "Intra-state CGST + SGST"}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="space-y-2 border-t border-border/60 pt-3">
            <div className="flex items-end gap-2">
              <Input
                ref={productSearchInput}
                size="sm"
                containerClassName="min-w-0 flex-1"
                label="Search wholesale medicines or scan barcode (F2)"
                icon={<Barcode size={14} aria-hidden="true" />}
                value={productSearch}
                placeholder="Name, salt, manufacturer or barcode + Enter"
                onKeyDown={event => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    if (looksLikeExactBarcode(productSearch)) {
                      void handleBarcodeScan(productSearch);
                    }
                  }
                }}
                onChange={event => {
                  setProductSearch(event.target.value);
                }}
              />
              <Button size="sm" variant="outline" aria-label="Scan barcode with camera" onClick={() => setScanOpen(true)}>
                <Camera size={15} aria-hidden="true" />
              </Button>
            </div>
            {scanStatus && <p role="status" className="text-xs text-text-secondary">{scanStatus}</p>}

            {!products.length ? (
              <EmptyState title="No wholesale products found" description="Add reviewed medicines in Inventory to sell wholesale." className="py-4" />
            ) : (
              <div className="max-h-80 space-y-1.5 overflow-y-auto pr-1">
                {products.map(product => {
                  const unit = product.unitDefinition;
                  return (
                    <div
                      key={product.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-border/60 px-2.5 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="truncate font-semibold">{product.name}</p>
                          {product.requiresScheduleC && <Badge variant="warning" size="sm">Sch C/C1</Badge>}
                          {product.scheduleType === "schedule_g" && <Badge variant="warning" size="sm">Sch G</Badge>}
                          {["schedule_x", "narcotic"].includes(product.scheduleType) && <Badge variant="danger" size="sm">{product.scheduleType === "narcotic" ? "NDPS" : "Sch X"}</Badge>}
                          {product.specialtyProfile?.mode === "veterinary" && <Badge variant="warning" size="sm">Vet{product.specialtyProfile.withdrawalPeriodDays ? ` ${product.specialtyProfile.withdrawalPeriodDays}d` : ""}</Badge>}
                          {product.specialtyProfile?.mode === "ayush" && <Badge variant="info" size="sm">AYUSH</Badge>}
                          {product.specialtyProfile?.mode === "ltc_blister" && <Badge variant="info" size="sm">LTC Blister</Badge>}
                          {product.specialtyProfile?.mode === "compounding" && <Badge variant="warning" size="sm">Compounding</Badge>}
                          {product.specialtyProfile?.mode === "radiopharmacy" && <Badge variant="danger" size="sm">Radiopharmacy</Badge>}
                        </div>
                        <p className="text-[11px] text-text-secondary">
                          {[product.genericName, product.strength, product.manufacturer, product.marketer ? `Mkt: ${product.marketer}` : "", product.rackLocation ? `Rack: ${product.rackLocation}` : ""].filter(Boolean).join(" · ")}
                        </p>
                        <p className="text-[11px] text-text-secondary">
                          HSN {product.hsnCode} · GST {product.gstRate}% · PTR{" "}
                          {product.wholesalePricing.ptrPaise !== undefined
                            ? `${inr(product.wholesalePricing.ptrPaise)}/${unit?.baseUnit || "unit"}`
                            : "—"} · PTS{" "}
                          {product.wholesalePricing.ptsPaise !== undefined
                            ? `${inr(product.wholesalePricing.ptsPaise)}/${unit?.baseUnit || "unit"}`
                            : "—"}
                        </p>
                        <p className="text-[11px] text-text-muted">
                          {inventoryMode === "tracked"
                            ? `Stock: ${product.stockQuantity} ${unit?.baseUnit || "units"} · ${product.eligibleBatches?.length || 0} batch(es)`
                            : "Billing-only supply"}
                          {canViewCost && product.effectiveCostPaise !== undefined ? ` · Cost ${inr(product.effectiveCostPaise)}` : ""}
                          {product.wholesalePricing.schemes?.length ? ` · Schemes: ${product.wholesalePricing.schemes.map(s => s.label).join(", ")}` : ""}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          size="xs"
                          variant="ghost"
                          title="Compare same-salt products"
                          onClick={() => setAlternativeTarget(product.id)}
                        >
                          Compare
                        </Button>
                        <Button
                          size="xs"
                          variant="outline"
                          disabled={!product.eligible || (inventoryMode === "tracked" && product.stockQuantity <= 0)}
                          onClick={() => addProduct(product)}
                        >
                          Add
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </Card>

        {/* Right: Keyboard-Friendly Billing Grid, GST Summary & Payment/Receivable Issuance */}
        <Card padding="md" className="min-w-0 space-y-4 xl:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Wholesale invoice</CardTitle>
            </div>
            <div className="flex items-center gap-2">
              <Button
                size="xs"
                variant="outline"
                loading={quoting}
                disabled={!selectedCustomer || !selectedCustomer.wholesaleEligible || !lines.length}
                onClick={() => { void submitQuote(); }}
              >
                <RotateCw size={13} aria-hidden="true" />
                Verify quote
              </Button>
            </div>
          </div>

          {quoteError && <Alert variant="error" title="Quote check failed">{quoteError}</Alert>}
          {issueError && <Alert variant="error" title="Invoice issue needs attention">{issueError}</Alert>}

          {!lines.length ? (
            <EmptyState title="No items billed yet" description="Choose an eligible B2B buyer and add medicines from the catalogue or scan a barcode." />
          ) : (
            <div className="space-y-3">
              <div className={wholesaleStyles.gridWrap}>
                <table className={wholesaleStyles.billingGrid} aria-label="Wholesale B2B billing grid">
                  <thead>
                    <tr>
                      <th scope="col">Product &amp; Batch</th>
                      <th scope="col">Packs</th>
                      <th scope="col">Loose</th>
                      <th scope="col">Rate basis</th>
                      <th scope="col">Disc %</th>
                      <th scope="col">Flat Rs</th>
                      <th scope="col" className="text-right">Taxable</th>
                      <th scope="col" className="text-right">GST</th>
                      <th scope="col" className="text-right">Total</th>
                      <th scope="col" className="text-right"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((line, index) => {
                      const unit = line.product.unitDefinition!;
                      const serverLine = serverQuote?.lines.find(r => r.lineId === line.lineId);
                      const localLine = localPreview?.calculation.lines[index];
                      const localMargin = localPreview?.lineMargins[index];
                      const supply = resolveSchemeFreeUnits(line);
                      const resolvedRate = resolveLocalWholesaleRatePaise(line.product, line.priceBasis, line.manualUnitPricePaise);
                      const hasManualBatches = Boolean(line.batchAllocations?.length);
                      const configuredSchemeOptions = (line.product.wholesalePricing.schemes || [])
                        .map((s, origIdx) => ({ s, origIdx }))
                        .filter(({ s }) => s.active !== false);
                      const schemeOptions = [
                        { value: "", label: "No scheme" },
                        ...configuredSchemeOptions.map(({ s, origIdx }) => ({
                          value: `configured:${origIdx}`,
                          label: `${s.label} (${s.buyQuantity}+${s.freeQuantity} ${s.unit === "pack" ? unit.packUnit : unit.baseUnit})`,
                        })),
                        ...WHOLESALE_SCHEME_PRESETS.map(p => ({
                          value: `preset:${p.buyQuantity}:${p.freeQuantity}`,
                          label: `Preset ${p.label}`,
                        })),
                        { value: "manual", label: "Manual free qty" },
                      ];
                      const lineError = localLineErrors[line.lineId];
                      const taxPaise =
                        taxMode === "igst"
                          ? (serverLine?.igstPaise ?? localLine?.igstPaise ?? 0)
                          : (serverLine?.cgstPaise ?? localLine?.cgstPaise ?? 0) +
                            (taxMode === "utgst"
                              ? (serverLine?.utgstPaise ?? localLine?.utgstPaise ?? 0)
                              : (serverLine?.sgstPaise ?? localLine?.sgstPaise ?? 0));

                      return (
                        <Fragment key={line.lineId}>
                          <tr className={wholesaleStyles.itemRow}>
                            <td className={wholesaleStyles.productCell}>
                              <strong className="block text-xs font-semibold text-text">{line.product.name}</strong>
                              <span className="block text-[11px] text-text-secondary">
                                {line.product.manufacturer ? `${line.product.manufacturer} · ` : ""}1 {unit.packUnit} = {unit.unitsPerPack} {unit.baseUnit} · HSN {line.product.hsnCode} · GST {line.product.gstRate}%
                                {resolvedRate !== null && line.priceBasis !== "manual" ? ` · ${inr(resolvedRate)}/${unit.baseUnit}` : ""}
                              </span>
                              {line.product.contractRate && (
                                <span className="block text-[11px] text-primary">
                                  Contract{line.product.contractRate.tenderReference ? ` (${line.product.contractRate.tenderReference})` : ""}
                                  {line.product.contractRate.remainingUnits !== undefined ? ` · ${line.product.contractRate.remainingUnits} ${unit.baseUnit} left` : ""}
                                </span>
                              )}
                              {supply && (supply.freeQuantity > 0 || !supply.valid) && (
                                <span className={`block text-[11px] font-medium ${supply.valid ? "text-primary" : "text-warning-text"}`}>
                                  {supply.valid
                                    ? `Billed ${supply.billedQuantity} + Free ${supply.freeQuantity} = ${supply.totalQuantity} ${unit.baseUnit}${supply.schemeLabel ? ` (${supply.schemeLabel})` : ""}`
                                    : supply.reason}
                                </span>
                              )}
                              {lineError && (
                                <span role="alert" className="mt-0.5 block text-[11px] font-medium text-danger-text">
                                  {lineError}
                                </span>
                              )}
                              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                {unit.outerPackUnit && unit.packsPerOuter ? (
                                  <Button
                                    size="xs"
                                    variant="ghost"
                                    onClick={() => {
                                      invalidateQuote();
                                      setLines(prev => prev.map(r => (r.lineId === line.lineId ? { ...r, packs: r.packs + unit.packsPerOuter!, batchAllocations: undefined } : r)));
                                    }}
                                  >
                                    +1 {unit.outerPackUnit} ({unit.packsPerOuter} {unit.packUnit})
                                  </Button>
                                ) : null}
                                {inventoryMode === "tracked" && (
                                  <Button
                                    size="xs"
                                    variant={hasManualBatches ? "secondary" : "outline"}
                                    icon={<Layers size={12} aria-hidden="true" />}
                                    onClick={() => openBatchModal(line)}
                                  >
                                    {hasManualBatches ? `Batches (${line.batchAllocations!.length})` : "Auto FEFO"}
                                  </Button>
                                )}
                                {canViewCost && costVisibility && (serverLine?.effectiveCostPaise !== undefined || localMargin) && (
                                  <span className="text-[10px] text-text-muted tabular-nums">
                                    Cost {inr(serverLine?.effectiveCostPaise ?? localMargin!.effectiveCostPaise)} · Margin{" "}
                                    {inr(serverLine?.marginPaise ?? localMargin!.marginPaise)} ({((serverLine?.marginBps ?? localMargin!.marginBps) / 100).toFixed(1)}%)
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className={wholesaleStyles.numCell}>
                              <Input
                                size="sm"
                                label={`Packs (${unit.packUnit})`}
                                type="number"
                                min="0"
                                step="1"
                                value={String(line.packs)}
                                onChange={e => {
                                  invalidateQuote();
                                  const val = Math.max(0, Math.floor(Number(e.target.value) || 0));
                                  setLines(prev => prev.map(r => (r.lineId === line.lineId ? { ...r, packs: val, batchAllocations: undefined } : r)));
                                }}
                              />
                            </td>
                            <td className={wholesaleStyles.numCell}>
                              <Input
                                size="sm"
                                label={`Loose (${unit.baseUnit})`}
                                type="number"
                                min="0"
                                max={unit.unitsPerPack - 1}
                                step="1"
                                value={String(line.looseUnits)}
                                onChange={e => {
                                  invalidateQuote();
                                  const val = Math.max(0, Math.min(unit.unitsPerPack - 1, Math.floor(Number(e.target.value) || 0)));
                                  setLines(prev => prev.map(r => (r.lineId === line.lineId ? { ...r, looseUnits: val, batchAllocations: undefined } : r)));
                                }}
                              />
                            </td>
                            <td className={wholesaleStyles.basisCell}>
                              <Select
                                size="sm"
                                label="Rate basis"
                                value={line.priceBasis}
                                onChange={e => {
                                  invalidateQuote();
                                  const nextBasis = e.target.value as WholesalePriceBasis;
                                  setLines(prev =>
                                    prev.map(r =>
                                      r.lineId === line.lineId
                                        ? {
                                            ...r,
                                            priceBasis: nextBasis,
                                            ...(nextBasis === "manual" && r.manualUnitPricePaise === undefined ? { manualUnitPricePaise: resolvedRate ?? 0 } : {}),
                                          }
                                        : r,
                                    ),
                                  );
                                }}
                                options={[
                                  ...(line.product.contractRate ? [{ value: "contract", label: "Rate contract" }] : []),
                                  { value: "ptr", label: "PTR" },
                                  { value: "pts", label: "PTS" },
                                  { value: "wholesale_default", label: "Wholesale default" },
                                  ...(canOverridePrice ? [{ value: "manual", label: "Manual override" }] : []),
                                ]}
                              />
                            </td>
                            <td className={wholesaleStyles.numCell}>
                              <Input
                                size="sm"
                                label="Trade disc (%)"
                                type="number"
                                min="0"
                                max="100"
                                step="0.01"
                                value={String(line.tradeDiscountBps / 100)}
                                onChange={e => {
                                  invalidateQuote();
                                  const bps = parseReceiptPaise(e.target.value);
                                  setLines(prev =>
                                    prev.map(r => (r.lineId === line.lineId ? { ...r, tradeDiscountBps: bps !== null && bps <= 10000 ? bps : 0 } : r)),
                                  );
                                }}
                              />
                            </td>
                            <td className={wholesaleStyles.numCell}>
                              <Input
                                size="sm"
                                label="Flat disc (INR)"
                                type="number"
                                min="0"
                                step="0.01"
                                value={(line.flatDiscountPaise / 100).toFixed(2)}
                                onChange={e => {
                                  invalidateQuote();
                                  const paise = parseReceiptPaise(e.target.value);
                                  setLines(prev => prev.map(r => (r.lineId === line.lineId ? { ...r, flatDiscountPaise: paise ?? 0 } : r)));
                                }}
                              />
                            </td>
                            <td className={wholesaleStyles.amountCell} data-label="Taxable">
                              {serverLine || localLine ? inr(serverLine?.taxableAmountPaise ?? localLine!.baseAmountPaise) : "—"}
                            </td>
                            <td className={wholesaleStyles.amountCell} data-label="GST">
                              {serverLine || localLine ? inr(taxPaise) : "—"}
                            </td>
                            <td className={wholesaleStyles.amountCell} data-label="Line total">
                              <strong>{serverLine || localLine ? inr(serverLine?.lineTotalPaise ?? localLine!.grossAmountPaise) : "—"}</strong>
                            </td>
                            <td className={wholesaleStyles.fullSpan}>
                              <Button
                                size="xs"
                                variant="ghost"
                                className="whitespace-nowrap shrink-0"
                                onClick={() => {
                                  invalidateQuote();
                                  setLines(prev => prev.filter(r => r.lineId !== line.lineId));
                                }}
                              >
                                Remove
                              </Button>
                            </td>
                          </tr>
                          <tr className={wholesaleStyles.schemeRow}>
                            <td colSpan={10}>
                              <div className="grid grid-cols-1 gap-2 sm:grid-cols-4 sm:items-end">
                                <Select
                                  size="sm"
                                  label="Trade scheme"
                                  value={serializeWholesaleSchemeOption(line)}
                                  onChange={e => {
                                    invalidateQuote();
                                    const patch = applyWholesaleSchemeOption(line, e.target.value, { clearBatchAllocations: true });
                                    setLines(prev => prev.map(r => (r.lineId === line.lineId ? { ...r, ...patch } : r)));
                                  }}
                                  options={schemeOptions}
                                />
                                {line.scheme?.mode === "preset" && (
                                  <Select
                                    size="sm"
                                    label="Scheme unit"
                                    value={line.scheme.unit || "base"}
                                    onChange={e => {
                                      invalidateQuote();
                                      const nextUnit = e.target.value as "base" | "pack";
                                      setLines(prev =>
                                        prev.map(r =>
                                          r.lineId === line.lineId && r.scheme
                                            ? { ...r, scheme: { ...r.scheme, unit: nextUnit }, batchAllocations: undefined }
                                            : r,
                                        ),
                                      );
                                    }}
                                    options={[
                                      { value: "base", label: `Per ${unit.baseUnit}` },
                                      { value: "pack", label: `Per ${unit.packUnit}` },
                                    ]}
                                  />
                                )}
                                {line.scheme?.mode === "manual" && (
                                  <>
                                    <Input
                                      size="sm"
                                      label={`Free (${unit.packUnit})`}
                                      type="number"
                                      min="0"
                                      step="1"
                                      value={String(line.freePacks ?? 0)}
                                      onChange={e => {
                                        invalidateQuote();
                                        const val = Math.max(0, Math.floor(Number(e.target.value) || 0));
                                        setLines(prev =>
                                          prev.map(r => (r.lineId === line.lineId ? { ...r, freePacks: val, batchAllocations: undefined } : r)),
                                        );
                                      }}
                                    />
                                    <Input
                                      size="sm"
                                      label={`Free (${unit.baseUnit})`}
                                      type="number"
                                      min="0"
                                      max={unit.unitsPerPack - 1}
                                      step="1"
                                      value={String(line.freeLooseUnits ?? 0)}
                                      onChange={e => {
                                        invalidateQuote();
                                        const val = Math.max(0, Math.min(unit.unitsPerPack - 1, Math.floor(Number(e.target.value) || 0)));
                                        setLines(prev =>
                                          prev.map(r => (r.lineId === line.lineId ? { ...r, freeLooseUnits: val, batchAllocations: undefined } : r)),
                                        );
                                      }}
                                    />
                                  </>
                                )}
                                <div className="text-[11px] text-text-secondary tabular-nums sm:col-span-2 sm:self-center">
                                  {supply
                                    ? supply.valid
                                      ? supply.freeQuantity > 0
                                        ? `${supply.billedQuantity} billed + ${supply.freeQuantity} free = ${supply.totalQuantity} ${unit.baseUnit} deducted`
                                        : `${supply.billedQuantity} billed ${unit.baseUnit} (no free goods)`
                                      : supply.reason
                                    : null}
                                </div>
                              </div>
                            </td>
                          </tr>
                          {line.priceBasis === "manual" && canOverridePrice && (
                            <tr className={wholesaleStyles.overrideRow}>
                              <td colSpan={10}>
                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                                  <Input
                                    size="sm"
                                    label="Manual rate (INR)"
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    value={line.manualUnitPricePaise !== undefined ? (line.manualUnitPricePaise / 100).toFixed(2) : ""}
                                    onChange={e => {
                                      invalidateQuote();
                                      const paise = parseReceiptPaise(e.target.value);
                                      setLines(prev => prev.map(r => (r.lineId === line.lineId ? { ...r, manualUnitPricePaise: paise ?? 0 } : r)));
                                    }}
                                  />
                                  <Select
                                    size="sm"
                                    label="Manual rate unit"
                                    value={line.rateUnit}
                                    onChange={e => {
                                      invalidateQuote();
                                      setLines(prev => prev.map(r => (r.lineId === line.lineId ? { ...r, rateUnit: e.target.value as "base" | "pack" } : r)));
                                    }}
                                    options={[
                                      { value: "base", label: `Per ${unit.baseUnit}` },
                                      { value: "pack", label: `Per ${unit.packUnit}` },
                                    ]}
                                  />
                                  <Input
                                    size="sm"
                                    label="Override reason"
                                    maxLength={200}
                                    value={overrideReasons[line.lineId] || ""}
                                    onChange={e => {
                                      invalidateQuote();
                                      setOverrideReasons(prev => ({ ...prev, [line.lineId]: e.target.value }));
                                    }}
                                  />
                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-1 gap-2 border-t border-border/60 pt-3 sm:grid-cols-2">
                <Input
                  size="sm"
                  label="Invoice discount (INR)"
                  type="number"
                  min="0"
                  step="0.01"
                  value={invoiceDiscount}
                  onChange={e => {
                    invalidateQuote();
                    setInvoiceDiscount(e.target.value);
                  }}
                />
                <Input
                  size="sm"
                  label="Round-off (paise, -99 to 99)"
                  type="number"
                  min="-99"
                  max="99"
                  step="1"
                  value={roundOff}
                  onChange={e => {
                    invalidateQuote();
                    setRoundOff(e.target.value);
                  }}
                />
              </div>
            </div>
          )}

          {!displayTotals && firstLocalLineError && !quoteError && (
            <Alert variant="warning" title="Live preview unavailable">
              {firstLocalLineError}
            </Alert>
          )}

          {displayTotals && (
            <div className="space-y-3 rounded-xl border border-border bg-surface-alt/50 p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-text">
                  {serverQuote ? "Verified server GST totals" : "Live GST & batch preview"}
                </span>
                {serverQuote && <Badge variant="success">Quote locked</Badge>}
              </div>

              {serverQuote?.issuanceBlockers && serverQuote.issuanceBlockers.length > 0 && (
                <Alert variant="warning" title="Compliance / registration check before issue">
                  {serverQuote.issuanceBlockers.join(" ")}
                </Alert>
              )}

              {(() => {
                const isInterstatePreview = activeTaxContext?.supplyType === "inter_state";
                const defaultIntraPaise = ["07", "10", "19", "27", "33"].includes(issuer?.stateCode || "") ? 10_000_000 : 5_000_000;
                const localThresholdPaise =
                  serverQuote?.compliancePreview?.eWayBillThresholdPaise ??
                  (isInterstatePreview
                    ? (issuer?.complianceConfig?.eWayInterstateThresholdPaise ?? 5_000_000)
                    : (issuer?.complianceConfig?.eWayIntrastateThresholdPaise ?? defaultIntraPaise));
                const showCompliancePreview =
                  payablePaise > localThresholdPaise ||
                  serverQuote?.compliancePreview?.eWayBillApplicable ||
                  serverQuote?.compliancePreview?.eInvoiceApplicable;
                if (!showCompliancePreview) return null;
                return (
                  <Alert variant="info" title="GST Compliance Preview">
                    {serverQuote?.compliancePreview?.eInvoiceApplicable && (
                      <span>E-Invoice IRN applies ({serverQuote.compliancePreview.eInvoiceMode}). </span>
                    )}
                    {serverQuote?.compliancePreview?.eWayBillApplicable
                      ? serverQuote.compliancePreview.eWayBillReason || "E-Way Bill applies prior to dispatch."
                      : payablePaise > localThresholdPaise
                        ? `Consignment exceeds ${inr(localThresholdPaise)} (${isInterstatePreview ? "inter-state" : "intra-state"} threshold). Verify GST E-Way Bill compliance before dispatch.`
                        : null}
                  </Alert>
                );
              })()}

              <dl className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3">
                <div>
                  <dt className="text-text-secondary">Taxable value</dt>
                  <dd className="font-semibold tabular-nums">{inr(displayTotals.baseAmountPaise)}</dd>
                </div>
                {taxMode === "none" ? (
                  <div>
                    <dt className="text-text-secondary">GST (Exempt / Comp.)</dt>
                    <dd className="font-semibold tabular-nums">{inr(0)}</dd>
                  </div>
                ) : taxMode === "igst" ? (
                  <div>
                    <dt className="text-text-secondary">IGST total</dt>
                    <dd className="font-semibold tabular-nums">{inr(displayTotals.igstPaise)}</dd>
                  </div>
                ) : (
                  <>
                    <div>
                      <dt className="text-text-secondary">CGST total</dt>
                      <dd className="font-semibold tabular-nums">{inr(displayTotals.cgstPaise)}</dd>
                    </div>
                    <div>
                      <dt className="text-text-secondary">{taxMode === "utgst" ? "UTGST total" : "SGST total"}</dt>
                      <dd className="font-semibold tabular-nums">{inr(taxMode === "utgst" ? displayTotals.utgstPaise : displayTotals.sgstPaise)}</dd>
                    </div>
                  </>
                )}
                <div>
                  <dt className="text-text-secondary">Trade &amp; bill discounts</dt>
                  <dd className="tabular-nums">{inr(displayTotals.lineDiscountPaise + displayTotals.invoiceDiscountPaise)}</dd>
                </div>
                <div>
                  <dt className="text-text-secondary">Round-off</dt>
                  <dd className="tabular-nums">{inr(displayTotals.roundOffPaise)}</dd>
                </div>
              </dl>

              {/* Settlement mode selector & credit controls */}
              <div className="space-y-2.5 border-t border-border/60 pt-2.5">
                <div className="flex flex-wrap items-center gap-2" role="group" aria-label="B2B settlement option">
                  <Button
                    size="xs"
                    variant={settlementMode === "receivable" ? "primary" : "outline"}
                    onClick={() => setSettlementMode("receivable")}
                  >
                    Credit / Receivable
                  </Button>
                  {canCollect && (
                    <>
                      <Button
                        size="xs"
                        variant={settlementMode === "full" ? "primary" : "outline"}
                        onClick={() => setSettlementMode("full")}
                      >
                        Pay full at issue
                      </Button>
                      <Button
                        size="xs"
                        variant={settlementMode === "split" ? "primary" : "outline"}
                        onClick={() => {
                          setSettlementMode("split");
                          setSplitEditorOpen(true);
                        }}
                      >
                        Part / Split payment
                      </Button>
                      <Button
                        size="xs"
                        variant={settlementMode === "pdc" ? "primary" : "outline"}
                        onClick={() => {
                          setSettlementMode("pdc");
                          if (!pdcAmountInr) setPdcAmountInr((netAfterAdvancePaise / 100).toFixed(2));
                        }}
                      >
                        Post-dated cheque
                      </Button>
                    </>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <Input
                    size="sm"
                    label="Credit terms (days)"
                    type="number"
                    min="1"
                    max="365"
                    step="1"
                    placeholder={selectedCustomer?.creditPolicy?.termsDays ? `Policy: ${selectedCustomer.creditPolicy.termsDays}d` : "Due on issue"}
                    value={paymentTermsDays}
                    onChange={e => setPaymentTermsDays(e.target.value)}
                  />
                  {availableAdvancePaise > 0 && (
                    <Input
                      size="sm"
                      label={`Apply customer advance (max ${inr(Math.min(availableAdvancePaise, payablePaise))})`}
                      type="number"
                      min="0"
                      step="0.01"
                      value={advanceAppliedInr}
                      onChange={e => setAdvanceAppliedInr(e.target.value)}
                    />
                  )}
                </div>

                {(settlementMode === "receivable" || settlementMode === "pdc" || settlementMode === "split") && canOverrideCredit && (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <Input
                      size="sm"
                      label="Owner credit limit exception ref (optional)"
                      placeholder="Approval reference if exceeding buyer credit cap"
                      value={creditOverrideReference}
                      onChange={e => setCreditOverrideReference(e.target.value)}
                    />
                    <Input
                      size="sm"
                      label="Credit override reason"
                      placeholder="Commercial reason for cap/overdue exception"
                      value={creditOverrideReason}
                      onChange={e => setCreditOverrideReason(e.target.value)}
                    />
                  </div>
                )}

                {settlementMode === "pdc" && netAfterAdvancePaise > 0 && (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                    <Input
                      size="sm"
                      label="PDC cheque number *"
                      minLength={3}
                      maxLength={80}
                      value={pdcNumber}
                      onChange={e => setPdcNumber(e.target.value)}
                    />
                    <DatePicker
                      size="sm"
                      label="PDC cheque date *"
                      value={pdcDate}
                      onChange={setPdcDate}
                    />
                    <Input
                      size="sm"
                      label="PDC bank name"
                      maxLength={120}
                      value={pdcBankName}
                      onChange={e => setPdcBankName(e.target.value)}
                    />
                    <Input
                      size="sm"
                      label="PDC amount (INR) *"
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={pdcAmountInr}
                      onChange={e => setPdcAmountInr(e.target.value)}
                    />
                  </div>
                )}

                {(settlementMode === "full" || settlementMode === "split") && canCollect && (
                  <div className="space-y-2">
                    {((settlementMode === "full" && !["bank", "neft_rtgs", "cheque"].includes(payMethod)) ||
                      (settlementMode === "split" && !(splitAllocation?.parts.length && splitAllocation.parts.every(part => ["bank", "neft_rtgs", "cheque"].includes(part.paymentMethod))))) && (
                      <PharmacyDrawerGate compact locationId={locationId} canOpen={canOpenTill} onReady={setDrawerReady} />
                    )}
                    {settlementMode === "full" && (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <Select
                          size="sm"
                          label="Payment method"
                          value={payMethod}
                          onChange={e => {
                            setPayMethod(e.target.value as typeof payMethod);
                            setPayReference("");
                            setPayChequeDate("");
                            setPayBankName("");
                            setPaymentConfirmed(false);
                          }}
                          options={[
                            { value: "cash", label: "Cash" },
                            { value: "upi", label: "UPI" },
                            { value: "card", label: "Card" },
                            { value: "bank", label: "Bank transfer" },
                            { value: "neft_rtgs", label: "NEFT / RTGS" },
                            { value: "cheque", label: "Cheque" },
                          ]}
                        />
                        {payMethod === "cash" ? (
                          <Input
                            size="sm"
                            label="Cash received (INR)"
                            type="number"
                            step="0.01"
                            value={cashTendered || (netAfterAdvancePaise / 100).toFixed(2)}
                            onChange={e => setCashTendered(e.target.value)}
                          />
                        ) : (
                          <Input
                            size="sm"
                            label={payMethod === "cheque" ? "Cheque number *" : ["bank", "neft_rtgs"].includes(payMethod) ? "UTR / Bank ref *" : "UPI / Terminal reference *"}
                            minLength={3}
                            maxLength={200}
                            value={payReference}
                            onChange={e => setPayReference(e.target.value)}
                          />
                        )}
                        {payMethod === "cheque" && (
                          <>
                            <DatePicker
                              size="sm"
                              label="Cheque date"
                              value={payChequeDate}
                              onChange={setPayChequeDate}
                            />
                            <Input
                              size="sm"
                              label="Bank name"
                              value={payBankName}
                              onChange={e => setPayBankName(e.target.value)}
                            />
                          </>
                        )}
                        {(payMethod === "bank" || payMethod === "neft_rtgs") && (
                          <Input
                            size="sm"
                            label="Bank name"
                            value={payBankName}
                            onChange={e => setPayBankName(e.target.value)}
                          />
                        )}
                        <div className="self-end rounded-lg border border-border px-2.5 py-1.5">
                          <Checkbox
                            label="Confirm payment received"
                            checked={paymentConfirmed}
                            onChange={e => setPaymentConfirmed(e.target.checked)}
                          />
                        </div>
                      </div>
                    )}
                    {settlementMode === "split" && (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span>
                          {splitAllocation
                            ? `Allocated payment: ${inr(splitAllocation.parts.reduce((s, p) => s + (parseReceiptPaise(p.amount) ?? 0), 0))}`
                            : "Configure split / partial payment"}
                        </span>
                        <Button size="xs" variant="outline" onClick={() => setSplitEditorOpen(true)}>
                          Edit payment split
                        </Button>
                      </div>
                    )}
                  </div>
                )}

                {!effectivePayment.valid && effectivePayment.error && (
                  <p role="status" className="text-xs text-warning-text">{effectivePayment.error}</p>
                )}
              </div>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
            {displayTotals && <strong className="text-sm tabular-nums">Payable {inr(displayTotals.payablePaise)}</strong>}
            <Button
              size="sm"
              className="ml-auto shrink-0 whitespace-nowrap"
              loading={issuing}
              disabled={
                Boolean(regulatoryBlockReason) ||
                !selectedCustomer ||
                !selectedCustomer.wholesaleEligible ||
                !lines.length ||
                !displayTotals ||
                !effectivePayment.valid
              }
              onClick={() => { void issueInvoice(); }}
            >
              Issue invoice
            </Button>
          </div>
        </Card>
      </div>

      {/* Recent B2B Invoices History (Reuses shared /api/pharmacy/invoices?invoiceType=B2B & PharmacyDocumentButton) */}
      {(canViewSales || canSellWholesale) && (
        <Card padding="md" className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle>Recent Wholesale B2B Invoices</CardTitle>
              <p className="text-xs text-text-secondary">Immutable issued B2B tax invoices and receivables for this branch.</p>
            </div>
            <Button size="xs" variant="ghost" loading={historyLoading} onClick={() => { void loadRecentB2BInvoices(); }}>
              Refresh
            </Button>
          </div>
          {!recentInvoices.length ? (
            <p className="text-xs text-text-muted">{historyLoading ? "Loading wholesale invoices..." : "No wholesale B2B invoices issued yet."}</p>
          ) : (
            <div className="space-y-1.5">
              {recentInvoices.map(row => (
                <div
                  key={row.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <strong className="text-text">{row.invoiceNumber}</strong>{" "}
                    <span className="text-text-secondary">
                      · {row.customerSnapshot?.name || "Business buyer"}
                      {row.placeOfSupply ? ` · State ${row.placeOfSupply}` : ""}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="tabular-nums">{money(row.totalAmount)}</strong>
                    <Badge variant={row.status === "paid" ? "success" : "warning"}>{row.status.replaceAll("_", " ")}</Badge>
                    <Button
                      size="xs"
                      variant="outline"
                      icon={<Printer size={13} aria-hidden="true" />}
                      onClick={() => {
                        void readCounterInvoice(row.id, locationId).then(doc => {
                          if (alive.current) {
                            setIssuedInvoiceDoc(doc);
                            setIssuedResult({
                              channel: "wholesale",
                              invoiceId: doc.id,
                              dispenseId: "",
                              invoiceNumber: doc.invoiceNumber,
                              totalPaise: Math.round(doc.totalAmount * 100),
                              paidPaise: Math.round((doc.amountPaid || 0) * 100),
                              balanceDuePaise: Math.round((doc.balanceDue || 0) * 100),
                              status: doc.status as WholesaleIssueResult["status"],
                              requestKey: "",
                            });
                          }
                        });
                      }}
                    >
                      Open
                    </Button>
                    <Button
                      size="xs"
                      variant="ghost"
                      aria-label={`Download PDF ${row.invoiceNumber}`}
                      onClick={() => { void handlePdfDownload(row.id, false); }}
                    >
                      <Download size={13} aria-hidden="true" />
                    </Button>
                    <Button
                      size="xs"
                      variant="outline"
                      aria-label={`Send WhatsApp ${row.invoiceNumber}`}
                      onClick={() => {
                        setShareNote("");
                        void sendWholesaleInvoiceWhatsApp(
                          row.id,
                          { locationId, confirmed: true },
                          `whl_hist_wa_${crypto.randomUUID()}`,
                        )
                          .then(res => {
                            if (alive.current) setShareNote(`WhatsApp queued for ${res.documentNumber || row.invoiceNumber} via outbox.`);
                          })
                          .catch(err => {
                            if (alive.current) setShareNote(errText(err, "Could not queue WhatsApp PDF share."));
                          });
                      }}
                    >
                      WhatsApp
                    </Button>
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => {
                        setCourierPrefill({ invoiceId: row.id, recipientName: row.customerSnapshot?.name || "" });
                        setActiveTab("courier");
                      }}
                    >
                      Courier
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* CGST Rule 55 Delivery Challans */}
      <PharmacyDeliveryChallanSection
        key={locationId}
        locationId={locationId}
        selectedCustomer={selectedCustomer}
        draftQuoteInput={draftQuoteInput}
        sellerRevision={issuer?.revision || 0}
        canSellWholesale={canSellWholesale}
        onChallanChanged={() => {
          void refreshProducts(productSearch);
        }}
        onConvertedInvoice={(invoiceId, convertedDoc) => {
          void loadRecentB2BInvoices();
          const applyConverted = (doc: CounterInvoice) => {
            if (!alive.current) return;
            setIssuedInvoiceDoc(doc);
            setIssuedResult({
              channel: "wholesale",
              invoiceId: doc.id,
              dispenseId: "",
              invoiceNumber: doc.invoiceNumber,
              totalPaise: Math.round(doc.totalAmount * 100),
              paidPaise: Math.round((doc.amountPaid || 0) * 100),
              balanceDuePaise: Math.round((doc.balanceDue || 0) * 100),
              status: doc.status as WholesaleIssueResult["status"],
              requestKey: "",
            });
          };
          if (convertedDoc && typeof convertedDoc === "object" && "invoiceNumber" in convertedDoc) {
            applyConverted(convertedDoc as CounterInvoice);
          } else {
            void readCounterInvoice(invoiceId, locationId).then(applyConverted).catch(() => {});
          }
        }}
      />

      {/* Manual Multi-Batch Selection Modal */}
      {batchModalLine && (() => {
        const requiredQty =
          resolveSchemeFreeUnits(batchModalLine)?.totalQuantity ??
          (batchModalLine.packs * (batchModalLine.product.unitDefinition?.unitsPerPack || 1) + batchModalLine.looseUnits);
        const unitLabel = batchModalLine.product.unitDefinition?.baseUnit || "units";
        const allocatedQty = (batchModalLine.product.eligibleBatches || []).reduce((sum, batch) => {
          const val = Number(batchDraftAllocations[batch.id] || 0);
          return sum + (Number.isFinite(val) && val > 0 ? val : 0);
        }, 0);
        const remainingQty = requiredQty - allocatedQty;
        return (
          <Modal
            open
            presentation="sheet"
            title={`Select batches · ${batchModalLine.product.name}`}
            description={`Total required (billed + free): ${requiredQty} ${unitLabel}`}
            size="md"
            onClose={() => setBatchModalLineId(null)}
            footer={
              <>
                <Button size="sm" variant="outline" onClick={() => setBatchModalLineId(null)}>
                  Cancel
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    invalidateQuote();
                    setLines(prev => prev.map(r => (r.lineId === batchModalLine.lineId ? { ...r, batchAllocations: undefined } : r)));
                    setBatchModalLineId(null);
                  }}
                >
                  Use Auto FEFO
                </Button>
                <Button size="sm" onClick={saveBatchSelection}>
                  Apply batch allocation
                </Button>
              </>
            }
          >
            <div className="space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-surface-alt/40 px-3 py-2">
                <span className="tabular-nums text-text-secondary">
                  Allocated <strong className="text-text">{allocatedQty}</strong> / <strong className="text-text">{requiredQty}</strong> {unitLabel}
                </span>
                <Badge variant={remainingQty === 0 ? "success" : "warning"} size="sm">
                  {remainingQty === 0 ? "Exact match" : remainingQty > 0 ? `${remainingQty} remaining` : `${Math.abs(remainingQty)} excess`}
                </Badge>
              </div>
              {batchDraftError && <Alert variant="error" title="Check batch quantities">{batchDraftError}</Alert>}
              {!(batchModalLine.product.eligibleBatches?.length) ? (
                <p className="text-text-secondary">No active eligible batches available.</p>
              ) : (
                batchModalLine.product.eligibleBatches.map(batch => {
                  const currentVal = Number(batchDraftAllocations[batch.id] || 0);
                  const fillCap = Math.min(batch.quantity, Math.max(0, remainingQty + (Number.isFinite(currentVal) ? currentVal : 0)));
                  return (
                    <div key={batch.id} className="grid grid-cols-1 items-center gap-2.5 rounded-xl border border-border/70 bg-surface p-3 sm:grid-cols-[minmax(0,1fr)_120px]">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <strong className="text-xs font-semibold text-text">{batch.batchNumber}</strong>
                          <span className="text-[11px] text-text-secondary">Exp {batch.expiryValue}</span>
                          {fillCap > 0 && remainingQty > 0 && (
                            <Button
                              type="button"
                              size="xs"
                              variant="ghost"
                              onClick={() => {
                                setBatchDraftError("");
                                setBatchDraftAllocations(prev => ({ ...prev, [batch.id]: String(fillCap) }));
                              }}
                            >
                              Fill {fillCap}
                            </Button>
                          )}
                        </div>
                        <p className="text-[11px] text-text-secondary tabular-nums">
                          Available: {batch.quantity} · MRP {batch.mrpPaise !== undefined ? inr(batch.mrpPaise) : "—"} · PTR{" "}
                          {batch.ptrPaise !== undefined ? inr(batch.ptrPaise) : "—"} · PTS {batch.ptsPaise !== undefined ? inr(batch.ptsPaise) : "—"}
                        </p>
                      </div>
                      <Input
                        size="sm"
                        label={`Qty (${batch.batchNumber})`}
                        type="number"
                        min="0"
                        max={batch.quantity}
                        step="1"
                        value={batchDraftAllocations[batch.id] || ""}
                        onChange={e => {
                          setBatchDraftError("");
                          setBatchDraftAllocations(prev => ({ ...prev, [batch.id]: e.target.value }));
                        }}
                      />
                    </div>
                  );
                })
              )}
            </div>
          </Modal>
        );
      })()}

      {/* Split / Part Payment Modal */}
      {splitEditorOpen && (
        <PharmacyCounterPaymentEditor
          locationId={locationId}
          totalPaise={netAfterAdvancePaise}
          customerId={selectedCustomer?.id || null}
          initial={{ parts: splitPartsForEditor, tender: splitAllocation?.tender || (netAfterAdvancePaise / 100).toFixed(2), totalPaise: netAfterAdvancePaise, customerId: selectedCustomer?.id || null }}
          allowBankMethods
          onClose={() => setSplitEditorOpen(false)}
          onApply={value => {
            setSplitAllocation(value);
            setSplitEditorOpen(false);
          }}
        />
      )}

      {/* Post-Issue Receivable Collection Modal */}
      {collectModalOpen && issuedInvoiceDoc && (
        <PharmacyCollectionForm
          invoice={issuedInvoiceDoc}
          canCollect={canCollect}
          canOpenTill={canOpenTill}
          busy={collectBusy}
          onClose={() => setCollectModalOpen(false)}
          onSubmit={input => { void handlePostIssueCollect(input); }}
        />
      )}

      {/* Camera Barcode Scanner */}
      <PharmacyBarcodeScanDialog
        open={scanOpen}
        title="Scan product barcode for wholesale"
        onClose={() => setScanOpen(false)}
        onDetected={code => {
          setScanOpen(false);
          void handleBarcodeScan(code);
        }}
      />

      {contractsOpen && selectedCustomer && (canManageParties || canOverridePrice) && (
        <PharmacyWholesaleRateContractsModal
          open={contractsOpen}
          locationId={locationId}
          customer={selectedCustomer}
          products={products}
          canEdit={canManageParties || canOverridePrice}
          onClose={() => setContractsOpen(false)}
          onSaved={() => {
            invalidateQuote();
            void refreshProducts(productSearch, selectedCustomer.id);
          }}
        />
      )}

      {alternativeTarget && (
        <PharmacyAlternatives
          medicineId={alternativeTarget}
          locationId={locationId}
          onClose={() => setAlternativeTarget(null)}
        />
      )}

      {partyModal && canManageParties && (
        <PharmacyPartyModal
          customerOnly
          current={partyModal.mode === "edit" ? partyModal.party : undefined}
          locationId={locationId}
          onClose={() => setPartyModal(null)}
          onSaved={savedParty => {
            setPartyModal(null);
            invalidateQuote();
            const request = beginCustomerRead();
            void searchWholesaleCustomers(locationId, savedParty?.name || customerSearch, request.signal)
              .then(res => {
                if (!alive.current || !request.isCurrent()) return;
                setCustomers(res.items);
                if (savedParty?.id) {
                  const matched = res.items.find(c => c.id === savedParty.id);
                  if (matched) setSelectedCustomer(matched);
                }
              })
              .catch(() => {});
          }}
        />
      )}
      </div>
      )}
    </section>
  );
}
