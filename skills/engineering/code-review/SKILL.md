---
name: code-review
description: Review changes since a fixed point (commit, branch, or tag) along two axes — Standards (does the code follow this repo's conventions?) and Spec (does it match the originating issue/PRD?). Use when reviewing a branch, PR, or work-in-progress changes.
---

Review changes between `HEAD` and a fixed point the user supplies.

## Process

1. **Pin the fixed point** — ask the user for a commit SHA, branch, tag, or `main`. Resolve it and confirm the diff is non-empty.

2. **Identify the spec** — look for issue references in commit messages (`#123`, `Closes #45`), PRD files under `docs/` or `specs/`, or ask the user.

3. **Review on two axes in parallel:**
   - **Standards** — does the diff follow documented coding conventions?
   - **Spec** — does it implement what was asked?
   
   Run both as sub-agents so they don't pollute each other's context.

4. **Report** — present findings under `## Standards` and `## Spec` headings. Keep axes separate — a change can pass one and fail the other.
