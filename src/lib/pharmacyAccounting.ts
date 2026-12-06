import api from "./api";

export interface TaxHeadBreakdown {
  igstPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  utgstPaise: number;
  totalPaise?: number;
  cessPaise?: number;
}

export interface Gstr3bTaxBucket {
  taxablePaise: number;
  igstPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  utgstPaise: number;
  cessPaise: number;
}

export interface Gstr3bPreparationResponse {
  periodKey?: string;
  financialYear: string;
  startDate: string;
  endDate: string;
  periodStatus: "open" | "closed" | "reopened";
  statutoryFilingStatus: "preparation_only" | "acknowledgement_recorded";
  filingAckNo?: string;
  filedAt?: string;
  filingNotes?: string;
  disclaimer: string;
  openingCreditSource: string;
  openingCreditLedger: TaxHeadBreakdown;
  gstr3b: {
    gstin: string;
    fp: string;
    startDate: string;
    endDate: string;
    table3_1: {
      a_outwardTaxable: Gstr3bTaxBucket;
      b_outwardZeroRated: Gstr3bTaxBucket;
      c_outwardNilExempt: Gstr3bTaxBucket;
      d_inwardRcm: Gstr3bTaxBucket;
      e_nonGstOutward: Gstr3bTaxBucket;
    };
    table3_2: Array<{
      placeOfSupplyCode: string;
      placeOfSupplyName: string;
      unregisteredInterstateTaxablePaise: number;
      unregisteredInterstateIgstPaise: number;
      compositionTaxablePaise: number;
      compositionIgstPaise: number;
      uinTaxablePaise: number;
      uinIgstPaise: number;
    }>;
    table4: {
      a_itcAvailable: {
        a1_importGoods: TaxHeadBreakdown;
        a2_importServices: TaxHeadBreakdown;
        a3_inwardRcm: TaxHeadBreakdown;
        a4_isd: TaxHeadBreakdown;
        a5_allOtherItc: TaxHeadBreakdown;
        total: TaxHeadBreakdown;
      };
      b_itcReversed: {
        b1_permanentSec17_5_Rule42_43: TaxHeadBreakdown;
        b2_temporaryRule37_Mismatch: TaxHeadBreakdown;
        total: TaxHeadBreakdown;
      };
      c_netItcAvailable: TaxHeadBreakdown;
      d_otherDetails: {
        d1_reclaimedRule37: TaxHeadBreakdown;
        d2_ineligibleSec16_4_Pos: TaxHeadBreakdown;
      };
      gstr2bCoverage: {
        matched2bTaxPaise: number;
        mismatched2bTaxPaise: number;
        pending2bTaxPaise: number;
      };
    };
    table5: {
      interstateExemptNilPaise: number;
      intrastateExemptNilPaise: number;
      nonGstPaise: number;
    };
    table6_1: {
      forwardLiability: TaxHeadBreakdown;
      rcmCashLiability: TaxHeadBreakdown;
      openingCreditLedger: TaxHeadBreakdown;
      periodNetItc: TaxHeadBreakdown;
      availableCreditPool: TaxHeadBreakdown;
      itcUtilized: {
        igstPaidByIgst: number;
        igstPaidByCgst: number;
        igstPaidBySgstUtgst: number;
        cgstPaidByIgst: number;
        cgstPaidByCgst: number;
        sgstUtgstPaidByIgst: number;
        sgstUtgstPaidBySgstUtgst: number;
        cessPaidByCess: number;
        totalItcUtilizedPaise: number;
      };
      cashPayableForward: TaxHeadBreakdown;
      cashPayableTotal: TaxHeadBreakdown;
      closingCreditLedger: TaxHeadBreakdown;
      setOffPolicyNote: string;
    };
    warnings: string[];
  };
}

export interface GstAndFinanceReconciliationResponse {
  periodKey?: string;
  financialYear: string;
  startDate: string;
  endDate: string;
  periodStatus: "open" | "closed" | "reopened";
  statutoryFilingStatus: "preparation_only" | "acknowledgement_recorded";
  outwardCrossCheck: {
    activeInvoicesCount: number;
    cancelledInvoicesCount: number;
    optionAReturnSuppliesCount: number;
    grossSalesTaxablePaise: number;
    grossSalesTaxPaise: number;
    gstNotesNetTaxableDeltaPaise: number;
    gstNotesNetTaxDeltaPaise: number;
    netBookOutwardTaxablePaise: number;
    netBookOutwardTaxPaise: number;
    gstr1Summary: {
      b2bCount: number;
      b2clCount: number;
      b2csBuckets: number;
      cdnrCount: number;
      cdnurCount: number;
      totalOutwardTaxablePaise: number;
      totalOutwardTaxPaise: number;
    };
    gstr3bSummary: {
      outwardTaxablePaise: number;
      outwardTaxPaise: number;
      rcmTaxPaise: number;
      netItcPaise: number;
      cashPayableTotalPaise: number;
      matched2bTaxPaise: number;
      mismatched2bTaxPaise: number;
      pending2bTaxPaise: number;
    } | null;
    commercialNotesCount: number;
    commercialNotesTotalPaise: number;
  };
  inwardCrossCheck: {
    postedPurchasesCount: number;
    purchaseTaxablePaise: number;
    purchaseTaxPaise: number;
    itcEntriesCount: number;
    rule37AtRiskCount: number;
    rule37AtRiskPayablePaise: number;
  };
  collectionsAndTillCheck: {
    counterCollectedPaise: number;
    tenderTotals: Record<string, number>;
    settlementInflowPaise: number;
    settlementOutflowPaise: number;
    periodDrawersCount: number;
    openPeriodDrawersCount: number;
    unresolvedVarianceDrawersCount: number;
    pendingGatewayIntentsCount: number;
  };
  complianceExceptions: {
    missingIrnNumbers: string[];
    pendingEwbNumbers: string[];
    sec31OverdueChallansCount: number;
    sec31OverdueChallanNumbers: string[];
  };
  readinessIssues: Array<{
    severity: "blocker" | "warning";
    code: string;
    title: string;
    detail: string;
    count?: number;
  }>;
}

export interface AccountingPeriodRecord {
  id: string;
  periodType: "gst_month" | "financial_year";
  periodKey: string;
  financialYear: string;
  startDate: string;
  endDate: string;
  status: "open" | "closed" | "reopened";
  revision: number;
  statutoryFilingStatus: "preparation_only" | "acknowledgement_recorded";
  filingAckNo?: string;
  filedAt?: string;
  filingNotes?: string;
  closedAt?: string;
  closedByName?: string;
  closingSnapshot?: {
    outwardTaxablePaise: number;
    outwardTaxPaise: number;
    netItcPaise: number;
    netCashTaxPayable?: TaxHeadBreakdown;
    closingCreditLedger?: TaxHeadBreakdown;
    customerReceivablesPaise: number;
    customerAdvancesPaise: number;
    supplierPayablesPaise: number;
    closingDrawerCashPaise: number;
    stockValuationPaise: number;
    postCloseAdjustmentsCount: number;
    carriedForwardToFy?: string;
  };
  fyOpeningLedger?: {
    broughtForwardFromFy: string;
    openingDate: string;
    openingCreditLedger: TaxHeadBreakdown;
    customerReceivablesPaise: number;
    customerAdvancesPaise: number;
    unabsorbedCreditsPaise: number;
    supplierPayablesPaise: number;
    closingDrawerCashPaise: number;
    stockValuationPaise: number;
  };
  reopenHistory: Array<{
    reopenedAt: string;
    reopenedByName: string;
    authorizedBy: string;
    authorizationReference: string;
    reason: string;
    relockedAt?: string;
    postCloseAdjustmentsCount: number;
  }>;
}

export interface FyCarryForwardResult {
  dryRun: boolean;
  closingFinancialYear: string;
  openingFinancialYear: string;
  doubleCountingGuardNotice: string;
  closingSnapshot: NonNullable<AccountingPeriodRecord["closingSnapshot"]>;
  fyOpeningLedger: NonNullable<AccountingPeriodRecord["fyOpeningLedger"]> & {
    customerBalances: Array<{ partyId: string; partyName: string; gstin?: string; duePaise: number; advancePaise: number; unabsorbedCreditPaise: number }>;
    supplierBalances: Array<{ partyId: string; partyName: string; gstin?: string; duePaise: number; pendingCreditPaise: number }>;
  };
}

export async function fetchGstr3bPreparation(
  params: { locationId: string; periodKey?: string; startDate?: string; endDate?: string },
  signal?: AbortSignal,
): Promise<Gstr3bPreparationResponse> {
  const res = await api.get<{ data: Gstr3bPreparationResponse }>("/pharmacy/gst/gstr3b", { params, signal });
  return res.data.data;
}

export async function downloadGstr3bJson(params: { locationId: string; periodKey?: string; startDate?: string; endDate?: string }) {
  const response = await api.post("/pharmacy/gst/gstr3b/export", params, { responseType: "blob" });
  const disposition = String((response.headers as Record<string, unknown> | undefined)?.["content-disposition"] || "");
  const matched = /filename="([^"]+)"/.exec(disposition);
  return {
    blob: response.data instanceof Blob ? response.data : new Blob([response.data], { type: "application/json" }),
    filename: matched?.[1] || `GSTR3B_PREP_${params.periodKey || params.endDate || "period"}.json`,
  };
}

export async function downloadGstr3bTallyXml(params: {
  locationId: string;
  periodKey?: string;
  startDate?: string;
  endDate?: string;
  companyName?: string;
  ledgers?: Record<string, string>;
}) {
  const response = await api.post("/pharmacy/gst/gstr3b/tally-export", params, { responseType: "blob" });
  const disposition = String((response.headers as Record<string, unknown> | undefined)?.["content-disposition"] || "");
  const matched = /filename="([^"]+)"/.exec(disposition);
  return {
    blob: response.data instanceof Blob ? response.data : new Blob([response.data], { type: "application/xml" }),
    filename: matched?.[1] || `pharmacy-gstr3b-${params.periodKey || params.endDate || "period"}-tally.xml`,
  };
}

export async function fetchGstReconciliation(
  params: { locationId: string; periodKey?: string; startDate?: string; endDate?: string },
  signal?: AbortSignal,
): Promise<GstAndFinanceReconciliationResponse> {
  const res = await api.get<{ data: GstAndFinanceReconciliationResponse }>("/pharmacy/gst/reconciliation", { params, signal });
  return res.data.data;
}

export async function fetchAccountingPeriods(locationId: string, signal?: AbortSignal): Promise<AccountingPeriodRecord[]> {
  const res = await api.get<{ data: { periods: AccountingPeriodRecord[] } }>("/pharmacy/accounting/periods", {
    params: { locationId },
    signal,
  });
  return res.data.data.periods || [];
}

export async function closeGstPeriod(body: { locationId: string; periodKey: string; notes?: string }): Promise<AccountingPeriodRecord> {
  const res = await api.post<{ data: AccountingPeriodRecord }>("/pharmacy/accounting/periods/close", body);
  return res.data.data;
}

export async function reopenGstPeriod(
  periodKey: string,
  body: {
    locationId: string;
    periodType?: "gst_month" | "financial_year";
    authorizedBy: string;
    authorizationReference: string;
    reason: string;
  },
): Promise<AccountingPeriodRecord> {
  const res = await api.post<{ data: AccountingPeriodRecord }>(`/pharmacy/accounting/periods/${encodeURIComponent(periodKey)}/reopen`, body);
  return res.data.data;
}

export async function recordGstFilingAck(
  periodKey: string,
  body: { locationId: string; acknowledgementNumber: string; filedAt?: string; notes?: string },
): Promise<AccountingPeriodRecord> {
  const res = await api.post<{ data: AccountingPeriodRecord }>(`/pharmacy/accounting/periods/${encodeURIComponent(periodKey)}/filing-ack`, body);
  return res.data.data;
}

export async function closeAndCarryForwardFy(body: {
  locationId: string;
  financialYear: string;
  nextFinancialYear?: string;
  dryRun?: boolean;
}): Promise<FyCarryForwardResult> {
  const res = await api.post<{ data: FyCarryForwardResult }>("/pharmacy/accounting/fy/close-carry-forward", body);
  return res.data.data;
}
