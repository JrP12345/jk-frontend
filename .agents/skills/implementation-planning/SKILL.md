---
name: implementation-planning
description: Use for multi-file features, refactors, or cross-repo tasks to break work into right-sized tasks with exact files, interfaces, risk classification, and parallel subagent boundaries before editing.
---

# Implementation Planning

Adapted for Ekavyu from `obra/superpowers:writing-plans`, `executing-plans`, and `dispatching-parallel-agents`. Plan clearly in context without generating throwaway markdown plan files or bash ledger scripts.

## Step 1: Define Scope, Files, and Risk

Before editing multi-file work, establish:
1. **Exact files:** Which files will be created or modified, and what each owns. Prefer focused modules and shared helpers over duplicated logic.
2. **Interfaces & contracts:** Shared TypeScript types, API request/response shapes, store actions, and component props connecting tasks.
3. **Highest verification risk level (1-5):** Classify upfront using `docs/verification-workflow.md` so checks are right-sized from the start.

Do NOT create `docs/superpowers/plans/` markdown files or `.superpowers/` ledger directories unless the user explicitly asks for a saved plan artifact. Use Antigravity `update_steps` to track live tasks.

## Step 2: Task Right-Sizing

Split work into independently verifiable units:
- Keep setup, implementation, and targeted tests for one module together when tightly coupled.
- Split tasks at real boundary seams (e.g., backend contract/service vs frontend hook/UI, or shared UI primitive vs page consumers).
- Each code task must name: target files, interface/behavior change, and the targeted test or check that proves it.

## Step 3: Continuous Execution

Execute tasks in dependency order without pausing to ask "should I continue?" between tasks.
Only stop to consult the user if you hit:
- An irreversible or destructive operation.
- An unresolved security, RBAC, tenant-isolation, or payment/clinical integrity ambiguity.
- A fundamental conflict in requirements or architecture discovered mid-implementation.

## Step 4: Parallel Subagents (`invoke_subagent`)

Use parallel `invoke_subagent` calls in a single turn ONLY when facing 2+ genuinely independent tasks with zero shared files or sequential dependencies:
- **Read-only codebase exploration:** Dispatch `research` subagents for distinct domains (e.g., frontend POS flow vs backend inventory service).
- **Independent fixes/investigations:** Dispatch `self` subagents only on non-overlapping files/tests, giving each exact file scope, goal, constraints, and required return summary.
- **Never parallelize** edits touching shared interfaces, stores, or the same files. Review diffs and run combined targeted verification after parallel agents return.
