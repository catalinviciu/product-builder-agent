# Slicing lessons from practice

Worked wrong-vs-right examples. Read these when a backbone Step boundary or a story split feels borderline. Each names why the wrong version is wrong, so you can spot the same shape in new work.

---

## Backbone: where a Step boundary lands

### Bad: splitting reassignment history by read and write

| Activity | Step | Type | Layer |
| --- | --- | --- | --- |
| Correct retroactive driver attribution | Correct a historical driver assignment through an existing source | User, existing | Trigger |
| Correct retroactive driver attribution | Propagate correction to matching video events | System | Slice 1 |
| Correct retroactive driver attribution | Recompute the corrected driver's safety score | System | Slice 1 |
| Correct retroactive driver attribution | Update coaching session membership | System | Slice 1 |
| Correct retroactive driver attribution | Sync corrected data to Redshift | System | Slice 1 |
| Review reassignment history | Record the reassignment in the activity log | System | Slice 2 |
| Review reassignment history | Review driver and change history on event details | User | Slice 2 |

The Slice 2 steps split one thing into recording it and seeing it. Keep activity-log creation as a System Step in the correction Activity and rely on the existing event-details view to display it; do not add a separate read/display Step.

### Bad: overlapping state machine

Splitting "Filter the livemap by selecting attribute values" into two User Steps:
- Step A: open panel, browse tree, select values, apply
- Step B: modify active filters via the panel (reopen, change, apply)

Wrong because Step B is just Step A's panel working when filters already exist. Reopening with pre-checked state is the same staged-apply state machine. Two Steps sharing one state machine is coupling, not independence.

The merge rule: same interaction surface AND same state machine means one Step. "First-time select" and "modify existing selection" in the same panel are one Step. But "remove via a chip" is a different surface with a different pattern (immediate removal, no staged apply), so it stands alone.

### Bad: scenario disguised as a Step

Treating "empty filter results on the map" as its own thing when it is a scenario of the search Step.

Wrong because "no matching attributes in the search tree" and "no vehicles match applied filters on the map" are different behaviours in different components. Bundling them conflates search results with map results. They belong to different Steps, not one.

### Bad: options drawn as steps

Slicing the Activity "Associate entities to attribute values" into these neighbouring Steps:
- Associate vehicles to a value
- Associate powered assets to a value
- Associate drivers to a value
- Select all / deselect all
- See association counts per value

Wrong because nobody lives it in that order. Read it with "and then": "she associates vehicles, and then she associates powered assets, and then she selects all". It should be "she associates vehicles, **or she might** associate drivers". "Or they might" means an option, and options go underneath the step.

| Card | What it really is | Where it goes |
|------|-------------------|---------------|
| Vehicles, powered assets, drivers | A different type of thing at the same moment | One story each under one Step |
| Select all / deselect all | A faster way of clicking | A detail in a story, or an AC scenario |
| See association counts | Seeing the result, on the list screen | A story under the list Step |

**The fix:**
- Step: "Assign entities to a value". Stories: assign vehicles, assign powered assets, assign drivers.
- Step: "Check the list of values". Story: see how many entities each value has.

Now the row reads as a story: "she assigns entities to a value, and then she checks the list". Slicing also gets easier, because Slice 1 can take vehicles only and still cover the whole backbone.

### Good: a recovery that earns a story

A dispatcher accepts a route and the driver has already left. She has to call the driver and change the route, so "Change an accepted route" is a story under that Step. In the same flow the recommendations can be slow to load. She only waits, so that is a state for the acceptance criteria.

The test: does the person have to do something to get back on track? Yes is a story. No is a state.

---

## Stories: read-only display vs interaction

### Good: split when the display layer carries real weight

Splitting "Filter the livemap by selecting attribute values" into:
- Story 1: open the panel and browse available attributes (read-only: component structure, API integration, tree rendering)
- Story 2: select values and filter the livemap (interaction: checkboxes, staged state machine, map update)

Works because Story 1 is data display and Story 2 is state management layered on top. The AI builds the component in Story 1, extends it in Story 2, no rework. Each delivers value alone: browse what is available, then act on it.

### Bad: split when the display is trivial

Splitting "View and manage active filter chips" into:
- Story A: view filter chips (render active filters as labels)
- Story B: remove or modify filters (click X, reopen panel)

Wrong because rendering a list of labels is not a substantial buildable unit. Chips without dismiss buttons are an incomplete pattern with no standalone value. "See my filters" and "manage my filters" are one user intent.

The rule: only split read-only display from interaction when the display has substantial independent complexity, an API call, data transformation, real component architecture, standalone value. If it is "render a list of labels, badges, or counts", it stays with its interaction in one story.

---

## System Steps: slice by pipeline depth

### Good: each slice a deeper pipeline layer

An agentic workflow that reviews uploaded contracts and flags risky clauses:
- Story 1: [System] parse documents and extract clause text (OCR + extraction)
- Story 2: [System] identify high-risk clauses with rule-based heuristics
- Story 3: review flagged clauses with risk explanations (User)
- Story 5: [System] use an LLM for nuanced risk analysis (replaces heuristics)
- Story 6: [System] learn from user overrides (feedback loop)

Works because each System story builds a deeper layer. Story 1 extracts. Story 2 analyses simply (rules). Story 5 analyses richly (LLM). Each produces progressively richer output for the same downstream User Step. The walking skeleton ships with heuristics, good enough to be usable; the LLM improves accuracy in a later slice.

The principle: slice by pipeline depth and sophistication, not by technical component (that would be horizontal). Every slice produces observable output the downstream user can verify. "Build the ingestion layer" is horizontal. "Produce basic recommendations from yesterday's data" is vertical, thin but end to end.

### Bad: hiding system complexity inside a User Step

Journey says: "The dispatcher opens the morning dashboard and sees AI-generated route recommendations." Treating this as one User Step ("view recommendations") with no System Step.

Wrong because the pipeline behind it (trip ingestion, pattern analysis, route computation, recommendation generation) is months of work. Hiding it inside a story's context makes it invisible to planning, impossible to slice, and produces a story that fails INVEST's Small. The journey author assumed the pipeline exists. It does not.

The fix: surface the System Step in the backbone. Ask "what produces these recommendations?" Add System Steps for the pipeline steps that carry real effort. The User Step ("view recommendations") then covers only the UI that displays what the pipeline produced.
