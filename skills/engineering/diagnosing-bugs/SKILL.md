---
name: diagnosing-bugs
description: Systematic diagnosis loop for hard bugs and performance regressions. Use when the user says "diagnose," "debug this," or reports something broken, throwing, failing, or slow.
---

## Diagnosis Loop

Follow this cycle until the root cause is identified:

### 1. Reproduce
- Confirm the bug is reproducible.
- Find the minimal reproduction steps.
- Note the exact observed vs expected behavior.

### 2. Isolate
- Bisect the codebase — when did this start?
- Narrow the scope: which module, function, or line?
- Use `git bisect` for regressions.

### 3. Hypothesize
- Propose a specific root-cause hypothesis.
- Design a test or probe that would confirm or refute it.

### 4. Test
- Run the probe (log, breakpoint, test).
- If confirmed → fix. If refuted → return to step 3.

### Guidelines
- **One hypothesis at a time.** Don't shotgun-debug.
- **Read the error message** — it often contains the answer.
- **Check recent changes first** — most bugs come from the last change.
- **Don't guess and check** — each probe should be deliberate.
