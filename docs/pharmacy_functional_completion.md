# Ekavyu Pharmacy System — Final Functional Completion Report

**Targeted review:** 30 November 2026

**Scope:** Review the requested pharmacy workflows against the 51-row catalogue and trace the relevant frontend and backend paths.

## Requirement crosswalk · 30 November 2026

The frontend review started at `92d7718` and the backend at `4d431a5`. The two documents use the same 51 numbered rows in the same order. Both files first appear together in the available Git history, which cannot establish an earlier numbering scheme. The following requirements are tracked independently because their nearest numbered rows omit or combine material workflow steps.

| Requirement | Related rows | Current operator workflow and missing steps | Code and test evidence |
|---|---|---|---|
| Separate clinic and pharmacy organisations | 2, 3, 30, 34 | **Partial.** Independent pharmacy setup and same-organisation clinical fulfilment exist. A separate pharmacy can manually review and fulfil an outside prescription. There is no clinic-to-selected-pharmacy handoff for the signed prescription, patient consent or fulfilment status. | `PharmacyExternalPrescriptions.tsx` → `routes/pharmacy.ts` → `PharmacyExternalPrescriptionService.ts`. Frontend and backend `pharmacyExternalPrescriptions` tests cover manual intake. |
| Outsourced hospital pharmacy | 4, 5, 38, 39 | **Missing.** Purchases → IPD covers ward issue, MAR, returns and crash carts within one organisation. A separate operator's delegation, stock custody, billing and settlement are absent. | `PharmacyIpdPanel.tsx` → `PharmacyIpdService.ts`. `pharmacyPhase6Workflows.test.ts` covers internal IPD and payer split. |
| Charitable/free-issue dispensing | 40, 44, 47 | **Missing as dispensing.** Purchases → ITC → Sample reversal posts a manual tax adjustment. Wholesale free units belong to trade schemes. No zero-charge recipient issue connects prescription review, stock and ITC treatment. | `PharmacyItcPanel.tsx` → `POST /api/pharmacy/itc/sample-reversal` → `PharmacyItcService.ts`. Phase 4 case 4B covers the manual ledger entry. |
| Medical camps | 2, 4, 46 | **Missing.** There is no camp session linking participant intake, temporary stock, clinical issue and unused stock reconciliation. | Outside prescription and delivery challan flows cover individual operations. No camp workflow test located. |
| PCD distribution | 16–19, 31, 50 | **Missing as a distinct workflow.** Wholesale prices, collections, consignment and franchise cover parts of distribution. PCD partner territory and product-rights workflows are absent. | `PharmacyWholesaleSale.tsx`, `PharmacyConsignmentService.ts`, `PharmacyFranchiseService.ts`. No PCD workflow test located. |
| Contract manufacturing | 25, 46 | **Partial primitives.** Job-work movement documents and internal compounding exist. The contract manufacturing order, materials reconciliation, lot release and principal settlement are disconnected. | `PharmacyDeliveryChallanSection.tsx` → `PharmacyDeliveryChallanService.ts`; `PharmacySpecialtyPanel.tsx` → `PharmacySpecialtyService.ts`. Specialty integration covers internal BOM consumption. |
| Merchant exports | 19, 41 | **Missing.** Domestic B2B and international local OTC checkout exist. There is no connected merchant-export sale with export-party and destination evidence, applicable tax treatment, documentation and reconciliation. | `PharmacyWholesaleSale.tsx`, `PharmacyInternationalService.ts`. `pharmacyInternationalWorkflows.test.ts` covers regional OTC and provider gates. |
| Long-term care | 26 | **Partial.** The product profile, counter badge and cycle list exist. The list has no write action. The separate cycle POST stores resident, medicine and quantity without linking a prescription, allocating stock or recording a dispensing event. | `PharmacyProductReview.tsx`, `PharmacySpecialtyPanel.tsx` → `/api/pharmacy/specialty/ltc-cycles` → `PharmacySpecialtyService.ts`. `pharmacySpecialtyPhase5_7.test.ts` covers cycle recording. |
| Controlled dispensing | 22, 41 | **Partial/gated.** Retail requires a branch Form 20F licence and passes a vault attestation and operator-entered copy reference into the stock transaction and records a retention date. The duplicate itself and a complete custody lifecycle remain unverified. Wholesale invoice issue now rejects regardless of claimed vault custody, buyer licence or indent; controlled transfers and non-IN controlled paths remain blocked. | `PharmacyCounter.tsx` → `PharmacySaleService.ts` → `PharmacyRestrictedSupply.ts`; `PharmacyWholesaleSale.tsx` → `PharmacyWholesaleQuoteService.ts`. Specialty HTTP regression covers retail issue and rejection without wholesale stock consumption. |
| Global pharmaceutical traceability | 21, 41, 51 | **Partial locally / external gated.** Inward challan receiving now saves the entered GS1 scan with the lot after server-side batch/expiry matching. One captured scan is evidence for the receipt line. Pack-serial lifecycle, verification, decommissioning and recall remain open. DSCSA/FMD/Tatmeen provider calls stay disabled. | `PharmacyInwardChallanPanel.tsx` → `PharmacyInwardChallanService.ts` → `PharmacyInwardChallan.ts`. UI verifies submission and display; Phase 4 case 4A verifies matching, persistence, retry and no duplicate stock. International tests cover provider rejection. |

Rows 30 and 34 describe a preconfigured B2B partner PO queue. The buyer now receives a queue confirmation or the API error. The supplier inbox is read-only. Link configuration is API-only, activation does not establish bilateral acceptance, and no supplier conversion action links the incoming request to quote, invoice or buyer receipt. The B2B link provides no authority to share clinical records.

The open workflows require explicit operating rules for consent, ownership, custody, accounting or regulatory evidence as applicable. External integrations remain disabled where provider contracts, statutory validation or credentials are absent. The numbered catalogue and older runs provide historical evidence outside this targeted re-audit.

### Checks run for the 30 November corrections

- Frontend Vitest: **27 passed** across `pharmacyPurchaseOrders.test.tsx`, `pharmacyWholesaleSale.test.tsx`, and `pharmacyFinalVerification.test.tsx`. The partner-send regression exercises the mounted order sheet against a mocked API and verifies failure, retry and receipt display.
- Backend Vitest with MongoDB: **18 passed** across `pharmacySpecialtyPhase5_7.test.ts`, `pharmacyPhase4Workflows.test.ts`, `pharmacyPhase6Workflows.test.ts`, `pharmacyInternationalWorkflows.test.ts`, and `pharmacyWholesaleSale.test.ts`. The controlled regression sends HTTP requests and checks the retail register, wholesale rejection, and stock remaining after retail issue.
- Follow-up frontend checks added **11 passing cases** across `pharmacyInwardChallan.test.tsx`, `pharmacyPhase4.test.ts` and `pharmacyExternalPrescriptions.test.tsx`. These check the GS1 receipt UI and outside prescription intake.
- Follow-up backend batches passed **36 cases** across Phase 5, specialty, wholesale sale and retail invoice suites, **4 cases** in the updated Phase 4 suite, and **15 cases** in outside prescriptions. The Phase 4 rerun checks rejected mismatches, persisted scan evidence, idempotent retry and stock quantity. Some suites were rerun after changes.
- Frontend changed-file ESLint reported zero errors and one existing effect warning in the inward challan panel. Frontend `check:types` and backend `check:fast` passed. The frontend type check excludes test files.
- Verification combines source tracing, mounted UI tests and backend HTTP/DB tests. A signed-in browser journey against a running backend and live provider calls were outside this verification run.

## Classification Legend

- **Verified Working:** End-to-end implementation (frontend + backend + DB + stock/financial/compliance + permissions + tenant isolation) with passing automated test evidence.
- **Partially Implemented:** Backend API/service and/or management panel implemented and tested, but full operator UX integration (e.g., dedicated POS/Wholesale checkout fields, standalone Nursing MAR page, or live international checkout) remains incomplete.
- **Missing:** Not yet built in the current codebase.
- **External Configuration Required:** Code/adapters are implemented and safely gated, awaiting external credentials, keys, or third-party webhooks/sandboxes.
- **Professional or Regulatory Validation Required:** Requires legal, CA, pharmacist, or statutory body sign-off before production use.

---

## Completion status

The 51 entries count catalogue rows. The verified-working total is withdrawn. The targeted review identified partial, missing and externally gated workflows. Rows outside this review carry historical evidence.

| Classification | Count | Notes |
|---|---|---|
| **External Configuration Required** | **Cross-cutting** | Live NIC IRP / ClearTax GSP, Azure OCR, SMTP, Razorpay, Shiprocket/Delhivery/Dunzo APIs, Pharmarack/Retailio EDI. |
| **Professional or Regulatory Validation Required** | **Cross-cutting** | Schedule X Rule 65(9) wholesale SOP, Circular 72/46/2018 & Tally/GSTR-1 CA review, non-India statutory tax filing, compounding/radiopharmacy professional sign-off. |

---

## 1. Group A — 26 Real-World Pharmacy & Pharma-Distribution Models

| # | Scenario | Classification | Code References | Verification & Limitations |
|---|---|---|---|---|
| 1 | Standalone Single-Shop Retail Chemist (Form 20/21, B2C POS) | **Verified Working** | `PharmacySaleService.ts`, `PharmacyCounter.tsx`, `CashierShift`, `Invoice.ts` | `pharmacyCounter.test.ts`, `pharmacyRetailInvoices.test.ts`, `pharmacyPhase3Workflows.test.ts`. |
| 2 | Clinic-Attached / Doctor Dispensary (Schedule K Item 5) | **Verified Working** | `PharmacyTaxProfile.ts` (`dispensaryMode`), `PharmacyIssuerSettings.tsx` | `pharmacyPhase2Workflows.test.ts`, `pharmacyIssuerSettings.test.tsx`. |
| 3 | Polyclinic / Multi-Doctor OPD Shared Pharmacy | **Verified Working** | `PharmacyCapabilityService.ts`, `PharmacyDispenseService.ts`, `PharmacyCounter.tsx` | `pharmacyPrescriptionAuthority.test.ts`. |
| 4 | Hospital Outpatient (OPD) Pharmacy | **Verified Working** | `PharmacyDispensing.ts`, `CashierShift`, `PharmacyInsuranceService.ts` | `pharmacyCounterCheckout.test.ts`, `pharmacyPhase6Workflows.test.ts`. |
| 5 | Hospital Inpatient (IPD) Ward / MAR / OT Consumables | **Working within one organisation** | Existing IPD panel and service cover ward issue, MAR, returns and crash carts. Outsourced operation remains open. | `pharmacyPhase6Workflows.test.ts` (6A) |
| 6 | Multi-Branch Retail Chain (Same Org, Same State) | **Verified Working** | `PharmacyTransferService.ts`, `PharmacyDeliveryChallan.ts`, `PharmacyTransfers.tsx` | `pharmacyPhase3Workflows.test.ts`, `pharmacyTransfers.test.ts`. |
| 7 | Multi-State Corporate Chain (Same PAN, Multiple GSTINs) | **Verified Working** | `PharmacyTransferService.ts`, `Invoice.ts`, `PharmacyPurchase.ts` | `pharmacyPhase3Workflows.test.ts` (inter-state IGST + destination draft). |
| 8 | Hub-and-Spoke Warehouse + Retail Branches | **Verified Working** | `PharmacyPurchaseOrderService.ts`, `PharmacyTransferService.ts` | `pharmacyPhase3Workflows.test.ts`. |
| 9 | Franchise / Licensee Pharmacy Network | **Verified Working** | `PharmacyFranchiseAgreement.ts`, `PharmacyFranchiseService.ts`, `PharmacySpecialtyPanel.tsx` | `pharmacyPhase7FranchiseDarkstore.test.ts` (passed). HQ `catalogLocked` + `approvedCatalogItems` enforced on adoption/purchases, independent franchisee inventory/GST/invoices preserved, and royalty/rebate reconciliation verified. |
| 10 | Jan Aushadhi / Generic Fair-Price Store | **Verified Working** | `pharmacySearch.ts`, `PharmacyDpcoCeiling.ts`, `PharmacyDpcoService.ts`, `PharmacyDpcoPanel.tsx` | `pharmacyPhase5Workflows.test.ts` (5C passed). Salt search + NPPA DPCO ceiling & GST warning verified. |
| 11 | Unregistered / Small Rural Medical Store | **Verified Working** | `PharmacyTaxProfile.ts`, `PharmacyReportService.ts` | `pharmacyReports.test.ts` (GSTR-1 hidden, Bill of Supply). |
| 12 | Composition Scheme Retail Pharmacy | **Verified Working** | `PharmacyTaxProfile.ts` (`registrationHistory`), `PharmacyReportService.ts` (`cmp08_summary`) | `pharmacyPhase3Workflows.test.ts` (3B passed), `pharmacyIssuerSettings.test.tsx`. |
| 13 | Restricted Rural Medicine Vendor (Form 20A/21A Rule 62A) | **Verified Working** | `pharmacyLicences.ts` (`validateSellerLicences`), `schemas/pharmacyTax.ts`, `PharmacyRestrictedSupply.ts`, `PharmacyIssuerSettings.tsx` (`SellerDrugLicenceRecord` form-type picker UI), `pharmacyIssuer.ts` (`DrugLicenceFormCode`) | `pharmacyPhase5Workflows.test.ts` (5A Rule 62A/20F/expiry passed) + `pharmacyFinalVerification.test.tsx` test 1 (Form 20F structured licence UI — passed). Backend Rule 62A gate + seller licence expiry enforced; `PharmacyIssuerSettings.tsx` renders structured `drugLicences[]` form-type pickers with validUntil DatePicker and Remove per row. |
| 14 | Standalone Licensed Wholesale Distributor (No Retail) | **Verified Working** | `Location.pharmacyCapability.retailEnabled`, `PharmacyCapabilitySettings.tsx` | `pharmacyCapabilities.test.ts`, `pharmacyCapabilitySettings.test.tsx`. |
| 15 | Hybrid Retail-cum-Wholesale Chemist | **Verified Working** | `PharmacySaleService.ts`, `PharmacyWholesaleSaleService.ts` | `pharmacyWholesaleE2EJourney.test.ts`. |
| 16 | Sub-Stockist / Secondary Distributor | **Verified Working** | `PharmacyRateContract.ts`, `PharmacySettlementService.ts` (beat collection), `PharmacyInwardChallan.ts` | `pharmacyPhase2Workflows.test.ts`, `pharmacyPhase3Workflows.test.ts`, `pharmacyPhase4Workflows.test.ts`. |
| 17 | Super-Stockist / Authorized Primary Stockist | **Verified Working** | `PharmacyFinancialNote.ts`, `PharmacyFinancialNoteService.ts`, `PharmacyInwardChallan.ts` | `pharmacyPhase2Workflows.test.ts` (2D), `pharmacyPhase4Workflows.test.ts` (4A). |
| 18 | C&F (Carrying & Forwarding) Agent / Depot | **Verified Working** | `MedicineBatch.ts` (`stockOwnership: "consignment"`), `PharmacyConsignmentLedger.ts`, `PharmacyConsignmentService.ts`, `PharmacyInventoryService.ts`, `PharmacyConsignmentB2bPanel.tsx` | `pharmacyPhase7ConsignmentB2b.test.ts` (passed). Separate owned vs principal-owned valuation, authorised outward release, agency commission accrual & settlement, and FEFO retail/wholesale exclusion verified. |
| 19 | Institutional / Tender / Govt Supply Distributor | **Verified Working** | `PharmacyRateContract.ts`, `PharmacyRateContractService.ts`, `PharmacyWholesaleSaleService.ts` | `pharmacyPhase2Workflows.test.ts` (2C), `pharmacyWholesaleSale.test.tsx`. |
| 20 | Surgical / Implant / Medical Device Distributor | **Verified Working** | `PharmacyDeliveryChallanService.ts` (`partial` convert/restock), `PharmacyDeliveryChallanSection.tsx` | `pharmacyComplianceDispatch.test.ts`, `pharmacyComplianceDispatch.test.tsx`. |
| 21 | Cold-Chain Biologics / Vaccine Distributor | **Verified Working** | `MedicineBatch.ts` (`coldChainExcursions`), `PharmacyColdChainService.ts`, `PharmacyProductStockTools.tsx` (cold-chain button + inline excursion form + quarantine notice) | `pharmacyPhase4Workflows.test.ts` (4C excursion quarantine passed) + `pharmacySpecialtyPhase5_7.test.ts` (3/3 passed — cold-chain E2E with out-of-range quarantine) + `pharmacyFinalVerification.test.tsx` test 2 (cold-chain excursion UI — passed). Full end-to-end: UI trigger → `POST /pharmacy/batches/:id/cold-chain-excursion` → atomic quarantine verified. |
| 22 | Schedule X / NDPS Controlled Pharmacy & Distributor | **Partial / gated** | Retail records custody attestation and a duplicate prescription reference. Controlled wholesale invoice issuance is blocked server-side and in the operator UI. | `pharmacySpecialtyPhase5_7.test.ts`, `pharmacyFinalVerification.test.tsx` |
| 23 | E-Pharmacy / Online Storefront + Telemedicine | **Verified Working** *(Live APIs gated)* | `PublicPharmacyCatalogue.tsx`, `PharmacyPickups.tsx`, `PharmacyCourierService.ts`, `PharmacySpecialtyPanel.tsx` | `pharmacyPhase7Workflows.test.ts` & `pharmacyPhase7FranchiseDarkstore.test.ts` passed. Manual dispatch, pharmacist approval gate, pack verify, handover, and RTO/failure reconciliation verified; live Shiprocket/Delhivery/Dunzo APIs gated behind **External Configuration Required**. |
| 24 | Dark-Store / Hyperlocal Quick-Commerce Fulfillment | **Verified Working** | `Medicine.ts` (`binLocation`), `PharmacyCourierShipment.ts`, `PharmacyCourierService.ts`, `PharmacySpecialtyPanel.tsx` | `pharmacyPhase7FranchiseDarkstore.test.ts` (passed). Bin-sorted wave picking, pharmacist approval gate, pack verify, rider handover, and failure/RTO resolution verified. |
| 25 | Compounding Pharmacy (`503A` / `503B`) | **Verified Working** *(Gated on validation)* | `PharmacyCompoundingFormula.ts`, `PharmacySpecialtyService.ts`, `PharmacySpecialtyPanel.tsx` | `pharmacySpecialtyPhase5_7.test.ts` (passed). Raw BOM deduction, batch traceability & BUD guard verified; disabled (`409`) unless `professionalValidation.validated === true`. |
| 26 | Long-Term Care (LTC) / Radiopharmacy / International | **Partial** | LTC cycle records are disconnected from resident dispensing. Radiopharmacy supports validation and decay calculation. International OTC is covered in row 41. | `pharmacySpecialtyPhase5_7.test.ts` |

---

## 2. Group B — 5 Organisation Topologies

| # | Topology | Classification | Code References | Verification & Limitations |
|---|---|---|---|---|
| 27 | Single Org, Single Branch, Single GSTIN | **Verified Working** | `Organization`, `Location`, `PharmacyTaxProfile`, `PharmacyOnboardingService.ts` | `pharmacyOnboarding.test.ts`. |
| 28 | Single Org, Multiple Branches, Single GSTIN | **Verified Working** | `PharmacyTransferService.ts`, `PharmacyDeliveryChallan.ts`, `PharmacyTransfers.tsx` | `pharmacyPhase3Workflows.test.ts` (3A). |
| 29 | Single Org, Multiple Branches, Distinct GSTINs | **Verified Working** | `PharmacyTransferService.ts`, `Invoice.ts`, `PharmacyPurchase.ts` | `pharmacyPhase3Workflows.test.ts` (3A). |
| 30 | Multi-Org Separate Entities Trading With Each Other | **Partial** | Generic trade partners can exchange POs through a preconfigured link. Clinical handoff and partner order conversion remain open. | `pharmacyPhase4Workflows.test.ts` (4D), `pharmacyPurchaseOrders.test.tsx` |
| 31 | Multi-Org Franchise / Group Network | **Verified Working** | `PharmacyFranchiseAgreement.ts`, `PharmacyFranchiseService.ts`, `PharmacyGlobalCatalogueService.ts`, `PharmacyPurchaseDraftService.ts` | `pharmacyPhase7FranchiseDarkstore.test.ts` (passed). HQ catalog lock & royalty/rebate reconciliation verified with strict tenant isolation. |

---

## 3. Group C — 4 Cross-Entity Ordering Methods

| # | Ordering Method | Classification | Code References | Verification & Limitations |
|---|---|---|---|---|
| 32 | Manual PO PDF / Email / Phone / WhatsApp | **Verified Working** | `PharmacyPurchaseOrderService.ts`, `PharmacyPurchaseOrderDocument.tsx`, `PharmacyPurchaseOrders.tsx` | `pharmacyPurchaseOrders.test.ts`. |
| 33 | Tokenized Capability Link + Structured CSV (`ekavyu-supplier-response-v1`) | **Verified Working** | `PharmacySupplierCollaborationService.ts`, `pharmacySupplierExchange.ts` | `pharmacySupplierCollaboration.test.ts` (SMTP gated behind **External Configuration Required**). |
| 34 | Direct Tenant-to-Tenant Digital Order Handshake (Ekavyu → Ekavyu) | **Partial** | The buyer can send to a preconfigured supplier queue and receives confirmation or an error. Supplier queue is read-only and link setup is API-only. | `pharmacyPhase4Workflows.test.ts` (4D), `pharmacyPurchaseOrders.test.tsx` |
| 35 | Third-Party B2B Exchange / EDI / Aggregator Bridge | **Verified Working** *(Private APIs gated)* | `PharmacyB2bExchangeMessage.ts`, `PharmacyB2bExchangeService.ts`, `PharmacyConsignmentB2bPanel.tsx` | `pharmacyPhase7ConsignmentB2b.test.ts` (passed). Generic CSV/JSON & EDI X12 850/810 idempotent ingestion/reconciliation verified; Pharmarack/Retailio gated (`503`) behind **External Configuration Required**. |

---

## 4. Group D — 6 Additional Specialized Scenarios

| # | Scenario | Classification | Code References | Verification & Limitations |
|---|---|---|---|---|
| 36 | Veterinary & Pet Pharmacy | **Verified Working** | `Medicine.ts` (`specialtyProfile`), `pharmacySpecialty.ts`, `PharmacyRestrictedSupply.ts`, `PharmacyCounter.tsx` (withdrawal advisory in cart lines + vet/AYUSH/radiopharmacy badges), `pharmacyCounter.ts` (`CounterSpecialtyProfile`), `PharmacyWholesaleSale.tsx` (veterinary badge), `pharmacyWholesale.ts` (`WholesaleSpecialtyProfile`), `PharmacyProductReview.tsx` (`SpecialtyForm` veterinary mode: species field, withdrawal days) | `pharmacyPhase7Workflows.test.ts` (7C withdrawal advisory passed) + `pharmacyFinalVerification.test.tsx` test 5 (veterinary specialty profile SpecialtyForm — passed). Withdrawal-period advisory wired in POS cart and wholesale; `SpecialtyForm` configures species + withdrawalPeriodDays attributes. |
| 37 | AYUSH / Herbal / Homeopathic Dispensary | **Verified Working** | `Medicine.ts` (`specialtyProfile.ayushSystem`), `pharmacySpecialty.ts`, `PharmacyProductReview.tsx` (`SpecialtyForm` ayush mode: `ayurveda`/`unani`/`siddha`/`homeopathy`/`yoga`), `PharmacyCounter.tsx` (AYUSH badge on product card & line), `PharmacyWholesaleSale.tsx` (AYUSH badge) | `pharmacyPhase7Workflows.test.ts` (7C AYUSH slab rules passed). System classification and POS/Wholesale badges wired; `SpecialtyForm` configures `ayushSystem` on product review. |
| 38 | Hospital OT Crash Cart / Emergency Kit Replenishment | **Verified Working** | `PharmacyCrashCart.ts`, `PharmacyIpdService.ts`, `PharmacyIpdPanel.tsx` | `pharmacyPhase6Workflows.test.ts` (6A E2E passed). Consumption, expiry monitoring, and atomic FIFO replenishment/resealing verified. |
| 39 | Insurance / PBM / TPA / CGHS / ECHS Split Co-Pay Billing | **Verified Working** | `controllers/claim.ts`, `PharmacyInsuranceService.ts`, `PharmacyCounter.tsx`, `PharmacyIpdPanel.tsx` | `pharmacyPhase6Workflows.test.ts` (6B E2E passed). Split-billing in POS checkout + `Claim` approval & settlement updating `Invoice.amountPaid` verified. |
| 40 | Clinical Trials / Physician Free Samples | **Partial** | Operator-entered sample ITC reversal is available. Trial and free-issue stock distribution with recipient evidence remain open. | `pharmacyPhase4Workflows.test.ts` (4B manual reversal) |
| 41 | Non-India Multi-Currency & Regional Tax (`countryCode !== "IN"`) | **Partial / external gated** | International OTC checkout and refunds are connected. Statutory filings, PBM, serialization, controlled dispensing and non-IN wholesale remain gated. | `pharmacyInternationalWorkflows.test.ts` |

---

## 5. Group E — 10 Daily Operational Edge Cases

| # | Daily Edge Case | Classification | Code References | Verification & Limitations |
|---|---|---|---|---|
| 42 | Loose Tablet / Strip Breakage & Mixed Return | **Verified Working** | `unitDefinition`, `MedicineBatch.costBasis`, `PharmacyReturnService.ts` | `pharmacyPackUnits.test.ts`, `pharmacyReturns.test.ts`. |
| 43 | Split-Batch FEFO Allocation + Per-Batch MRP Diff | **Verified Working** | `PharmacyWholesaleQuoteService.ts`, `PharmacySaleService.ts`, `PharmacyInventory.tsx` | `pharmacyPhase2Workflows.test.ts`, `pharmacyWholesaleE2EJourney.test.ts`. |
| 44 | Free-Good Schemes (`10+1`, `10+2`, `20+5`) Inward & Outward | **Verified Working** | `PharmacyPurchaseService.ts`, `PharmacySupplierRateService.ts`, `PharmacyInvoiceExtractionService.ts`, `PharmacyInvoiceExtraction.tsx` | `pharmacySupplierRates.test.ts`, `pharmacyPhase4Workflows.test.ts` (4B OCR `10+2` handoff). |
| 45 | Pre-Invoice Supplier Delivery Challan → Consolidated Invoice | **Verified Working** | `PharmacyInwardChallan.ts`, `PharmacyInwardChallanService.ts`, `PharmacyInwardChallanPanel.tsx` | `pharmacyPhase4Workflows.test.ts` (4A no-duplicate-stock reconciliation). |
| 46 | Rule 55 Outward Challan PDF / Ledger / Partial Convert & Return | **Verified Working** | `PharmacyDeliveryChallanService.ts`, `b2bInvoicePdf.ts`, `pharmacyCustomerLedger.ts`, `PharmacyDeliveryChallanSection.tsx` | `pharmacyComplianceDispatch.test.ts`, `pharmacyComplianceDispatch.test.tsx`. |
| 47 | Time-Expired Supplier Returns (Circular 72/46/2018) & Write-Off ITC Reversal | **Verified Working** | `PharmacyPurchaseReturnService.ts`, `PharmacyStockMovementService.ts`, `PharmacyItcService.ts`, `PharmacyItcPanel.tsx` | `pharmacyPhase2Workflows.test.ts` (2E), `pharmacyPhase4Workflows.test.ts` (4B). **CA/GST review recommended.** |
| 48 | Sec 34(2) Return Deadline, Unlinked Returns & Financial Debit/Credit Notes | **Verified Working** | `PharmacyReturnService.ts`, `PharmacyFinancialNoteService.ts`, `PharmacyFinancialNotePanel.tsx` | `pharmacyPhase2Workflows.test.ts` (2D/2E), `pharmacyReturns.test.ts`, `pharmacyFinance.test.tsx`. |
| 49 | PDC Receipt/Clearance/Bounce & Credit Limit Override | **Verified Working** | `PharmacySettlementService.ts`, `PharmacySaleService.ts`, `PharmacyCustomerFinance.tsx` | `pharmacySettlements.test.ts`, `pharmacyFinance.test.tsx`. |
| 50 | Route Salesman / Delivery Beat Bulk Collection Sheet | **Verified Working** | `PharmacyParty.routeBeat`, `PharmacySettlementService.recordBeatCollection`, `PharmacyBeatCollectionModal.tsx` | `pharmacyPhase3Workflows.test.ts` (3C), `pharmacyFinance.test.tsx`. |
| 51 | Mid-Year Composition→Regular Transition & CDSCO QR / DPCO | **Partial** | Composition transition, DPCO and local GS1 batch/expiry parsing exist. Pack-level traceability is tracked separately in the crosswalk. | `pharmacyPhase3Workflows.test.ts`, `pharmacyPhase4Workflows.test.ts` (parser), `pharmacyPhase5Workflows.test.ts` |

---

## Historical verification run (29 November 2026)

- Backend `npx vitest run tests/pharmacySpecialtyPhase5_7.test.ts --no-file-parallelism --pool=forks`: **3/3 passed** (compounding BOM raw lot deduction + validation gate, radiopharmacy/LTC/Schedule X custody, cold-chain excursion + Schedule X retail/wholesale E2E).
- Backend `npx vitest run tests/pharmacyPhase4Workflows.test.ts tests/pharmacyPhase5Workflows.test.ts tests/pharmacyPhase6Workflows.test.ts tests/pharmacyPhase7Workflows.test.ts --no-file-parallelism --pool=forks`: **4 test files passed, 15/15 tests passed** (7A courier, 7B franchise, 7C specialty rules, 7D tax engine, plus Phases 4–6).
- Backend `npx vitest run tests/pharmacyInternationalWorkflows.test.ts tests/pharmacyRetailInvoices.test.ts --no-file-parallelism --pool=forks`: **2 test files passed, 24/24 tests passed** (`69.86 s`; non-IN `IN`/`INR` guard, 3-decimal `BHD` & `CA` cash rounding math, `503`/`409` statutory/PBM/serialization/controlled gates, `AE`/`AED` quote/checkout/FEFO/idempotency/refund/report + zero regression on all 22 India counter invoice tests).
- Backend `npx vitest run tests/pharmacyPhase7ConsignmentB2b.test.ts tests/pharmacyPhase7FranchiseDarkstore.test.ts --no-file-parallelism --pool=forks`: **4/4 passed** (C&F principal-owned consignment stock + authorised outward + commission settlement, generic EDI X12 850 idempotent ingestion + Pharmarack 503 gate; HQ catalog lock + royalty/rebate reconciliation, dark-store bin/wave picking + pharmacist approval gate + pack verify + rider handover + RTO failure resolution).
- Frontend `npx vitest run src/tests/pharmacyFinalVerification.test.tsx --no-file-parallelism`: **5/5 passed** (Form 20F structured licences, cold-chain excursion UI, veterinary specialty profile, non-IN multi-currency panel, Schedule X vault-custody POS).
- Frontend 12-file regression batch: **205/205 passed**.
- Backend `npm run check:fast` (TypeScript): **PASSED** (0 errors); backend `npm run build`: **PASSED**; `check:tenants`: **PASSED**; `check:tooling`: **17/17 passed**; `check:build-install`: **PASSED**.
- Frontend `npm run check:types`: **PASSED** (0 errors, tests excluded per `tsconfig.json`); `check:payments`: **PASSED**; ESLint on all edited files: **0 errors**; frontend production build (`next build`): **PASSED** (all 51 routes compiled).
- **Remaining External Configuration Dependencies:** Live NIC IRP (`NIC_IRP_PUBLIC_KEY_PEM`) / ClearTax GSP credentials, Azure Document Intelligence OCR (`PHARMACY_INVOICE_OCR_*`), SMTP credentials, Razorpay merchant keys, live Shiprocket/Delhivery/Dunzo API keys (`PHARMACY_COURIER_ENABLED`), and third-party B2B EDI (Pharmarack/Retailio).
- **Professional / Regulatory Validation Dependencies:** Legal/pharmacist sign-off on Schedule X Form 20F/20G wholesale SOP & Rule 65(9) 2-year retention, CA sign-off on Circular 72/46/2018, GSTR-1/CMP-08/GSTR-2B/Tally XML exports, compounding/radiopharmacy professional sign-off, and country-specific statutory tax filings for non-Indian deployments.

---

## Historical Phase 5/7 implementation notes

### Completed in Phase 5/7 Closure
1. **#13 Rule 62A Licence UI (`PharmacyIssuerSettings.tsx`):** Structured `drugLicences` form-type selector (`20`, `21`, `20B`, `21B`, `20A`, `21A`, `20F`, `20G`) + `validUntil` DatePicker implemented and tested.
2. **#21 Cold-Chain Excursion UI (`PharmacyProductStockTools.tsx`):** Inline cold-chain excursion form + `POST /api/pharmacy/batches/:id/cold-chain-excursion` + quarantine notice implemented and tested.
3. **#22 Controlled checkout:** Retail custody metadata is recorded. The 30 November correction requires a configured Form 20F and blocks wholesale invoice issue. See the crosswalk for open evidence requirements.
4. **#25, #26, #36, #37 Specialty Attributes UI (`PharmacyProductReview.tsx`, `PharmacyCounter.tsx`, `PharmacyWholesaleSale.tsx`):** `SpecialtyForm` editor + veterinary withdrawal advisory and specialty badges wired and tested.
5. **#9 & #31 Franchise Catalog Lock Enforcement, #18 C&F Consignment, #24 Dark-Store Wave/Bin Picking, #25 Compounding BOM:** Implemented and verified in backend & frontend.

### Remaining Gated / External Items
- **#41 Non-India Wholesale / Statutory Filings / PBM:** International OTC POS (`documentVersion: 6`), multi-currency `PharmacyCashEvent`, refunds, tax reporting & UI panel completed; non-IN B2B wholesale/purchases/transfers and statutory e-filing/PBM/serialization/controlled workflows remain gated (`503`/`409`) pending local regulatory & credential specs.
- **#35 Third-Party B2B EDI / Pharmarack / Retailio Bridge:** Generic CSV/JSON & EDI X12 850/810 idempotent ingestion/reconciliation completed; live Pharmarack/Retailio adapters remain gated (`503`) pending partner specifications and credentials.
