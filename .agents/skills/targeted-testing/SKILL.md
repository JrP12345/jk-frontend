---
name: targeted-testing
description: Use when implementing features, bug fixes, or tests to apply targeted Red-Green-Refactor without running the entire frontend or backend test suite for scoped edits.
---

# Targeted Testing (Ekavyu TDD)

Adapted for Ekavyu from `obra/superpowers:test-driven-development` and `docs/verification-workflow.md`.

**Core principle:** Prove behavior with fast, targeted tests before claiming logic or bug fixes work. Never run the whole suite for routine Level 1/2 changes.

## When Test-First Applies

- **Required:** New business logic, bug fixes, API/store hooks, form/validation flows, calculations, RBAC/tenant rules, and regressions.
- **Skip test-first:** Pure Level 1 copy, styling, isolated responsive CSS, static config, or throwaway spikes (verify with changed-file lint and view/viewport checks instead).

## Red-Green-Refactor (Scoped)

1. **RED (Write failing test first):** Write one focused test describing the expected behavior or reproducing the bug.
2. **Verify RED:** Run **only the targeted test file/case** and confirm it fails for the expected missing behavior or bug (not a syntax/import typo).
   - Frontend: `npm test -- src/tests/<file>.test.tsx -t "<case>"`
   - Backend pure logic: `npm run test:unit` (or `npm test -- tests/<file>.test.ts -t "<case>"`)
   - Backend persistence/API: `npm test -- tests/<file>.test.ts -t "<case>"`
3. **GREEN (Minimal code):** Write the simplest code that satisfies the test and existing Ekavyu patterns (`@/components/ui`, shared helpers, current contracts). No speculative abstractions or YAGNI features.
4. **Verify GREEN:** Re-run the targeted test file/case (plus direct consumer test files for Level 3/4 shared changes) and confirm 0 failures and clean output.
5. **REFACTOR:** Remove duplication or clarify naming while keeping the targeted tests green.

## Honest Test Standards

- **Name the break:** Before writing assertions, identify the exact production bug or regression that would make the test fail.
- **Independent expectations:** Use hand-checked literals or independent fixtures; never compute expected values using the production helper under test.
- **Exercise the real thing:** Assert on rendered UI behavior, DOM state, API contracts, or real DB/service outcomes. Mock only slow or external boundaries (e.g., network/payment gateways/timers), never assert merely that a mock exists or was called when real behavior can be checked.
- **Keep backend unit vs integration clean:** In `../backend/vitest.config.ts`, only pure non-DB calculation/parser/config tests belong in the `unit` allowlist (`tests/setup.ts` is omitted there). Any test touching Mongoose models, fixtures, or DB queries must remain in `integration`.
- **Frontend test type caveat:** `tsconfig.json` excludes `src/tests` and `**/*.test.*`, so `npm run check:types` does not type-check test files; run Vitest on modified test files directly.
- **Never mask empty selection:** Do not pass `--passWithNoTests` to required checks.
