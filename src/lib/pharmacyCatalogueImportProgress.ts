import type { ImportView } from "./pharmacyImports";

interface BatchProgress {
  id: string;
  posted: number;
  needsReview: number;
}

// The original file stays with the operator. The server remains authoritative for
// each batch, and a saved reference always goes through the normal scoped read.
export interface CatalogueImportProgress {
  fingerprint: string;
  rowCount: number;
  batchCount: number;
  batchIndex: number;
  mapping: Record<string, string>;
  sourceReference: string;
  reviewReference: string;
  progress: Record<number, BatchProgress>;
}

export function readCatalogueImportProgress(key: string): CatalogueImportProgress | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) || "null") as CatalogueImportProgress | null;
    if (value && /^[a-f\d]{64}$/.test(value.fingerprint) && Number.isInteger(value.rowCount) &&
        value.rowCount > 0 && value.rowCount <= 10_000 && Number.isInteger(value.batchCount) &&
        value.batchCount > 1 && value.batchCount <= 10_000 && Number.isInteger(value.batchIndex) &&
        value.batchIndex >= 0 && value.batchIndex < value.batchCount && value.mapping &&
        Object.values(value.mapping).every(column => typeof column === "string") &&
        typeof value.sourceReference === "string" && typeof value.reviewReference === "string" &&
        value.progress?.[value.batchIndex] && Object.values(value.progress).every(batch => batch && /^[a-f\d]{24}$/.test(batch.id) &&
          Number.isInteger(batch.posted) && batch.posted >= 0 && batch.posted <= 200 &&
          Number.isInteger(batch.needsReview) && batch.needsReview >= 0 && batch.needsReview <= 200)) return value;
  } catch { /* The server manifests remain available through saved imports. */ }
  return null;
}

export async function catalogueImportFingerprint(csv: string) {
  if (!globalThis.crypto?.subtle) return "";
  try {
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(csv));
    return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
  } catch {
    return "";
  }
}

export function catalogueBatchProgress(view: ImportView): BatchProgress {
  const states = new Map(view.units.map(unit => [unit.sourceKey, unit.status]));
  let posted = 0, needsReview = 0;
  for (const row of view.rows) {
    const status = states.get(row.sourceKey);
    if (status === "posted") posted++;
    else if (status !== "unprocessed") needsReview++;
  }
  return { id: view.id, posted, needsReview };
}
