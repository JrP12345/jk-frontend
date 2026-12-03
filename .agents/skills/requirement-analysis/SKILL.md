---
name: requirement-analysis
description: Use before building a new feature, non-trivial behavior change, or cross-module update to inspect Ekavyu architecture, trace interconnected effects, and clarify genuine ambiguities without unnecessary approval gates.
---

# Requirement Analysis

Adapted for Ekavyu from `obra/superpowers:brainstorming`. Understand intent and system impact quickly without blocking clear work behind mandatory design docs.

## Step 1: Inspect Existing Reality First

Before asking questions or writing code, inspect:
- Affected UI routes/components and existing primitives in `src/components/ui/`.
- Related Zustand stores, React Query hooks, API clients, and types.
- Sibling `../backend` routes, controllers, services, models, RBAC permissions, and tenant scoping when API contracts or domain rules are involved.

Never ask the user something already answered by the codebase or existing docs.

## Step 2: Trace Ekavyu Interconnected Effects

Evaluate whether the request affects:
- **Dynamic data propagation:** Custom RBAC roles, newly created clinics/locations, staff designations, or pharmacy/inventory items populating dropdowns, filters, and forms.
- **Tenant & security boundaries:** Organization/location scoping, RBAC guards, MFA/auth, patient/clinical privacy, or hiding internal DB IDs from ordinary UI/receipts.
- **Financial & inventory invariants:** Payment boundaries (`scripts/check-payment-boundary.mjs`), FEFO/lots, Schedule H/H1, offline PWA POS cache (`scripts/build-pharmacy-offline.mjs`).
- **Cross-repo API contracts:** Frontend request/response shapes vs backend Fastify schemas/controllers.

## Step 3: Clarify Only What Truly Needs Input

- **Clear or scoped task** (one sensible path following existing patterns): State key assumptions and interconnected touchpoints in 2-4 concise bullets, then proceed directly to planning/implementation. Do not force an approval pause.
- **Genuine ambiguity or major trade-off** (unclear user-facing behavior, breaking API/schema change, or 2+ viable architectures with distinct cost/UX trade-offs):
  - Ask 1-3 focused questions with concrete options and your recommendation.
  - Only write a persistent spec under `docs/` if the user asks for one or the change spans multiple major subsystems requiring durable handoff.

## Step 4: Handoff

- For multi-file or cross-module work, move to `.agents/skills/implementation-planning/SKILL.md`.
- For single-file behavioral changes, move to `.agents/skills/targeted-testing/SKILL.md`.
