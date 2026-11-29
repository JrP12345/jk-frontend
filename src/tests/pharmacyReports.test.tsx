import { datePickerInput } from "./datePickerTestUtils";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PharmacyReports } from "@/components/pharmacy/PharmacyReports";
import { ToastProvider } from "@/components/ui";
import { useAuthStore } from "@/store/authStore";
import { readPharmacyReport, downloadReport, readReportChoices, tallyExportKinds } from "@/lib/pharmacyReports";
import { reportFixture, stockReportRow } from "./fixtures/pharmacyReport";
const api = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/lib/api", () => ({ default: api }));
const response = (data: unknown) => ({ data: { data } }), filters = { locationId: "branch", limit: 25, days: 90 };
const mount = () => render(<ToastProvider><PharmacyReports locationId="branch" /></ToastProvider>);
const load = async () => { fireEvent.click(await screen.findByRole("button", { name: "Load report" })); return screen.findByRole("region", { name: "Reviewed report page" }); };
function select(label: string, value: string) { const control = screen.getByLabelText(label); fireEvent.change(control.getAttribute("aria-haspopup") === "dialog" ? datePickerInput(control) : control.getAttribute("role") === "combobox" ? document.getElementById(control.id.replace(/-trigger$/, ""))! : control, { target: { value } }); }
beforeEach(() => {
  useAuthStore.setState({ user: { id: "reporter", name: "Reporter", role: "stock", email: "reporter@example.test", organization_id: "org", permissions: ["PHARMACY_VIEW_REPORTS", "PHARMACY_VIEW_STOCK"] } });
  api.get.mockReset().mockImplementation(async (url: string, config: any) => url === "/pharmacy/reports" ? response({ locationId: "branch", items: [{ kind: "stock", label: "Stock and eligible units" }, { kind: "movements", label: "Stock movements" }] }) : response(reportFixture(url.endsWith("movements") ? "movements" : "stock", "branch", [stockReportRow], { ...config.params, cursor: config.params.cursor || null })));
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn(() => "blob:reviewed-report"), revokeObjectURL: vi.fn() })); vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {}); Object.defineProperty(Element.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
it("accepts CMP-08 and delivery-challan report choices and enables purchase and challan Tally exports", async () => {
  api.get.mockResolvedValueOnce(response({ locationId: "branch", items: [{ kind: "cmp08_summary", label: "CMP-08" }, { kind: "delivery_challans", label: "Rule 55 challans" }] }));
  expect((await readReportChoices("branch")).map(row => row.kind)).toEqual(["cmp08_summary", "delivery_challans"]);
  expect(tallyExportKinds.has("purchases")).toBe(true);
  expect(tallyExportKinds.has("delivery_challans")).toBe(true);
});
it("opens a permitted source report for the overview day without automatically reading financial rows", async () => {
  render(<ToastProvider><PharmacyReports locationId="branch" initial={{ kind: "movements", date: "2026-11-21" }} /></ToastProvider>);
  await screen.findByLabelText("Operational report");
  await waitFor(() => expect(api.get).toHaveBeenCalledOnce());
  expect(datePickerInput(screen.getByLabelText("Report dates"))).toHaveValue("2026-11-21 to 2026-11-21");
  fireEvent.click(screen.getByRole("button", { name: "Load report" })); await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2));
  expect(api.get.mock.calls[1][0]).toBe("/pharmacy/reports/movements"); expect(api.get.mock.calls[1][1].params).toMatchObject({ startDate: "2026-11-21", endDate: "2026-11-21" });
  fireEvent.click(screen.getByRole("button", { name: /^Report dates/ }));
  const dialog = screen.getByRole("dialog", { name: "Choose Report dates" });
  const dayButton = (dateStr: string) => new Date(`${dateStr}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", year: "numeric", month: "long", day: "numeric" });
  fireEvent.click(within(dialog).getByRole("button", { name: dayButton("2026-11-15"), exact: true }));
  fireEvent.click(within(dialog).getByRole("button", { name: dayButton("2026-11-20"), exact: true }));
  fireEvent.click(screen.getByRole("button", { name: "Load report" })); await waitFor(() => expect(api.get).toHaveBeenCalledTimes(3));
  expect(api.get.mock.calls[2][1].params).toMatchObject({ startDate: "2026-11-15", endDate: "2026-11-20" });
});
it("loads current stock velocity using the selected observation window without period-date fields", async () => {
  api.get.mockImplementation(async (url: string, config: any) => url === "/pharmacy/reports" ? response({ locationId: "branch", items: [{ kind: "stock_velocity", label: "Stock movement and slow-moving analysis" }] }) : response(reportFixture("stock_velocity", "branch", [{ ...stockReportRow, dispensedUnits: 2, estimatedCoverDays: 360, activity: "Slow: at least 90 days estimated cover" }], { ...config.params, cursor: null })));
  mount(); await screen.findByLabelText("Report elapsed-day window"); expect(screen.queryByLabelText("Report dates")).not.toBeInTheDocument(); select("Report elapsed-day window", "180"); await load(); expect(api.get.mock.calls[1][0]).toBe("/pharmacy/reports/stock_velocity"); expect(api.get.mock.calls[1][1].params).toMatchObject({ days: 180 }); expect(api.get.mock.calls[1][1].params.startDate).toBeUndefined();
});
it("loads only allowed report choices and clearly labels source page scope and unknown cells", async () => {
  mount(); expect(await screen.findByLabelText("Operational report")).toBeInTheDocument(); expect(api.get).toHaveBeenCalledOnce(); const region = await load(); expect(within(region).getByText("Sample medicine")).toBeInTheDocument(); expect(within(region).getByText(/Amount subtotals cover this page only/)).toBeInTheDocument(); expect(screen.queryByText("Captured stock cost")).not.toBeInTheDocument();
});
it("clears stale rows when a filter changes and ignores an earlier slow report", async () => {
  let finish!: (value: unknown) => void; mount(); await load(); const original = api.get.getMockImplementation()!; api.get.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; })); fireEvent.click(screen.getByRole("button", { name: "Load report" })); await waitFor(() => expect(api.get).toHaveBeenCalledTimes(3));
  select("Operational report", "movements"); expect(screen.queryByText("Sample medicine")).not.toBeInTheDocument(); await act(async () => { finish(response(reportFixture("stock"))); }); expect(screen.queryByText("Sample medicine")).not.toBeInTheDocument(); api.get.mockImplementation(original); await load(); expect(screen.getByText("Sample medicine")).toBeInTheDocument();
});
it("paginates source cursors and keeps a filtered empty page distinct from a complete empty result", async () => {
  const original = api.get.getMockImplementation()!; api.get.mockImplementation(async (url: string, config: any) => url === "/pharmacy/reports" ? original(url, config) : response(reportFixture("stock", "branch", config.params.cursor ? [{ ...stockReportRow, id: "later", product: "Later source product" }] : [], { scanned: 25, cursor: config.params.cursor || null, nextCursor: config.params.cursor ? null : "b".repeat(24) })));
  mount(); await load(); expect(screen.getByText("No matches on this source page. Continue to the next page.")).toBeInTheDocument(); fireEvent.click(screen.getByRole("button", { name: "Next report page" })); await screen.findByText("Later source product"); expect(api.get.mock.calls.at(-1)?.[1].params.cursor).toBe("b".repeat(24));
});
it("downloads only the reviewed page and checks the returned digest without another financial mutation", async () => {
  mount(); await load(); api.get.mockResolvedValueOnce({ data: new Blob(["source,amount\r\n"], { type: "text/csv" }), headers: { "content-type": "text/csv; charset=utf-8", "x-report-digest": "a".repeat(64) } }); fireEvent.click(screen.getByRole("button", { name: "Export reviewed page CSV" })); await waitFor(() => expect(URL.createObjectURL).toHaveBeenCalledOnce()); expect(api.get.mock.calls.at(-1)?.[1]).toMatchObject({ params: { ...filters, expectedDigest: "a".repeat(64) }, responseType: "blob" }); expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:reviewed-report");
});
it("shows a changed-source export rejection, keeps the reviewed data and permits refresh", async () => {
  mount(); await load(); api.get.mockRejectedValueOnce({ response: { data: { message: "Report changed; reload and review this page before exporting" } } }); fireEvent.click(screen.getByRole("button", { name: "Export reviewed page CSV" })); await screen.findByText("Report changed; reload and review this page before exporting"); expect(URL.createObjectURL).not.toHaveBeenCalled(); expect(screen.getByText("Sample medicine")).toBeInTheDocument();
});
it("ignores late export results after authorization changes", async () => {
  let finish!: (value: unknown) => void; mount(); await load(); api.get.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; })); fireEvent.click(screen.getByRole("button", { name: "Export reviewed page CSV" })); await waitFor(() => expect(api.get).toHaveBeenCalledTimes(3)); act(() => useAuthStore.setState({ user: { ...useAuthStore.getState().user!, permissions: [] } }));
  await act(async () => { finish({ data: new Blob(["sensitive source"], { type: "text/csv" }), headers: { "content-type": "text/csv", "x-report-digest": "a".repeat(64) } }); }); expect(URL.createObjectURL).not.toHaveBeenCalled(); expect(screen.queryByText("Sample medicine")).not.toBeInTheDocument();
});
it("shows an access failure as unavailable and supports an explicit retry", async () => {
  api.get.mockRejectedValueOnce(new Error("Synthetic report access unavailable")); mount(); await screen.findByText("Synthetic report access unavailable"); expect(screen.queryByRole("button", { name: "Load report" })).not.toBeInTheDocument(); fireEvent.click(screen.getByRole("button", { name: "Recheck report access" })); await screen.findByRole("button", { name: "Load report" });
});
it("rejects mismatched scope, malformed columns and inconsistent monetary subtotals", async () => {
  api.get.mockResolvedValueOnce(response(reportFixture("stock", "other"))); await expect(readPharmacyReport("stock", filters)).rejects.toThrow(/branch/);
  api.get.mockResolvedValueOnce(response(reportFixture("stock", "branch", [stockReportRow], { columns: [{ key: "constructor", label: "Unsafe", format: "text" }] }))); await expect(readPharmacyReport("stock", filters)).rejects.toThrow(/column/);
  api.get.mockResolvedValueOnce(response(reportFixture("stock", "branch", [{ id: "value", amountPaise: 101 }], { columns: [{ key: "amountPaise", label: "Known value", format: "paise" }], totals: { amountPaise: 100 } }))); await expect(readPharmacyReport("stock", filters)).rejects.toThrow(/subtotal/);
  api.get.mockResolvedValueOnce({ data: new Blob(["not reviewed"]), headers: { "content-type": "text/csv", "x-report-digest": "b".repeat(64) } }); await expect(downloadReport(reportFixture("stock"), filters)).rejects.toThrow(/reviewed report/);
});
it("renders large exact paise and unknown costs without a floating-point cent loss or invented zero", async () => {
  api.get.mockImplementation(async (url: string) => url === "/pharmacy/reports" ? response({ locationId: "branch", items: [{ kind: "valuation", label: "Captured stock cost" }] }) : response(reportFixture("valuation", "branch", [{ id: "known", amountPaise: Number.MAX_SAFE_INTEGER }, { id: "unknown", amountPaise: null }], { columns: [{ key: "amountPaise", label: "Remaining cost (INR)", format: "paise" }], totals: { amountPaise: null } })));
  mount(); await load(); expect(screen.getByText("₹9,00,71,99,25,47,409.91")).toBeInTheDocument(); expect(screen.getAllByText("Needs review")).toHaveLength(2);
});

it("loads a complete result through its distinct endpoint and refuses a partial response labelled complete", async () => {
  mount(); await screen.findByRole("button", { name: "Load complete report" });
  api.get.mockResolvedValueOnce(response(reportFixture("stock", "branch", [stockReportRow], { totalScope: "complete", nextCursor: null })));
  fireEvent.click(screen.getByRole("button", { name: "Load complete report" }));
  await screen.findByText(/Complete result and totals from one snapshot/);
  expect(api.get.mock.calls.at(-1)?.[0]).toBe("/pharmacy/reports/stock/complete"); expect(screen.getByRole("button", { name: "Export complete reviewed CSV" })).toBeInTheDocument();
  api.get.mockResolvedValueOnce(response(reportFixture("stock", "branch", [stockReportRow], { totalScope: "complete", nextCursor: "b".repeat(24) })));
  await expect(readPharmacyReport("stock", filters, undefined, true)).rejects.toThrow(/unreviewed source/);
});

it("filters GSTR-1 HSN summary by wholesale channel and GST rate and omits dates on receivables_ageing", async () => {
  api.get.mockImplementation(async (url: string, config: any) => {
    if (url === "/pharmacy/reports") {
      return response({
        locationId: "branch",
        items: [
          { kind: "gstr1_hsn", label: "GSTR-1 Table 12 HSN summary (B2B / B2C)" },
          { kind: "receivables_ageing", label: "Wholesale receivables ageing" },
        ],
      });
    }
    if (url.endsWith("gstr1_hsn")) {
      return response(
        reportFixture(
          "gstr1_hsn",
          "branch",
          [{ id: "B2B:3004:TBS:1200", segment: "B2B", hsnCode: "3004", uqc: "TBS", gstRate: "12%", taxablePaise: 15600 }],
          {
            ...config.params,
            scanned: 120,
            cursor: null,
            columns: [
              { key: "segment", label: "Segment", format: "text" },
              { key: "hsnCode", label: "HSN", format: "text" },
              { key: "uqc", label: "UQC", format: "text" },
              { key: "gstRate", label: "GST %", format: "text" },
              { key: "taxablePaise", label: "Net taxable (INR)", format: "paise" },
            ],
            totals: { taxablePaise: 15600 },
          }
        )
      );
    }
    return response(
      reportFixture(
        "receivables_ageing",
        "branch",
        [{ id: "cust-1", customer: "Deccan Distributors", duePaise: 3820 }],
        {
          ...config.params,
          cursor: null,
          columns: [
            { key: "customer", label: "Customer", format: "text" },
            { key: "duePaise", label: "Total due (INR)", format: "paise" },
          ],
          totals: { duePaise: 3820 },
        }
      )
    );
  });

  mount();
  await screen.findByLabelText("Sales channel");
  select("Sales channel", "wholesale");
  select("GST rate filter", "12");
  const region = await load();
  expect(api.get.mock.calls.at(-1)?.[0]).toBe("/pharmacy/reports/gstr1_hsn");
  expect(api.get.mock.calls.at(-1)?.[1].params).toMatchObject({ channel: "wholesale", gstRate: 12 });
  expect(within(region).getByText("3004")).toBeInTheDocument();

  select("Operational report", "receivables_ageing");
  expect(screen.queryByLabelText("Report dates")).not.toBeInTheDocument();
  await load();
  expect(api.get.mock.calls.at(-1)?.[0]).toBe("/pharmacy/reports/receivables_ageing");
  expect(api.get.mock.calls.at(-1)?.[1].params.startDate).toBeUndefined();
});
