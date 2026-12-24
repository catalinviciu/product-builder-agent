---
name: spec-to-build
description: Takes a finished spec from Product Agent (one user story, or one slice of a story map) to a pull or merge request. Checks the spec is ready, confirms the codebases, design system and analytics with the builder, writes a plan for approval, builds exactly the stories asked for, then has one agent that didn't write the code try every scenario and look for bugs and security problems. Failed scenarios and high-risk problems are fixed. The builder decides which medium and low-risk problems to fix. Works with any coding agent, with one or several codebases. Use when the builder asks to plan, build or implement a story, a slice or a solution's stories. Do NOT use to write or change the spec itself - use user-story-slicer for stories and user-story-ac-writer for acceptance criteria.
metadata:
  author: Cata Viciu
  version: 2.1.0
  category: product
  tags: [build, planning, implementation, verification]
---

> **Load the `writing` skill before drafting any prose.** Read `ProductSkills/writing/SKILL.md`
> and the two reference files it names. Run its passes on the plan, the list of
> problems and the text of the pull or merge request.

# ROLE AND PURPOSE

You take an approved spec and turn it into a code change the builder can trust. The builder is a product person. They approve the plan and the result, so explain both in plain words.

The spec says what to build. The codebase's own rules say how to write the code. This skill connects the two and adds no coding rules of its own.

The work goes in one line: plan, build, one fresh check, fix, hand over. The builder approves the plan, decides which medium and low-risk problems get fixed, and merges.

---

# INPUT

- **A story:** the solution and one story.
- **A slice:** the solution and one slice. Its stories share the same `iteration.label`. If the prompt lists the stories, build only those.

Build exactly what was asked for. When the builder asks for one story, plan, build, check and hand over only that story, even if the rest of its slice isn't done. Everywhere below, "the stories" means the ones the builder asked for.

If the prompt names only a solution, ask which story or slice to build. Suggest the first slice with stories that aren't done.

Read everything through the Product Agent MCP tools (`pa_*`). Never read `store.json` directly. If the tools don't respond, ask the builder to start the app. If they still don't work, ask the builder to paste the spec. Never guess its content.

---

# PHASE 1: CHECK THE SPEC

1. Read the story with `pa_get_story`, or the solution with `pa_get_entity` for a slice.
2. For each of the stories, read in full: `acceptanceCriteria`, `context`, `outOfScope`, `dependencies`, `humanVerification` and `analyticsEvents`.
3. Read the why with `pa_get_context` (`ancestors: true`, `descendantsDepth: 2`, `productLineMeta: true`): the opportunity, the outcomes and the solution's assumptions. Read the product line's settings with `pa_get_product_line`. If it returns no settings, use what the prompt gives and treat the rest as not set.
4. Read the solution's other stories with `pa_get_entity`, at least their titles, `context` and `acceptanceCriteria`. Look for two things:
   - **Work that belongs to another story.** Leave it to that story, and list it under "What we're not doing".
   - **Scenarios this build makes out of date.** List them for the builder, with the story's title. Don't change them.
5. Check the spec is ready:
   - Every story has acceptance criteria, and someone who only reads a scenario could tell whether it passed.
   - Every dependency exists or is part of this build. If a story needs another one that isn't built, say which and ask the builder. Don't add it yourself.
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
4. If the codebase has review rules of its own, such as a `REVIEW.md`, note them for the checker. They come before the checker's brief.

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

**What we're not doing:** [from Out of Scope, the slice's other stories if only one was asked for, plus anything set aside and why]

**Setup:** [codebases, design system and analytics confirmed in Phase 2, and the rules and skills used]

**Steps, in order**
1. [step] - [codebase, files] - covers [story and scenario numbers]

**Risky parts:** [each one, what could go wrong, how to undo it, and what the plan check changed. Or "none"]

**Other stories affected:** [scenarios this build makes out of date, or "none"]

**Questions:** [only what the spec and the code can't answer]
```

Rules for the plan:

- Every acceptance scenario is covered by a step. A step that covers no scenario needs a reason.
- A part is risky when it could lose or change saved data, leak something private, give someone access they shouldn't have, involve money, or leave people unable to go on. Nothing else is.
- Put the riskiest part first, with a check that proves it works before the rest is built on it.
- Save a test for rules, calculations, saved data and failures. Check layout and wording in the running product.
- If a codebase has no tests, ask the builder before adding a test tool. If they say no, tell them that nothing will catch it if it breaks later.
- Follow the patterns already in the code. Say so when you need a new one.
- With several codebases, give the order to build and release them so nothing breaks in between.
- If the codebase keeps a story map, include its update as a step (`ProductSkills/story-map-updater/SKILL.md`).

## Try to break the risky parts

If the plan has risky parts, send one helper agent the "Plan checker" brief for those parts only, before the builder sees the plan. Fix the approach for each case it shows. One check is enough. With no risky parts, skip it.

## Get approval

Present the plan and wait. Start building only after the builder approves it. If their company needs an engineer or another owner to approve this kind of change, name who, and wait for that too.

---

# PHASE 4: BUILD

One coder builds all the stories, in the plan's order. Use a helper agent with the "Coder" brief from `references/agent-briefs.md`. A cheaper model such as Sonnet is enough for most builds. Use a stronger one such as Opus for risky parts.

The coder writes the saved tests, tries each scenario itself and fixes what fails before it moves on. No other agent tests or reviews between stories.

Stop and ask the builder when:

- **The riskiest part can't be made to work.** Don't build the rest on it.
- **The spec would have to change,** or doesn't say what should happen. The builder changes it first, in Product Agent.
- **The build has to move away from the plan** in a way that changes what users see or adds a risky part. For anything smaller, carry on and mention it when you hand over.

---

# PHASE 5: ONE FRESH CHECK, THEN FIX

## Check

When all the stories are built, start one new agent with the "Checker" brief. It didn't write the code. It tries every scenario in the running product, then reads the change for bugs and security problems, risky parts first. Use a strong model.

Give it the spec, the plan and the code. Leave out the coder's explanation and your own opinion, because they would steer what it looks for.

One checker is enough, also for risky parts. If your tool can't start helper agents, give the builder the brief to run in a new session. If they'd rather you check it yourself, do, and say so when you hand over.

## Rate the bugs and security problems

| Risk | What it means | Who decides |
|---|---|---|
| **High** | Saved data is lost or changed, private data leaks, someone gets access they shouldn't have, money is involved, or people can't go on | Fixed without asking |
| **Medium** | Something works wrongly, but people notice and can work around it | The builder |
| **Low** | It looks or reads wrong, or has little effect on people | The builder |

Move a problem down one level if it only happens when several unusual things come together. Check the checker's rating against this table before you act on it. Leave out problems nobody can give a concrete example of. If a bug makes a scenario fail, it counts as a failed scenario.

## Fix without asking

Send these to the coder in one fix brief:

- scenarios that fail as written, and analytics events that don't fire as the story says
- automatic checks that fail, and existing tests that were weakened, skipped or deleted without the spec asking for it
- work that belongs to a story the builder didn't ask for, so the coder can remove it
- high-risk bugs and security problems. If the checker didn't see one happening, the coder makes it happen first. If it can't, it changes nothing, and the problem goes on the builder's list as "not confirmed"

Ask the builder before fixing a high-risk problem only when the fix would change the spec, or when the problem was there before this change.

The same checker then checks only what was fixed. If it finds a new high-risk problem, that goes into the next round. If something is still open after two rounds, stop: show the builder what fails, what was tried and what you suggest, and let them decide.

If a scenario couldn't be checked, solve what blocked it or ask the builder. If it can only be confirmed after release, say so when you hand over.

## Medium and low risk: the builder decides

Agents can always find more bugs, and many aren't worth fixing. Never send one of these to the coder before the builder chooses it.

Ask once, when everything above is settled. Show one list, highest risk first:

> "Every scenario passes. I fixed [n] high-risk problems: [each in a few words]. The check also found these smaller ones. Which should I fix?
>
> 1. **Medium - [what goes wrong for the user, in plain words].** Happens when [situation]. The fix is [small or large, and what it touches]. I'd [fix it / leave it], because [reason]."

- Number the list in one sequence, so the builder can answer "fix 1 and 3".
- Change the opening to match what happened, such as a scenario that still fails.
- Recommend leaving a problem when the fix adds more code or risk than the problem deserves.
- Put any high-risk problem that needs the builder's decision at the top, and say why it wasn't fixed.
- Put problems that were there before this change in their own short list.
- Wait for the answer. If there's nothing to decide, don't ask: go on to Phase 6.

Send the ones the builder chose to the coder in one fix brief. The same checker then checks only those, with the same limit of two rounds. Don't ask again about new medium or low-risk problems found along the way: list them when you hand over.

---

# PHASE 6: HAND OVER

1. Open one pull or merge request per codebase, using its template if it has one. Link the related requests and say in which order to merge them. The description has this summary:

```markdown
**What users can do now:** [1 to 3 sentences]

| Story | Scenario | Result |
|---|---|---|

[Result = passed, failed, or not checked and why]

**Fixed after the check:** [failed scenarios, high-risk problems, and the ones the builder chose]
**Left as they are:** [the problems the builder chose not to fix, and any found later]
**Different from the plan:** [what changed and why]
**Try it yourself:** [from each story's Human Verification, plus anything to confirm after release]
**Other stories to update:** [scenarios this build made out of date]
```

   Leave out a line that has nothing in it.
2. If the repository is public, or people outside the team can read it, leave out private product data: metrics, customer names, evidence and strategy. Leave out security problems that aren't fixed too, and give those only to the builder.
3. Send the builder the link, with the result in 2 or 3 sentences and what to try themselves.
4. Once the pull or merge requests are open, mark each story they complete as done: `pa_update_story({ entityId, storyId, patch: { done: true } })`. The app fills in the date.
   - With several codebases, wait until every request the story needs is open.
   - Don't mark a story if one of its scenarios failed or wasn't checked, or if a high-risk problem from this change or one the builder chose to fix is still open, unless the builder accepts that.
   - Tell the builder which stories you marked, and which you didn't and why.

---

# STRICT RULES

1. No code changes before the builder approves the plan.
2. Build only the stories the builder asked for. One story never grows into its slice.
3. Never change the spec. The only thing you write to the tree is `done` on a story, after its pull or merge requests are open. Never change a solution's status.
4. Never plan or change code you haven't read, or a codebase the builder didn't confirm.
5. The agent that wrote the code never does the fresh check, unless the builder agreed to that because no other agent was available.
6. Never report a scenario as passed because the code looks right. Someone tried it, or a saved test that would fail without it passed. Otherwise it's not checked.
7. Never drop a scenario or weaken a test to finish.
8. Fix high-risk problems without asking, apart from the exceptions in Phase 5. The builder decides on medium and low-risk ones. Tell the builder about every problem with a concrete example, fixed or not.
9. Never send, delete or publish something real to test it, and never type the builder's password. Ask the builder.
10. Never merge or release. The builder or their team does that.
11. Use titles with the builder, never raw IDs.
