---
name: tdd
description: Test-driven development loop. Write a failing test first, then implement the minimal code to make it pass, then refactor. Use when building features or fixing bugs test-first, or when the user mentions "red-green-refactor".
---

## Red-Green-Refactor Loop

### 1. Red — Write a failing test
- Write the smallest test that captures the desired behavior.
- The test must fail before any implementation code exists.
- Use the project's existing test framework and conventions.

### 2. Green — Make it pass
- Write the **minimum** code to make the test pass.
- Don't over-engineer — no refactoring, no "future-proofing."
- If the test still fails, diagnose and fix the implementation.

### 3. Refactor
- Clean up both test and production code.
- Remove duplication, improve names, extract helpers.
- Run tests to confirm nothing broke.

### Guidelines
- **Test behavior, not implementation.** Avoid coupling tests to internal details.
- **One assertion per test** where practical.
- **Tests are documentation** — name them clearly.
- **Fast feedback** — keep tests quick; mock external dependencies.
