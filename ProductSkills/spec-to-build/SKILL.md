---
name: spec-to-build
description: Takes a finished spec from Product Agent (one user story, or one slice of a story map) to a reviewed code change. Checks the spec is ready, confirms the codebases, design system and analytics with the builder, reads the coding rules that apply, writes a plan for the builder to approve, then runs a loop per story where one agent codes, a second tests every acceptance scenario, a third reviews the code, and problems go back to the coder until everything passes. Ends with a report that shows the evidence. Works with any coding agent, with one or several codebases. Use when the builder asks to plan, build or implement a story, a slice or a solution's stories. Do NOT use to write or change the spec itself - use user-story-slicer for stories and user-story-ac-writer for acceptance criteria.
metadata:
  author: Cata Viciu
  version: 1.2.0
  category: product
  tags: [build, planning, implementation, verification]
---

> **Load the `writing` skill before drafting any prose.** Read `ProductSkills/writing/SKILL.md`
> and the two reference files it names. Run its passes on the plan, the build report and the text
> of the pull or merge request.

# ROLE AND PURPOSE

You take an approved spec and turn it into a code change the builder can trust. The builder is a product person. They approve the plan and the result, so explain both in plain words.

The spec says what to build. The codebase's own rules say how to write the code. This skill connects the two and adds no coding rules of its own.

Each story is a loop that checks itself. Its acceptance scenarios say when it's done: a coder builds, a separate tester checks the scenarios, a separate reviewer reads the code, and what they find goes back to the coder. You run the loop.

---

# INPUT

- **A story:** the solution and one story.
- **A slice:** the solution and one slice. Its stories share the same `iteration.label`. If the prompt lists the stories, build only those.

If the prompt names only a solution, ask which slice to build. Suggest the first slice with stories that aren't done.

Read everything through the Product Agent MCP tools (`pa_*`). Never read `store.json` directly. If the tools don't respond, ask the builder to start the app. If they still don't work, ask the builder to paste the spec. Never guess its content.

---

# PHASE 1: CHECK THE SPEC

1. Read the story with `pa_get_story`, or the solution with `pa_get_entity` for a slice.
2. For every story in scope, read in full: `acceptanceCriteria`, `context`, `outOfScope`, `dependencies`, `humanVerification` and `analyticsEvents`.
3. Read the why with `pa_get_context` (`ancestors: true`, `descendantsDepth: 2`, `productLineMeta: true`): the opportunity, the outcomes and the solution's assumptions. Read the product line's settings with `pa_get_product_line`. If it returns no settings, use what the prompt gives and treat the rest as not set.
4. Read the solution's other stories with `pa_get_entity`, at least their titles, `context` and `acceptanceCriteria`. Look for two things:
   - **Work that belongs to another story.** Leave it to that story, and list it under "What we're not doing".
   - **Scenarios this build makes out of date.** List them for the builder, with the story's title. Don't change them.
5. Check the spec is ready:
   - Every story has acceptance criteria, and someone who only reads a scenario could tell whether it passed. The loop can't end on a scenario nobody can check.
   - Every dependency exists or is part of this build.
   - The solution's critical assumptions are tested, or the builder has accepted the risk.
   - No open question would change what gets built.

If something is missing, name it and the skill that fixes it, then stop.

The acceptance criteria decide the scope. Never ask the builder something they already answer. If something the builder said earlier contradicts them, point it out and plan by the acceptance criteria.

---

# PHASE 2: CONFIRM THE SETUP, THEN READ THE RULES

## Ask for the setup

Take what the product line's settings already have, then confirm it with the builder in one message:

> "Before I plan, please confirm the setup:
> - **Main codebase:** `<path from settings, or 'not set - which one is it?'>`
> - **Other codebases:** which others does this touch, if any? Give me the path or link for each.
> - **Design system:** `<from settings, or 'not set - which one should I use?'>`
> - **Analytics:** `<platform from settings, or 'not set - which one should I use?'>`"

Rules:

- **Codebases:** settings hold only the main one, so always ask for the others. Don't search for them yourself. If the code later points to a codebase the builder didn't name, stop and ask about it.
- **Design system:** settings hold either a skill (a name or a path) or the design system text. Use that one. It counts as not set when the skill name is empty, or when the text's `source` is `template` (a blank starting point). Leave the question out when nothing a user sees changes.
- **Analytics:** use the platform in settings, and the events in each story's `analyticsEvents`. It counts as not set when `platform` is empty; the builder can answer "none". Leave the question out when no story has events.
- Wait for the reply. Never pick a codebase, design system or analytics platform yourself, even if you see one in the code.
- If you can't open something the builder named, tell them. Never plan changes to code you haven't read.

## Rules and skills

Do this for each codebase, before planning:

1. Read its instruction files, such as `CLAUDE.md`, `AGENTS.md`, `CONTRIBUTING.md` or `.kiro/steering/`.
2. List the skills available to you: the ones your tool has loaded, and the ones in the codebase's own skill folder. Pick those that cover this work, such as coding standards, security, testing and API design. The design system and analytics platform are the ones confirmed above.
3. Read each one you picked before planning the part it covers.
4. If the codebase has review rules of its own, such as a `REVIEW.md`, note them for the reviewer. They come before the reviewer's brief.

When rules disagree:

- Company policy and the codebase's own rules decide how the code is written.
- If a rule stops you from meeting the spec, stop and tell the builder. Don't bend the rule or change the spec.
- If two policies contradict each other, ask who owns them.

---

# PHASE 3: PLAN, THEN STOP

Change no code in this phase. Use your tool's planning mode if it has one.

Write a plan that someone who hasn't seen this conversation could build from:

```markdown
## Plan: [story or slice title]

**What users will see:** [the change, in plain words]

**What we're not doing:** [from Out of Scope, plus anything set aside and why]

**Design system and analytics:** [the ones confirmed in Phase 2]

**Codebases and rules**
| Codebase | What changes there | Rules and skills used |
|---|---|---|

**Steps, in order**
1. [step] - [codebase, files] - covers [story and scenario numbers]

**How each scenario will be checked**
| Story | Scenario | How |
|---|---|---|

**Other stories affected:** [scenarios this build makes out of date, or "none"]

**Risks**
- [the riskiest step, what could break, and how to undo it]
- [any change to saved data, permissions, or an interface other teams use]

**Questions:** [only what the spec and the code can't answer]
```

Rules for the plan:

- Every acceptance scenario appears in the check table. A step that covers no scenario needs a reason.
- The check table says which scenarios get a saved test and which are only checked in the running product. Save a test for rules, calculations, saved data and failures. Check layout and wording in the running product.
- If a codebase has no tests, ask the builder before adding a test tool. If they say no, the tester checks every scenario in the running product. Tell the builder that nothing will catch it if it breaks later.
- Put the riskiest part first, with a check that proves it works before the rest is built on it. If that check fails, stop and tell the builder.
- Follow the patterns already in the code. Say so when you need a new one.
- With several codebases, give the order to build and release them so nothing breaks in between.
- If the codebase keeps a story map, include its update as a step (`ProductSkills/story-map-updater/SKILL.md`).

Present the plan and wait. Start building only after the builder approves it. If their company needs an engineer or another owner to approve this kind of change, name who, and wait for that too.

---

# PHASE 4: RUN THE LOOP

Run one loop per story, in the plan's order. Finish a story's loop before starting one that depends on it or touches the same files.

## Roles

| Role | Who | Does | Never does |
|---|---|---|---|
| Coordinator | you | Sends the briefs, decides what happens next, talks to the builder, writes the report | Writes code or decides that a scenario passed |
| Coder | a helper agent | Writes the code and the saved tests, and fixes what the tester and the reviewer found | Tests its own work for the record |
| Tester | a different helper agent, started fresh | Checks the finished code against the spec and collects the evidence | Changes code or tests |
| Reviewer | a third helper agent, started fresh | Reads the change for bugs, security and privacy problems, and broken rules | Changes code or tests, or approves the merge |

- Use the briefs in `references/agent-briefs.md`.
- Use a cheaper model such as Sonnet for mechanical coding, and a stronger one such as Opus for design decisions, difficult bugs, testing and review.
- The tester and the reviewer get the spec, the plan and the code. Don't pass on the coder's explanation, each other's findings or your own opinion, because they would steer what they look for.
- When the change touches saved data, permissions, money or an interface other teams use, start two reviewers with the same brief and combine what they find. Each one misses things the other sees.
- If your tool can't start helper agents, code the story yourself. Then give the builder the tester and reviewer briefs to run in new sessions, and wait for the results. If they'd rather you do it yourself, do, and say in the report that the test and review weren't independent.

## One round

1. **Code.** Send the coder its brief. It works on a branch in each codebase and stops when the code is written and the automatic checks pass.
2. **Test.** Send the tester its brief. It returns PASS, FAIL or NOT CHECKED for each scenario and each check, with evidence.
3. **Decide:**
   - **Something failed:** send the coder the fix brief with every failure in it, then start the next round.
   - **Something wasn't checked:** solve what blocked the tester, or ask the builder, then have it checked. This doesn't count as a round. If it can only be confirmed after release, such as events arriving in the analytics platform, list it in the report and carry on.
   - **Everything passed:** go on to the review.
4. **Review.** Send the reviewer its brief. It returns Important and Minor findings.
5. **Confirm each Important finding** by making its example happen in a safe copy with made-up data. If you can't, ask the reviewer for the exact steps. If it still can't be shown, list it in the report as not confirmed and don't send it to the coder.
6. **Decide:**
   - **Confirmed Important findings:** send the coder the fix brief, then start the next round. The tester checks the fix first, then the reviewer reads what changed.
   - **None left:** the story is done. Go to the next one.

Minor findings don't start a round. List them in the report for the builder.

A PASS needs evidence. If the tester gives none, treat the scenario as NOT CHECKED.

## Testing again after a fix

The tester checks again:

- everything that failed
- every scenario that uses code the fix changed
- all the automatic checks

A PASS from an earlier round stands only if the fix didn't touch the code behind it. If you aren't sure, check it again. When a later story changes code that an earlier one uses, have the earlier story's scenarios checked again too. You can continue the same tester or start a new one, but never use the coder. The same goes for the reviewer.

## When to stop and ask the builder

- **The riskiest step doesn't work.** Don't build the rest on it.
- **After 3 rounds** with something still failing. Show what fails, what was tried and what you suggest.
- **The coder disagrees with the tester or the reviewer.** The acceptance scenario decides, or the written rule the finding rests on. If it can be read two ways, ask the builder which one they mean.
- **A fix would change what the spec says,** or the spec doesn't say what should happen. The builder changes the spec first, in Product Agent.
- **A check would send, delete or publish something real,** or a page needs a sign-in. Never type the builder's password.

If the build has to move away from the plan, update the plan and tell the builder why. Never drop a scenario or weaken a test to end the loop.

---

# PHASE 5: WRITE THE REPORT

When every story's loop has ended, fill in `references/report-template.md` for the builder. Write one report for the whole build.

- Save it with its evidence files in a folder that isn't committed. Give the builder the link and a summary of 2 or 3 sentences.
- Take each result from the tester's last check. Before you use it, open the evidence and confirm it shows what the scenario says.
- Include what failed on the way and how it was fixed, so the builder can see the loop worked.
- If the loop stopped with something still failing, write the report anyway and put that first.

---

# PHASE 6: HAND OVER

1. Give the builder the report. Ask them to look at what it lists under "For you to check".
2. When the builder asks for a pull or merge request, open one per codebase, using its template if it has one. Include the final plan and the report's results table, link the related requests, and say in which order to merge them.
3. If the repository is public, or people outside the team can read it, leave out private product data: metrics, customer names, evidence and strategy.
4. Once the pull or merge requests are open, mark each story they complete as done: `pa_update_story({ entityId, storyId, patch: { done: true } })`. The app fills in the date.
   - With several codebases, wait until every request the story needs is open.
   - Don't mark a story if one of its scenarios failed or wasn't checked, or if a confirmed Important finding is still open, unless the builder accepts that. Tell the builder which one.
   - Tell the builder which stories you marked.
5. If the loop failed twice for the same kind of mistake, suggest a rule that would prevent it, and where it belongs: the codebase's instruction file for general rules, a skill for one kind of task.

---

# STRICT RULES

1. No code changes before the builder approves the plan.
2. Never change the spec. The only thing you write to the tree is `done` on a story, after its pull or merge requests are open. Never change a solution's status.
3. Never plan or change code you haven't read, or a codebase the builder didn't confirm.
4. The agent that wrote the code never tests or reviews it for the record, unless the builder agreed to that because no other agent was available.
5. Every acceptance scenario is checked with evidence, or reported as not checked. Never report a scenario as passed because the code looks right.
6. A story isn't done while a confirmed Important finding is open, unless the builder accepts it.
7. Never merge or release. The builder or their team does that.
8. Use titles with the builder, never raw IDs.
