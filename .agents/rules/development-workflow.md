---
trigger: always_on
description: Ekavyu project-wide engineering workflow integrating adapted Superpowers practices with risk-tiered verification
---

# Ekavyu Development Workflow

Follow this lightweight, end-to-end engineering workflow on every code, debugging, or feature task. Load the matching skill in `.agents/skills/` before acting when its trigger applies.

## Core Principles

- **Inspect before assuming:** Read affected files, `@/components/ui` primitives, state/API callers, and sibling `backend` contracts before proposing or editing.
- **Right-size process:** Avoid speculative design docs, scratch ledger files, or approval pauses when requirements and architecture fit existing Ekavyu patterns.
- **No legacy bloat:** Ekavyu is pre-production with zero legacy customers. Use intended current contracts without backfill or legacy compatibility shims.
- **Risk-tiered verification:** Follow [verification-workflow.md](../../docs/verification-workflow.md). Never run the entire test suite or full build for minor Level 1/2 changes; never skip integrity tests for Level 4 domains.

## Stage Routing (Progressive Disclosure)

1. **Requirement Analysis** -> Load `.agents/skills/requirement-analysis/SKILL.md` before building features, non-trivial behavior changes, or cross-module updates.
2. **Root-Cause Debugging** -> Load `.agents/skills/systematic-debugging/SKILL.md` when diagnosing any bug, test failure, build failure, or unexpected behavior before proposing fixes.
3. **Implementation Planning** -> Load `.agents/skills/implementation-planning/SKILL.md` for multi-file changes, refactors, or cross-repo tasks; track progress with `update_steps` rather than scratch docs.
4. **Targeted Testing** -> Load `.agents/skills/targeted-testing/SKILL.md` when implementing logic, bug fixes, or test changes (Red-Green-Refactor scoped to affected files/cases).
5. **Code Review** -> Load `.agents/skills/code-review/SKILL.md` before finalizing Level 3/4 or multi-file changes, and whenever evaluating external or user review feedback.
6. **Verification Before Completion** -> Load `.agents/skills/verification-before-completion/SKILL.md` before claiming any task is fixed, passing, or complete.

## Hard Guardrails

- **No fix without root cause:** Trace backward to the source; do not patch symptoms.
- **No completion claim without fresh evidence:** Run the risk-appropriate check after the final edit and read actual output before reporting success.
- **Frontend UI rules:** Use `@/components/ui` controls (`Input`, `Select`, `Textarea`, `DatePicker`, `Checkbox`, `Table`, `Tabs`, `Modal`, `Button`) and Tailwind theme tokens (`bg-surface`, `border-border`, `text-text*`). ESLint `no-restricted-syntax` blocks raw HTML form elements in `src/**/*.tsx`.
- **Separate repos:** `frontend` and `backend` are separate git repositories; verify each only when its code or shared API contract changes.
