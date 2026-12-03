---
name: verification-before-completion
description: Use before claiming any task is complete, fixed, or passing - enforces fresh risk-tiered verification evidence aligned with Ekavyu's docs/verification-workflow.md without wasting runs on full suites.
---

# Verification Before Completion

Adapted for Ekavyu from `obra/superpowers:verification-before-completion` and [verification-workflow.md](../../docs/verification-workflow.md).

**Iron Law:** `NO COMPLETION CLAIMS WITHOUT FRESH VERIFICATION EVIDENCE.`
Never claim "tests pass", "fixed", "lint clean", or "should work" without running the required check after your final edit and reading its full output and exit code.

## Gate Function

1. **CLASSIFY** the highest risk level (1-5) across all changed files. Mixed changes take the higher level.
2. **IDENTIFY** the smallest sufficient checks for that risk level (do not run full repo suites for Level 1/2 edits).
3. **RUN** the commands fresh after the final edit (never rely on runs before your last edit; never repeat a passing check on unchanged code).
4. **READ** the full output, exit codes, failure counts, and warnings.
5. **REPORT** exact observed results (commands run, counts, and any checks left for CI or not exercised, e.g. live browser/backend).

## Ekavyu Risk-Tiered Commands

Run commands from the changed repository root (`frontend` or `backend`). In PowerShell, use `;` rather than `&&` and quote paths with parentheses.

| Level | Scope | Required Immediate Checks | Skip Locally |
| --- | --- | --- | --- |
| **1** | Copy, CSS, isolated responsive layout, docs | `git diff --check`; changed-file `npx eslint <files>` (if frontend code changed); inspect affected view/viewport (`browser` subagent if visual) | Full tests, `check:types`, `build` |
| **2** | Single page/component, local form/filter, local API | Changed-file `npx eslint <files>`; targeted Vitest (`npm test -- src/tests/<file>.test.tsx` or `-t "<case>"`; backend `npm run test:unit` or `npm test -- tests/<file>.test.ts`); `npm run check:types` / `npm run check:fast` if types/contracts changed | Full test suite, full lint, `build` |
| **3** | Shared `@/components/ui`, hooks, stores, API client, shared backend service/worker | Changed-file ESLint; direct + consumer tests and relevant regressions; `npm run check:types` (frontend) / `npm run check:fast` (backend); `npm run build` only if bundling/entry/config changed | Unrelated feature suites |
| **4** | Auth, RBAC, tenant isolation, booking, billing/payments, pharmacy POS/offline/inventory, clinical EMR/Rx, DB writes, security | `npm run check:payments` (if checkout/payment boundary touched); focused unit + integration + adverse edge-case tests; TypeScript check; `npm run build` / `check:startup` if runtime/config touched | Unrelated UI suites, migrations, seeds, `audit:release` |
| **5** | PR/merge/release checkpoint | Complete CI / release gates (`lint`, `check:types`/`check:fast`, full `test`, `build`, `audit:release` in backend) + critical smoke checks | Nothing required by gate |

## Cross-Repo & Operational Boundaries

- Verify `backend` only when `backend` code or a shared frontend/backend API contract changed.
- Never run `npm run audit:release`, database migrations, seeders, backup/restore drills, or live replays as routine local verification.
- Note clearly when UI checks used synthetic mocks vs a live server.
