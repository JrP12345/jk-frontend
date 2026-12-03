---
name: systematic-debugging
description: Use when encountering any bug, test failure, build error, or unexpected behavior before proposing or implementing fixes.
---

# Systematic Debugging

Adapted for Ekavyu from `obra/superpowers:systematic-debugging`.

**Iron Law:** `NO FIXES WITHOUT ROOT CAUSE INVESTIGATION FIRST.` Patching symptoms without finding why bad data or state appeared creates cascading bugs.

## Phase 1: Root Cause Investigation

Before proposing any edit:
1. **Read full errors:** Inspect complete stack traces, exact error messages, line numbers, status codes, and failing assertions.
2. **Reproduce reliably:** Identify the exact command, test case, or user flow that triggers the failure.
3. **Check recent changes:** Inspect `git diff` / recent commits (`git log -n 5 --oneline`) and config/env differences.
4. **Trace data flow backward across Ekavyu layers:**
   - Trace from symptom back to source across `UI component -> hook/store/API client -> Fastify route/middleware -> service -> Mongoose model/worker`.
   - For multi-component or async/race issues, inspect or log boundary inputs/outputs once to isolate the exact failing boundary instead of guessing.
   - Replace arbitrary sleeps/timeouts in tests or UI logic with deterministic condition/event waiting (`waitFor`, state/response assertions).

## Phase 2: Pattern Analysis

1. Locate a working sibling example in Ekavyu (similar `@/components/ui` consumer, hook, route, or service).
2. Read the working implementation completely and list every difference vs the broken path (props, tenant scoping, auth context, error handling, Next/Vite client vs server boundaries).

## Phase 3: Single Minimal Hypothesis

1. State one specific hypothesis: "Cause is X because evidence Y."
2. Do not stack multiple speculative changes at once. Keep edits isolated to test one cause cleanly.

## Phase 4: Fix, Defense-in-Depth, and Verification

1. **Reproduce first:** Write or target a minimal failing test capturing the exact bug where testable.
2. **Fix at the source:** Fix the root cause cleanly. If invalid data crossed an API/service boundary, add validation at both entry boundary and core logic (defense-in-depth) without adding speculative legacy fallbacks.
3. **Verify:** Run the targeted test and inspect the result under `.agents/skills/verification-before-completion/SKILL.md`.

## 3-Failure Circuit Breaker

If 2-3 consecutive fix attempts fail, or each fix reveals new failures in unrelated places:
- **STOP patching.** You are likely fighting a flawed assumption or structural mismatch.
- Re-read the architecture across boundaries and discuss options with the user before attempting another fix.
