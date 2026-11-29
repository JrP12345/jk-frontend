import { describe, expect, it } from "vitest";
import { parseGs1Qr } from "@/lib/gs1QrParser";

describe("Phase 4 frontend helpers", () => {
  it("parses HRI and raw FNC1 CDSCO Rule 96 GS1 QR payloads", () => {
    const hri = parseGs1Qr("(01)08901234567890(10)BATCH100(17)280915(21)SER99");
    expect(hri.gtin).toBe("08901234567890");
    expect(hri.batchNumber).toBe("BATCH100");
    expect(hri.expiry).toEqual({ precision: "day", value: "2028-09-15" });
    expect(hri.serial).toBe("SER99");

    const fnc1 = parseGs1Qr("010890123456789010B22\x1d1727110021S1");
    expect(fnc1.gtin).toBe("08901234567890");
    expect(fnc1.batchNumber).toBe("B22");
    expect(fnc1.expiry).toEqual({ precision: "month", value: "2027-11" });
    expect(fnc1.serial).toBe("S1");
  });
});
