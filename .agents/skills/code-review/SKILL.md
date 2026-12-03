---
name: code-review
description: Use before finalizing Level 3/4 or multi-file changes, and whenever receiving user or external code review feedback, to catch security, contract, UI-library, and quality defects early.
---

# Code Review & Feedback Reception

Adapted for Ekavyu from `obra/superpowers:requesting-code-review` and `receiving-code-review`.

## Part 1: Pre-Completion Review

- **Level 1-2 changes:** Review your own `git diff` against requirements and the checklist below.
- **Level 3-4 or multi-file changes:** Dispatch a fresh read-only `research` (or `self`) subagent via `invoke_subagent` when blind spots matter. Give it ONLY:
  - What was implemented and the requirements/acceptance criteria.
  - Exact files or `git diff` range (`BASE..HEAD`), never your full session history.
  - Instruction to stay read-only and categorize findings as Critical, Important, or Minor with `file:line` references.

### Ekavyu Review Checklist

1. **Requirements & End-to-End Interconnectedness:**
   - Matches user intent; dependent dropdowns, tabs, filters, stores, and cross-repo API contracts stay aligned.
2. **Security, Tenant & Domain Integrity:**
   - Auth, RBAC permissions, and organization/location tenant isolation enforced on all routes/actions.
   - Checkout/payment boundaries (`scripts/check-payment-boundary.mjs`), pharmacy FEFO/Schedule H1, and clinical invariants intact.
   - No database ObjectIds, actor IDs, or session IDs leaked in ordinary UI or customer receipts.
3. **Architecture & Code Quality:**
   - Frontend uses `@/components/ui` (`Button`, `Input`, `Select`, `Textarea`, `DatePicker`, `Checkbox`, `Table`, `Tabs`, `Modal`) and theme CSS tokens.
   - No duplicated logic, shallow nesting, early returns, YAGNI, and no speculative legacy/migration shims.
4. **Test Quality:**
   - Tests assert real behavior and boundary edge cases, not mock internals or mirror computations.

### Triage Rules

- Fix all **Critical** and **Important** findings immediately before finishing, verifying each fix with targeted tests.
- Mention actionable **Minor** items briefly only if relevant; never bloat scope with unrequested refactors.

## Part 2: Receiving Review Feedback

When given review comments (from user, teammate, or automated reviewer):
1. **Read completely and verify against code reality** before agreeing or editing. Never use performative openers ("Great catch!", "You're absolutely right!").
2. **Clarify unclear items first** before implementing partial fixes when items interact.
3. **Evaluate against Ekavyu architecture & YAGNI:**
   - If a suggestion breaks existing functionality, contradicts pre-production greenfield rules, adds unused abstractions, or misses codebase context, push back concisely with technical evidence (`file:line` or test behavior).
4. **Implement valid fixes one at a time** (blocking/security -> simple -> logic), testing each with targeted checks.
