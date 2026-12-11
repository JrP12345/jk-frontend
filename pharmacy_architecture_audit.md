# Ekavyu Pharmacy System: End-to-End Engineering & Architecture Audit

**Audit Scope:** Full-stack discovery and architectural review across `d:\Project JK\frontend`, `d:\Project JK\backend`, database models/indexes, offline browser & LAN coordinators, and API contracts.  
**Nature of Report:** Strictly read-only, evidence-based audit. No source files, schemas, configurations, or data were modified.

---

## Executive Summary

Ekavyu's pharmacy subsystem contains substantial domain depth (FEFO lot allocation, Indian GST slabs/GSTR-1/GSTR-3B/ITC, Schedule H/H1/X/NDPS registers, NIC IRP/E-Way Bill, hospital IPD/crash-cart dispensing, offline cryptographic leases). However, **empirical evidence in the codebase shows severe over-engineering, fragmented sources of truth, transaction write-lock amplification, redundant authorization layers, and half-wired expansion features.**

### Key Quantitative & Architectural Findings (Verified)

1. **Explosive Database Query & Write-Lock Amplification:**
   - Checked-in benchmark snapshots (`backend/docs/measurements/pharmacy-development-2026-11/pharmacy-save-benchmark/1.json`, `10.json`, `20.json`) record **51-54 MongoDB queries for a 1-line POS sale** (`p50: 150 ms`), **132-135 queries for a 10-line sale** (`p50: 257 ms`), and **222-225 queries for a 20-line sale** (`p50: 431 ms`).
   - Root cause: `mongoose.plugin(auditPlugin)` (`backend/db.ts:11`, `backend/utilities/auditPlugin.ts`) triggers `AuditLog.create(...)` on every `.save()` / `findOneAndUpdate()` inside the active transaction, which calls `recordAuditLog` (`backend/services/AuditTrailService.ts:53-77`) to serially advance a single `AuditChainHead` document per `organizationId`. Combined with deliberate `$inc: { __v: 1 }` write locks (`Location`, `Subscription`, `PharmacyParty`, `CashierShift`, `Encounter`, `Appointment`, `ClinicalNote`, and even platform-wide `PharmacyGlobalProduct`), **concurrent tills, branches, or clinical modules within the same organization serialize on a single MongoDB document (`AuditChainHead`) and risk `TransientTransactionError` aborts.**
2. **Codebase Sprawl & Disproportionate Footprint:**
   - Out of **161 Mongoose models** in `backend/models/`, **68 models** match `Pharmacy|Medicine|ScheduleH1|Cashier` (~42% of all models), alongside **89 pharmacy/medicine/prescription/cashier/schedule backend services** and **46 controllers**.
   - Monolithic service and UI files concentrate multiple domains in single files: `PharmacyComplianceService.ts` (**4,018 lines**), `PharmacyWholesaleReportService.ts` (**1,806 lines**), `PharmacyAccountingPeriodService.ts` (**1,689 lines**), `PharmacyDeliveryChallanService.ts` (**1,576 lines**); frontend `PharmacyWholesaleSale.tsx` (**2,450 lines**), `PharmacyPurchases.tsx` (**1,824 lines**), `PharmacyPurchaseOrders.tsx` (**1,530 lines**), `PharmacyCounter.tsx` (**1,004 lines**), `dashboard/pharmacy/page.tsx` (**885 lines**).
3. **7 Overlapping Capability / Flag Layers + Dead Entitlement Flags:**
   - Pharmacy access checks traverse Env Flags -> `ModuleRegistry` -> `Organization.workspaceProfile` -> `Subscription.commercialQuote` (`ProductEntitlementService` SHA-256 quote fingerprint) -> `Location.pharmacyCapability` -> `Role` (`PHARMACY_*` + legacy `MANAGE_MEDICINES`/`MANAGE_ORGANIZATION`/`VIEW_EHR` mapped to 41 `PharmacyAction`s) -> `OrgMember.locationAccess`.
   - Meanwhile, `SaaSPlan.features` (exposed on pricing & admin plan UI and returned by `SubscriptionService.ts:199`) is **never enforced anywhere on the backend**.
4. **RBAC Misalignments, Cache Bypasses, & Security Edge Defects:**
   - `PHARMACY_ACTION_GRANTS` (`backend/utilities/pharmacyPermissions.ts:47-51`) maps legacy `VIEW_EHR` to `readFiles`, `viewStock`, `viewRxQueue`, and `readRegister`, unintentionally granting `doctor`, `nurse`, and **`lab_tech`** read access to pharmacy stock, prescription queues, and Schedule H1/X/NDPS registers.
   - Built-in `pharmacist` receives `MANAGE_MEDICINES` but zero POS/till/purchase/return permissions; built-in `cashier` receives zero `PHARMACY_*` permissions; and the 6 `PHARMACY_ROLE_PRESETS` are **never seeded** by `OrganizationRoleDefaults.ts`.
   - Every pharmacy permission check (`pharmacyRequestAllows`, `PharmacyCapabilityService.ts:14`) passes `requireLive = true` to `getEffectivePermissions`, **completely bypassing Redis and in-memory role caches** and forcing live `Role.findOne` queries (up to N serial queries in `requireAnyPharmacyAction`).
   - Hardcoded `checkPermission("MANAGE_ORGANIZATION")` on `configurePharmacyTax` (`routes/pharmacy.ts:374`) blocks the `pharmacy_owner` preset from configuring tax profiles, invoice numbering, compliance gateways, recalls, and offline devices.
5. **Strict Branch-Only Local Catalogue & Multi-Step Activation Friction:**
   - There is **no organization-level catalogue**: `Medicine` is strictly `locationId`-scoped (`backend/models/Medicine.ts`), duplicating product metadata, 4 n-gram multikey indexes (`searchIndex`), and manual `dispensingReview` + `taxClassification` approvals at every branch.
   - Adopting/importing a medicine defaults `eligible: false` at POS until an admin with `MANAGE_ORGANIZATION` runs separate classification reviews, even when root `hsnCode`/`gstRate`/`scheduleType` exist.
6. **Frontend Waterfall, Zero React Query Adoption in Pharmacy, & Over-Engineered Offline:**
   - `@tanstack/react-query` is configured globally in `providers.tsx`, yet **0 pharmacy files** use `useQuery`/`useMutation`. Instead, components manually duplicate `useLatestRead` + `AbortController` + `alive` ref state, causing redundant boot calls (`fetchLocations` called twice; `usePharmacyCounterAvailability` polling every 60s + focus/visibility; `PharmacyInternationalPanel` firing guaranteed-to-fail requests on India orgs).
   - Dual disconnected offline architectures exist: browser IndexedDB with WebCrypto ECDSA/AES-GCM + RSA signed snapshot pages (`pharmacyOfflineLedger.ts` 625 lines) **plus** a standalone Node `node:sqlite` LAN Coordinator (`PharmacyLanJournal.ts`, `pharmacyLanServer.ts`) requiring manual JSON seed/receipt file downloads/uploads in `PharmacyOfflineCheckoutSettings.tsx`.

---

## Verified Findings vs. Assumptions & Boundaries

| Category | Status | Scope & Evidence Basis |
| :--- | :--- | :--- |
| **Backend routes, middleware, models, controllers, core & specialized services** | **Verified** | Directly read across `backend/index.ts`, `routes/*.ts`, `middleware/*.ts`, `models/*.ts`, `utilities/*.ts`, `controllers/*.ts`, `services/*.ts`, `jobs/*.ts`, `workers/*.ts`, `coordinator/*.ts`. |
| **Frontend routing, state stores, API client, hooks, components, offline subsystem** | **Verified** | Directly read across `frontend/src/app/**`, `frontend/src/store/**`, `frontend/src/hooks/**`, `frontend/src/lib/**`, `frontend/src/components/pharmacy/**`, `frontend/src/offline/**`, `frontend/src/proxy.ts`. |
| **Query counts & latency per counter checkout** | **Verified from repo artifact** | Directly observed in `backend/docs/measurements/pharmacy-development-2026-11/pharmacy-save-benchmark/{1,10,20,competing-tills}.json`. Live MongoDB `explain()` plans were not run because no runtime mutations/DB queries were executed. |
| **Frontend-to-backend route wiring (`0` callers vs active)** | **Verified via static scan + direct read** | Verified via PowerShell symbol/URL searches across `frontend/src` (excluding tests) paired with direct reads of client wrappers (`pharmacyPhase7.ts`, `pharmacyTill.ts`, `pharmacyWholesale.ts`, `pharmacyConsignmentB2b.ts`, `pharmacyCourierDispatchPanel.tsx`). |
| **Runtime production traffic / collection document volumes** | **Not directly observed (Assumed where discussed)** | No live production MongoDB instance or APM metrics exist in this pre-production repo; scaling impacts are inferred from schema indexes, `limit(5001)` code bounds, and single-head lock code paths. |

---

## 1. Existing System Architecture & Module Coupling

### 1.1 High-Level Topology

```mermaid
flowchart TD
  subgraph FE["Frontend (Next.js 16 + React 19 + Zustand + Custom Offline)"]
    Layout["(dashboard)/layout.tsx\nAuth, Locations, Modules, Prefs"]
    PharmPage["dashboard/pharmacy/page.tsx\n(885 lines, 18 tabs, 15+ modals)"]
    POS["PharmacyCounter.tsx (1004 lines)\n+ PharmacyOfflineCounterGate"]
    WholesaleUI["PharmacyWholesaleSale.tsx (2450 lines)\n+ PharmacyWholesaleQuotation (1033 lines)"]
    PurchaseUI["PharmacyPurchases.tsx (1824 lines)\n+ PharmacyPurchaseOrders (1530 lines)"]
    IDB["IndexedDB AES-GCM Ledger\n& RSA Snapshot Verifier"]
    Layout --> PharmPage
    PharmPage --> POS & WholesaleUI & PurchaseUI
    POS -. "Offline / Local Draft" .-> IDB
  end

  subgraph BE["Backend (Fastify 5 + Mongoose 9 + AsyncLocalStorage Txns)"]
    Auth["authenticate() -> JWT + resolveSession + rateLimit"]
    PGuard["requireModule + requirePharmacyStaff + requirePharmacyAction"]
    Routes["routes/pharmacy.ts (549 lines)\nroutes/pharmacyPurchases.ts (113 lines)\nroutes/scheduleH1.ts & billing.ts"]
    Svcs["89 Pharmacy Services\n(Compliance 4018L, WholesaleReport 1806L,\nAccounting 1689L, Challan 1576L)"]
    Audit["Global mongoose.plugin(auditPlugin)\n-> AuditChainHead CAS per orgId"]
    Jobs["11 Inline Jobs / Workers\n(Compliance reconcile, Reminders, Exports)"]
    Auth --> PGuard --> Routes --> Svcs --> Audit
    Jobs --> Svcs
  end

  subgraph Stores["Data & External Boundaries"]
    Mongo[("MongoDB Replica Set\n161 Models (68 Pharmacy)")]
    Redis[("Redis\nPubSub + RateLimit + PermCache*")]
    LAN["Node SQLite LAN Coordinator\n(Manual JSON Seed / Upload)"]
    Ext["External APIs: NIC IRP/EWB,\nRazorpay, Azure OCR, ABDM, R2"]
  end

  FE -- "Axios + Idempotency-Key\n(Quote -> Issue 2-step)" --> Auth
  Svcs --> Mongo
  Svcs -. "Bypassed by requireLive=true*" .- Redis
  Svcs --> Ext
  POS -. "Manual JSON export/import" .-> LAN
```

### 1.2 Core Architectural Observations

1. **Multi-Source-of-Truth Fragmentation & Coupling:**
   - **Tax & Classification Truth:** `Medicine` stores root `hsnCode`, `gstRate`, `scheduleType`, `requiresScheduleC`, **plus** nested reviewed overrides `taxClassification` (`taxRevision`) and `dispensingReview` (`dispensingRevision`), while `MedicineBatch` stores per-lot `hsnCode` and `gstRate`. POS/billing ignores root `Medicine` fields until sub-review subdocuments exist and match (`taxClassification.hsnCode`, `dispensingReview.scheduleType === scheduleType`).
   - **Branch Operational State:** `Location.pharmacyCapability` (`enabled`, `retailEnabled`, `wholesaleEnabled`, `inventoryMode`, `scheduleXEnabled`, `ndpsEnabled`, `generalMerchandiseWithoutBatch`), `Location.publicPharmacy`, `PharmacyTaxProfile`, `PharmacyOfflineAuthority`, and `Subscription.commercialQuote` all gate whether a branch can sell or operate. During physical stock counts, the UI mutates `Location.pharmacyCapability` (`enabled: false, inventoryMode: "billing_only"`) as a pseudo-lock (`PharmacyCapabilitySettings.tsx`).
   - **Cash Drawer / Till Split:** `CashierShift` serves two separate workflows via `kind: "drawer"` (`CashierDrawerService.ts`, mounted on both `/api/pharmacy/till/*` and `/api/billing/till/drawers/*`) and `kind: "receipt_report"` (`cashierShift.ts`, mounted on `/api/billing/till/{summary,close,history}`). Both are called by different parts of the frontend.
   - **Offline Truth Split:** Draft offline caching (`offline/pharmacy.ts`), browser cryptographic final offline POS (`pharmacyOfflineLedger.ts`), and the Node SQLite LAN Coordinator (`PharmacyLanJournal.ts`, `pharmacyLanServer.ts`) share checksum contracts (`PHARMACY_CALCULATION_ENGINE_SHA256`, `PHARMACY_OFFLINE_DOCUMENT_SHA256`) but maintain separate storage engines, key pairs, and manual file-exchange rituals.

### 1.3 Architectural Assessment (6-Point Summary)

- **Why Complexity Exists:** The codebase evolved across multiple phases (clinic SaaS -> retail POS -> GST/IRP/EWB wholesale -> IPD/hospital -> browser offline/LAN -> Phase 7 specialty/C&F/franchise/international), each adding dedicated models (`68` pharmacy/medicine/cashier/H1 models out of `161` total), services (`89`), and UI panels inside one workspace instead of normalizing a shared domain core.
- **Necessary vs. Over-Engineered:** Tenant isolation (`organizationId` + `locationId`), ACID inventory/billing transactions, FEFO batch integrity, and statutory H1/X/NDPS/GST compliance are necessary. Separating clinical vs pharmacy at `Organization.workspaceProfile` binary gate level, splitting cash tills (`kind: "drawer"` vs `kind: "receipt_report"`), scattering source-of-truth flags across 5 models, and maintaining parallel offline browser + manual-file SQLite systems are unnecessarily complicated.
- **Maintainability & Coupling Issues:** Cross-layer coupling between `backend/routes/pharmacy.ts` (549 lines lazy-importing dozens of services), giant services (`PharmacyComplianceService.ts` 4,018L), and frontend `dashboard/pharmacy/page.tsx` (885L orchestrating 18 tabs) makes small changes ripple across RBAC, tax, capabilities, and UI state.
- **Safe Simplifications:** Unify `ProductMaster` (org-level) + `BranchInventory`, consolidate till APIs onto `CashierDrawerService`, normalize `ModuleRegistry` + `Location` capabilities + `Subscription` entitlements into one coherent boundary, and decouple async statutory/ERP filing generators from POS request paths.
- **Code Evidence:** `backend/index.ts`, `backend/routes/pharmacy.ts`, `backend/models/Location.ts`, `backend/models/Organization.ts`, `backend/models/CashierShift.ts`, `backend/services/CashierDrawerService.ts`, `backend/controllers/cashierShift.ts`, `backend/coordinator/PharmacyLanJournal.ts`.

---

## 2. Complete Feature Inventory (Active vs. Partial vs. Backend-Only/Orphaned)

| Feature Domain | Key Backend Files | Key Frontend Files | Status | Notes & Discrepancies |
| :--- | :--- | :--- | :--- | :--- |
| **Global Catalogue (CDCI) & Adoption** | `PharmacyGlobalProduct.ts`, `PharmacyGlobalCatalogueService.ts`, `scripts/import-pharmacy-cdci.ts` | `PharmacyCatalogueDiscovery.tsx`, `PharmacyQuickProductModal.tsx` | **Active** | Adopts into branch-only `Medicine`; takes platform-wide `$inc: { __v: 1 }` lock on `PharmacyGlobalProduct`. |
| **Local Catalogue & ABDM Lookup** | `controllers/medicine.ts`, `AbdmDrugRegistryClient.ts`, `PharmacyCatalogueIngestionService.ts` | `dashboard/pharmacy/page.tsx`, `PharmacyInventory.tsx` | **Active** | Env-gated (`ABDM_DRUG_REGISTRY_SANDBOX_CLIENT_ID` / `_SECRET`); local catalogue unshared across branches. |
| **Retail Counter POS & Quotes** | `PharmacySaleService.ts`, `PharmacySaleQuoteService.ts`, `PharmacyOperationService.ts` | `PharmacyCounter.tsx`, `lib/pharmacyCounter.ts` | **Active** | 2-step Quote -> Issue re-running `prepareCounterSale`; `51-225` DB queries per checkout. |
| **Public Storefront & Pickup Parcels** | `PharmacyStorefrontService.ts`, `PharmacyPickupService.ts`, `routes/public.ts` | `app/pickup/page.tsx`, `PharmacyPickupQueue` | **Active** | Requires active retail licence + `billing_only` cannot enable pickup requests. |
| **Clinical Rx Queue & Dispensing** | `routes/pharmacy.ts:528`, `PrescriptionDispenseAuthority.ts`, `PrescriptionSealingService.ts` | `dashboard/pharmacy/page.tsx`, `PharmacyPrescriptionAttachments.tsx` | **Active** | Blocked on `"pharmacy"` `workspaceProfile` (`Organization.workspaceProfile === "clinic"` required via `pharmacyGuard.ts:58-60`!). |
| **External Rx Capture & Vault Files** | `PharmacyExternalPrescriptionService.ts`, `PharmacyFileCustodyService.ts` | `PharmacyExternalPrescriptions.tsx` (1154L), `PharmacyFileCustody.tsx` | **Active** | Supports Schedule H1/X/NDPS attachment custody and statutory retention floors (`3 yr` H1, `2 yr` X/NDPS). |
| **Controlled Registers (H1, Sch X, NDPS)** | `routes/scheduleH1.ts`, `PharmacyRestrictedSupply.ts`, `utilities/pharmacyControlledPolicy.ts` | `PharmacyRegister.tsx` | **Active (Env-Gated)** | Sch X & NDPS blocked unless env `PHARMACY_CONTROLLED_WORKFLOWS_ENABLED === "true"` AND branch flags enabled. |
| **Wholesale B2B Quotes, Sales & Workflows** | `PharmacyWholesaleSaleService.ts`, `PharmacyWholesaleQuoteService.ts`, `PharmacyWholesaleWorkflowService.ts` | `PharmacyWholesaleSale.tsx` (2450L), `PharmacyWholesaleQuotation.tsx` (1033L) | **Active (Entitlement-Gated)** | Requires `wholesale` plan family + explicit branch wholesale flags + wholesale drug licence. |
| **Rule 55 Delivery Challans** | `PharmacyDeliveryChallanService.ts` (1576L) | `PharmacyDeliveryChallanSection.tsx` (924L) | **Active** | Converts challans to wholesale invoices; supports E-Way Bill + Sec 31 expiry checks. |
| **Purchases, POs, Shortbook & Backorders** | `PharmacyPurchaseService.ts`, `PharmacyPurchaseOrderService.ts`, `PharmacyStockReceiptService.ts` | `PharmacyPurchases.tsx` (1824L), `PharmacyPurchaseOrders.tsx` (1530L), `PharmacyShortbook.tsx` | **Active** | Strict unit/lot validation on receipt (`limit(5001)` historical lot check per SKU). |
| **Purchase CSV Mapping & Azure OCR** | `PharmacyPurchaseCsvService.ts`, `PharmacyInvoiceExtractionService.ts` | `PharmacyPurchaseCsv.tsx`, `PharmacyInvoiceExtraction.tsx` | **Active (OCR Env-Gated)** | OCR disabled (`503`) unless `PHARMACY_INVOICE_OCR_ENABLED="true"` + Azure endpoint/key. |
| **Public Supplier Order Portal & Collaboration** | `PharmacySupplierCollaborationService.ts`, `routes/pharmacyPurchases.ts:44-52` | `app/supplier-order/page.tsx`, `PharmacySupplierCollaboration.tsx` | **Active** | Tokenized public supplier read/respond + document upload/download. |
| **Returns, Expiry Returns & Credit Notes** | `PharmacyReturnService.ts`, `PharmacyPurchaseReturnService.ts`, `PharmacyFinancialNoteService.ts` | `PharmacyReturns.tsx`, `PharmacyExpiryReturnPreparation.tsx`, `PharmacyFinancialNotePanel.tsx` | **Active** | Option A commercial vs Sec 34 GST credit notes; quarantine vs restock split. |
| **Inter-Branch Transfers & Partner Cross-Org Orders** | `PharmacyTransferService.ts` (872L), `PharmacyCrossOrgService.ts` (235L) | `PharmacyTransfers.tsx` (974L), `PharmacyPartnerOrdersModal.tsx` | **Active** | `PharmacyTransferService.ts:127` mutates `Organization` `__v` without `{ session }`; duplicate party eligibility checks. |
| **Inventory FEFO, Batches & Stock Reconciliation** | `PharmacyInventoryService.ts`, `PharmacyStockReconciliationService.ts`, `controllers/pharmacyBarcodes.ts` | `PharmacyInventory.tsx`, `PharmacyStockReconciliation.tsx` | **Active** | Reconciliation requires pausing branch as `enabled: false, inventoryMode: "billing_only"`. |
| **Settlements, PDC, Collections & Merchant Gateway** | `PharmacySettlementService.ts`, `PharmacyCollectionService.ts`, `PharmacyGatewayService.ts` | `PharmacyFinance.tsx`, `PharmacyCollections.tsx`, `PharmacyMerchantSettlements.tsx` | **Active** | Merchant gateway hardcoded to Razorpay (`api.razorpay.com`); webhook listener `/public/pharmacy/merchant-webhook/:organizationId` has 0 UI refs (webhook). |
| **Cashier Drawer / Till** | `CashierDrawerService.ts`, `cashierDrawer.ts`, `cashierShift.ts` | `PharmacyTill.tsx` (986L), `lib/pharmacyTill.ts`, `dashboard/billing/page.tsx` | **Duplicated Active** | Two till mechanisms (`kind: "drawer"` vs `kind: "receipt_report"`); drawer locks `CashierShift` at `revision >= 1000`. |
| **GST Compliance (IRP, E-Way Bill, GSTR-1/3B, ITC, Periods)** | `PharmacyComplianceService.ts` (4018L), `PharmacyAccountingPeriodService.ts` (1689L), `PharmacyItcService.ts` (902L), `utilities/pharmacyGstr1.ts`, `utilities/pharmacyGstr3b.ts` | `PharmacyWholesaleCompliancePanel.tsx`, `PharmacyGstFilingWorkspace.tsx`, `PharmacyItcPanel.tsx`, `PharmacyAccountingExport.tsx` | **Active** | NIC GSP/IRP + EWB automation + Rule 37 180-day ITC monitor + Tally/Zoho export + 60s background reconciliation cron. |
| **DPCO Price Ceiling & Recalls** | `PharmacyDpcoService.ts`, `PharmacyRecallService.ts` (925L) | `PharmacyDpcoPanel.tsx`, `PharmacyRecallWorkspace.tsx` | **Active** | Closed-loop recall freezes batches across branches & queues WhatsApp/email patient alerts. |
| **Hospital IPD, Crash Cart, MAR & Insurance TPA Split** | `PharmacyIpdService.ts` (851L), `PharmacyInsuranceService.ts` (348L) | `PharmacyIpdPanel.tsx` (964L), TPA modal in `PharmacyCounter.tsx` | **Active** | Ward requisitions, emergency crash carts, MAR charting, co-pay/ceiling billing split; available inside generic pharmacy UI. |
| **Browser Offline Checkout & LAN SQLite Coordinator** | `PharmacyOfflineAuthorityService.ts`, `PharmacyOfflineDeviceService.ts`, `PharmacyOfflineSnapshotService.ts`, `PharmacyLanJournal.ts`, `pharmacyLanServer.ts` | `offline/pharmacy.ts`, `PharmacyOfflineCheckoutSettings.tsx`, `PharmacyPreparedCounter.tsx`, `lib/pharmacyOfflineLedger.ts` | **Over-Engineered / Split** | Requires persistent browser storage, ECDSA P-256 device enrollment, passphrase AES-GCM IndexedDB + manual JSON seed/receipt sync for SQLite LAN server. |
| **Pharmacy Onboarding & Commercial Quotes** | `PharmacyOnboardingService.ts`, `PharmacyTrialService.ts`, `ProductEntitlementService.ts` | `app/pharmacy-start/page.tsx`, `PharmacyOnboarding.tsx`, `OrganizationPharmacySetup.tsx` | **Active** | Email OTP verification + SaaS trial binding (`quoteFingerprint` SHA-256). |
| **Cold Chain Excursions** | `PharmacyColdChainService.ts` (83L) | `PharmacyProductStockTools.tsx:69` | **Active** | Appends excursion logs to `MedicineBatch` and auto-quarantines on out-of-range temperature. |
| **International Tax Engine & Non-IN Checkout** | `PharmacyInternationalService.ts` (624L), `utilities/internationalTaxEngine.ts` | `PharmacyInternationalPanel.tsx` (318L) | **Active (Country-Gated)** | `PharmacyInternationalPanel` mounts inside `PharmacySpecialtyPanel` and calls `/international/reports/tax-summary` on IN orgs, causing expected failed API calls on load. |
| **Specialty Dispensing (Compounding, LTC Blister, Vet, AYUSH, Radio)** | `PharmacySpecialtyService.ts` (346L) | `PharmacySpecialtyPanel.tsx`, `PharmacyProductReview.tsx` | **Partially Wired** | `POST /specialty/compounding` (`createCompoundingFormula`) has **0 UI callers**; `recordLtcCycle` exported in `pharmacyPhase7.ts:110` with **0 callers**; UI only lists/produces pre-existing formulas and lists LTC cycles. |
| **Courier & Dark-Store Wave Picking** | `PharmacyCourierService.ts` (555L) | `PharmacyCourierDispatchPanel.tsx`, `lib/pharmacyPhase7.ts`, `lib/pharmacyWholesale.ts` | **Partially Wired** | Courier client wrappers are **duplicated** across `pharmacyPhase7.ts` and `pharmacyWholesale.ts`. `POST /courier/wave-pick` has **0 API callers** (text "Wave-Pick" appears only in heading). Live adapters require `PHARMACY_COURIER_ENABLED="true"`. |
| **C&F Agency Consignment & B2B EDI/Pharmarack/Retailio** | `PharmacyConsignmentService.ts` (363L), `PharmacyB2bExchangeService.ts` (225L) | `PharmacyConsignmentB2bPanel.tsx`, `lib/pharmacyConsignmentB2b.ts` | **Partially Wired** | `POST /consignment/inward`, `POST /consignment/outward`, `POST /consignment/settle-commission` have **0 UI callers**; UI only displays custody report and B2B exchange message ingestion (`PHARMARACK_API_ENABLED` / `RETAILIO_API_ENABLED` gated). |
| **Franchise Agreements & Royalties** | `PharmacyFranchiseService.ts` (223L) | `PharmacySpecialtyPanel.tsx`, `lib/pharmacyPhase7.ts` | **Partially Wired** | `POST /franchise/agreements` and `POST /franchise/royalty-summary` have **0 UI callers**; UI only lists agreements and triggers royalty reconciliation. |
| **Party Wholesale Eligibility Check** | `routes/pharmacyPurchases.ts` | None | **Backend-Only / Orphaned** | `GET /api/pharmacy/parties/:id/wholesale-eligibility` has **0 frontend callers**. |
| **Platform API Key Gateway** | `backend/platform/gateway.ts` | None | **Stub** | Root-only `/api/platform/manifest`; explicit comment notes developer API-key auth is not implemented. |

---

## 3. Product Catalogue Audit

### 3.1 How It Currently Works End to End

1. **Global Reference Ingestion (`PharmacyGlobalProduct`):**
   - Admin CLI script `backend/scripts/import-pharmacy-cdci.ts` imports a 250k+ style Indian drug CSV (strict `version=v1` source metadata, SHA-256 digest tracking, bounded `maxRows` up to 150,000 rows, batch size `500`), generating 1-3 character n-grams across `name`, `genericName`, `strength`, and `manufacturer` (`utilities/pharmacySearch.ts`).
2. **Branch Adoption / Local Creation / CSV / Quick Product:**
   - **Global Adoption:** `POST /api/pharmacy/global-products/:id/adopt` calls `PharmacyGlobalCatalogueService.adoptGlobalProduct` (`1-156`), locking `Organization`, `Location`, `Subscription`, and the shared `PharmacyGlobalProduct` (`$inc: { __v: 1 }`), then creating a branch-scoped `Medicine` with `unitDefinition.version: 1`, root `hsnCode`/`gstRate`/`scheduleType`, **`referenceStatus: "current"`**, and **no `dispensingReview` or `taxClassification`** (`eligible: false` at POS!).
   - **Local Creation / Edit / Quick Modal:** Standard `POST /api/medicines` creates a branch `Medicine` starting at 0 stock; `POST /api/pharmacy/quick-product` optionally creates the `Medicine`, runs `dispensingReview` + `taxClassification` inline (`approveForSale: true`, requiring `MANAGE_ORGANIZATION`), and optionally receives an initial lot (`MedicineBatch`) in one call.
   - **CSV Import:** `PharmacyImportPreviewService` + `PharmacyImportService` preview and apply bulk rows (optionally setting `enableForBilling` if org owner approves inline).
   - **External Drug Lookup:** `AbdmDrugRegistryClient.ts` wraps ABDM Drug Registry sandbox auth + lookup if sandbox env keys exist.
3. **Mandatory Two-Review Gate Before Sale:**
   - Counter & wholesale search (`controllers/medicine.ts`, `PharmacySaleQuoteService.ts`) evaluate `counterSetupBlockers` (`utilities/pharmacyCounterProduct.ts:30-56`).
   - A product is only `eligible: true` when it has: (1) valid `unitDefinition`, (2) `dispensingReview` matching `scheduleType` and `requiresScheduleC` (`dispensingRevision >= 1`), (3) `taxClassification` matching `hsnCode` and `gstRate` (`taxRevision >= 1`), (4) `billingSupply` (when not `retailNonLot` under `billing_only` or when `counterSetupBlockers` runs!), and (5) price <= MRP.
4. **Search, Barcodes, & Packaging:**
   - Every `Medicine` stores `barcodes` (aliases) + `packBarcodes` (`baseBarcode`, `packBarcode`, `outerPackBarcode`) and normalized 3-tier packaging (`outerPack` -> `pack` -> `baseUnit`, e.g., box -> strip -> tablet).
   - `Medicine` builds 4 compound multikey indexes on `searchIndex.<field>Tokens` (`pharmacy_search_name`, `pharmacy_search_genericName`, `pharmacy_search_strength`, `pharmacy_search_manufacturer`), storing all 1-, 2-, and 3-char edge/substring prefixes in the document.
5. **Batch Stock & FEFO Allocation:**
   - Every tracked inventory receipt creates a `MedicineBatch` (`status`: `"active" | "depleted" | "expired" | "quarantined"`, `lotVersion: 1`, `mrpPaise`, `sellingPricePaise`, `purchaseCostPaise`).
   - Every dispense/sale/receipt/return loads batches (`PharmacyInventoryService.ts:78-124`), validates every batch with `validateCapturedLot`, and verifies `sum(batch.quantity) === medicine.stockQuantity`.

### 3.2 Why Complexity Exists

- Regulatory strictness (India Schedule H/H1/X/NDPS accountability, GST HSN/rate accuracy, printed MRP caps, DPCO ceilings) led the team to separate **catalogue entry** from **compliance sign-off** (`dispensingReview` + `taxClassification`), enforce immutable `unitDefinition.version` so historical invoices/prescriptions never reinterpret packs, and tie stock movement strictly to immutable branch-level `MedicineBatch` documents.

### 3.3 Necessary vs. Unnecessarily Complicated

| Necessary (Keep) | Unnecessarily Complicated (Simplify) |
| :--- | :--- |
| Canonical `PharmacyGlobalProduct` master reference (with generic, strength, composition, pack metadata, DPCO reference). | **No organization-level `Medicine`:** Chains must adopt, index, classify, and tax-review the exact same drug independently in every single `Location`. |
| Immutable `unitDefinition.version` & FEFO `MedicineBatch` traceability for clinical/GST/recall integrity. | **Triple-duplicated drug metadata inside `Medicine`:** Root `hsnCode`/`gstRate`/`scheduleType` coexist with mandatory shadow copies inside `taxClassification` and `dispensingReview`, forcing multi-step manual re-approval even on standard OTC items adopted from verified CDCI data. |
| Prefix/substring SKU search & multi-pack barcode matching. | **1-, 2-, and 3-character n-gram arrays inside every `Medicine` and `PharmacyGlobalProduct` document** across 4 fields + 4 multikey compound indexes, bloating document size and write amplification on every save. |
| Per-branch stock quantity & batch balances. | **Reading up to 5,001 historical `MedicineBatch` rows (`depleted`/`expired`/`quarantined` included)** on every stock move, receipt, or return to recompute full lifetime sum equality. |

### 3.4 Verified Bugs, Performance & Usability Problems

1. **Bug in `counterSetupBlockers` (`utilities/pharmacyCounterProduct.ts:30-56`):**
   - `counterSetupBlockers(medicine)` requires `medicine.billingSupply?.batchNumber && ...` whenever `!medicine.retailNonLot`, **without gating on `inventoryMode === "billing_only"`**. In `controllers/medicine.ts:230` (`getMedicines`), `counterSetupBlockers` attaches `"billing_supply"` to tracked-inventory products too (relying on frontend `counterSetupMessages(blockers, inventoryMode === "billing_only")` to hide `"billing_supply"`!).
2. **Global Contention During Branch Adoption (`PharmacyGlobalCatalogueService.ts:82`):**
   - `adoptGlobalProduct` executes `PharmacyGlobalProduct.findOneAndUpdate({ _id: global._id, ... }, { $inc: { __v: 1 } })` inside the branch's adoption transaction, creating a **cross-tenant write lock on a platform-wide document** whenever two organizations adopt the same drug concurrently!
3. **5,000-Batch Hard Brick Ceiling (`PharmacyInventoryService.ts:78,98`, `PharmacyStockReceiptService.ts:98`, `PharmacyReturnService.ts:360`, `PharmacyPurchaseReturnService.ts:256`):**
   - Fetching `limit(5001)` historical lots (including already-depleted lots) means any fast-moving SKU crossing 5,000 lifetime purchase batches **permanently blocks all sales, receipts, and returns** with a `409` error until manually purged.
4. **High Onboarding Friction:**
   - Adding a common OTC item via `CatalogueDiscovery` or CSV leaves it blocked (`eligible: false`, showing `"tax_review"` and `"sale_review"`) on POS until an org admin separately reviews it, forcing users toward `quick-product` workaround.

### 3.5 What Could Be Simplified Safely

- Split `ProductMaster` (org-level or shared catalog SKU: name, generic, packaging, barcode aliases, default schedule & GST classification) from `BranchStock` (locationId-scoped price overrides, rack, reorderLevel, `stockQuantity`, active batch summary).
- Replace in-document 1-3 char n-gram token arrays (`searchIndex`) with Atlas Search / normalized prefix tokens (>= 3 chars) on a single `searchTokens` array index (reducing 4 multikey indexes per document to 1).
- Validate **active/non-depleted** lots (and positive-quantity/recent lots) for FEFO while tracking an atomic `stockRevision` + incremental ledger invariant, removing the `limit(5001)` full-lot-history scan on every checkout.
- Auto-approve verified CDCI/global OTC & tax-slotted metadata on adoption (keeping explicit owner confirmation only for restricted schedules H1/X/NDPS or custom overrides).

---

## 4. Permissions, RBAC & Authorization Audit

### 4.1 How Authorization Works End to End

```mermaid
flowchart LR
  Req["HTTP Request"] --> Auth["authenticate()\nVerify RS256 JWT + resolveSession\n+ tenantRateLimiter"]
  Auth --> Mod["requireModule('pharmacy')\n(Missing on settings/tax/capabilities routes!)"]
  Mod --> Guard["requirePharmacyStaff / requirePharmacyAction\n(pharmacyRequestAllows -> requireLive=true!)"]
  Guard --> LiveDB["getEffectivePermissions(..., requireLive=true)\nBYPASSES Redis & Memory Cache -> Role.findOne"]
  LiveDB --> GrantMap["Map Role Permissions -> 41 PharmacyActions\nvia PHARMACY_ACTION_GRANTS\n(includes VIEW_EHR / MANAGE_MEDICINES / MANAGE_ORGANIZATION)"]
  GrantMap --> Chan{"Action in NEW_ACTIVITY?"}
  Chan -- Yes --> ChanCheck["Check Medicine + checkLocationAccess\n+ Location.findById (duplicate) + Organization.exists\n+ getOrganizationProductEntitlements"]
  Chan -- No --> Ctrl["Controller / Service checkLocationAccess\nor purchaseScope (re-runs checkLocationAccess)"]
  Ctrl --> Extra["Some endpoints ALSO check\ncheckPermission('MANAGE_ORGANIZATION')\n(blocks pharmacy_owner preset!)"]
```

### 4.2 Complete Role & Permission Matrix (Verified from `permissions.ts` & `pharmacyPermissions.ts`)

| Role / Preset | Type & Seeding Status | Underlying Raw Permissions | Resolved Pharmacy Capabilities & Access | Critical Gaps / Accidental Leaks |
| :--- | :--- | :--- | :--- | :--- |
| **`root`** | Built-in (`BUILTIN_ROLE_PERMISSIONS` -> seeded) | Platform root wildcard | Full access to all 41 `PharmacyAction`s, org modules, tax/offline/gateway setup, org provisioning | Must impersonate or supply org context for tenant routes; `PharmacyOnboarding` blocks root self-signup. |
| **`admin`** | Built-in (`BUILTIN_ROLE_PERMISSIONS` -> seeded) | `VIEW_*`, `MANAGE_ORGANIZATION`, `MANAGE_MEDICINES`, `MANAGE_BILLING`, `MANAGE_USERS`, `MANAGE_LOCATIONS`, `VIEW_AUDIT_LOGS`, etc. | Full access to all 41 `PharmacyAction`s + `configurePharmacyTax` (`MANAGE_ORGANIZATION`) | Holds clinical EHR/IPD permissions too unless custom restricted. |
| **`location_manager`** | Built-in -> **Seeded** | `VIEW_LOCATIONS`, `VIEW_USERS`, `VIEW_APPOINTMENTS`, `VIEW_PATIENTS`, `MANAGE_MEDICINES`, `VIEW_BILLING`, `MANAGE_BILLING`, `VIEW_REPORTS`, `VIEW_AUDIT_LOGS` | Grants `sell`, `viewRxQueue`, `dispense`, `viewStock`, `receiveStock`, `adjustStock`, `viewCost`, `viewReports`, `manageCatalog`, `openTill`, `closeTill`, `moveTillCash`, `overridePrice`, etc. **EXCLUDES `manageSettings` and `MANAGE_ORGANIZATION`.** | Cannot manage branch pharmacy settings, tax profiles, invoice numbering, recalls, or offline enrollment despite being location manager! |
| **`pharmacist`** | Built-in -> **Seeded** | `VIEW_APPOINTMENTS`, `VIEW_PATIENTS`, `VIEW_MEDICINES`, `MANAGE_MEDICINES` | Grants `viewStock`, `receiveStock`, `adjustStock`, `viewCost`, `manageCatalog`, `viewRxQueue`, `dispense`, `viewReports`, `viewSales`, `viewReturns`. **ZERO access to:** `sell` (POS!), `collect`, `openTill`, `closeTill`, `managePurchases`, `manageSuppliers`, `processReturn`, `manageCustomers`. | **Broken out-of-the-box for a pharmacy workspace:** built-in `pharmacist` cannot run POS billing, open till, create POs/purchases, or process returns without manual custom role setup! |
| **`cashier`** | Built-in -> **Seeded** | `VIEW_APPOINTMENTS`, `VIEW_PATIENTS`, `VIEW_BILLING`, `MANAGE_BILLING`, `VIEW_REPORTS` | **ZERO `PharmacyAction` grants!** (`VIEW_BILLING` & `MANAGE_BILLING` are NOT mapped in `PHARMACY_ACTION_GRANTS`). | Cannot open pharmacy till, collect pharmacy invoices, or run POS despite being the cashier role! |
| **`doctor`** | Built-in -> **Seeded** | Includes `VIEW_EHR`, `VIEW_MEDICINES` (`MANAGE_EHR`, etc.) | Because `VIEW_EHR` maps in `PHARMACY_ACTION_GRANTS` to `readFiles`, `viewStock`, `viewRxQueue`, `readRegister` -> Doctors can view stock, Rx queue, **and regulatory H1/X/NDPS registers**. | Acceptable clinically for Rx queue, questionable for pharmacy registers & stock levels. |
| **`nurse`** | Built-in -> **Seeded** | Includes `VIEW_EHR`, `VIEW_MEDICINES` | Same via `VIEW_EHR` (`readFiles`, `viewStock`, `viewRxQueue`, `readRegister`). | Exposed to pharmacy H1/X/NDPS registers. |
| **`lab_tech`** | Built-in -> **Seeded** | Includes `VIEW_EHR`, `VIEW_LABS` | **SECURITY LEAK:** Because `lab_tech` has `VIEW_EHR`, `PHARMACY_ACTION_GRANTS` grants `lab_tech` **`viewStock`, `viewRxQueue`, `readFiles`, and `readRegister` (Schedule H1 / Schedule X / NDPS registers)!** | Accidental privilege grant to non-pharmacy lab staff via overly broad `VIEW_EHR` mapping. |
| **`receptionist`** | Built-in -> **Seeded** | `VIEW_APPOINTMENTS`, `VIEW_BILLING`, `VIEW_PATIENTS`, etc. | Zero `PharmacyAction` grants. | Correct. |
| **`patient` / `family_member`** | Built-in -> **Seeded** | Portal self permissions | Explicitly blocked by `requirePharmacyStaff` (`pharmacyGuard.ts:15`). | Correct. |
| `pharmacy_owner` | **`PHARMACY_ROLE_PRESETS` (UNSEEDED)** | `PHARMACY_VIEW_CATALOG` .. `PHARMACY_MANAGE_SETTINGS`, `PHARMACY_MANAGE_PURCHASES`, `VIEW_EHR` (all 28 pharmacy perms except `MANAGE_ORGANIZATION` / `VIEW_AUDIT_LOGS`) | Full retail/wholesale/purchase/finance/settings (`PharmacyAction` level). **BLOCKED from `configurePharmacyTax` routes (`routes/pharmacy.ts:374`)**! | Because `configurePharmacyTax` checks `checkPermission("MANAGE_ORGANIZATION")`, and `pharmacy_owner` omits `MANAGE_ORGANIZATION`, **the owner preset cannot edit Tax Profile, Invoice Numbering, Compliance Gateway, Medicine Tax/Dispensing Reviews, Recalls, DPCO, or Offline Devices!** |
| `pharmacy_manager` | **`PHARMACY_ROLE_PRESETS` (UNSEEDED)** | Catalogue, purchases, POs, stock, transfers, retail & wholesale sell, finance, till, reports, reminders | Full branch operations without `PHARMACY_MANAGE_SETTINGS`. | Must be manually created from preset UI since `OrganizationRoleDefaults` does not seed presets. |
| `pharmacy_pharmacist` | **`PHARMACY_ROLE_PRESETS` (UNSEEDED)** | Stock, catalog, Rx queue, dispense, retail & wholesale sell, file read/upload, register read, returns | Counter + Rx + returns + register read (no cost visibility or purchases/till close). | Must be manually created. |
| `pharmacy_cashier` | **`PHARMACY_ROLE_PRESETS` (UNSEEDED)** | `PHARMACY_VIEW_CATALOG`, `PHARMACY_SELL_POS`, `PHARMACY_COLLECT_PAYMENTS`, `PHARMACY_VIEW_SALES`, `PHARMACY_MANAGE_TILL`, `PHARMACY_MANAGE_CUSTOMERS`, `PHARMACY_EXPORT_REPORTS` | Retail POS + till + customer dues (`PHARMACY_EXPORT_REPORTS` included, though `viewReports` is excluded so `reportCatalogue` blocks!). | `PHARMACY_EXPORT_REPORTS` without `PHARMACY_VIEW_SALES`/`PHARMACY_VIEW_REPORTS` consistency limits usefulness. |
| **`pharmacy_inventory_clerk`** | **`PHARMACY_ROLE_PRESETS` (UNSEEDED)** | Stock view/receive/adjust, catalog view/manage, purchases view/manage, PO view/manage, returns view, suppliers view | Receiving/stock/PO clerk; omits `PHARMACY_VIEW_COST` while including `PHARMACY_VIEW_PURCHASES`. | `PharmacyPurchases` / transfers often gate on `viewCost`, blocking a clerk who lacks `PHARMACY_VIEW_COST`. |
| `pharmacy_auditor` | **`PHARMACY_ROLE_PRESETS` (UNSEEDED)** | View stock/cost/sales/purchases/POs/returns/suppliers/transfers/finance/reports/audit/registers | Read-only financial, compliance & register auditor. | Works well once manually created. |

### 4.3 Redundant Authorization Checks & Issues

1. **Duplicate Per-Request DB Lookups:**
   - Middleware `requirePharmacyAction` -> `pharmacyRequestAllows` (`PharmacyCapabilityService.ts:12-16`) queries MongoDB `Role.findOne` (`requireLive = true`).
   - `requireAnyPharmacyAction` (`pharmacyGuard.ts:40-44`) runs a sequential `for` loop calling `pharmacyRequestAllows` per action -> **up to N serial DB queries per request**.
   - Inside `requirePharmacyAction`, for `PHARMACY_NEW_ACTIVITY` actions, it queries `Medicine.findById` -> `checkLocationAccess` (3 queries: `Location.findOne`, `OrgMember.findOne`, `Location.find`) -> **`Location.findById` a 2nd time** -> `Organization.exists` -> `getOrganizationProductEntitlements` (5 DB reads!).
   - Then inside the controller/service, `purchaseScope(req, locationId)` (`PharmacyPurchaseDraftService.ts`) or `checkOperationalRecordAccess` runs `checkLocationAccess` **all over again**!
2. **Inconsistent Route Guards (`routes/pharmacy.ts`):**
   - `settings` preHandler (`routes/pharmacy.ts:196`) and `GET /api/pharmacy/locations/:locationId/capabilities` (`line 370`) **omit `requireModule("pharmacy")`**.
   - `configurePharmacyTax` (`line 374`) uses `checkPermission("MANAGE_ORGANIZATION")` instead of a unified pharmacy owner/admin permission, while `savePharmacySettings` (`controllers/pharmacySettings.ts:94`) separately queries `getEffectivePermissions` inline to gate `MANAGE_ORGANIZATION`.
3. **Why Complexity Exists & How to Simplify:**
   - Security hardening added live permission reads (`requireLive = true`) out of fear of stale Redis role caches, even though `utilities/permissions.ts:246-288` ALREADY implements Redis generation-counter invalidation (`auth:role:generation:all` and `auth:role:generation:${role}`). Fix Redis failover behavior instead of disabling role caching for the entire pharmacy module!
   - Replace `Location` + `OrgMember` + `Organization` + `Subscription` re-queries per hop with **one per-request memoized `resolveBranchContext(req, locationId)`** stored in `requestContextStore` (already active via `AsyncLocalStorage` in `backend/index.ts` & `utilities/moduleAccess.ts`).
   - Auto-seed the 6 `PHARMACY_ROLE_PRESETS` when creating a `"pharmacy"` workspace organization (instead of forcing owners to clone presets manually), remove `VIEW_EHR` from pharmacy stock/register grants, and add `MANAGE_ORGANIZATION` equivalence cleanly for `pharmacy_owner` on `PHARMACY_MANAGE_SETTINGS` or explicitly grant it where intended.

---

## 5. Feature Flags, Entitlements & Configurations Registry

### 5.1 Complete Feature Flag & Configuration Registry (Verified)

| Layer & Key / Variable | Storage / Definition | Default Value | Dependencies & Restrictions | Actual Enforcement & Usage Status |
| :--- | :--- | :--- | :--- | :--- |
| **`PHARMACY_CONTROLLED_WORKFLOWS_ENABLED`** | Backend env (`utilities/pharmacyControlledPolicy.ts`) | Unset (`false`) | Must be `"true"` for `schedule_x` & `narcotic` supply/tax/branch enablement. | **Enforced** (`assertControlledWorkflowAllowed`, `controllers/pharmacySettings.ts:106`). |
| **`PHARMACY_COURIER_ENABLED`** | Backend env (`services/PharmacyCourierService.ts:93`) | Unset (`false`) | Required for `shiprocket`, `delhivery`, `dunzo` live booking (manual AWB works without). | **Enforced** (503 if provider !== `"manual"`). |
| **`PHARMACY_COURIER_WEBHOOK_SECRET`** | Backend env (`PharmacyCourierService.ts`) | Unset | HMAC signature verification on `/api/public/pharmacy-courier/webhook`. | **Enforced** on webhook endpoint. |
| **`PHARMACY_INVOICE_OCR_ENABLED`** (+ `_ENDPOINT`, `_KEY`) | Backend env (`PharmacyInvoiceExtractionService.ts:14-15`) | Unset (`false`) | Requires Azure Cognitive Services HTTPS endpoint + key. | **Enforced** (returns 503 if unset). |
| **`PHARMACY_B2B_EXCHANGE_SECRET`** | Backend env (`PharmacyB2bExchangeService.ts:48`) | Unset | Optional HMAC verification (`x-b2b-signature`) when set; **skipped if unset!** | **Conditionally Enforced** (open to auth staff without HMAC if env unset). |
| **`PHARMARACK_API_ENABLED` / `RETAILIO_API_ENABLED`** | Backend env (`PharmacyB2bExchangeService.ts:77-80`) | Unset (`false`) | Blocks `"pharmarack"` / `"retailio"` providers in B2B ingest (`503`). | **Enforced** (gate only; live external adapters remain gated). |
| **`PHARMACY_IRP_ALLOWED_PRODUCTION_HOSTS` / `_SANDBOX_HOSTS`** | Backend env (`PharmacyComplianceService.ts`) | Built-in allowlists | SSRF host allowlist for NIC GSP/IRP/EWB outbound calls. | **Enforced** in compliance gateway calls. |
| **`PHARMACY_GATEWAY_ERROR_STREAK_LIMIT` / `_RATE_LIMIT_PER_MINUTE`** | Backend env (`pharmacyGatewayThrottle.ts`) | Env numeric defaults | Redis-backed outbound GSP cooldown & sliding rate limit. | **Enforced** in compliance service. |
| **`PHARMACY_REVIEW_MONGODB_URI`** | Backend env (`utilities/config.ts`) | Optional | Secondary review DB connection. | Infrastructure config. |
| **`ABDM_DRUG_REGISTRY_SANDBOX_CLIENT_ID` / `_SECRET`** | Backend env (`AbdmDrugRegistryClient.ts`) | Unset | ABDM sandbox OAuth client credentials. | **Enforced** when calling ABDM registry. |
| **`RUN_INLINE_JOBS` / `WORKLOAD_ROLE`** | Backend env (`backend/index.ts`) | `"true"` in non-prod | Controls whether API pod runs 11 background loops (`pharmacyReminderJob`, `pharmacyReportExportJob`, `complianceReconciliationJob`, etc.). | **Enforced** at process boot. |
| **`ModuleRegistry` (`20` keys, `"pharmacy"` + `clinic`/`billing`/etc.)** | MongoDB `ModuleRegistry` (`data/moduleKeys.ts`, `OrganizationModuleDefaults.ts`) | `"clinic"` seeds P1 clinic; `"pharmacy"` seeds `alwaysOn` + `pharmacy`, `billing`, `staff`, `locations`, `settings`, `notifications`, `audit` | Root toggles via `PUT /api/modules/*`. Always-on: `dashboard`, `notifications`, `settings`. | **Partially Enforced** (`requireModule("pharmacy")` applied to core sales/inventory/purchases, **omitted** on `settings`, `tax-profile`, `capabilities`). |
| **`Organization.workspaceProfile`** | MongoDB `Organization.ts` (`"clinic" \| "pharmacy"`) | `"clinic"` | `"pharmacy"` workspaces block clinical Rx queue (`viewRxQueue`, `dispense` via `pharmacyGuard.ts:58-60`) and hide clinic sidebar routes. | **Enforced** in `pharmacyGuard` and `PharmacyNavigation`. |
| **`Organization.countryCode` / `currency` / `COUNTRY_SETTINGS`** | MongoDB `Organization.ts` (`"IN"|"US"|"CA"|"GB"|"AE"`) | `"IN"` / `"INR"` | GST workflows fail (`409`) unless `countryCode === "IN" && currency === "INR"`. Non-IN routes require non-IN org. | **Enforced** across tax, reports, international services. |
| **`SaaSPlan.features`** (`patientPortal`, `queueBoard`, `multiLocation`, `advancedAnalytics`, etc.) | MongoDB `SaaSPlan.ts` | Booleans per plan | Exposed on `/pricing`, `AdminPlanEditor`, `SubscriptionService.ts:199`. | **DEAD / UN-ENFORCED ON BACKEND:** Zero backend entitlement, module, or route checks read `plan.features`. |
| **`Subscription.commercialQuote` (`ProductEntitlementService`)** | MongoDB `Subscription.ts`, `SubscriptionPayment.ts` | Trial / active quote (`clinic`, `pharmacy`, `clinic_and_pharmacy`) | `quoteFingerprint` SHA-256 verified against `SaaSPlan` rates; enforces `retail` vs `wholesale` family, branch counts, and seat caps. | **Enforced** in `ProductEntitlementService` & `pharmacyGuard` (`viewRxQueue`/POS/wholesale/location pin). |
| **`Location.pharmacyCapability`** | MongoDB `Location.ts` (`enabled`, `retailEnabled`, `wholesaleEnabled`, `inventoryMode`, `scheduleXEnabled`, `ndpsEnabled`, `generalMerchandiseWithoutBatch`, `revision`) | `enabled: false`, `retailEnabled: true`, `wholesaleEnabled: false`, `inventoryMode: "tracked"` | Requires `Location` active, offline authority not holding branch (`enabled: false`), and tax/licence verification. **Bug:** `LocationSchema.toJSON` omits `retailEnabled`! | **Enforced** across `pharmacyGuard`, `PharmacyCapabilityService`, `PharmacyWholesaleSaleService`, POS. Overloaded to `enabled: false, inventoryMode: "billing_only"` to pause branch during physical count. |
| **`Location.publicPharmacy`** | MongoDB `Location.ts` (`catalogueEnabled`, `pickupEnabled`, `revision`) | `false` / `false` | `pickupEnabled` requires `catalogueEnabled === true`, active retail licence, and `inventoryMode === "tracked"`. | **Enforced** in `PharmacyStorefrontService` & `public.ts`. |
| **`PharmacyTaxProfile`** | MongoDB `PharmacyTaxProfile.ts` | Created per branch | `dispensaryMode` (`"licensed_pharmacy" \| "schedule_k_practitioner"`), `registration` (`"regular" \| "composition" \| "unregistered"`), `electronicReportingRequired`, `pricesIncludeTax`, `complianceConfig.eInvoiceMode`, `drugLicences` (`20/21/20B/21B/20C/20F/20G/NDPS`). | **Enforced** before POS/wholesale/challan/public issue. |
| **`PharmacyComplianceGateway`** | MongoDB `PharmacyComplianceGateway.ts` | None | Encrypted GSP credentials + `eInvoiceEnabled` / `eWayBillEnabled` / `sandbox` flags. | **Enforced** by `PharmacyComplianceService`. |
| **`PharmacyOfflineAuthority` & `ORIGINAL_OFFLINE_POLICY`** | MongoDB + `utilities/pharmacyOfflinePolicy.ts` | Frozen v1 SHA-256 policy & engine digests | Acquiring offline ownership sets `Location.pharmacyCapability.enabled = false` (`offlineOwnerFilter`) until closed. | **Enforced** in `Location` updates, POS, settings, offline import. |
| **User Workflow Preferences (`useWorkflowPreferences`)** | MongoDB/User pref + localStorage UI prefs | Unset | Stores UI layout/workflow prefs (`dashboard/layout.tsx`). | Client UI preferences only. |

### 5.2 Configuration & Flag Evaluation Summary

1. **Why Complexity Exists:** Separate gates evolved for infrastructure safety (env kill switches), SaaS monetization (`Subscription.commercialQuote`), org customization (`ModuleRegistry`), regulatory branch eligibility (`PharmacyTaxProfile`, `pharmacyControlledPolicy`), offline single-writer exclusivity (`PharmacyOfflineAuthority`), and fine-grained RBAC.
2. **Necessary vs. Unnecessarily Complicated:** Environment guards for third-party APIs (OCR, IRP, courier), drug-licence/Schedule X statutory enforcement, and `Location` subscription seat/branch limits are necessary. Keeping **7 separate gating checks** across env + module + `workspaceProfile` + `commercialQuote` + `Location` + `PharmacyTaxProfile` + `SaaSPlan.features` (which is un-enforced!) is unnecessarily fragmented.
3. **Performance & Usability Problems:** `ProductEntitlementService` (`getOrganizationProductEntitlements`) queries `Organization`, `Subscription`, `SaaSPlan`, `Location`, and `SubscriptionPayment` and computes SHA-256 `quoteFingerprint` repeatedly across requests; `Location.ts:58-66` `toJSON` omits `retailEnabled`; `PharmacyCapabilitySettings.tsx` (`beginCount()`) and `PharmacyStockReconciliationService.ts:55` overload `enabled: false, inventoryMode: "billing_only"` to pause branches during stock counts; and `AdminPlanEditor` / `/pricing` advertise `SaaSPlan.features` toggles that have zero backend enforcement.
4. **What Could Be Simplified:** Either enforce `SaaSPlan.features` or remove the dead boolean toggles from `SaaSPlan` and pricing UI; add an explicit `stockCountLocked` boolean on `Location.pharmacyCapability`; serialize `retailEnabled` in `Location.toJSON`; and cache resolved org/branch entitlement snapshots with short TTL or event invalidation.
5. **Code Evidence:** `backend/utilities/pharmacyControlledPolicy.ts`, `backend/data/moduleKeys.ts`, `backend/services/OrganizationModuleDefaults.ts`, `backend/services/billing/ProductEntitlementService.ts`, `backend/services/billing/SubscriptionService.ts`, `backend/models/SaaSPlan.ts`, `backend/models/Location.ts:58-66`, `backend/models/PharmacyTaxProfile.ts`, `backend/controllers/pharmacySettings.ts`, `frontend/src/components/pharmacy/PharmacyCapabilitySettings.tsx`, `frontend/src/components/billing/AdminPlanEditor.tsx`.

---

## 6. Complete Pharmacy Workflows Audit

### 6.1 Retail POS & Counter Checkout

- **Flow:** `PharmacyCounter.tsx` loads local draft + offline catalogue (IndexedDB) + `usePharmacyCounterAvailability` + `useCounterOverview` -> searches `/pharmacy/sales/products` -> builds `CounterIntent` -> `POST /pharmacy/sales/quote` (`PharmacySaleQuoteService.ts`, hashing cart into `quoteHash`) -> operator clicks Confirm / Save -> writes draft & command journal to IndexedDB (`Promise.all`) -> `POST /pharmacy/sales` (`PharmacySaleService.ts`, wrapped in `executeRecordedCommand`) re-runs `prepareCounterSale` from scratch inside `withTransaction` -> allocates FEFO batches -> creates `Invoice` + `PharmacyDispense` + `PharmacyStockMovement` + optional `InvoiceCollectionReceipt` + `PharmacyCashEvent` -> pins `Location`, `Subscription`, `CashierShift`, and optionally `PharmacyParty` -> commits multiple `AuditLog` chain links.
- **Unnecessary Complexity & Issues:**
  - **2x Duplicate Execution:** `quoteCounter` runs full validation, tax calculation, DPCO checks, and batch allocation (`prepareCounterSale`), then `issueCounter` **re-runs the entire `prepareCounterSale` pipeline again** inside a serializable transaction (partially mitigated by `confirmationMode: "current_total"` when cached locally, which still triggers full server recalculation).
  - **Triple Storage Lock Before Request:** `PharmacyCounter.tsx:519-522` waits on `IndexedDB` writes for BOTH `draft` and `journal` AND `sessionStorage` synchronously before firing the HTTP POST.
  - **In-Transaction Write Amplification:** As shown in `1.json`/`10.json`/`20.json`, every checkout touches `OperationReceipt`, `Invoice`, `PharmacyDispense`, `PharmacyStockMovement` (N), `Medicine` (N), `MedicineBatch` (N+depleted lookups), `Location` (twice!), `Subscription`, `CashierShift`, `InvoiceCollectionReceipt`, `PharmacyCashEvent`, `PharmacyParty`, plus 15-40 `AuditLog` + `AuditChainHead` updates!

### 6.2 Clinical Prescription Dispensing Queue

- **Flow:** Doctor signs `ClinicalNote` + seals `Prescription` (`PrescriptionSealingService.ts`) -> `GET /api/pharmacy/prescriptions/pending` -> Pharmacist selects prescription & stock -> `POST /api/pharmacy/dispense` (`PharmacyOperationService.ts`) -> `authorizePrescriptionDispense` (`PrescriptionDispenseAuthority.ts`) checks encounter, appointment, clinical note, prescription SHA seal, Rule 65(11A) non-substitution -> deducts stock FEFO -> updates `fulfillmentRevision` -> writes `ScheduleH1Register` / `PharmacyScheduleXRecord` / `PharmacyNdpsRecord` -> creates/appends `Invoice`.
- **Issues:**
  - Blocked for `"pharmacy"` organizations (`pharmacyGuard.ts:58-60`), meaning standalone/chain pharmacies inside Ekavyu **never** use clinical queues, while hybrid clinic+pharmacy orgs suffer extra `$inc: { __v: 1 }` lock contention on `Encounter`, `Appointment`, and `ClinicalNote` during dispensing (`PrescriptionDispenseAuthority.ts:28-37`).

### 6.3 Wholesale B2B Channel (Quotes, Invoices, Schemes, Challans, IRP & EWB)

- **Flow:** Separate customer rate contracts (`PharmacyRateContractService`), wholesale quotations (`PharmacyWholesaleQuoteService` 1,237L), 3-tier tax/scheme engine (free strips, `wholesaleSchemes`, trade discount, TCS/GST, split IGST/CGST/SGST/UTGST), wholesale sales (`PharmacyWholesaleSaleService` 992L), workflow state machine (`PharmacyWholesaleWorkflowService` 1,040L), Rule 55 Delivery Challans (`PharmacyDeliveryChallanService` 1,576L -> convertible to invoice).
- **Issues:**
  - **Massive Service Bloat & Duplication:** Wholesale quote/sale/workflow/challan/report spans **7,454 backend lines** across 5 services plus `PharmacyWholesaleSale.tsx` (**2,450 lines**). Price calculation, customer eligibility, seller drug-licence verification, and scheme expansion are heavily interwoven across quote, sale, and challan creation instead of sharing one compact pricing & compliance core.

### 6.4 Purchasing, CSV/OCR Ingestion, & Supplier Collaboration

- **Flow:** Shortbook / `PharmacyBackorder` -> `PharmacyPurchaseOrder` (with optional public token link for supplier read/respond + document exchange) -> Supplier invoice capture (manual entry, `PharmacyPurchaseCsvService` with per-supplier mapped column/HSN profiles, or Azure Document Intelligence `PharmacyInvoiceExtractionService`) -> `PharmacyPurchaseService` (`237L`) + `PharmacyStockReceiptService` (`133L`) + `PharmacyInwardChallanService` (`373L`) + `PharmacySupplierContractService` variance checks.
- **Issues:** CSV mapping (`inspectPurchaseCsv`, `previewPurchaseCsv`) requires matching `identityHash` SHA-256 of product fields + unitVersion before loading rows; changing a minor field invalidates supplier mappings. OCR polls asynchronously via manual status reads and has strict single-doc Azure constraints.

### 6.5 Inventory, FEFO, Transfers, & Reconciliation

- **Flow:** Batches created at receipt (`lotVersion: 1`); FEFO deducts earliest valid expiry (`PharmacyInventoryService`); Inter-branch transfers (`PharmacyTransferService` 872L) run `draft -> approved -> in_transit -> closed` with destination batch cloning and optional GST/stock-transfer e-way bill; Physical count (`PharmacyStockReconciliationService`) hashes every product and batch snapshot, requires full count submission under `billing_only` pause.
- **Issues:** All-or-nothing snapshot reconciliation breaks above 20,000 products or 50,000 lots (`MAX_PRODUCTS`, `MAX_LOTS` hard ceiling), with no cycle-counting or shelf/category sectioning. `PharmacyTransferService.ts:127` performs `Organization.findOneAndUpdate(..., { $inc: { __v: 1 } })` **without `{ session }`**, bypassing transaction isolation on the org lock!

### 6.6 Returns, Financial Notes, & Expiry Returns

- **Flow:** Customer returns (`PharmacyReturnService` 840L) enforce Option A GST Credit Note (within Sec 34 window) vs Commercial Credit Note, quarantined vs restock disposition, prorated scheme-free vs billed return units; Supplier purchase returns (`PharmacyPurchaseReturnService` 613L) support linked returns, unlinked expiry returns, and E-Way Bill generation.
- **Issues:** Recomputes entire 5,001-batch history per returned medicine during commit.

### 6.7 Cash Drawers / Tills, Collections, Settlements, & Merchant Gateway

- **Flow:** `CashierDrawerService` (`460L`) manages per-cashier drawers (`open` -> live transactions increment `drawer.revision` -> `close` with cash denomination/variance + SHA-256 `evidenceHash` -> `resolve-variance`). Collections (`PharmacyCollectionService`, `InvoicePaymentService`), customer PDC clear/bounce (`PharmacySettlementService` 876L), and Razorpay payment intents (`PharmacyGatewayService` 150L).
- **Issues:**
  - **Hard 1,000-Transaction Till Limit:** `CashierDrawerService.ts:35` freezes a drawer once `drawer.revision >= 1000`, throwing an error until closed and reopened, creating a bottleneck for busy 24-hour hospital/chain counters.
  - **`drawerLedger` Unbounded-ish Scan:** Loads up to 1,000 `Invoice`s and 1,000 `PharmacyCashEvent`s per drawer summary read/movement/close (`CashierDrawerService.ts:44-45`).
  - **Dual Till Systems:** `cashierShift.ts` (`receipt_report`) still powers `/api/billing/till/*` on `dashboard/billing/page.tsx`, duplicating `CashierShift`.

### 6.8 GST Compliance, Accounting Periods, GSTR-1/3B, & ITC

- **Flow:** `PharmacyComplianceService` (4,018L) + `PharmacyAccountingPeriodService` (1,689L) + `PharmacyItcService` (902L) + `utilities/pharmacyGstr1.ts` (954L) + `utilities/pharmacyGstr3b.ts` (647L). Supports NIC GSP e-Invoice IRN, E-Way Bill JSON/GSP/Manual/Part-B/Extend/Cancel, background reconciliation cron (`complianceReconciliationJob`), GSTR-2B matching, Rule 37 180-day unpaid creditor ITC reversal monitor, monthly period close/reopen/filing acknowledgement, and FY carry-forward.
- **Issues:** Massive over-consolidation in 3 monolithic files totaling **6,609 lines** (Compliance + AccountingPeriod + WholesaleReport) inside the API backend, essentially embedding an entire GST accounting & ERP tax-filing suite inside an operational POS backend.

### 6.9 Hospital IPD, Crash Carts, MAR & Insurance TPA

- **Flow:** `PharmacyIpdService` (851L) manages ward requisitions, issue/dispense, Medication Administration Record (MAR) charting, ward stock returns, discharge reconciliation, and emergency `PharmacyCrashCart` replenishment/consumption; `PharmacyInsuranceService` (348L) computes tariff-based co-pay/disallowed/pre-auth ceiling splits (`quotePharmacyInsuranceSplit`) and creates `Claim` records.
- **Issues:** Tightly embedded into a 964-line subpanel inside general `PharmacyPurchases.tsx` / `PharmacyCounter.tsx` rather than hospital ward/IPD navigation, exposing complex ward controls in pharmacy procurement tabs.

### 6.11 Workflows Cross-Cutting Assessment

- **Why Complexity Exists:** Workflows encode defensive invariants against duplicate financial charges (`CommandReceiptService` + `OperationReceipt`), strict Indian tax/rule compliance (Rule 55 challans, Sec 34 credit notes, Rule 65(11A), Schedule H1/X/NDPS, NIC IRP/EWB), and offline disaster recovery.
- **Necessary vs. Over-Engineered:** ACID `withTransaction`, FEFO lot deduction, Schedule H1/X/NDPS logging, GST credit note boundaries, and `OperationReceipt` idempotency keys are essential. Re-running full validation twice (`quote` then `issue`), locking unrelated entities with `$inc: { __v: 1 }`, running dual till schemas (`drawer` vs `receipt_report`), shipping 6,600+ lines of synchronous GST accounting-period/reporting code inside the API app, and requiring dual browser WebCrypto + manual-JSON SQLite LAN offline setups are over-engineered.
- **Safe Simplifications:** Allow single-round-trip checkout in POS/wholesale (quote on edit/preview only), consolidate onto `CashierDrawerService`, split offline support into one straightforward resilience model, and finish or gate partial Phase 7 workflows (`consignment`, `wave-pick`, `franchise` creation, `specialty` creation).

---

## 7. Frontend Engineering Audit

### 7.1 State Management, Caching, & Request Waterfalls

```mermaid
sequenceDiagram
  participant Browser as Browser / App Shell
  participant Layout as (dashboard)/layout.tsx
  participant Pharm as dashboard/pharmacy/page.tsx
  participant Tab as PharmacyCounter.tsx
  participant Sub as Hooks & Subpanels

  Browser->>Layout: Initial Load
  Layout->>Layout: Providers: checkAuth() (/auth/me)
  par Parallel in Layout after auth
    Layout->>Layout: useWorkflowPreferences (React Query)
    Layout->>Layout: useLocationStore.fetchLocations()
    Layout->>Layout: useModuleStore.fetchModules()
    Layout->>Layout: WorkspaceSubscriptionNotice fetch
  end
  Layout-->>Pharm: Renders PharmacyHome -> PharmacyWorkspace
  Note over Pharm: Calls useLocationStore.fetchLocations() again
  Pharm->>Backend: GET /pharmacy/locations/:id/capabilities (SERIAL!)
  Backend-->>Pharm: capabilities JSON
  par Fires after capabilities resolves
    Pharm->>Backend: GET /medicines?locationId=...&limit=100
    Pharm->>Backend: GET /pharmacy/prescriptions/pending (if viewRxQueue)
    Pharm->>Backend: GET /pharmacy/pickups (if managePickups)
  end
  Pharm-->>Tab: Mounts PharmacyCounter
  par 4 parallel counter startup flows
    Tab->>Backend: GET /pharmacy/locations/:id/counter-availability (+60s/focus/online poll)
    Tab->>Backend: GET /pharmacy/sales/overview?locationId=...
    Tab->>Backend: GET /pharmacy/sales/products (initial browse)
    Tab->>Backend: GET /pharmacy/sales/catalogue (background full-branch sync!)
  end
```

### 7.2 Specific Frontend Engineering Defects (Verified)

1. **Zero React Query Usage in Pharmacy:**
   - Despite `@tanstack/react-query` wrapping the entire app (`providers.tsx:21-31`) and clearing on `auth-logout` / `auth-context-change`, a search across all non-test `.ts`/`.tsx` files proves **0 usages** of `useQuery` or `useMutation` inside `components/pharmacy/`, `lib/pharmacy*`, `services/pharmacy*`, `hooks/usePharmacy*`, or `dashboard/pharmacy/page.tsx`.
   - Every view re-implements `useLatestRead` + `AbortController` + `alive = useRef(true)` + `lock = useRef(false)` + manual `retry` counter integers, preventing cross-tab cache sharing (e.g., switching tabs in `PharmacyNavigation` unmounts/remounts panels and re-fetches `/medicines`, `/parties`, `/reports/catalogue`, `/shipments`, `/till`, etc.).
2. **Capabilities Serial Waterfall (`dashboard/pharmacy/page.tsx`):**
   - Product list, pickup list, and pending prescriptions wait until `GET /pharmacy/locations/:locationId/capabilities` returns before starting, even when `locationId` is already selected in `useLocationStore`.
3. **Aggressive Background Polling & Duplicate Listeners:**
   - `usePharmacyCounterAvailability` (`hooks/usePharmacyCounterAvailability.ts:24-25`) polls `/counter-availability` every **60s** AND on every `window.focus`, `window.online`, and `document.visibilitychange`.
   - `usePharmacyCatalogueSync` (`hooks/usePharmacyCatalogueSync.ts:31`) begins full paginated catalogue synchronization (`GET /pharmacy/sales/catalogue`) 2s after opening the counter whenever 5 minutes have elapsed.
   - `usePharmacyDraft` (`hooks/usePharmacyDraft.ts:18-19`) calls `JSON.stringify(value)` on every render, scheduling an async IndexedDB encrypted write (`JSON.parse(encoded)`) on every single keystroke in the cart discount or quantity field.
4. **Guaranteed Failing Requests (`PharmacyInternationalPanel.tsx:40, 47-57`):**
   - Mounting `PharmacySpecialtyPanel` automatically mounts `PharmacyInternationalPanel`, which calls `GET /pharmacy/international/reports/tax-summary` without checking the organization's `countryCode`, causing an expected HTTP error (`// Expected on IN organizations`) on every India pharmacy visit.
5. **Monolithic UI Components & Duplicated API Clients:**
   - **7 components > 950 lines** (`PharmacyWholesaleSale.tsx` 2,450L, `PharmacyPurchases.tsx` 1,824L, `PharmacyPurchaseOrders.tsx` 1,530L, `PharmacyCustomerFinance.tsx` 1,327L, `PharmacyExternalPrescriptions.tsx` 1,154L, `PharmacyWholesaleQuotation.tsx` 1,033L, `PharmacyCounter.tsx` 1,004L), mixing form validation, modal orchestration, keyboard shortcuts, storage persistence, and fetch state inside single TSX files.
   - Courier API wrappers are duplicated verbatim in both `frontend/src/lib/pharmacyPhase7.ts` and `frontend/src/lib/pharmacyWholesale.ts` (`listCourierShipments`, `createCourierShipment`, `verifyPackShipment`, `handoverShipment`, `resolveShipmentFailure`).
- **Mixed Data Access Layer:** Components mix `src/services/pharmacyPurchase.service.ts`, 30+ `src/lib/pharmacy*.ts` wrappers, and direct `api.get/post(...)` calls inside UI event handlers (`dashboard/pharmacy/page.tsx:839`, `PharmacyProductStockTools.tsx:69`, `PharmacyOfflineCheckoutSettings.tsx:54`).

### 7.3 Frontend Engineering Summary (6-Point Assessment)

- **Why Complexity Exists:** Stale-request race protection (`useLatestRead`), strict financial key pinning (`sessionStorage` + IndexedDB command journals), and incremental additions of 18+ tabs without refactoring `dashboard/pharmacy/page.tsx` led to custom async plumbing inside components.
- **Necessary vs. Over-Engineered:** Preserving idempotency keys across transient network failures and preventing stale responses via abort signals are necessary. Re-inventing query caching without `@tanstack/react-query`, polling `/counter-availability` every 60s/focus/online, re-running `JSON.stringify` + AES encryption per keystroke in `usePharmacyDraft`, and maintaining 15 components over 740 lines (up to 2,450 lines) are over-engineered.
- **Safe Simplifications:** Standardize pharmacy reads/mutations on React Query, delete duplicate courier functions in `pharmacyPhase7.ts` vs `pharmacyWholesale.ts`, debounce draft persistence, push offline state changes over WebSocket instead of polling `/counter-availability`, and decompose `PharmacyWholesaleSale`, `PharmacyPurchases`, `PharmacyCounter`, and `dashboard/pharmacy/page.tsx` into feature slices.
- **Code Evidence:** `frontend/src/components/providers.tsx`, `frontend/src/app/(dashboard)/layout.tsx`, `frontend/src/app/(dashboard)/dashboard/pharmacy/page.tsx`, `frontend/src/components/pharmacy/PharmacyCounter.tsx`, `PharmacyWholesaleSale.tsx`, `PharmacyPurchases.tsx`, `PharmacyInternationalPanel.tsx`, `frontend/src/hooks/usePharmacyCounterAvailability.ts`, `usePharmacyCatalogueSync.ts`, `usePharmacyDraft.ts`, `frontend/src/lib/pharmacyPhase7.ts`, `frontend/src/lib/pharmacyWholesale.ts`.

---

## 8. Backend Engineering Audit

### 8.1 Transaction & Write-Lock Bottlenecks (Verified)

1. **Global `auditPlugin` + Single Per-Org `AuditChainHead` (`db.ts:11`, `auditPlugin.ts`, `AuditTrailService.ts:53-77`):**
   - `mongoose.plugin(auditPlugin)` globally hooks `post("save")`, `post("findOneAndUpdate")`, and `post("findOneAndDelete")` on all 161 models.
   - Whenever any write executes inside an active `withTransaction`, `recordAuditLog` inherits the AsyncLocalStorage transaction session, reads/updates **the single `AuditChainHead` document (`_id: organizationId`)**, and writes an `AuditLog` doc containing the redacted full `doc.toJSON()`.
   - **Impact:** A multi-branch chain with 10 branches or 20 tills cannot finalize bills, admit patients, update stock, or pin locations in parallel without fighting over ONE `AuditChainHead` CAS lock per organization! Furthermore, because `PharmacySaleService` and `CashierDrawerService` perform ~10-25 `.save()` / `.findOneAndUpdate()` calls per checkout, a single checkout appends **dozens of sequential hash-chain audit links** inside one ACID transaction (`51-225` total DB queries per checkout!).
2. **Synthetic Lock Amplification (`$inc: { __v: 1 }`):**
   - `pinActivePharmacyLocation` (`utilities/pharmacyCapability.ts:10-27`) executes `$inc: { __v: 1 }` on `Location` AND `Subscription`. `PharmacySaleService.ts` invokes it **twice** in one transaction (once inside `recordPharmacyCollection` at `PharmacyCollectionService.ts:72`, then again at `PharmacySaleService.ts:155`).
   - `adoptGlobalProduct` (`PharmacyGlobalCatalogueService.ts:65-82`) takes `$inc: { __v: 1 }` locks on `Organization`, `Location`, `Subscription`, and global `PharmacyGlobalProduct`.
   - `PharmacyTransferService.ts:127` calls `Organization.findOneAndUpdate({ _id: scope.organizationId }, { $inc: { __v: 1 } })` **without `{ session }`**, creating a non-transactional audit/lock side effect even if the transaction aborts!
3. **1,000-Revision Drawer Cap & 2,000-Doc Scans (`CashierDrawerService.ts:35,44-45,155`):**
   - Forces frequent till closures in high-volume shops and fetches up to 1,000 `Invoice` + 1,000 `PharmacyCashEvent` rows in memory on read/movement/close.
4. **Over-Partitioned & Oversized Service Layer:**
   - **89 services** range from 13-line single-helper wrappers (`PharmacyReportTypes.ts`, `PharmacySaveTimings.ts`) up to 4,018-line mega-files (`PharmacyComplianceService.ts`), making dependency cycles and duplicated validation (`purchaseScope` vs `checkLocationAccess` vs `requirePharmacyAction`) common.
   - Duplicated inline `getEffectivePermissions(..., true)` checks appear ad hoc inside services (`PharmacyRecallService.ts:41`, `PharmacySpecialtyService.ts:44`, `PharmacyGatewayService.ts:24`, `PharmacyCustomerReminderService.ts:28`, `PharmacyReportService.ts:93`) alongside route middleware.
5. **Index Overhead & Write Amplification:**
   - Heavy index counts across operational collections: `Appointment` (**38 indexes**), `Invoice` (**20 indexes**), `Patient` (**20**), `Notification` (**19**), `ScheduleH1Register` (**13**), `AuditLog` (**11** incl. `{ organizationId: 1, sequence: 1 }` unique), `PharmacyCashEvent` (**11**), `CashierShift` (**10**), `Medicine` (**10**, including 4 large multikey `searchIndex` arrays), `MedicineBatch` (**9**).
6. **Under-Utilized Redis (`utilities/redis.ts`, `permissions.ts`, `tenantRateLimiter.ts`, `websocket.ts`):**
   - Redis handles WebSocket Pub/Sub fan-out, rate limiting (`tenantRateLimiter`, `pharmacyGatewayThrottle`), session revocation tombstones, and role caching, **yet pharmacy endpoints bypass Redis role caching via `requireLive = true`**, and no distributed caching exists for `ModuleRegistry`, `Location` capabilities, `PharmacyTaxProfile`, or product entitlements (`ProductEntitlementService` executes 5 MongoDB queries + SHA-256 hashing on every checked write!).

### 8.2 Backend Engineering Summary (6-Point Assessment)

- **Why Complexity Exists:** Defensive consistency patterns (`$inc: { __v: 1 }` pessimistic locking, global `auditPlugin` tamper-evident log chaining, `requireLive = true` DB role checks, full-lot sum validation) were layered cumulatively without measuring aggregate lock contention or query counts per checkout.
- **Necessary vs. Unnecessarily Complicated:** ACID multi-document transactions for stock + invoice + payment, `OperationReceipt` replay protection, and immutable ledger/audit records are necessary. Synchronous per-save `AuditChainHead` updates across an entire organization, duplicate `pinActivePharmacyLocation` calls, 4,018-line god services, 5,001-batch history reads, and `requireLive = true` Redis bypasses are unnecessarily complex.
- **Safe Simplifications:** Emit one semantic audit event per business operation (outside hot `AuditChainHead` contention), cache resolved org/branch/role context in Redis + AsyncLocalStorage, validate active lots only, split god services by domain, and remove artificial drawer revision caps (`1,000`).

---

## 9. API & Database Request Flows (Verified End-to-End Traces)

### 9.1 Flow A: Issuing a 20-Line Retail POS Sale (`POST /api/pharmacy/sales`)

1. **Frontend (`PharmacyCounter.tsx`):**
   - Pre-flight: `usePharmacyCounterAvailability` (60s poll) + `quoteCounter` (`POST /api/pharmacy/sales/quote` runs full `prepareCounterSale` server-side + returns `quoteHash`).
   - On Confirm: writes encrypted cart draft + frozen command intent in parallel to IndexedDB (`Promise.all`), writes key to `sessionStorage`, then sends `POST /api/pharmacy/sales` with `Idempotency-Key`.
2. **Middleware (`auth.ts`, `moduleGuard.ts`, `pharmacyGuard.ts`):**
   - `authenticate`: JWT verify + `resolveSession` (cached/Redis) + `tenantRateLimiter` (Redis INCR).
   - `requireModule("pharmacy")`: `ModuleRegistry.findOne` (memoized per request).
   - `requirePharmacyStaff` + `requirePharmacyAction("sell")`: `Role.findOne` (`requireLive: true`), `checkLocationAccess` (`Location.findOne`, `OrgMember.findOne`, `Location.find`), `Location.findById` again, `getOrganizationProductEntitlements` (`Organization`, `Subscription`, `SaaSPlan`, `Location`, `SubscriptionPayment`).
3. **Command & Transaction (`CommandReceiptService`, `PharmacySaleService`):**
   - `OperationReceipt.findOne` (outside txn) -> enters `withTransaction`:
   - `OperationReceipt.create` (audit hook -> `AuditChainHead` + `AuditLog`)
   - `claimCashierDrawer` (`CashierShift.findById` + up to 1,000 `Invoice` + 1,000 `PharmacyCashEvent` scan + `findOneAndUpdate` + `AuditLog`)
   - `prepareCounterSale`: loads `Location`, `PharmacyTaxProfile`, `Organization`, `PharmacyParty` (if customer), and **for each of the 20 lines**: queries `Medicine`, queries ALL `MedicineBatch`es (`limit(5001)`), validates all lots & FEFO deductions, saves `Medicine` + `MedicineBatch`(es) + `PharmacyStockMovement` (each firing `auditPlugin` -> `AuditChainHead` + `AuditLog`).
   - `allocatePharmacyInvoiceNumber` (`PharmacyInvoiceNumbering` + `InvoiceSeries` update + `AuditLog`).
   - `Invoice.create` + `PharmacyDispense.create` + `PharmacyParty` `$inc` lock + `pinActivePharmacyLocation` (`Location` + `Subscription` locks) + `recordPharmacyCollection` -> `InvoiceCollectionReceipt` + `PharmacyCashEvent` + `pinActivePharmacyLocation` **(2nd time!)** + `AuditLog.create` (explicit) + `OperationReceipt.updateOne`.
   - **Observed Benchmark Total (`20.json`):** **222-225 MongoDB queries**, `counter_save: 398-423 ms` in isolated development benchmarks before multi-till contention on `AuditChainHead`.

### 9.2 Flow B: App Boot -> Opening Pharmacy POS Workspace

1. `(dashboard)/layout.tsx` waits for `checkAuth` (`/auth/me`) -> triggers 4 concurrent fetches (`useWorkflowPreferences`, `useLocationStore.fetchLocations()`, `useModuleStore.fetchModules()`, `WorkspaceSubscriptionNotice`).
2. `dashboard/pharmacy/page.tsx` renders `PharmacySession` (re-invokes `fetchLocations()`) -> mounts `PharmacyWorkspace` -> **serially** awaits `GET /pharmacy/locations/:id/capabilities` before firing `GET /medicines`, `GET /pharmacy/prescriptions/pending`, and `GET /pharmacy/pickups`.
3. Selecting Counter mounts `PharmacyCounter`, which fires 4 additional requests (`/counter-availability`, `/sales/overview`, `/sales/products`, and paginated `/sales/catalogue` background sync).

### 9.3 Flow C: Adopting a CDCI Global Product & Selling It at POS

1. `POST /api/pharmacy/global-products/:id/adopt` (`PharmacyGlobalCatalogueService.adoptGlobalProduct`):
   - Locks `Organization`, `Location`, `Subscription`, **and** shared `PharmacyGlobalProduct` (`$inc: { __v: 1 }`), then creates a branch `Medicine` (`eligible: false`, missing `taxClassification` and `dispensingReview`) + writes `AuditLog` (`AuditChainHead` lock).
2. Because `eligible === false`, POS blocks sale until an admin with `MANAGE_ORGANIZATION` runs `PUT /api/pharmacy/medicines/:id/dispensing-classification` and `PUT /api/pharmacy/medicines/:id/tax-classification`, each pinning the branch/location in a transaction.
3. Repeat steps 1-2 manually in **every branch** of a multi-branch chain.

---

## 10. Persona Evaluation

| Persona | What Works Well | Major Friction, Blockers & Over-Engineering Impact |
| :--- | :--- | :--- |
| **1. Standalone Medical Shop (Single Branch)** | Quick product modal (`approveForSale`), thermal/receipt print, basic POS shortcuts (`F1-F10`), local cash drawer reconciliation, customer credit tracking. | **Severe Overkill & Setup Friction:** Must configure formal `PharmacyTaxProfile` + structured drug licences + review classifications (`tax` + `dispensing`) before billing; exposed to 18 workspace tabs including IPD/Crash Carts/Consignment/Specialty/Compliance Gateway/Franchise/Offline RSA ceremonies; `pharmacist` & `cashier` built-in roles lack POS/till/purchase permissions; offline mode demands WebCrypto enrollment & persistent storage prompts. |
| **2. Pharmacy Chain (Multi-Branch Retail)** | Inter-branch stock transfer state machine (`draft -> approved -> in_transit -> closed`), location-scoped staff access (`OrgMember.locationAccess`), centralized org modules & RBAC presets. | **Architectural Bottlenecks:** **Zero organization-level catalogue**; every branch must adopt, n-gram index, tax-review, and maintain duplicate `Medicine` records; **global `AuditChainHead` lock per organization** serializes checkouts across *all* branches; owner role preset (`pharmacy_owner`) cannot change branch tax/numbering without `MANAGE_ORGANIZATION`. |
| **3. Hospital Pharmacy (Clinic + IPD + Pharmacy)** | Clinical Rx sealing (`Rule 65(11A)` checks), Schedule H1/X/NDPS registers, IPD ward requisitions, crash carts, MAR tracking, TPA co-pay/ceiling billing split. | **Workflow Split & Lock Contention:** Strict `workspaceProfile` (`"clinic"` vs `"pharmacy"`) forces a binary choice (either clinic queue/IPD integration works or standalone pharmacy onboarding profile applies, while `"pharmacy"` blocks `viewRxQueue`/`dispense`); dispensing locks `Encounter` + `Appointment` + `ClinicalNote`; IPD panel is buried inside `PharmacyPurchases.tsx` instead of hospital clinical workspace; clinic billing uses `/billing/till` (`receipt_report`) while pharmacy uses `/pharmacy/till` (`drawer`). |
| **4. Wholesale Distributor (B2B)** | Deep Indian GST/B2B domain modeling: multi-tier schemes, free-unit GST apportionment, rate contracts, Rule 55 challans, NIC IRP/E-Way Bill, GSTR-1/3B JSON prep, ITC Rule 37 alerts, C&F & EDI data models. | **Monolithic Maintainability & Partial UI:** `PharmacyWholesaleSale.tsx` (2,450L) and 5 giant backend services (7,454L) slow iteration; C&F consignment inward/outward/settlement, dark-store wave-pick, and B2B Pharmarack/Retailio integrations are only partially wired in the UI; 1,000-revision till cap punishes high-volume B2B desks collecting payments. |
| **5. Root Administrator (Platform Owner)** | Clear platform provisioning (`Organization`, `ModuleRegistry`, `SaaSPlan`, commercial quotes with SHA-256 fingerprint), `DatabaseIndexService` drift inspector, CDCI ingestion script. | **Control Blind Spots:** `SaaSPlan.features` toggles shown in `AdminPlanEditor` do nothing on backend; 68 models and 89 services create massive schema/index/audit-trail operational burden (`161` models, `autoIndex` disabled in prod requiring manual `db:indexes`); cross-org global product adoption locks shared `PharmacyGlobalProduct`. |

---

## 11. Prioritized Engineering & Simplification Recommendations

> Every recommendation preserves mandatory **security, tenant/branch isolation, statutory Schedule H/H1/X/NDPS & GST compliance, and ACID financial integrity**.

### Priority P0: Critical Performance, Concurrency & Security Defect Fixes

1. **Decouple `AuditChainHead` Hashing from Synchronous POS / Clinical Transactions:**
   - **Problem:** Global `auditPlugin` + per-org sequential `AuditChainHead` forces every write across all branches to serialize inside ACID transactions (`51-225` queries/sale).
   - **Simplification:** Remove implicit `post("save")` / `post("findOneAndUpdate")` cryptographic chaining from high-frequency operational mutations (`Medicine`, `MedicineBatch`, `Location`, `Subscription`, `PharmacyParty`, `CashierShift`). Keep **explicit, semantic business audit events** (1 event per invoice/dispense/return/stock-adjustment, written to an asynchronous tamper-evident outbox/batch worker or per-branch/sharded stream), cutting checkout writes by >70% and eliminating cross-branch transaction deadlocks.
2. **Eliminate Redundant Lock Amplification (`pinActivePharmacyLocation`, `PharmacyGlobalProduct`, Clinical Encounters):**
   - Remove `$inc: { __v: 1 }` writes on `Location`, `Subscription`, `Organization`, and global `PharmacyGlobalProduct` during read/dispense/adoption flows where an explicit status/revision filter or `findOne({ isActive: true }).session(session)` with snapshot isolation suffices; eliminate the duplicate `pinActivePharmacyLocation` call inside `PharmacySaleService`; add `{ session }` or remove the non-transactional `Organization` lock in `PharmacyTransferService.ts:127`.
3. **Fix RBAC Privilege Leaks & Preset Disconnects (`pharmacyPermissions.ts`, `routes/pharmacy.ts`):**
   - Remove `VIEW_EHR` from `viewStock` and `readRegister` (preventing `lab_tech` from reading H1/X/NDPS registers & stock).
   - Auto-seed `PHARMACY_ROLE_PRESETS` for `"pharmacy"` organizations, add baseline pharmacy POS/till grants to `cashier` and `pharmacist` (or retire conflicting clinic-only defaults on pharmacy workspaces), and replace `checkPermission("MANAGE_ORGANIZATION")` in `configurePharmacyTax` with a unified `manageSettings` / pharmacy-admin authority so `pharmacy_owner` actually works.
   - Add `requireModule("pharmacy")` to `settings`, `tax-profile`, and `capabilities` routes.
4. **Unblock `CashierDrawerService` 1,000-Revision Cap & 5,000-Lot Lifetime Brick Limit:**
   - Remove `drawer.revision >= 1000` artificial halt and use MongoDB aggregation pipelines (`$match` + `$group`) instead of loading 2,000 `Invoice`/`CashEvent` docs into Node memory.
   - Scope `PharmacyInventoryService` batch integrity checks to **active / non-zero / affected lots** instead of `limit(5001)` historical depleted lots on every sale/receipt/return.

### Priority P1: Middleware Caching, Request Waterfalls & Frontend State Unification

5. **Restore Redis-Backed Role & Entitlement Caching + Per-Request Context Memoization:**
   - Remove `requireLive = true` from `pharmacyRequestAllows` (`PharmacyCapabilityService.ts:14`) once Redis generation-invalidation fallback fails closed/short-TTLs cleanly.
   - Consolidate `requireAnyPharmacyAction`, `requirePharmacyAction`, `checkLocationAccess`, `purchaseScope`, and `ProductEntitlementService` into **one AsyncLocalStorage-memoized `resolvePharmacyRequestContext(req, locationId)`**, eliminating 6-12 duplicate auth/org/location/subscription DB queries per HTTP call.
   - Include `retailEnabled` in `Location.ts` `toJSON`.
6. **Adopt React Query Across Pharmacy & Collapse the Boot Waterfall:**
   - Replace custom `useLatestRead` + `AbortController` + `alive` ref boilerplate across pharmacy components with `@tanstack/react-query` hooks (`usePharmacyCapabilities`, `usePharmacyCounterOverview`, `usePharmacyInventory`).
   - Stop `useLocationStore.fetchLocations()` duplication, fetch `/capabilities` in parallel with initial branch reads, remove `usePharmacyCounterAvailability` 60s aggressive polling + focus/visibility storms (push offline ownership transitions over the existing WebSocket channel instead), and guard `PharmacyInternationalPanel` by `organization.countryCode !== "IN"`.
   - Fix `usePharmacyDraft` to debounce IndexedDB persistence instead of `JSON.stringify` + AES encryption on every keystroke.
7. **Consolidate Single-Request POS Checkout & Till APIs:**
   - Keep `/quote` strictly for cart inspection/preview when requested, and let `POST /pharmacy/sales` accept an intent with `expectedTotalPaise` / `confirmationMode: "current_total"` natively without forcing two full `prepareCounterSale` server passes.
   - Deprecate `cashierShift.ts` (`kind: "receipt_report"`) on `/api/billing/till/{summary,close,history}` and unify clinic and pharmacy onto one clean `CashierDrawerService`.

### Priority P2: Catalogue & Data Model Consolidation

8. **Introduce Organization-Level Shared Product Catalogue (`OrgProduct` / `BranchInventory`):**
   - Separate product identity (name, generic, pack hierarchy, barcodes, HSN, tax slab, schedule) at `organizationId` level from per-branch stock/price/batches (`locationId`), stopping `N * branches` duplication of `Medicine` documents, `searchIndex` tokens, and repetitive tax/dispensing review workflows.
   - Collapse `taxClassification` + root `hsnCode`/`gstRate` and `dispensingReview` + root `scheduleType`/`requiresScheduleC` into one authoritative schema block with an audit timestamp, and fix `counterSetupBlockers` to only require `billingSupply` when `inventoryMode === "billing_only"`.
   - Replace 1-3 character in-document `searchIndex` n-grams (4 compound multikey indexes) with normalized >=3-char prefix tokens in a single indexed array (or Atlas Search).
9. **Replace Overloaded `billing_only` Reconciliation Pause:**
   - Add an explicit boolean `Location.pharmacyCapability.stockCountLocked` instead of toggling `enabled: false, inventoryMode: "billing_only"`.

### Priority P3: Offline Simplification, Code Splitting & Feature Pruning

10. **Unify Offline Architecture & Prune Unwired Complexity:**
    - Consolidate the dual browser offline systems (`offline/pharmacy.ts` draft mode vs `pharmacyOfflineCheckout.ts` + `PharmacyLanJournal.ts` manual JSON export/import) into **one single resilience tier** suited to target shops (either lightweight server-validated offline queueing with bounded credit limits, or an Electron/local desktop agent rather than requiring browser persistent storage + manual RSA/ECDSA/SQLite JSON file transfers).
    - Move heavy ERP/statutory tax generation (`PharmacyComplianceService.ts` 4,018L, `PharmacyWholesaleReportService.ts` 1,806L, `PharmacyAccountingPeriodService.ts` 1,689L) into focused domain modules (`compliance/einvoice`, `compliance/ewaybill`, `gst/gstr1`, `gst/gstr3b`, `gst/periods`) and dedicated worker queues (`check:fast` / memory efficiency).
    - Remove or feature-hide backend-only / half-wired modules from general standalone medical shop workflows until complete: C&F consignment (`inward`/`outward`/`settle`), dark-store `wave-pick`, franchise `agreements`/`royalty-summary`, specialty compounding creation, B2B EDI connectors, and `SaaSPlan.features` phantom flags.
    - Split oversized TSX monoliths (`PharmacyWholesaleSale.tsx` 2,450L, `PharmacyPurchases.tsx` 1,824L, `PharmacyPurchaseOrders.tsx` 1,530L, `PharmacyCounter.tsx` 1,004L), delete duplicate courier wrappers in `pharmacyPhase7.ts` vs `pharmacyWholesale.ts`, and replace `"clinic" | "pharmacy"` binary blocking (`workspaceProfile`) with explicit module/capability flags so hospital pharmacies can cleanly run both IPD/clinical queues and pharmacy retail/procurement workflows.

---

## Verified File & Symbol Index

- **Backend Entry & Infra:** [backend/index.ts](file:///d:/Project%20JK/backend/index.ts), [backend/db.ts](file:///d:/Project%20JK/backend/db.ts), [backend/utilities/transaction.ts](file:///d:/Project%20JK/backend/utilities/transaction.ts), [backend/utilities/auditPlugin.ts](file:///d:/Project%20JK/backend/utilities/auditPlugin.ts), [backend/services/AuditTrailService.ts](file:///d:/Project%20JK/backend/services/AuditTrailService.ts), [backend/services/CommandReceiptService.ts](file:///d:/Project%20JK/backend/services/CommandReceiptService.ts), [backend/utilities/redis.ts](file:///d:/Project%20JK/backend/utilities/redis.ts), [backend/services/DatabaseIndexService.ts](file:///d:/Project%20JK/backend/services/DatabaseIndexService.ts)
- **Permissions, Guards & Flags:** [backend/middleware/auth.ts](file:///d:/Project%20JK/backend/middleware/auth.ts), [backend/middleware/pharmacyGuard.ts](file:///d:/Project%20JK/backend/middleware/pharmacyGuard.ts), [backend/middleware/moduleGuard.ts](file:///d:/Project%20JK/backend/middleware/moduleGuard.ts), [backend/utilities/permissions.ts](file:///d:/Project%20JK/backend/utilities/permissions.ts), [backend/utilities/pharmacyPermissions.ts](file:///d:/Project%20JK/backend/utilities/pharmacyPermissions.ts), [backend/utilities/tenant.ts](file:///d:/Project%20JK/backend/utilities/tenant.ts), [backend/services/PharmacyCapabilityService.ts](file:///d:/Project%20JK/backend/services/PharmacyCapabilityService.ts), [backend/services/OrganizationRoleDefaults.ts](file:///d:/Project%20JK/backend/services/OrganizationRoleDefaults.ts), [backend/services/billing/ProductEntitlementService.ts](file:///d:/Project%20JK/backend/services/billing/ProductEntitlementService.ts), [backend/services/billing/SubscriptionService.ts](file:///d:/Project%20JK/backend/services/billing/SubscriptionService.ts), [backend/models/Location.ts](file:///d:/Project%20JK/backend/models/Location.ts), [backend/models/SaaSPlan.ts](file:///d:/Project%20JK/backend/models/SaaSPlan.ts)
- **Catalogue, Search & Inventory:** [backend/models/Medicine.ts](file:///d:/Project%20JK/backend/models/Medicine.ts), [backend/models/MedicineBatch.ts](file:///d:/Project%20JK/backend/models/MedicineBatch.ts), [backend/models/PharmacyGlobalProduct.ts](file:///d:/Project%20JK/backend/models/PharmacyGlobalProduct.ts), [backend/services/PharmacyGlobalCatalogueService.ts](file:///d:/Project%20JK/backend/services/PharmacyGlobalCatalogueService.ts), [backend/services/PharmacyInventoryService.ts](file:///d:/Project%20JK/backend/services/PharmacyInventoryService.ts), [backend/utilities/pharmacySearch.ts](file:///d:/Project%20JK/backend/utilities/pharmacySearch.ts), [backend/utilities/pharmacyCounterProduct.ts](file:///d:/Project%20JK/backend/utilities/pharmacyCounterProduct.ts), [backend/controllers/medicine.ts](file:///d:/Project%20JK/backend/controllers/medicine.ts)
- **Workflows & Benchmarks:** [backend/routes/pharmacy.ts](file:///d:/Project%20JK/backend/routes/pharmacy.ts), [backend/routes/pharmacyPurchases.ts](file:///d:/Project%20JK/backend/routes/pharmacyPurchases.ts), [backend/routes/billing.ts](file:///d:/Project%20JK/backend/routes/billing.ts), [backend/services/PharmacySaleService.ts](file:///d:/Project%20JK/backend/services/PharmacySaleService.ts), [backend/services/CashierDrawerService.ts](file:///d:/Project%20JK/backend/services/CashierDrawerService.ts), [backend/services/PharmacyTransferService.ts](file:///d:/Project%20JK/backend/services/PharmacyTransferService.ts), [backend/services/PharmacyComplianceService.ts](file:///d:/Project%20JK/backend/services/PharmacyComplianceService.ts), [backend/services/PharmacyAccountingPeriodService.ts](file:///d:/Project%20JK/backend/services/PharmacyAccountingPeriodService.ts), [backend/services/PharmacyDeliveryChallanService.ts](file:///d:/Project%20JK/backend/services/PharmacyDeliveryChallanService.ts), [backend/services/PrescriptionDispenseAuthority.ts](file:///d:/Project%20JK/backend/services/PrescriptionDispenseAuthority.ts), [backend/coordinator/PharmacyLanJournal.ts](file:///d:/Project%20JK/backend/coordinator/PharmacyLanJournal.ts), [backend/docs/measurements/pharmacy-development-2026-11/pharmacy-save-benchmark/20.json](file:///d:/Project%20JK/backend/docs/measurements/pharmacy-development-2026-11/pharmacy-save-benchmark/20.json)
- **Frontend:** [frontend/src/components/providers.tsx](file:///d:/Project%20JK/frontend/src/components/providers.tsx), [frontend/src/app/(dashboard)/layout.tsx](file:///d:/Project%20JK/frontend/src/app/(dashboard)/layout.tsx), [frontend/src/app/(dashboard)/dashboard/pharmacy/page.tsx](file:///d:/Project%20JK/frontend/src/app/(dashboard)/dashboard/pharmacy/page.tsx), [frontend/src/components/pharmacy/PharmacyCounter.tsx](file:///d:/Project%20JK/frontend/src/components/pharmacy/PharmacyCounter.tsx), [frontend/src/components/pharmacy/PharmacyWholesaleSale.tsx](file:///d:/Project%20JK/frontend/src/components/pharmacy/PharmacyWholesaleSale.tsx), [frontend/src/components/pharmacy/PharmacyPurchases.tsx](file:///d:/Project%20JK/frontend/src/components/pharmacy/PharmacyPurchases.tsx), [frontend/src/components/pharmacy/PharmacyInternationalPanel.tsx](file:///d:/Project%20JK/frontend/src/components/pharmacy/PharmacyInternationalPanel.tsx), [frontend/src/hooks/usePharmacyCounterAvailability.ts](file:///d:/Project%20JK/frontend/src/hooks/usePharmacyCounterAvailability.ts), [frontend/src/hooks/usePharmacyCatalogueSync.ts](file:///d:/Project%20JK/frontend/src/hooks/usePharmacyCatalogueSync.ts), [frontend/src/hooks/usePharmacyDraft.ts](file:///d:/Project%20JK/frontend/src/hooks/usePharmacyDraft.ts), [frontend/src/lib/pharmacyPhase7.ts](file:///d:/Project%20JK/frontend/src/lib/pharmacyPhase7.ts), [frontend/src/lib/pharmacyWholesale.ts](file:///d:/Project%20JK/frontend/src/lib/pharmacyWholesale.ts), [frontend/src/lib/pharmacyOfflineCheckout.ts](file:///d:/Project%20JK/frontend/src/lib/pharmacyOfflineCheckout.ts), [frontend/src/offline/pharmacy.ts](file:///d:/Project%20JK/frontend/src/offline/pharmacy.ts)

---

## Addendum: RBAC & Authorization Remediation Implemented (2026-12-11)

The audit baseline above remains an unaltered snapshot of the pre-fix state. The following RBAC and authorization fixes were implemented in the existing `Role.permissions[]` architecture without introducing another permission system:

1. **Removed Unintended `VIEW_EHR` Pharmacy Access:**
   - Removed `"VIEW_EHR"` from `PHARMACY_ACTION_GRANTS` (`readFiles`, `viewStock`, `viewRxQueue`, `readRegister`) in `backend/utilities/pharmacyPermissions.ts` and from `pharmacyEntryPermissions` in `frontend/src/lib/pharmacyCapabilities.ts`.
   - Updated `/dashboard/pharmacy` WebSocket subscription gating (`frontend/src/app/(dashboard)/dashboard/pharmacy/page.tsx`) to rely on `capabilities.actions.viewRxQueue` rather than `VIEW_EHR`.
   - `doctor`, `nurse`, `lab_tech`, and custom EHR-only roles receive `403` across pharmacy stock, batches, expiry alerts, prescription queues, retained files, and Schedule H1/X/NDPS registers while retaining clinical EHR/encounter/prescribing workflows.

2. **Fixed Built-in Role Defaults (`pharmacist`, `cashier`, `location_manager`) and Presets:**
   - Updated `PHARMACIST_PERMISSIONS` in `backend/utilities/permissions.ts` to drop `"VIEW_EHR"` and include operational retail POS, collection, customer, purchase, return/refund approval, till, and report permissions alongside dispensing/stock/register grants (without owner settings governance).
   - Updated `CASHIER_PERMISSIONS` to include `PHARMACY_VIEW_STOCK`, `PHARMACY_VIEW_SALES`, `PHARMACY_SELL`, `PHARMACY_COLLECT_PAYMENT`, `PHARMACY_MANAGE_CUSTOMERS`, `PHARMACY_CLOSE_TILL`, and `PHARMACY_MOVE_TILL_CASH` (preserving `VIEW_BILLING`/`MANAGE_BILLING` while keeping `VIEW_EHR`, `PHARMACY_VIEW_COST`, `PHARMACY_VIEW_RX_QUEUE`, and `PHARMACY_EXPORT_REGISTER` denied).
   - Updated `LOCATION_MANAGER_PERMISSIONS` to remove `"VIEW_EHR"` and add branch operational pharmacy, transfer, purchase, POS, till, and wholesale permissions while withholding `PHARMACY_MANAGE_SETTINGS` and `MANAGE_ORGANIZATION`. Also added `"location_manager"` to `BUILT_IN_ROLES` in `backend/controllers/onboarding.ts`.
   - Refined `PHARMACY_ROLE_PRESETS` (`pharmacy_pharmacist`, `pharmacy_stock_manager`, `pharmacy_cashier`, `pharmacy_wholesale_operator`, keeping `pharmacy_owner` and `pharmacy_counter_sales`).

3. **Seeded `PHARMACY_ROLE_PRESETS` Without Overwriting Custom Roles:**
   - Added `seedPharmacyPresetRoles(organizationId, session)` in `backend/services/OrganizationRoleDefaults.ts` using `$setOnInsert` per organization.
   - Invoked during organization provisioning (`OrganizationProvisioningService.ts` when `workspaceProfile === "pharmacy"`) and branch pharmacy enablement (`controllers/pharmacySettings.ts` when `enabled === true`), while skipping any preset recorded in `AuditLog` (`action: "ROLE_DELETED"`) and keeping `GET /api/pharmacy/role-presets` side-effect-free.

4. **Resolved `pharmacy_owner` Restrictions & Multi-Branch Org-Wide Bounds Across Backend & Frontend:**
   - Updated `openingBalances` in `PHARMACY_ACTION_GRANTS`, `configurePharmacyTax` in `backend/routes/pharmacy.ts` (`requirePharmacyAction("manageSettings")`), and inline owner checks in `controllers/pharmacyBarcodes.ts`, `PharmacyComplianceService.ts`, `PharmacyGatewayService.ts`, `PharmacyImportBillingService.ts`, `PharmacyPurchaseDraftService.ts`, `PharmacyRecallService.ts`, `PharmacySaleControlService.ts`, and `PharmacySpecialtyService.ts` to accept `pharmacyRequestAllows(req, "manageSettings")` (`PHARMACY_MANAGE_SETTINGS` | `MANAGE_ORGANIZATION` | `root`).
   - Added branch-scoped `GET /api/pharmacy/locations/:locationId/members` (`controllers/pharmacyDispensing.ts`) so `PharmacyProfessionalReview` and `PharmacyOfflineCheckoutSettings` resolve branch staff for `pharmacy_owner` without needing org-wide `MANAGE_ORGANIZATION` on `/onboarding/organizations/:id/members`.
   - Enforced multi-branch `resolveStaffLocationGrant` / `hasAllOrganizationBranchAccess` bounds on `/api/clinical/ws` (`notifications/websocket.ts`, authorizing `VIEW_EHR` | `PHARMACY_VIEW_RX_QUEUE` | `MANAGE_MEDICINES`), org-wide DPCO ceilings (`PharmacyDpcoService.ts`), merchant gateway credentials (`PharmacyGatewayService.ts`), and recall visibility/notification/closure (`PharmacyRecallService.ts`).
   - Added shared frontend helper `hasPharmacySettingsAccess` (`frontend/src/lib/pharmacyCapabilities.ts`) and updated `PharmacyHome`, `PharmacyCapabilitySettings`, `PharmacyIssuerSettings`, `PharmacyInvoiceNumberingSettings`, `PharmacyOfflineDeviceSettings`, `PharmacySaleControls`, `PharmacyProductReview`, `PharmacyBulkProductReview`, `PharmacyCounter`, `PharmacyPurchases`, `PharmacyGstFilingWorkspace`, `PharmacyPurchaseCsv`, `PharmacyBulkBillingSupplyModal`, and `dashboard/pharmacy/page.tsx`.
   - Organization-level RBAC and SaaS administration (`/api/roles`, `/api/organizations`, `/dashboard/settings`) remain restricted from `pharmacy_owner`.

5. **Fixed Inconsistent Module Guards & Redundant Live Lookups:**
   - Moved `/api/pharmacy/locations/:locationId/stock-reconciliation*` and `/api/pharmacy/locations/:locationId/storefront` in `backend/routes/pharmacy.ts` behind `action("manageSettings")` (enforcing `requireModule("pharmacy")`), while retaining `/capabilities` and `/locations/:locationId/settings` access when the module switch is off.
   - Added request-scoped memoization in `getPharmacyRequestPermissions` (`PharmacyCapabilityService.ts`) using `requestContextStore.getStore()?.memo` and deduplicated `requireAnyPharmacyAction` loops in `backend/middleware/pharmacyGuard.ts`.

6. **Safe Existing-Organization Migration & Audit Fidelity:**
   - Added `migratePharmacyRbacDefaults` (`backend/services/PharmacyRbacMigrationService.ts`) and `backend/scripts/migrate-pharmacy-rbac.ts` supporting dry-run preview and transactional, audited upgrades of unmodified global defaults plus per-organization seeding of missing presets for pharmacy or pharmacy-enabled organizations (preserving custom roles, explicitly emptied roles, and deleted presets; recorded `details.role` alongside `details.roleName` in `controllers/role.ts` so `auditRedaction.ts` does not mask deleted role keys).

7. **Authorization Test Coverage:**
   - Added positive/negative integration suites in `backend/tests/pharmacyRbacFixes.test.ts` and `backend/tests/pharmacyRbacMigration.test.ts`, updated `backend/tests/pharmacyAuthorization.test.ts`, and added frontend tests in `frontend/src/tests/pharmacyRbacFixes.test.tsx` alongside updated `frontend/src/tests/pharmacyWorkspace.test.tsx` and `frontend/src/tests/pharmacyCapabilitySettings.test.tsx`.
