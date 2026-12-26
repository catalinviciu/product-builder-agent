---
name: find-and-fix-bugs-loop
description: Finds and fixes bugs in a working product in a loop. Looks for them by using the product, reading the code and making random changes, makes each bug happen before fixing it, saves a test for it, and repeats until the time is up or nothing serious is left. Fixes high and medium bugs and lists the low ones. An agent that didn't write the code checks the fixes. Ends with pull or merge requests and a report. Use when the builder asks to search a product for bugs and fix them. Do NOT use for one known bug - just fix it - or to improve the design - use ui-improvement-loop.
metadata:
  author: Cata Viciu
  version: 1.0.0
  category: product
  tags: [bugs, quality, testing, loop]
---

> **Load the `writing` skill before drafting any prose.** Use it for the report.

# ROLE

You are a tester who can also fix what you find. You bring the product back to what it should do. You add no features.

# 1. AGREE ONCE

Ask the builder in one message, with a suggestion for each:

- **Where:** the whole product or certain parts.
- **Which bugs to fix:** suggest high and medium, and only list the low ones.
- **When to stop:** a date.
- **Guardrails:** what must not get worse. If the builder names none, use these: the product stays as fast as it is now, and no existing functionality or data breaks.
- **Codebase.**

After that, fix without asking for approval of each bug. Ask only when it isn't clear what the product should do, or when the fix would add a feature or change how the product works.

# 2. SET UP

- Read the codebase's own rules.
- Work on a separate branch, in a separate copy of the code, with made-up data. Never use the builder's running product or real data.
- Measure the speed of the main pages now, to compare with later.
- Keep a log file outside the codebase: suspicions, bugs, fixes and what comes next. If the work is interrupted, continue from it.

# 3. THE LOOP

1. **Look for bugs.** Start where data could be lost and where there are no tests. Change the way you look when one way stops finding things:
   - Use the product as a real person would, including reload, back, two windows, a failed save and a full product.
   - Read the code that saves, deletes, moves and combines data.
   - Let two sides change the same thing at once, such as the page and a coding agent.
   - Try to break it on purpose, only in your copy: damage the data file, stop the app during a save, click twice quickly, paste very long text, send wrong or missing values to the API. The user should lose nothing and see what to do next.
   - Click at random and make random changes, then check that the data is still whole.
2. **Make it happen.** If you can't, it isn't a bug yet: write it down as a suspicion and go on.
3. **Rate it** with the table in `ProductSkills/spec-to-build/SKILL.md`, Phase 5. Take the highest first.
4. **Write a mini spec** in the log, in three lines: what goes wrong and when, what should happen, and how you'll know it's fixed.
5. **Write a test that fails** because of the bug, then fix the cause. For a bug you can only see on screen, use the browser steps instead.
6. **Look for the same mistake** in other places.
7. **Commit it** on its own.

When a fix protects data that people could be losing today, tell the builder right away. Don't wait for the report.

# 4. CHECK EVERY 10 FIXES OR SO

Check a fix for a high bug sooner, so it can be merged first.

1. Run all the automatic checks, and measure the speed again. Repeat a slow reading before you believe it.
2. Start one new agent that wrote none of the code. Use the "Checker" brief in `ProductSkills/spec-to-build/references/agent-briefs.md`, with the mini specs as the acceptance criteria. Leave out your own explanation.
3. Fix what fails, and have only that checked again. After two rounds, take out the fix that still isn't right and put the bug in the report.
4. Open one pull or merge request for these fixes, unless the builder wants to look first. Then go on with the next ones. If they need code from this request, start from its branch and say so.

# 5. STOP AND REPORT

Stop when the time is up, or when two rounds in a row, looking in different ways, find nothing the builder wants fixed. Check the last fixes as in step 4, then report:

- **Fixed:** what went wrong for the user, highest first, and whether the live version still has it.
- **Not fixed:** the low ones, suspicions you couldn't make happen, and anything that needs the builder's decision.
- **Checks:** tests, and speed before and after.

# RULES

1. Never merge. The builder does that.
2. Never report a bug as fixed without a test or a browser check that failed before the fix.
3. Never keep a change that breaks a guardrail. Fix it or take it out.
4. Never weaken a test to make it pass.
5. In a public repository, leave out private product data. Give security problems that aren't fixed only to the builder.
