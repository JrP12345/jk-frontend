import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { zipSync, strToU8, unzipSync, strFromU8 } from "fflate";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const groups = [
  ["Toilet soap", "34011190", "A1", [
    ["Dettol Original Soap 100 g", 40], ["Dettol Skincare Soap 100 g", 42],
    ["Lifebuoy Total 10 Soap 125 g", 38], ["Lux Soft Touch Soap 100 g", 35],
    ["Lux Velvet Touch Soap 100 g", 38], ["Santoor Sandal and Turmeric Soap 100 g", 38],
    ["Santoor Sandal and Almond Milk Soap 100 g", 40], ["Pears Pure and Gentle Soap 100 g", 65],
    ["Cinthol Original Soap 100 g", 42], ["Godrej No.1 Sandal and Turmeric Soap 100 g", 30],
    ["Hamam Neem Soap 100 g", 40], ["Medimix Classic Soap 125 g", 55],
  ]],
  ["Shampoo", "33051090", "A2", [
    ["Clinic Plus Strong and Long Shampoo 80 ml", 55], ["Clinic Plus Strong and Long Shampoo 175 ml", 105],
    ["Sunsilk Stunning Black Shine Shampoo 80 ml", 65], ["Sunsilk Lusciously Thick and Long Shampoo 180 ml", 135],
    ["Dove Daily Shine Shampoo 80 ml", 75], ["Dove Daily Shine Shampoo 180 ml", 155],
    ["Pantene Silky Smooth Care Shampoo 180 ml", 165], ["Head and Shoulders Smooth and Silky Shampoo 180 ml", 185],
    ["Tresemme Keratin Smooth Shampoo 185 ml", 195], ["L'Oreal Paris Total Repair 5 Shampoo 180 ml", 185],
    ["Himalaya Gentle Daily Care Shampoo 100 ml", 85], ["Vatika Health Shampoo 180 ml", 145],
  ]],
  ["Toothpaste", "33061020", "B1", [
    ["Colgate Strong Teeth Toothpaste 100 g", 65], ["Colgate Strong Teeth Toothpaste 200 g", 115],
    ["Colgate MaxFresh Red Gel Toothpaste 80 g", 65], ["Colgate MaxFresh Blue Gel Toothpaste 150 g", 110],
    ["Colgate Total Toothpaste 120 g", 135], ["Pepsodent Germicheck Toothpaste 100 g", 60],
    ["Pepsodent Germicheck Toothpaste 200 g", 110], ["Closeup Everfresh Red Hot Toothpaste 80 g", 65],
    ["Closeup Everfresh Red Hot Toothpaste 150 g", 110], ["Dabur Red Toothpaste 100 g", 65],
    ["Dabur Meswak Toothpaste 100 g", 70], ["Himalaya Complete Care Toothpaste 80 g", 60],
  ]],
  ["Toothbrush", "96032100", "B2", [
    ["Colgate Super Flexi Soft Toothbrush Single", 25], ["Colgate Super Flexi Medium Toothbrush Single", 25],
    ["Colgate ZigZag Soft Toothbrush Single", 45], ["Colgate ZigZag Medium Toothbrush Single", 45],
    ["Colgate Gentle Sensitive Toothbrush Single", 70], ["Colgate SlimSoft Toothbrush Single", 80],
    ["Colgate Kids Toothbrush 2-5 Years Single", 55], ["Colgate Kids Toothbrush 6-9 Years Single", 65],
    ["Oral-B Shiny Clean Soft Toothbrush Single", 30], ["Oral-B Shiny Clean Medium Toothbrush Single", 30],
    ["Oral-B Pro-Health Soft Toothbrush Single", 80], ["Pepsodent Expert Protection Soft Toothbrush Single", 55],
    ["Sensodyne Sensitive Soft Toothbrush Single", 70], ["Sensodyne Sensitive Extra Soft Toothbrush Single", 75],
  ]],
];
const headers = ["sourceId", "name", "genericName", "category", "scheduleType", "baseUnit", "packUnit", "unitsPerPack", "sellingPrice", "hsnCode", "gstRate", "taxTreatment", "rackLocation", "retailNonLot"];
const rows = groups.flatMap(([genericName, hsnCode, rackLocation, items]) => items.map(([name, price]) => ({
  name, genericName, category: "other", scheduleType: "general", baseUnit: "piece", packUnit: "piece", unitsPerPack: "1",
  sellingPrice: String(price), hsnCode, gstRate: "5", taxTreatment: "taxable", rackLocation, retailNonLot: "true",
}))).map((row, index) => ({ ...row, sourceId: `TR-SIMPLE-20261211-${String(index + 1).padStart(3, "0")}` }));
if (rows.length !== 50 || new Set(rows.map(row => row.name)).size !== 50) throw Error("Expected exactly 50 distinct products");
const xml = value => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&apos;");
const matrix = [headers, ...rows.map(row => headers.map(header => row[header]))];
const sheet = matrix.map((cells, index) => `<row r="${index + 1}">${cells.map((value, column) => `<c r="${String.fromCharCode(65 + column)}${index + 1}" t="inlineStr"><is><t>${xml(value)}</t></is></c>`).join("")}</row>`).join("");
const archive = {
  "[Content_Types].xml": '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
  "_rels/.rels": '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
  "xl/workbook.xml": '<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Products" sheetId="1" r:id="rId1"/></sheets></workbook>',
  "xl/_rels/workbook.xml.rels": '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
  "xl/worksheets/sheet1.xml": `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="1" width="29" customWidth="1"/><col min="2" max="2" width="57" customWidth="1"/><col min="3" max="14" width="19" customWidth="1"/></cols><sheetData>${sheet}</sheetData><autoFilter ref="A1:N51"/></worksheet>`,
};
const target = path.join(root, "tithal-road-demo-50-products.xlsx");
const backupDir = fs.mkdtempSync(path.join(os.tmpdir(), "tithal-workbook-backup-"));
if (fs.existsSync(target)) fs.copyFileSync(target, path.join(backupDir, path.basename(target)));
const bytes = zipSync(Object.fromEntries(Object.entries(archive).map(([key, value]) => [key, strToU8(value)])));
fs.writeFileSync(target, bytes);
const verified = strFromU8(unzipSync(fs.readFileSync(target))["xl/worksheets/sheet1.xml"]);
if ((verified.match(/<row /g) || []).length !== 51 || /<f\b|t="b"/.test(verified)) throw Error("Workbook validation failed");
console.log(JSON.stringify({ target, products: rows.length, previousWorkbookBackup: backupDir, columns: headers, categories: groups.map(group => ({ name: group[0], count: group[3].length })) }, null, 2));
