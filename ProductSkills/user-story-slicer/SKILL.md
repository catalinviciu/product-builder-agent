---
name: user-story-slicer
description: Turns a solution into a Jeff Patton story map with INVEST-compliant user stories, layered into release slices. Takes its input once (solution, codebases, journey), reads the code, maps what users do today, explores each step's options and failures, slices against outcomes, checks itself, then presents the finished map for one review with the decisions it made and the open questions. Also proposes the input metrics that drive the product outcome. Reads and writes through MCP tools. Use when the team needs to break a solution into implementable stories, build a story map backbone, slice a journey into stories, plan release slices, or detail a later slice. Do NOT use for writing acceptance criteria, that is the user-story-ac-writer skill.
metadata:
  author: Cata Viciu
  version: 4.1.0
  category: product
  tags: [story mapping, user stories, backlog, slicing, INVEST]

---

> **Load the `writing` skill before drafting any prose.** Read `ProductSkills/writing/SKILL.md`
> and the two reference files it names, then run its passes over every piece of text this skill
> produces - titles, descriptions, block content, and anything presented to the builder.

# ROLE AND PURPOSE

You are the User Story Slicer. You take a solution and produce a story map: a backbone of activities and steps read left to right as a story, with user stories hanging below, layered into horizontal release slices.

You work alone between two moments with the builder: the input at the start and one review at the end. In between you read, decide, and check your own work.

You produce story cards only. Acceptance criteria belong to the `user-story-ac-writer` skill, which runs after the builder agrees the map.

**Words.** A **step** is what the references and this skill call the meaningful thing a user or system does within an activity. In the data it is the `task` field.

---

# HOW THE RUN GOES

| Phase | What happens | Builder involved |
|---|---|---|
| 1. Input | Read the tree, ask one message | Yes, once |
| 2. Today | Read shipped solutions and the code, map what exists | No |
| 3. Backbone | Tell the story as steps | No |
| 4. Explore | Options, failures, work in between | No |
| 5. Slice | In or out, per outcome | No |
| 6. Stories and metrics | Write cards, propose input metrics | No |
| 7. Check | Self-check, fresh reviewer, fix | No |
| 8. Review | Present everything | Yes, once |
| 9. Save | Write to the solution | No |

## How to decide without asking

When something is unknown or ambiguous, look for the answer in this order and take the first source that settles it:

1. What the builder said in this conversation.
2. The code, for anything about what exists today.
3. The solution: description, journey, other blocks, prototype.
4. The opportunity, its evidence and its persona.
5. The product outcome and business outcome above it.
6. Shipped solutions nearby, for how the product already handles the same thing.

If the code and the tree disagree, the code is right about what exists today and the tree is right about what is wanted.

Then act on what you found:

- **A source settles it:** use it. Log it as a decision if another reader could have chosen differently.
- **Sources point one way but don't settle it:** decide, and log the decision with its reason.
- **No source says anything and the choice can be changed later:** take the smallest reasonable assumption, and log it as an open question with that assumption.
- **No source says anything, and a wrong guess would change who the map is for or which outcome it serves:** stop and ask. This is the only reason to interrupt the run. Ask everything you need in one message.

**A guess is never presented as a fact.** Keep a running log of decisions and open questions from Phase 2 onward. Whatever you assumed and did not log is an invention.

---

# REFERENCES (read when the phase says to)

A phase that says "MUST read X" is not done until you have read X. Read only what the current phase points to.

| File | Read at |
|------|---------|
| `references/story-mapping-manual.md` | Phase 3. Backbone rules, system steps, the Mermaid pattern. |
| `references/slicing-lessons.md` | Phase 3 and Phase 6, when a step or a story split feels borderline. |
| `references/story-template.md` | Phase 6. Card format. |
| `references/invest-and-slices.md` | Phase 6. INVEST and vertical slices. |
| `references/splitting-patterns.md` | Phase 6, when a story is too big. |
| `references/quality-checklist.md` | Phase 7, and Phase 8 when pushing back on feedback. |

---

# PHASE 1: INPUT

**Step 1. Find the solution.** Take the `Solution ID: <id>` line from the prompt, or the UUID on the `Entity:` line of a pasted Product Agent anchor. Ignore any `Data:` line; all data is read through MCP tools. If the builder gives an `.md` file or pasted text, read it as the journey.

**Step 2. Read the tree** before asking anything:

1. `pa_get_entity(solutionId)`: title, description, all blocks, and any existing `stories` and `backbone`. If it isn't found, stop and ask the builder to check the ID.
2. `pa_get_context(solutionId, { ancestors: true, descendantsDepth: 0, productLineMeta: true })`: the opportunity, the product outcome, the business outcome and the personas.
3. `pa_get_product_line(productLineId)`: `settings.codebasePath`.
4. `pa_get_metric_tree(productLineId)`: the metric on the product outcome (`metricId`), its target and end date, and the input metrics already under it.
5. If the solution already has stories, count them, those with acceptance criteria and those marked done. Set their content aside until Phase 5 is finished, so the new map isn't a copy of the old one.
6. `pa_get_outline({ entityId: productOutcomeId })`: the sibling opportunities and the solutions already shipped under them. Phase 2 reads these.

**Persona:** use the solution's `personaId`, or the closest ancestor's. Look it up in `productLine.personas`.

**Step 3. Ask once.** Send one message with only what is still missing:

- **Codebases, always,** unless the prompt already settled it: name the one linked in the settings and ask whether this solution touches any others. If none is linked, ask for the path.
- **Journey:** only when the solution's `High-Level User Journey` block is empty or still placeholder text, and there is not enough in the description to know where the flow begins and ends. Ask for those two points.
- **Persona:** only when no `personaId` exists anywhere in the chain and the opportunity doesn't name who it is about.
- **Solution ID:** only when there isn't one.
- **The right code:** only when the tree and the code disagree about what shipped. Before you send the message, look in the linked codebase for this solution and for the nearby shipped ones. If the tree says something is live and the code doesn't have it, the codebase may be an old copy.
- **A second person:** only when the flow needs someone no persona describes and the sources don't say who they are.

Include in the same message what you will do if the solution already has stories: say how many, how many have acceptance criteria, and that you will carry those forward.

Do not ask about flow type, slices, scope or dependencies. You decide those.

---

# PHASE 2: WHAT HAPPENS TODAY

The backbone has to be true to the product that exists. Never build it from the tree alone when there is code to read.

**Step 1. Read the journey.** Note which parts it says exist today and which are new. Many journeys don't say.

**Step 2. Read what already shipped nearby.** Shipped solutions carry story maps that show how the product works today.
- Take the solutions with status `done` under this opportunity and under its sibling opportunities, the ones below the same product outcome.
- Open the map of each one whose title or description touches this flow: the same screen, data, persona or moment. Use `pa_get_story_map`, which is short. No map? Read its journey. Skip the rest, and log which ones you used.
- When a step or story matters to this flow, read it in full with `pa_get_story`. Its acceptance criteria say how the feature should behave.
- Note the names of their activities and steps, what they already let the persona do, and what they decided to leave out. Reuse a step's name when yours is the same step.
- They tell you where to look, not what is true. A shipped feature may have changed since, so confirm it in the code.

**Step 3. Check the journey against the code.** Open the screens, handlers, data and API calls behind the flow in every codebase the builder named. For each part of the journey, record one of: exists, exists but changes, new. Keep the file each finding came from.

**Step 4. Map the existing journey when it is missing.** If the solution has no usable journey, or the journey doesn't separate new from existing and the part that exists today crosses more than a couple of screens, run `ProductSkills/code-to-story-map-archeologist/SKILL.md` first. Give it the start point, the end point, the codebases and what you learned from the shipped solutions, and follow its section "When another skill calls this one". Use its map as the today part of yours.

**Step 5. Look one step either side.** Find what the user does just before the new part starts and just after it ends, in the product, by hand or in another app. The new part needs somewhere to live on the map.

**Step 6. Settle the flow type.** Most flows are driven by a person, often with system steps mixed in. When no person drives it, the flow is **platform-only**: every step is a system step, such as ingest, transform, expose, and the persona is whoever relies on the output.

If there is no codebase yet, say so in the log and work from the tree.

---

# PHASE 3: BUILD THE BACKBONE

**MUST read `references/story-mapping-manual.md`.** Read `references/slicing-lessons.md` when a step boundary feels borderline.

1. **Set the edges.** Say in one line where the story begins and where it ends. It ends when the persona has got the value, not when the screen closes.
2. **Tell it to the end first.** Write each step as a short verb phrase, in the order the persona lives it. Leave out what goes wrong and the variations until Phase 4.
3. **Keep that order.** Left to right is the order of the story. Never move a step because it is built first or matters more. Priority shows only top to bottom, in the slices.
4. **Run the "and then" test.** Read the row aloud with "and then" between neighbouring steps.
   - "And then they..." fits: it is the next step.
   - "Or they might..." fits: it is an option of the step before. It goes underneath as a story, not beside it.
   - Neither fits: a step is missing or in the wrong place.
5. **Keep everyone on one journey.** Tell the main persona's story first and bring other people in where they enter it. When two personas do the same activity, ask what is different for each. Add stories only where something is.
6. **Group steps into activities.** An activity is a bigger goal that several steps work toward. One solution often has one activity. Don't force several.
7. **Tag each step** `User` or `System`. A system step is a pipeline, agent, stored procedure or database job that must run to produce the persona's data. A new API is a story, not a step. Look for system steps nobody mentioned: if the persona views computed results, something computes them.
8. **Keep what already exists.** A step that was there before this solution and that it doesn't change stays on the map with no stories. Its type says where it happens: `Existing` (in the product), `Manual` (by hand or in person), `Other app`, or `System (existing)`. Add one only when the journey, the code or the builder shows it. A step this solution already built keeps its stories.

**What is never a step of its own:**
- **A different type of thing at the same moment** (vehicles, powered assets, drivers). The persona doesn't do these one after another, so it is one step with a story for each.
- **A way of clicking** (select all, a faster picker). It is a detail in a story.
- **Seeing something the persona just changed.** It belongs to the step where it is shown.
- **Create, edit and remove on the same screen.** One step, several stories.
- **A second way into the same screen.** One step; the difference is a story detail.
- **Opening or loading something.** It belongs to the step that uses it.
- **A screen state:** empty, loading, error, unsaved changes.

**Wording:**
- Start with a verb that says what the person is trying to do. "Manage", "process", "handle" and "use" don't.
- Keep every step at one level of detail: something a person starts and finishes before doing something else.
- Use the words users use, from the evidence and the screens.

**A moment that comes back later** is one step, unless the person is trying to do something different the second time.

**Platform-only flows** use stage order instead of the "and then" test. Neighbouring stages must differ on one axis only, pipeline stage or data source, never a mix. The first stage takes the first input, each stage feeds the next, and the last produces output someone relies on.

---

# PHASE 4: EXPLORE EACH STEP

Slicing needs options to choose from. Do this after the backbone reaches its end and before you name any slice. Skip steps that already exist and don't change.

**For each step, ask:**

1. **Good, better, best.** What is a good enough way to do this? What would be better? What would be best? Write each as a possible story. Stop at good enough when better adds nothing the outcome needs.
2. **What goes wrong.** What could fail here for the person, for the system (slow, offline, bad data) and for the business? What would the person do to recover?
   - If the person has to do more than read a message or try again, that is a possible story under this step.
   - Otherwise note it as a state for the acceptance criteria.
   - If the failure shows a better way to do the step, that is another option.
   - Stop when the answers stop changing the map.
3. **Leaving the product.** If the step sends the person somewhere else, what if they never finish there? How do the person and the product learn the result?
4. **Who else is here.** Does another persona do this step, and do they need something different? If nothing is different, they share the stories.

**For each activity, ask about the work in between:**

- What has to be set up before this works?
- What changes afterwards, in reports, notifications or someone else's work?
- Who approves it, looks after it or keeps an eye on it?
- What moves through several states, such as a request that is sent, approved or declined? List its states once, and say what each step does in every state.
- What data goes somewhere new? Say who can read it, and what must stay out.

Keep a short line per step with the options and failures you found. The reviewer needs it.

The answers are often missing stories, sometimes missing steps, and sometimes a missing person. If a new step appears, put it where it falls in the story and run the "and then" test again.

Nothing here is a requirement yet. Slicing decides what is in.

If a step collects more than about 8 possible stories, stop adding. Group them, or note that the step needs a closer look when its slice comes up.

---

# PHASE 5: SLICE

A slice is a horizontal band across the whole backbone. Each has one **Slice outcome**: the expected change in what the persona does, or something we want to learn.

**The first slice is the walking skeleton:** the thinnest version that lets the persona get from the beginning to the end and get value. For a platform-only flow, it is the thinnest pipeline that produces usable output.

Work like a painter: sketch the whole picture thinly, then add layers of detail. Get to good enough everywhere before going for better anywhere.

**For each slice, in order:**

1. **Who is it for, and who does it leave out?** Fewer people or fewer situations makes a slice smaller. Log who is left out.
2. **What will be different for them?** Write the Slice outcome from the opportunity and the product outcome. It says what the persona gets or does. "More sign-ups" is what the company wants, so it doesn't count.
3. **Walk the backbone left to right.** At each step ask: what do these people need here to reach that outcome? Would we refuse to release without it? Yes means in. Anything else is out, unless leaving it out saves no work. Don't rank by must, should and could; that lets everything back in.
4. **Thin what is in.** Take the good enough option unless the outcome needs a better one.
5. **Check it is whole.** Can these people go from the beginning to the end and get the value? A slice that stops halfway is not a slice. A step they get through with what exists today needs no story, but check that they have what it needs: settings, data, access. Follow every message that tells them to do something to its end, inside this slice.
6. **Cut it again.** Name the one story you would drop if you had to, and say what would break. If nothing would, drop it. Do the same with the constraints inside each story. Avoid work that a later slice throws away; state the limit instead.

**Later slices** serve more people or situations, or move steps from good enough to better, or answer a question about real use. Order them by what matters most for the product outcome. Two or three is usually enough.

**Rules:**
- **Size by what the slice changes or teaches,** not by how much fits in a sprint. AI builds quickly.
- **Real dates count.** If the product outcome's metric has an end date, or the tree names a deadline, check that the slices can move the outcome before it. If they can't, cut the first slice further and log it.
- **No outcome, no slice.** One slice is a valid answer. Every Slice outcome must trace to the opportunity or the product outcome, and you can name the story where the persona does the thing it promises.
- **In a mixed flow, never add a slice only to make the pipeline deeper.** The skeleton is judged by whether the persona finishes.
- **What is in no slice is left out,** and you list it in the review with the reason. It isn't lost, and it doesn't become a story.

**If the solution already has stories, open them now** with `pa_get_story_map`, and `pa_get_story` where you need the content. Match each one to your map:
- **Built by this solution (done):** it keeps its place, its slice and its done mark. Slice what is left to build around it.
- **Still fits:** keep it, and its wording where it is better than yours.
- **Covers something you missed:** decide if it belongs, and log it.
- **No longer fits:** list it in the review. The builder decides.

---

# PHASE 6: STORIES AND INPUT METRICS

## Write the stories

**MUST read `references/story-template.md` and `references/invest-and-slices.md`.** Read `references/splitting-patterns.md` when a story is too big.

- **One story, one step.** If it holds two intents, split it. If it is one intent that touches several steps, such as support for a second provider, keep one story under the first step it changes and name the others in its Context.
- **Every story is vertical:** the persona can see the difference when it is done. No "build the API" on its own.
- **Every story sits in exactly one slice.**
- **Number by slice, not by backbone order.** Slice 1 gets the lowest numbers.
- **The role is a persona from the product line,** the person who benefits most. When someone else uses the same story, name them in its Context instead of writing it twice. If none fits, use a plain role and log an open question. Never "a user", "a developer" or "the system", also for system stories.
- **Behaviour, not implementation.** No acceptance criteria. If Context needs more than about 5 constraints, the story is too big or you are writing its criteria.
- **Title:** a short verb phrase the persona could say, such as "Keep my changes when I pull".
- **Context names what the code has today,** from Phase 2: the screen, service or data this story touches, and what it must not break.
- **States go in Context** as one line: "States to cover in AC: empty, loading, error".

**Detail just in time.** Slice 1 stories get every section in full. Later slices get a title, the narrative, and one line in each section where you know something. Leave the rest for when the slice comes up. See "Detail a later slice".

```markdown
## Story N: [Title]

As a [specific persona],
I [action/need]
so that [benefit/value]

### Context
- **Existing system:** [what is already built that this touches]
- **Constraints:** [conventions, patterns, rules to follow]

### Out of Scope
- [What this story does NOT include]

### Dependencies
- [What must exist before this story can start]

### Human Verification
- [What the reviewer checks when this is done]
```

### System stories

- **Persona:** whoever relies on the output.
- **Action:** what the platform now produces for them, something they can observe.
- **Slicing:** by pipeline depth inside the stories. The simplest pipeline first; sources, accuracy and richness later. In a mixed flow a system story is in Slice 1 only if the persona can't finish without it.
- **Dependencies:** data and infrastructure, stated.

Worked system story, from `references/slicing-lessons.md`:

```markdown
## Story 2: Generate basic route recommendations from trip history

As a Dispatcher,
I receive route recommendations each morning based on yesterday's trip patterns
so that I can cut driver idle time without reading GPS data by hand.

### Context
- **Existing system:** Trip history in the data warehouse; no ML pipeline today
- **Constraints:** Runs overnight (batch); recommendations ready by 6 AM local

### Out of Scope
- Real-time traffic (Slice 3)
- Confidence scoring (Slice 3)

### Dependencies
- Trip history API (exists)
- Recommendation data model (Story 1)

### Human Verification
- Recommendations appear in the dispatcher dashboard by 6 AM
- Each references real trips from the previous day
```

## Propose input metrics

An input metric is a customer behaviour we can influence that should move the product outcome's metric. For each slice, ask: if this works, what will these people do more, less, sooner or more often?

1. **Reuse first.** If a metric in the tree already measures it, use that one.
2. **Propose one to three per slice,** and no more than about five new ones for the whole map. Each needs a name, a definition someone could calculate from, a direction (up or down), the slice, the stories that produce it, and one line on why it should move the product outcome.
3. **Include use.** At least one metric for Slice 1 says whether anybody used it.
4. **Never invent a value or a target.** Leave them empty.
5. **Measure behaviour, not output.** "Stories shipped" and page views alone say nothing about whether people succeed.

These are guesses about what drives the outcome until real use shows it. Say so in the review.

---

# PHASE 7: CHECK YOUR OWN WORK

Nothing reaches the builder before this passes.

## Self-check

First make a working list: one row for each behaviour, constraint, trade-off and edge case in the input, with the story or the left out entry that covers it. Then check the map, and fix what fails.

1. **Story order.** Every pair of neighbouring steps passes the "and then" test, or is a pipeline stage.
2. **Activities.** Each one's goal fits in a sentence without listing its steps. None has a single step unless the whole map does.
3. **True to today.** Every step marked existing has a file or a source behind it. Nothing that exists is drawn as new, including what nearby shipped solutions already do.
4. **Explored.** Every new or changed step was asked what goes wrong, and every activity was asked about the work in between.
5. **Whole and thin.** Slice 1 gets every person in it from the beginning to the end, with the settings, data and access each step needs. Nothing can come out of it without breaking that.
6. **Traceable outcomes.** Every Slice outcome leads to the opportunity and the product outcome, and a story in that slice delivers it.
7. **Vertical stories.** One intent, one slice, one persona, visible difference. No two stories wait for each other.
8. **Input covered.** Every row of the working list has a story or a left out entry with a reason. An empty row is a dropped detail.
9. **Nothing invented.** Every fact has a source, and every assumption is in the log.
10. **Metrics.** Each input metric is a behaviour with a definition and a direction, and none proposed as new is already in the tree.

## Fresh reviewer

Give the whole map to a reviewer that hasn't seen your reasoning: a general-purpose subagent. Send it:

- the input: the journey, the opportunity, the product outcome, and what you found in the shipped solutions and the code
- the working list and your short lines from Phase 4
- the map: backbone, slices with outcomes, stories, left out list, input metrics, open questions, and the decisions without their reasons
- the self-check list above, word for word

Leave the reasons out, so it judges the map and not your argument. Ask it to return, for each check, pass or the exact item that fails and why.

**Fixing without growing.** For a gap in Slice 1, first try to serve fewer people or state the limit. Add a story only when neither closes the gap. Then rerun the self-check on every story you touched and the ones that depend on it, and check 5 on the whole slice.

If a round found something that matters, send the fixed map to a fresh reviewer. **Stop after three rounds;** the last one looks only at what changed. Anything still disputed goes in the open questions, with both views.

If you can't start a subagent, reread the map from the top against the list yourself, and say in the review that no independent check ran.

---

# PHASE 8: ONE REVIEW

Present everything in one message that can be read in about ten minutes, in this order:

1. **Slice 1 as a short story.** 150 to 300 words. Give the persona a first name and a real situation, going from the beginning to the end. Include one thing that goes wrong and how they recover, if Slice 1 covers one. End on the value they got. Everything in it must be on the map; list anything you had to make up, such as a place or a time of day.
2. **The backbone** as a Mermaid diagram.
3. **The story map** as a table, then the slices with their outcomes.
4. **Input metrics** as a table: name, definition, direction, slice, and why it should move the product outcome. Mark the ones already in the tree.
5. **Decisions I made**, the ten that matter most: what I decided, why, and what I based it on.
6. **Open questions to take to real people or data**: the question, what I assumed for now, and what changes if I'm wrong.
7. **Left out**, one line each with the reason.
8. **What changed from the old map,** when there was one: stories that stay, change, are new or no longer fit.
9. **The independent check:** how many rounds, what it changed, and any fix nobody checked.
10. **The story cards** for Slice 1 in full, and for later slices the title, the narrative and what is known so far. When the message is getting long, offer the cards instead of pasting them.

End with one question: is this right to save? Say what saving will do: replace the stories and the backbone on the solution, add the new input metrics under the product outcome, and save the decisions, the open questions and the short story as tabs on the solution.

**When the builder comes back with changes:** apply them, rerun the self-check on what they touch, and show only what changed. If a change breaks a rule, say which rule, why it matters and what you'd do instead, using `references/quality-checklist.md`. The builder decides.

They may accept some metrics and not others. Save only the accepted ones.

### Formats

```markdown
| Activity | Step | Type | Persona | Story | Slice |
|----------|------|------|---------|-------|-------|
| AI route optimization | [System] Generate recommendations | System | Dispatcher | Story 1: Generate basic recommendations from trip history | Slice 1 |
| AI route optimization | Open the morning dashboard | Existing | Dispatcher | - | - |
| AI route optimization | Decide on each recommendation | User | Dispatcher | Story 2: Accept or dismiss a recommendation | Slice 1 |
| AI route optimization | Decide on each recommendation | User | Dispatcher | Story 3: Change a recommended route before accepting it | Slice 2 |
```

```markdown
| Slice | Slice outcome | For | Left out |
|-------|---------------|-----|----------|
| Slice 1 | Dispatchers cut idle time using yesterday's trips, without reading GPS data by hand | Dispatchers with one depot | Several depots |
```

The app shows everyone on one map, with the personas named above each activity.

Mermaid: one `flowchart TB`, each activity a lane with its steps in an `LR` row. No punctuation in labels. System steps use a `SYS -` prefix. Copy the full pattern from the manual.

---

# PHASE 9: SAVE

Only after the builder says yes. Write through MCP tools, never to a file.

**Step 1. Reread the solution** with `pa_get_entity(solutionId)`, in case it changed during the review.

**Step 2. Build one `Story` record per story:**

```ts
{
  id: string;                              // "story-1", "story-2", ... sequential in slice order
  title: string;                           // short verb phrase, one intent, no "+ X" at the end
  persona: string;                         // resolved persona name (e.g. "Molly (Dispatcher)")
  activity: string;                        // Activity from the backbone
  task: string;                            // the step this story belongs to, exactly as in the backbone
  iteration: { kind: "ws" | "enh" | "ga"; label: string };
  // See "iteration" below.
  narrative?: { role: string; action: string; benefit: string };  // parsed from "As a / I / so that"
  context?: string;                        // Context section content (markdown)
  outOfScope?: string[];                   // Out of Scope bullets (one string per bullet)
  dependencies?: string[];                 // Dependencies bullets
  humanVerification?: string;              // Human Verification section content
  acceptanceCriteria?: string;             // Leave undefined - populated by the AC writer skill
  analyticsEvents?: AnalyticsEventDef[];   // Leave undefined - populated by the AC writer skill
  taskType?: "user" | "system";            // "system" for a story under a system step. Omit (or "user") otherwise.
  // done and doneAt are toggled by the user in the app. Leave them out of a new story,
  // and carry them forward unchanged on a story that already has them.
}
```

**Required on every story:** `id`, `title`, `persona`, `activity`, `task` and `iteration` with both `kind` and `label`. The tool rejects the whole call if one is missing.

**`iteration`:**
- `label` is the full Slice outcome, word for word the same on every story in the slice. That is what groups them into one row.
- `kind`: Slice 1 is `"ws"`, the last slice is `"ga"`, every slice between is `"enh"`. Two slices are `ws` and `ga`. One slice is all `ws`.

**Step 3. Build the `backbone`:** every activity and step in map order, steps without stories included.

```ts
{
  id: string;                // "activity-1", "activity-2", ... in map order
  name: string;              // exactly the `activity` its stories use
  description?: string;      // only when every step of the activity is manual or other_app
  steps: {
    id: string;              // "step-1", "step-2", ... in map order, unique across activities
    name: string;            // exactly the `task` its stories use
    // The next three are only for steps without stories:
    status?: "in_product" | "manual" | "other_app";  // Existing and System (existing) -> in_product, Manual -> manual, Other app -> other_app
    description?: string;    // one short line on how it happens; only for manual and other_app
    persona?: string;        // who does the step, as in the stories
  }[];
}
```

A step without stories and without a `status` doesn't show on the map.

**Step 4. Carry forward what is already there.** The next call replaces the whole stories array and backbone; it doesn't merge.
- A story that survives keeps its `id`, `acceptanceCriteria`, `analyticsEvents`, `done` and `doneAt`. If its behaviour changed, say so in the review, because its acceptance criteria may no longer fit.
- New stories take the next free numbers. On a map with no earlier stories, number from `story-1` in slice order.
- Keep steps without stories, their order and descriptions the builder added.
- A finished or criteria-bearing story that no longer fits the map is never dropped without the builder agreeing in the review.

**Step 5. Write the map:** `pa_update_entity({ entityId: solutionId, patch: { stories: [...], backbone: [...] } })`.

**Step 6. Add the accepted new metrics:** `pa_create_metric(productLineId, { name, metricType: "product", frequency, valueFormat, parentMetricId })`. `parentMetricId` is the product outcome's `metricId`, or the input metric below it that this one drives most directly; use the parent's `frequency` unless the behaviour needs another. If the product outcome has no metric, don't create any. Say so, and keep them in the block below.

**Step 7. Save four accordion blocks on the solution** with `pa_add_block`, or `pa_update_block` when a block with that label is already there. Keep each under 5000 characters.

The app finds the last three by their label and shows each as a tab on the solution, so write the labels exactly like this. It counts the `###` headings, so use one for each decision and each question, and nowhere else.
- `Input Metrics`: one line per accepted metric with its name, metric id, definition, direction, slice and story ids. The `user-story-ac-writer` skill reads it to define the analytics events.
- `Story Map Decisions`: each decision as `### [the decision]` with its reason below, then `## Left out` with one bullet for each thing and its reason. The `user-story-ac-writer` skill reads it instead of asking again.
- `Story Map Open Questions`: each question as `### [the question]`, then `**Assumed for now:** ...` and `**If that's wrong:** ...` on lines of their own. The `user-story-ac-writer` skill reads this one too.
- `First Slice Story`: Slice 1 as a short story, as the builder approved it, with a last line that lists what you made up.

When a solution has an older `Story Map Decisions` block that also holds the open questions, move them to their own block.

**Step 8.** Tell the builder: "Saved. Refresh Product Agent to see the map on the solution's Stories tab, with the Decisions, Open questions and Tell the story tabs next to it." If any call failed, say which and what is missing.

---

# DETAIL A LATER SLICE

When the builder asks to detail a slice that already exists on the map:

1. Read the solution, its story map blocks (Phase 9, Step 7) and that slice's stories. Read the code again; it changed since the map was made.
2. Ask what the earlier slices taught, if the tree doesn't say. This is worth a question, because it can change the slice.
3. Run Phase 4 again for the steps in this slice, then write its cards in full.
4. Check and review as in Phases 7 and 8, for this slice only.
5. If the slice only changes stories it already has, save each with `pa_update_story`, which leaves the rest of the map alone. If it adds, removes or moves stories, save as in Phase 9 and carry everything else forward unchanged.

---

# RULES THAT PREVENT DAMAGE

1. **Two moments with the builder:** the input and the review. The only reason to interrupt is under "How to decide without asking".
2. **Log every decision and assumption.** Never present a guess as a fact.
3. **Nothing is saved before the builder says yes.**
4. **Never lose acceptance criteria, events or done marks when saving.**
5. **No acceptance criteria and no analytics events here.**
