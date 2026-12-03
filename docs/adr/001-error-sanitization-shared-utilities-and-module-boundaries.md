# ADR-001: Error Sanitization, Shared Utilities, and Incremental Page Decomposition

## Status
Accepted

## Date
2026-12-03

## Context
A codebase-wide audit of `frontend/src` (guided by `docs/architecture-audit-2026-11-17.md`) identified three recurring maintainability and reliability patterns:
1. **Duplicated & unsanitized API error extraction:** 18+ pharmacy modules and page components implemented bespoke `(err as { response?: { data?: { message?: string } } })?.response?.data?.message || ...` helpers instead of `apiErrorMessage` (`src/lib/apiError.ts`), duplicating boilerplate and risking exposure of technical backend/Mongo errors or raw HTTP 500 messages.
2. **Duplicated domain/validation helpers:** `EMAIL_REGEX` was redefined identically in 6 form modules, wholesale trade-scheme serialization/application logic was duplicated across `PharmacyWholesaleSale.tsx` and `PharmacyWholesaleQuotation.tsx`, `AppointmentCalendarView.tsx` reimplemented `localDateKey`, and `src/lib/currency.ts` re-allocated `Intl.NumberFormat` on every cell render.
3. **Oversized dashboard pages:** `src/app/(dashboard)/dashboard/queue/page.tsx` (3,907 lines) and `src/app/(dashboard)/dashboard/billing/page.tsx` (2,017 lines) embedded hundreds of lines of self-contained modal JSX inline.

## Decisions
1. **Standardize error formatting through `apiErrorMessage`:** Delegate pharmacy error wrappers (`transferError`, `pickupError`, `orderError`, `shortbookError`, `pharmacySetupError`, `pharmacyFinanceMessage`) and pharmacy UI components to `apiErrorMessage`, preserving existing exported function signatures for backward compatibility.
2. **Centralize duplicated pure utilities without over-abstraction:**
   - Extract `EMAIL_REGEX` and `isValidEmail` to `src/lib/validation.ts`.
   - Cache `Intl.NumberFormat` instances in `src/lib/currency.ts` and use `formatCurrency` in analytics views instead of ad-hoc `₹` string interpolation.
   - Move `serializeWholesaleSchemeOption`, `applyWholesaleSchemeOption`, and `buildWholesaleSchemeFields` into `src/lib/pharmacyWholesale.ts` alongside `WHOLESALE_SCHEME_PRESETS`.
   - Tighten module boundaries by removing unused `export` keywords from internal-only helpers (`ExecutiveAnalyticsSkeleton`, `consultationStatusLabel`, `DrawerSummary`, `controlMotion`, `offlineIdentityRequest`, `is24HoursSchedule`, `formatDayName`, `isPrivilegedUser`, `isTouchClickEvent`, `roundCurrency`).
3. **Decompose oversized pages incrementally along cohesive modal seams:** Extract `BillingTillCloseModal` (`src/components/billing/BillingTillCloseModal.tsx`), `QueueCloseOpdModal`, and `QueueActionModals` (`src/components/queue/`) while preserving DOM structure, ARIA attributes, form IDs, and existing test contracts rather than performing risky full-page rewrites.

## Deliberately Retained
- **Thin typed API client functions (`listFinancialNotes`, `managePartnerLink`, `recordLtcCycle`, `getDeliveryChallan`):** Retained because matching backend Fastify routes exist in `../backend/routes`.
- **`PharmacyWholesaleQuotation.tsx`:** Retained intact alongside its dedicated unit test suite (`src/tests/pharmacyWholesaleQuotation.test.tsx`).
- **Frozen offline calculation/generated artifacts (`src/lib/generated/`):** Retained per `docs/architecture-audit-2026-11-17.md`.

## Consequences
- Technical error details (`MongoServerError`, `E11000`, stack HTML, raw 5xx payloads) are sanitized uniformly across pharmacy flows without changing existing error helper call sites.
- Hot-path currency formatting avoids per-call `Intl.NumberFormat` allocation.
- `queue/page.tsx` and `billing/page.tsx` are smaller (~444 and ~297 fewer lines, respectively) with zero changes to props, routing, or state ownership, setting a safe template for incremental extraction of remaining modals in `queue/page.tsx`, `appointments/page.tsx`, and `TeamManagement.tsx`.
