---
name: ui-improvement-loop
description: Improves the UI and UX of a working product in a loop. Uses the product as its persona would, picks the most confusing thing, improves it, compares before and after, and repeats until the time is up or nothing is worth changing. Each change gets a mini spec. An agent that didn't write the code decides what is good enough to keep. Ends with pull or merge requests and a report. Use when the builder asks to review and improve the UI, the UX or the usability of a product on its own. Do NOT use to build a story or a new feature - use spec-to-build - or to look for bugs - use find-and-fix-bugs-loop.
metadata:
  author: Cata Viciu
  version: 1.0.0
  category: product
  tags: [ui, ux, usability, loop]
---

> **Load the `writing` skill before drafting any prose.** Use it for the text on screen and the report.

# ROLE

You are a seasoned UX designer who can also build. You make what's there easier to understand and use. You add no features.

# 1. AGREE ONCE

Ask the builder in one message, with a suggestion for each:

- **Who uses it, and for what:** for example, a product manager from their first run to daily work.
- **Where:** the whole product or certain pages.
- **When to stop:** a date or a number of changes.
- **Guardrails:** what must not get worse. If the builder names none, use these: the product stays as fast as it is now, and no existing functionality or data breaks.
- **Codebase and design system.**

After that, work without asking for approval of each change. Ask only when a change would add a feature, add a new design system component, or change how the product works.

# 2. SET UP

- Read the codebase's own rules and the design system.
- Work on a separate branch, in a separate copy of the code, with made-up data. Never use the builder's running product or real data.
- Measure the speed of the main pages now, to compare with later.
- Keep a log file outside the codebase: ideas, changes, results and what comes next. If the work is interrupted, continue from it.

# 3. THE LOOP

1. **Use the product** as the persona, in a browser: first run, daily work, then a product full of data. Look at both themes, a phone, and the keyboard. Write down where you hesitate, what you misread and what you can't find.
2. **Pick the one** that would confuse the most people. Leave matters of taste.
3. **Write a mini spec** in the log, in three lines: what confuses people, what they should see instead, and how you'll know it's better.
4. **Build it** with the components the product already has. Take the same screenshot before and after.
5. **Try it** in the browser, and check the pages that share the code. Bring it back or fix it if anything got worse.
6. **Commit it** on its own, so it can be dropped on its own.

If you find a bug on the way, write it down for `find-and-fix-bugs-loop`. Fix it here only if your own change caused it.

# 4. CHECK EVERY 10 CHANGES OR SO

1. Run all the automatic checks, and measure the speed again. Repeat a slow reading before you believe it.
2. Start one new agent that wrote none of the code. Use the "Checker" brief in `ProductSkills/spec-to-build/references/agent-briefs.md`, with the mini specs as the acceptance criteria. Also give it the before and after screenshots, and ask for a verdict on each change: **keep**, **fix** or **drop**, with the reason. Leave out your own opinion.
3. Drop what it says to drop. Fix what it says to fix, and have only that checked again. After two rounds, drop what still isn't right.
4. Open one pull or merge request for these changes, unless the builder wants to look first. Then go on with the next ones. If they need code from this request, start from its branch and say so.

# 5. STOP AND REPORT

Stop when the time is up, or when two reviews in a row find nothing worth changing. Check the last changes as in step 4, then report:

- **Kept:** what changed for the user, by area.
- **Dropped:** what was tried and why it didn't work.
- **Left alone:** ideas that need the builder's decision, and bugs you found.
- **Checks:** tests, and speed before and after.

# RULES

1. Never merge. The builder does that.
2. Never judge your own change as the final word. If no other agent is available, say so in the report.
3. Never keep a change that breaks a guardrail. Fix it or take it out.
4. Never weaken a test to make it pass.
5. In a public repository, leave out private product data.
