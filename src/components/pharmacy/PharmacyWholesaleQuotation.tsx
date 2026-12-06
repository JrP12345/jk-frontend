"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Badge, Button, Card, CardTitle, EmptyState, Input, Select } from "@/components/ui";
import { apiErrorMessage } from "@/lib/apiError";
import { readPharmacyIssuer } from "@/lib/pharmacyIssuer";
import {
  applyWholesaleSchemeOption,
  buildWholesaleSchemeFields,
  cancelWholesaleQuote,
  computeLocalWholesalePreview,
  convertWholesaleQuote,
  listStockReservations,
  listWholesaleBackorders,
  listWholesaleQuotes,
  releaseStockReservation,
  requestWholesaleQuote,
  resolveClientPlaceOfSupply,
  resolveLocalWholesaleRatePaise,
  resolveSchemeFreeUnits,
  savePersistentWholesaleQuote,
  searchWholesaleCustomers,
  searchWholesaleProducts,
  serializeWholesaleSchemeOption,
  updateBackorderStatus,
  WHOLESALE_SCHEME_PRESETS,
  type LocalWholesaleDraftLine,
  type PersistentWholesaleQuoteItem,
  type StockReservationItem,
  type ThirdPartyShipToInput,
  type WholesaleBackorderItem,
  type WholesaleCustomer,
  type WholesaleIssueResult,
  type WholesalePriceBasis,
  type WholesaleProduct,
  type WholesaleQuoteResult,
  type WholesaleSupplyNature,
} from "@/lib/pharmacyWholesale";
import { parseReceiptPaise } from "@/lib/pharmacyStockReceipts";
import { useAuthStore } from "@/store/authStore";
import { money } from "./pharmacyWorkspace";

interface Props {
  locationId: string;
  organizationId?: string;
  inventoryMode: "tracked" | "billing_only";
  canViewCost: boolean;
  canOverridePrice: boolean;
  onConvertedInvoice?: (res: WholesaleIssueResult) => void;
}

const inr = (paise: number) => money(paise / 100);

export function PharmacyWholesaleQuotation({
  locationId,
  organizationId,
  inventoryMode,
  canViewCost,
  canOverridePrice,
  onConvertedInvoice,
}: Props) {
  const user = useAuthStore(state => state.user);
  const orgId = organizationId || user?.organization_id || "";

  const [sellerStateCode, setSellerStateCode] = useState("");
  const [sellerRegistration, setSellerRegistration] = useState<"regular" | "composition" | "unregistered">("regular");
  const [customers, setCustomers] = useState<WholesaleCustomer[]>([]);
  const [customerSearch, setCustomerSearch] = useState("");
  const [selectedCustomer, setSelectedCustomer] = useState<WholesaleCustomer | null>(null);
  const [supplyNature, setSupplyNature] = useState<WholesaleSupplyNature>("ordinary_delivery");
  const [shippingStateOverride, setShippingStateOverride] = useState("");
  const [shippingAddressOverride, setShippingAddressOverride] = useState("");
  const [tpLegalName, setTpLegalName] = useState("");
  const [tpGstin, setTpGstin] = useState("");
  const [tpAddress, setTpAddress] = useState("");
  const [tpCity, setTpCity] = useState("");
  const [tpPinCode, setTpPinCode] = useState("");
  const [tpStateCode, setTpStateCode] = useState("");
  const [tpLicenceNumber, setTpLicenceNumber] = useState("");
  const [tpLicenceFormType, setTpLicenceFormType] = useState("20B");
  const [tpDirectionRef, setTpDirectionRef] = useState("");

  const [products, setProducts] = useState<WholesaleProduct[]>([]);
  const [productSearch, setProductSearch] = useState("");
  const [costVisibility, setCostVisibility] = useState(false);

  const [lines, setLines] = useState<LocalWholesaleDraftLine[]>([]);
  const [invoiceDiscount, setInvoiceDiscount] = useState("0");
  const [roundOff, setRoundOff] = useState("0");
  const [overrideReasons, setOverrideReasons] = useState<Record<string, string>>({});

  const [quoting, setQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState("");
  const [quoteNotice, setQuoteNotice] = useState("");
  const [serverQuote, setServerQuote] = useState<WholesaleQuoteResult | null>(null);
  const [savedQuotes, setSavedQuotes] = useState<PersistentWholesaleQuoteItem[]>([]);
  const [reservations, setReservations] = useState<StockReservationItem[]>([]);
  const [backorders, setBackorders] = useState<WholesaleBackorderItem[]>([]);
  const [queueLoaded, setQueueLoaded] = useState(false);
  const [queueBusy, setQueueBusy] = useState(false);
  const alive = useRef(true);
  const previousLocationId = useRef(locationId);

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const locationChanged = previousLocationId.current !== locationId;
    previousLocationId.current = locationId;

    void Promise.resolve().then(() => {
      if (controller.signal.aborted || !locationChanged) return;
      setCustomers([]);
      setProducts([]);
      setSelectedCustomer(null);
      setLines([]);
      setServerQuote(null);
      setQuoteError("");
    });

    if (orgId) {
      readPharmacyIssuer(locationId, orgId, controller.signal)
        .then(profile => {
          if (!controller.signal.aborted && profile?.stateCode) {
            setSellerStateCode(profile.stateCode);
            setSellerRegistration(
              profile.registration === "composition" || profile.registration === "unregistered"
                ? profile.registration
                : "regular",
            );
          }
        })
        .catch(() => { /* seller profile check is enforced authoritatively by the quote API */ });
    }
    searchWholesaleCustomers(locationId, "", controller.signal)
      .then(res => { if (!controller.signal.aborted) setCustomers(res.items); })
      .catch(() => { /* handled cleanly by empty state */ });
    searchWholesaleProducts(locationId, "", controller.signal)
      .then(res => {
        if (!controller.signal.aborted) {
          setProducts(res.items);
          setCostVisibility(canViewCost && res.costVisibility);
        }
      })
      .catch(() => { /* handled cleanly by empty state */ });

    return () => controller.abort();
  }, [locationId, orgId, canViewCost]);

  const invalidateQuote = () => {
    setServerQuote(null);
    setQuoteError("");
  };

  const customerSearchAbortRef = useRef<AbortController | null>(null);
  const productSearchAbortRef = useRef<AbortController | null>(null);

  async function refreshCustomers(searchText: string) {
    customerSearchAbortRef.current?.abort();
    const ctrl = new AbortController();
    customerSearchAbortRef.current = ctrl;
    try {
      const res = await searchWholesaleCustomers(locationId, searchText, ctrl.signal);
      if (alive.current && !ctrl.signal.aborted) setCustomers(res.items);
    } catch {
      /* ignore transient search cancellation */
    }
  }

  async function refreshProducts(searchText: string) {
    productSearchAbortRef.current?.abort();
    const ctrl = new AbortController();
    productSearchAbortRef.current = ctrl;
    try {
      const res = await searchWholesaleProducts(locationId, searchText, ctrl.signal);
      if (alive.current && !ctrl.signal.aborted) {
        setProducts(res.items);
        setCostVisibility(canViewCost && res.costVisibility);
      }
    } catch {
      /* ignore transient search cancellation */
    }
  }

  const taxContext = useMemo(() => {
    if (!selectedCustomer || !sellerStateCode) return null;
    const billingState = selectedCustomer.stateCode || selectedCustomer.gstin?.slice(0, 2) || "";
    return resolveClientPlaceOfSupply({
      sellerStateCode,
      buyerBillingStateCode: billingState,
      buyerShippingStateCode: selectedCustomer.shippingStateCode,
      overrideShippingStateCode: shippingStateOverride,
      supplyNature,
      thirdPartyShipStateCode: tpStateCode,
      sellerRegistration,
    });
  }, [selectedCustomer, sellerStateCode, shippingStateOverride, supplyNature, tpStateCode, sellerRegistration]);

  const thirdPartyPayload: ThirdPartyShipToInput | undefined =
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
      : undefined;

  const invoiceDiscountPaise = parseReceiptPaise(invoiceDiscount) ?? 0;
  const roundOffPaise = /^-?\d+$/.test(roundOff.trim()) && Math.abs(Number(roundOff.trim())) <= 99 ? Number(roundOff.trim()) : 0;

  const localPreview = useMemo(() => {
    const mode = taxContext?.taxMode ?? "sgst";
    return computeLocalWholesalePreview({
      lines,
      taxMode: mode,
      invoiceDiscountPaise,
      roundOffPaise,
      costVisibility: canViewCost && costVisibility,
    });
  }, [lines, taxContext?.taxMode, invoiceDiscountPaise, roundOffPaise, canViewCost, costVisibility]);

  function addProduct(product: WholesaleProduct) {
    if (!product.eligible || !product.unitDefinition) return;
    if (lines.some(line => line.product.id === product.id)) return;
    invalidateQuote();
    const defaultBasis: WholesalePriceBasis =
      product.wholesalePricing.ptrPaise !== undefined
        ? "ptr"
        : product.wholesalePricing.ptsPaise !== undefined
          ? "pts"
          : product.wholesalePricing.defaultRatePaise !== undefined
            ? "wholesale_default"
            : canOverridePrice
              ? "manual"
              : "wholesale_default";
    setLines(prev => [
      ...prev,
      {
        lineId: `whl_${product.id.slice(-8)}_${Date.now().toString(36)}`,
        product,
        packs: 1,
        looseUnits: 0,
        priceBasis: defaultBasis,
        rateUnit: "base",
        ...(defaultBasis === "manual" ? { manualUnitPricePaise: product.retailPricePaise ?? 0 } : {}),
        tradeDiscountBps: 0,
        flatDiscountPaise: 0,
      },
    ]);
  }

  async function loadQueues() {
    setQueueBusy(true);
    try {
      const [q, r, b] = await Promise.all([
        listWholesaleQuotes(locationId),
        listStockReservations(locationId),
        listWholesaleBackorders(locationId),
      ]);
      if (alive.current) {
        setSavedQuotes(q);
        setReservations(r);
        setBackorders(b);
        setQueueLoaded(true);
      }
    } catch (err) {
      if (alive.current) setQuoteError(err instanceof Error ? err.message : "Could not load saved quotes and backorders.");
    } finally {
      if (alive.current) setQueueBusy(false);
    }
  }

  async function submitQuote(persistWithReserve = false) {
    if (!selectedCustomer || !lines.length || quoting) return;
    if (!selectedCustomer.wholesaleEligible) {
      setQuoteError(selectedCustomer.eligibilityReasons[0] || "Selected buyer is not eligible for wholesale quotation.");
      return;
    }
    setQuoting(true);
    setQuoteError("");
    setQuoteNotice("");
    try {
      const payload = {
        locationId,
        customerId: selectedCustomer.id,
        expectedInventoryMode: inventoryMode,
        supplyNature,
        ...(thirdPartyPayload ? { thirdPartyShipTo: thirdPartyPayload } : {}),
        ...(supplyNature !== "counter_pickup" && shippingStateOverride.trim() ? { shippingStateCode: shippingStateOverride.trim() } : {}),
        ...(supplyNature !== "counter_pickup" && shippingAddressOverride.trim() ? { shippingAddress: shippingAddressOverride.trim() } : {}),
        invoiceDiscountPaise,
        roundOffPaise,
        lines: lines.map(line => ({
          lineId: line.lineId,
          medicineId: line.product.id,
          expectedUnitVersion: line.product.unitDefinition!.version,
          packs: line.packs,
          looseUnits: line.looseUnits,
          ...buildWholesaleSchemeFields(line),
          priceBasis: line.priceBasis,
          ...(line.priceBasis === "manual"
            ? {
                manualUnitPricePaise: line.manualUnitPricePaise ?? 0,
                rateUnit: line.rateUnit,
                ...(overrideReasons[line.lineId]?.trim() ? { overrideReason: overrideReasons[line.lineId].trim() } : {}),
              }
            : {}),
          tradeDiscountBps: line.tradeDiscountBps,
          discountPaise: line.flatDiscountPaise,
        })),
      };
      if (persistWithReserve) {
        const persisted = await savePersistentWholesaleQuote({ ...payload, reserveStock: true, allowBackorder: true });
        if (alive.current) {
          setQuoteNotice(
            `Saved ${persisted.quoteNumber}: ${persisted.reservationsCount ?? 0} stock reservation(s), ${persisted.backordersCount ?? 0} backorder(s).`,
          );
          void loadQueues();
        }
      } else {
        const result = await requestWholesaleQuote(payload);
        if (alive.current) {
          setServerQuote(result);
          setCostVisibility(canViewCost && result.costVisibility);
        }
      }
    } catch (failure) {
      if (alive.current) {
        setServerQuote(null);
        setQuoteError((failure as { response?: { data?: { message?: string } } })?.response?.data?.message || (failure instanceof Error ? failure.message : "Could not generate wholesale quote"));
      }
    } finally {
      if (alive.current) setQuoting(false);
    }
  }

  const activeCalculation = serverQuote?.calculation || localPreview?.calculation;
  const activeTaxContext = serverQuote?.taxContext || taxContext;
  const showCostMargin = Boolean(canViewCost && (serverQuote ? serverQuote.costVisibility : costVisibility));

  return (
    <section aria-label="Wholesale B2B quotation" className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left: B2B Customer & Product Picker */}
        <Card padding="md" className="space-y-4 lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>B2B Buyer & Place of Supply</CardTitle>
            <Badge variant={serverQuote ? "success" : "info"}>
              {serverQuote ? "Authoritative GST quote" : "Live exclusive preview"}
            </Badge>
          </div>

          <div className="space-y-2">
            <Input
              size="sm"
              label="Find distributor / stockist / chemist / institution"
              value={customerSearch}
              placeholder="Search buyer name"
              onChange={event => {
                setCustomerSearch(event.target.value);
                void refreshCustomers(event.target.value);
              }}
            />
            <Select
              size="sm"
              label="Wholesale customer *"
              value={selectedCustomer?.id || ""}
              onChange={event => {
                invalidateQuote();
                const found = customers.find(c => c.id === event.target.value) || null;
                setSelectedCustomer(found);
              }}
              options={[
                { value: "", label: customers.length ? "Select B2B buyer" : "No B2B buyers at this branch" },
                ...customers.map(c => ({
                  value: c.id,
                  label: `${c.name} (${c.customerType}) · ${c.gstin || "Unregistered"} · State ${c.stateCode || "?"}${c.wholesaleEligible ? "" : " [Ineligible]"}`,
                })),
              ]}
            />
          </div>

          {selectedCustomer && (
            <div className="space-y-2 rounded-xl border border-border/70 bg-surface-alt/40 p-3 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <strong>{selectedCustomer.name}</strong>
                <Badge variant="primary" size="sm">{selectedCustomer.customerType}</Badge>
                <Badge variant={selectedCustomer.wholesaleEligible ? "success" : "error"} size="sm">
                  {selectedCustomer.wholesaleEligible ? "Eligible buyer" : "Ineligible buyer"}
                </Badge>
              </div>
              <p className="text-text-secondary">
                GSTIN: {selectedCustomer.gstin || "Unregistered"} · Billing state: {selectedCustomer.stateCode || "—"} · Licence: {selectedCustomer.licence?.number || "Missing"}
              </p>
              {!selectedCustomer.wholesaleEligible && (
                <Alert variant="error" title="Buyer eligibility blocked">
                  {selectedCustomer.eligibilityReasons.join(" ")}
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
                    label="Ship-to state code (optional)"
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
                    label="Ship-to address (optional)"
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
                  <Input size="sm" label="Buyer written direction ref *" value={tpDirectionRef} onChange={e => { invalidateQuote(); setTpDirectionRef(e.target.value); }} />
                  <Input size="sm" label="Consignee PIN" maxLength={6} value={tpPinCode} onChange={e => { invalidateQuote(); setTpPinCode(e.target.value.replace(/\D/g, "").slice(0, 6)); }} />
                  <Input size="sm" label="Consignee city" value={tpCity} onChange={e => { invalidateQuote(); setTpCity(e.target.value); }} />
                  <Input size="sm" label="Consignee delivery address *" className="sm:col-span-2" value={tpAddress} onChange={e => { invalidateQuote(); setTpAddress(e.target.value); }} />
                </div>
              )}
              {sellerRegistration === "composition" && activeTaxContext?.supplyType === "inter_state" && (
                <Alert variant="error" title="Composition inter-state blocked">
                  CGST Section 10(2)(c) prohibits inter-state outward supply by a composition taxpayer.
                </Alert>
              )}
              {activeTaxContext && (
                <p className="font-medium text-text">
                  Place of Supply: State {activeTaxContext.placeOfSupplyStateCode} ({activeTaxContext.supplyBasis === "seller_location" ? "Seller location · Sec 10(1)(c)" : activeTaxContext.supplyNature === "third_party_bill_to_ship_to" ? "Bill-To · Sec 10(1)(b)" : activeTaxContext.supplyBasis === "shipping_state" ? "Shipping" : "Billing"}) ·{" "}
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

          <div className="space-y-2 border-t border-border/60 pt-3">
            <Input
              size="sm"
              label="Search wholesale products"
              value={productSearch}
              placeholder="Medicine name or barcode"
              onChange={event => {
                setProductSearch(event.target.value);
                void refreshProducts(event.target.value);
              }}
            />
            {!products.length ? (
              <EmptyState title="No products available" description="Add reviewed medicines in Inventory to quote wholesale." className="py-4" />
            ) : (
              <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
                {products.map(product => (
                  <div
                    key={product.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-border/60 px-2.5 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{product.name}</p>
                      <p className="text-[11px] text-text-secondary">
                        HSN {product.hsnCode} · GST {product.gstRate}% · PTR {product.wholesalePricing.ptrPaise !== undefined ? inr(product.wholesalePricing.ptrPaise) : "—"} · PTS {product.wholesalePricing.ptsPaise !== undefined ? inr(product.wholesalePricing.ptsPaise) : "—"}
                      </p>
                    </div>
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={!product.eligible || lines.some(l => l.product.id === product.id)}
                      onClick={() => addProduct(product)}
                    >
                      Add
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>

        {/* Right: Wholesale Quote Worksheet & Totals */}
        <Card padding="md" className="space-y-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Tax-Exclusive Wholesale Quotation</CardTitle>
              <p className="text-xs text-text-secondary">Trade discounts reduce taxable value before GST split calculation.</p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Button
                size="sm"
                loading={quoting}
                disabled={!selectedCustomer || !selectedCustomer.wholesaleEligible || !lines.length}
                onClick={() => { void submitQuote(false); }}
              >
                Get authoritative quote
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={quoting || !selectedCustomer || !selectedCustomer.wholesaleEligible || !lines.length}
                onClick={() => { void submitQuote(true); }}
              >
                Save &amp; reserve
              </Button>
            </div>
          </div>

          {quoteNotice && <Alert variant="success">{quoteNotice}</Alert>}
          {quoteError && <Alert variant="error" title="Wholesale quotation needs attention">{quoteError}</Alert>}

          {!lines.length ? (
            <EmptyState title="No items in wholesale quote" description="Select a B2B buyer and add medicines from the product list." />
          ) : (
            <div className="space-y-3">
              {lines.map((line, index) => {
                const unit = line.product.unitDefinition!;
                const serverLine = serverQuote?.lines.find(r => r.lineId === line.lineId);
                const localLine = localPreview?.calculation.lines[index];
                const localMargin = localPreview?.lineMargins[index];
                const supply = resolveSchemeFreeUnits(line);
                const resolvedRate = resolveLocalWholesaleRatePaise(line.product, line.priceBasis, line.manualUnitPricePaise);
                const activeConfiguredSchemes = (line.product.wholesalePricing.schemes || []).filter(s => s.active !== false);
                const schemeOptions = [
                  { value: "", label: "No scheme" },
                  ...activeConfiguredSchemes.map((s, sIdx) => ({
                    value: `configured:${sIdx}`,
                    label: `${s.label} (${s.buyQuantity}+${s.freeQuantity} ${s.unit === "pack" ? unit.packUnit : unit.baseUnit})`,
                  })),
                  ...WHOLESALE_SCHEME_PRESETS.map(p => ({ value: `preset:${p.buyQuantity}:${p.freeQuantity}`, label: `Preset ${p.label}` })),
                  { value: "manual", label: "Manual free qty" },
                ];

                return (
                  <article key={line.lineId} className="space-y-2.5 rounded-xl border border-border/80 p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <strong className="text-sm">{line.product.name}</strong>
                        <p className="text-[11px] text-text-secondary">
                          1 {unit.packUnit} = {unit.unitsPerPack} {unit.baseUnit} · HSN {line.product.hsnCode} · GST {line.product.gstRate}%
                        </p>
                      </div>
                      <Button
                        size="xs"
                        variant="ghost"
                        onClick={() => {
                          invalidateQuote();
                          setLines(prev => prev.filter(r => r.lineId !== line.lineId));
                        }}
                      >
                        Remove
                      </Button>
                    </div>

                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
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
                          setLines(prev => prev.map(r => r.lineId === line.lineId ? { ...r, packs: val } : r));
                        }}
                      />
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
                          setLines(prev => prev.map(r => r.lineId === line.lineId ? { ...r, looseUnits: val } : r));
                        }}
                      />
                      <Select
                        size="sm"
                        label="Rate basis"
                        value={line.priceBasis}
                        onChange={e => {
                          invalidateQuote();
                          const nextBasis = e.target.value as WholesalePriceBasis;
                          setLines(prev => prev.map(r => r.lineId === line.lineId ? {
                            ...r,
                            priceBasis: nextBasis,
                            ...(nextBasis === "manual" && r.manualUnitPricePaise === undefined ? { manualUnitPricePaise: resolvedRate ?? 0 } : {}),
                          } : r));
                        }}
                        options={[
                          { value: "ptr", label: "PTR" },
                          { value: "pts", label: "PTS" },
                          { value: "wholesale_default", label: "Wholesale default" },
                          ...(canOverridePrice ? [{ value: "manual", label: "Manual override" }] : []),
                        ]}
                      />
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
                          setLines(prev => prev.map(r => r.lineId === line.lineId ? { ...r, tradeDiscountBps: bps !== null && bps <= 10000 ? bps : 0 } : r));
                        }}
                      />
                      <Input
                        size="sm"
                        label="Flat disc (INR)"
                        type="number"
                        min="0"
                        step="0.01"
                        value={String(line.flatDiscountPaise / 100)}
                        onChange={e => {
                          invalidateQuote();
                          const paise = parseReceiptPaise(e.target.value);
                          setLines(prev => prev.map(r => r.lineId === line.lineId ? { ...r, flatDiscountPaise: paise ?? 0 } : r));
                        }}
                      />
                    </div>

                    {line.priceBasis === "manual" && canOverridePrice && (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <Input
                          size="sm"
                          label="Manual rate (INR, excl. GST)"
                          type="number"
                          min="0"
                          step="0.01"
                          value={line.manualUnitPricePaise !== undefined ? String(line.manualUnitPricePaise / 100) : "0"}
                          onChange={e => {
                            invalidateQuote();
                            const paise = parseReceiptPaise(e.target.value);
                            setLines(prev => prev.map(r => r.lineId === line.lineId ? { ...r, manualUnitPricePaise: paise ?? 0 } : r));
                          }}
                        />
                        <Select
                          size="sm"
                          label="Rate applies per"
                          value={line.rateUnit}
                          onChange={e => {
                            invalidateQuote();
                            setLines(prev => prev.map(r => r.lineId === line.lineId ? { ...r, rateUnit: e.target.value as "base" | "pack" } : r));
                          }}
                          options={[
                            { value: "base", label: `Per ${unit.baseUnit}` },
                            { value: "pack", label: `Per ${unit.packUnit} (${unit.unitsPerPack})` },
                          ]}
                        />
                        <Input
                          size="sm"
                          label="Override reason (optional)"
                          value={overrideReasons[line.lineId] || ""}
                          onChange={e => {
                            invalidateQuote();
                            setOverrideReasons(prev => ({ ...prev, [line.lineId]: e.target.value }));
                          }}
                        />
                      </div>
                    )}

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-4 sm:items-end">
                      <Select
                        size="sm"
                        label="Trade scheme"
                        value={serializeWholesaleSchemeOption(line)}
                        onChange={e => {
                          invalidateQuote();
                          const patch = applyWholesaleSchemeOption(line, e.target.value);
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
                            setLines(prev => prev.map(r => (r.lineId === line.lineId && r.scheme ? { ...r, scheme: { ...r.scheme, unit: nextUnit } } : r)));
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
                              setLines(prev => prev.map(r => (r.lineId === line.lineId ? { ...r, freePacks: val } : r)));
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
                              setLines(prev => prev.map(r => (r.lineId === line.lineId ? { ...r, freeLooseUnits: val } : r)));
                            }}
                          />
                        </>
                      )}
                      {supply && !supply.valid && supply.reason && (
                        <p className="text-[11px] text-warning-text sm:col-span-2">{supply.reason}</p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-alt/50 px-2.5 py-2 tabular-nums">
                      <span>
                        Qty:{" "}
                        <strong>
                          {supply
                            ? supply.freeQuantity > 0
                              ? `${supply.billedQuantity} billed + ${supply.freeQuantity} free = ${supply.totalQuantity} ${unit.baseUnit}`
                              : `${supply.totalQuantity} ${unit.baseUnit}`
                            : `${line.packs * unit.unitsPerPack + line.looseUnits} ${unit.baseUnit}`}
                        </strong>
                        {supply?.schemeLabel ? ` (${supply.schemeLabel})` : ""}
                        {" · "}
                        Rate: <strong>{resolvedRate !== null ? `${inr(resolvedRate)}/${line.priceBasis === "manual" && line.rateUnit === "pack" ? unit.packUnit : unit.baseUnit}` : "Not set"}</strong>
                      </span>
                      <span>
                        Taxable: <strong>{serverLine ? inr(serverLine.taxableAmountPaise) : localLine ? inr(localLine.baseAmountPaise) : "—"}</strong>
                        {" · "}
                        Total: <strong>{serverLine ? inr(serverLine.lineTotalPaise) : localLine ? inr(localLine.grossAmountPaise) : "—"}</strong>
                      </span>
                      {showCostMargin && (serverLine?.marginPaise !== undefined || localMargin) && (
                        <span>
                          Cost: <strong>{inr(serverLine?.effectiveCostPaise ?? localMargin!.effectiveCostPaise)}</strong>
                          {" · "}
                          Margin: <strong>{inr(serverLine?.marginPaise ?? localMargin!.marginPaise)} ({((serverLine?.marginBps ?? localMargin!.marginBps) / 100).toFixed(2)}%)</strong>
                        </span>
                      )}
                    </div>
                  </article>
                );
              })}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input
                  size="sm"
                  label="Invoice trade discount (INR)"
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

              {activeCalculation && (
                <dl className="grid grid-cols-2 gap-2 rounded-xl border border-border bg-surface-alt/40 p-3 text-xs sm:grid-cols-4">
                  <div>
                    <dt className="text-text-secondary">Taxable value</dt>
                    <dd className="font-semibold tabular-nums">{inr(activeCalculation.totals.baseAmountPaise)}</dd>
                  </div>
                  <div>
                    <dt className="text-text-secondary">Discounts</dt>
                    <dd className="font-semibold tabular-nums">
                      -{inr(activeCalculation.totals.lineDiscountPaise + activeCalculation.totals.invoiceDiscountPaise)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-text-secondary">
                      {activeTaxContext?.taxMode === "none"
                        ? "GST (Exempt / Comp.)"
                        : activeTaxContext?.taxMode === "igst"
                          ? "IGST"
                          : activeTaxContext?.taxMode === "utgst"
                            ? "CGST + UTGST"
                            : "CGST + SGST"}
                    </dt>
                    <dd className="font-semibold tabular-nums">
                      {activeTaxContext?.taxMode === "none"
                        ? inr(0)
                        : activeTaxContext?.taxMode === "igst"
                          ? inr(activeCalculation.totals.igstPaise)
                          : activeTaxContext?.taxMode === "utgst"
                            ? `${inr(activeCalculation.totals.cgstPaise)} + ${inr(activeCalculation.totals.utgstPaise)}`
                            : `${inr(activeCalculation.totals.cgstPaise)} + ${inr(activeCalculation.totals.sgstPaise)}`}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-text-secondary">Net Payable</dt>
                    <dd className="text-base font-bold tabular-nums">{inr(activeCalculation.totals.payablePaise)}</dd>
                  </div>
                </dl>
              )}

              {showCostMargin && (serverQuote?.profitability || localPreview?.profitability) && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-surface p-3 text-xs tabular-nums">
                  <span>
                    Effective Batch Cost: <strong>{inr((serverQuote?.profitability || localPreview!.profitability)!.totalCostPaise)}</strong>
                  </span>
                  <span>
                    Total Gross Margin:{" "}
                    <strong>
                      {inr((serverQuote?.profitability || localPreview!.profitability)!.totalMarginPaise)} (
                      {(((serverQuote?.profitability || localPreview!.profitability)!.totalMarginBps) / 100).toFixed(2)}%)
                    </strong>
                  </span>
                </div>
              )}
            </div>
          )}
        </Card>
      </div>

      <Card padding="md" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>Saved Quotes, Soft Stock Reservations &amp; Backorders</CardTitle>
            <p className="text-xs text-text-secondary">
              Convert open reserved quotes directly to B2B invoices or manage unreserved backorder shortages.
            </p>
          </div>
          <Button size="xs" variant="outline" loading={queueBusy} onClick={() => { void loadQueues(); }}>
            {queueLoaded ? "Refresh quotes & queues" : "Load saved quotes & queues"}
          </Button>
        </div>

        {queueLoaded && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="space-y-2">
              <h4 className="text-xs font-semibold">Saved quotes ({savedQuotes.length})</h4>
              {savedQuotes.length === 0 ? (
                <p className="text-xs text-text-secondary">No saved quotes yet.</p>
              ) : (
                savedQuotes.map(q => (
                  <div key={q.id} className="space-y-1 rounded border border-border/70 p-2 text-xs">
                    <div className="flex items-center justify-between gap-1">
                      <strong>{q.quoteNumber}</strong>
                      <Badge variant={q.status === "converted" ? "success" : q.status === "open" ? "info" : "neutral"}>{q.status}</Badge>
                    </div>
                    <p className="text-[11px] text-text-secondary">{q.customerName} · {inr(q.totals.payablePaise)}</p>
                    {q.status === "open" && (
                      <div className="flex gap-1.5 pt-1">
                        <Button
                          size="xs"
                          disabled={queueBusy}
                          onClick={() => {
                            setQueueBusy(true);
                            setQuoteError("");
                            void convertWholesaleQuote(q.id, locationId, `conv_q_${crypto.randomUUID()}`)
                              .then(res => {
                                if (alive.current) {
                                  setQuoteNotice(`Converted ${q.quoteNumber} to invoice ${res.invoiceNumber}.`);
                                  onConvertedInvoice?.(res);
                                  void loadQueues();
                                }
                              })
                              .catch(err => {
                                if (alive.current) setQuoteError(err instanceof Error ? err.message : "Could not convert quote.");
                              })
                              .finally(() => { if (alive.current) setQueueBusy(false); });
                          }}
                        >
                          Convert to bill
                        </Button>
                        <Button
                          size="xs"
                          variant="outline"
                          disabled={queueBusy}
                          onClick={() => {
                            setQueueBusy(true);
                            void cancelWholesaleQuote(q.id, locationId, "Cancelled from quote queue")
                              .then(() => { if (alive.current) void loadQueues(); })
                              .catch(err => { if (alive.current) setQuoteError(apiErrorMessage(err, "Could not cancel wholesale quote.")); })
                              .finally(() => { if (alive.current) setQueueBusy(false); });
                          }}
                        >
                          Cancel
                        </Button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-semibold">Active reservations ({reservations.length})</h4>
              {reservations.length === 0 ? (
                <p className="text-xs text-text-secondary">No active soft stock reservations.</p>
              ) : (
                reservations.map(r => (
                  <div key={r.id} className="flex items-center justify-between gap-2 rounded border border-border/70 p-2 text-xs">
                    <div>
                      <strong>{r.sourceNumber}</strong>
                      <p className="text-[11px] text-text-secondary">{r.quantity} units reserved</p>
                    </div>
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={queueBusy}
                      onClick={() => {
                        setQueueBusy(true);
                        void releaseStockReservation(r.id, locationId)
                          .then(() => { if (alive.current) void loadQueues(); })
                          .catch(err => { if (alive.current) setQuoteError(apiErrorMessage(err, "Could not release stock reservation.")); })
                          .finally(() => { if (alive.current) setQueueBusy(false); });
                      }}
                    >
                      Release
                    </Button>
                  </div>
                ))
              )}
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-semibold">Backorders ({backorders.length})</h4>
              {backorders.length === 0 ? (
                <p className="text-xs text-text-secondary">No wholesale shortages backordered.</p>
              ) : (
                backorders.map(b => (
                  <div key={b.id} className="flex items-center justify-between gap-2 rounded border border-border/70 p-2 text-xs">
                    <div>
                      <strong>{b.medicineName}</strong>
                      <p className="text-[11px] text-text-secondary">{b.partyName} · Short {b.shortageQuantity}</p>
                    </div>
                    {b.status !== "fulfilled" && b.status !== "cancelled" ? (
                      <Button
                        size="xs"
                        variant="secondary"
                        disabled={queueBusy}
                        onClick={() => {
                          setQueueBusy(true);
                          void updateBackorderStatus(b.id, { locationId, status: "fulfilled", fulfilledQuantity: b.requestedQuantity })
                            .then(() => { if (alive.current) void loadQueues(); })
                            .catch(err => { if (alive.current) setQuoteError(apiErrorMessage(err, "Could not update backorder status.")); })
                            .finally(() => { if (alive.current) setQueueBusy(false); });
                        }}
                      >
                        Fulfill
                      </Button>
                    ) : (
                      <Badge variant="neutral">{b.status}</Badge>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </Card>
    </section>
  );
}
