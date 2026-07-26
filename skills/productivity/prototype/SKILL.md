---
name: prototype
description: Build a throwaway prototype to answer a design question. Use when the user wants to sanity-check whether a state model or logic feels right, or explore what a UI should look like.
---

## Throwaway Prototyping

The prototype exists to answer **one question**. It should be built as fast as possible and thrown away after the question is answered.

### 1. Define the question
- What exactly are we trying to learn?
- What would a "yes" or "no" answer look like?

### 2. Build the minimum
- Only the code needed to answer the question.
- No error handling, no tests, no polish.
- Fake anything that isn't the thing being tested.

### 3. Run the experiment
- Exercise the prototype with the specific scenario.
- Record what happened.

### 4. Decide
- Question answered? → Report findings, throw away code.
- Question not answered? → Refine the prototype or the question.

### Red flags (abort)
- "Let me just add one more feature..."
- "This prototype is actually pretty good, maybe we should..."
- More than 30 minutes spent on the prototype.

**Reminder:** The prototype is garbage by design. The value is the learning, not the code.
