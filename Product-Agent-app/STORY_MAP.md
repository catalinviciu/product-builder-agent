# User Story Map — Product Agent

> **Format:** Jeff Patton's User Story Mapping. Activities form the backbone (left → right),
> steps break each activity into sequential actions, and stories are the atomic user interactions.
>
> **Persona:** Product Builder — A product manager or product-minded builder who needs to extract, articulate, and maintain product context using the Discovery Tree framework.
>
> **Source of truth:** `app/lib/story-map.json`. This file is generated — do not edit directly.
> Run `npm run generate:story-map` to regenerate after editing the JSON.

---

## Backbone (Activity Overview)

| 1. Set Up a Product Line | 2. Share a Product Line | 3. Define Personas | 4. Define a Business Outcome | 5. Define a Product Outcome | 6. Map Opportunities | 7. Design Solutions | 8. Slice the User Journey into Stories | 9. Validate Assumptions | 10. Organize & Prioritize | 11. Map the Metric Tree | 12. Navigate & Review | 13. Manage Preferences | 14. Export Context for AI Agent |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |

---

## Activities


### Activity 1: Set Up a Product Line
> Create the top-level container that holds all discovery work for one product.

| Step | Story | Components |
|:-----|:------|:-----------|
| **Create product line** | Create a new product line with a name via the Product Line Selector | `Product Line Selector` |
|  | Create a product line that is linked to a GitLab or GitHub repo, so teammates can open it | `Product Line Selector` · `NewProductLineForm` |
| **Edit product line details** | Edit the product line title inline on the Overview page | `RootView` · `EditableText` |
|  | Edit the product line description with markdown formatting and preview | `RootView` · `EditableText` · `MarkdownToolbar` |
| **Configure product-line settings** | Open the Settings page for a product line from the sidebar header | `SectionNav` · `ProductLineSettingsView` |
|  | Pick a codebase path or explicitly skip from the Settings page empty state | `ProductLineSettingsView` |
|  | Edit or replace a saved codebase path from the Settings page | `ProductLineSettingsView` |
|  | Set a design-system skill path manually on the Settings page | `ProductLineSettingsView` |
|  | Select an analytics platform (or specify a custom one) manually on the Settings page | `ProductLineSettingsView` |
|  | Detect design system & analytics platform from the linked codebase via a copy-paste handoff | `ProductLineSettingsView` · `buildCodebaseDetectionPrompt` · `codebase-detector` |
|  | Review the detected design system and analytics platform, edit the design-system markdown, or override with a manual skill or platform | `ProductLineSettingsView` |
|  | See a redirect banner when arriving at Settings from a blocked AI action, fill in the missing fields highlighted with a focus ring, and return to the action once all settings are resolved | `ProductLineSettingsView` · `settings-redirect` |
|  | See the read-only base folder where this product line's prototypes will be saved, with a tooltip explaining the per-prototype subfolder convention | `ProductLineSettingsView` |
|  | View the predefined Story Map config (JSON path, MD path, generate script) in Settings — read-only, ProductAgent only | `ProductLineSettingsView` · `AccordionSection` |
| **Change product line status** | Change product line status (active, closed, archived) via the status indicator | `Product Line Selector` |
| **Delete product line** | Delete a product line from the Product Line Selector | `Product Line Selector` |
| **Start co-worker setup** | See co-worker intro card on first visit to an empty product line | `CoworkerIntroCard` · `EntityView (RootView)` |
|  | Copy co-worker setup prompt to clipboard and track Coworker Setup Started event | `CoworkerIntroCard` · `buildNewProductLineSetupPrompt` |
|  | Skip the intro card to add things by hand, with the co-worker button still there | `CoworkerIntroCard` · `CoworkerEmptyButton` · `EntityView (RootView)` |
|  | Re-access co-worker setup prompt via the compact button after dismissing the card | `CoworkerEmptyButton` |


### Activity 2: Share a Product Line
> Let teammates read and change a product line through a GitLab or GitHub repo, with changes approved there.

| Step | Story | Components |
|:-----|:------|:-----------|
| **Get Product Agent on your computer** | Have your coding agent set up Product Agent and check your access to the shared repo | `README.md` |
|  | Have your coding agent start or update Product Agent, with your product lines kept | `README.md` |
|  | Start Product Agent from a desktop shortcut that the setup creates | `README.md` · `create-shortcut.mjs` · `start.mjs` |
| **Link a product line to a repo** | Share a product line that is already in the app: link it to a repo and send its first version, with a copy saved first | `RepoPanel` · `ShareProductLineDialog` |
|  | Get a warning before linking a new or existing product line to a repo that is public, or that can't be checked | `ShareProductLineDialog` · `NewProductLineForm` · `PublicRepoBox` |
| **Open a shared product line** | Find the approved product lines in a repo from its link and open one in the app | `Product Line Selector` · `OpenSharedProductLineForm` |
| **Push changes for approval** | Send a linked product line to its repo and see how many changes need approval | `RepoPanel` |
|  | Push again while the request waits, so the same request has every change | `RepoPanel` |
|  | Confirm the first push to an empty repo, which goes straight to its default branch without approval | `RepoPanel` · `ConfirmDialog` |
|  | Copy a prompt after a push, so a coding agent shows what changed and writes a summary for the reviewer | `RepoPanel` |
|  | Create the request from the app once the prompt is copied, and stop seeing its button once it's used, closed or merged | `RepoPanel` |
|  | See that the app is checking if the request was merged, and have it look again for 5 minutes while the app is on screen | `RepoPanel` |
| **Pull the approved version** | See that a newer version is approved when opening a linked product line | `RepoPanel` |
|  | Get told to update Product Agent when the approved version was saved by a newer app | `RepoPanel` · `OpenSharedProductLineForm` |
|  | Go back to the approved version after a decline, with everything changed after the push kept | `RepoPanel` |
|  | Get the latest approved version of a linked product line, with own unsent changes kept | `RepoPanel` |
|  | See how many changes clash when two people changed the same thing, and copy a prompt to settle them with a coding agent | `RepoPanel` |
|  | Finish a pull with clashes, after confirming how many keep the own version | `RepoPanel` · `ConfirmDialog` |


### Activity 3: Define Personas
> Create and manage user/buyer personas for the current product line.

| Step | Story | Components |
|:-----|:------|:-----------|
| **View existing personas** | Expand the Persona Manager to see all personas for this product line | `PersonaManager` |
|  | Hover a persona name to read its description | `PersonaManager` · `Tooltip` · `MarkdownBlock` |
| **Add a persona** | Create a new persona with name and markdown description via the slide-over form | `PersonaManager` · `PersonaSlideOver` · `MarkdownToolbar` |
| **Edit a persona** | Click a persona to update its details, with a question before unsaved text is lost | `PersonaManager` · `PersonaSlideOver` · `MarkdownToolbar` |
| **Delete a persona** | Remove a persona with a confirmation prompt | `PersonaManager` |


### Activity 4: Define a Business Outcome
> Create the top-level strategic goal for the product line.

| Step | Story | Components |
|:-----|:------|:-----------|
| **Open Overview** | Navigate to the Overview page from the sidebar | `SectionNav` |
| **Add Business Outcome** | Create a new Business Outcome with title and description | `RootView` · `Add Root Form` |
| **Refine the entity** | Edit the entity title inline | `EntityView` · `EditableText` |
|  | Edit the entity description with markdown formatting and preview; unsaved text is saved when moving to another item | `EntityView` · `EditableText` · `MarkdownToolbar` |
|  | Add a content block (section, labels or quote), each with a line that says what it is for | `EntityView` · `Add Block Button` |
|  | See the first line of each folded section, or that it is not filled in yet, and edit or delete a content block | `EntityView` · `Block Toolbar` · `MarkdownToolbar` |
|  | Configure the outcome's metric — name, cadence, value format, starting value, target and date range — from the metric card | `EntityBlocks` · `MetricSettingsForm` · `BlockRenderer` |
|  | Record a metric data point and view progress in the interactive area chart with hover tooltips | `MetricCard` · `MetricChart` · `RecordValueForm` · `MetricRecordForm` |
|  | Change the status from a menu that says what each status means | `EntityView` · `Status Picker` |
|  | Copy the context anchor for AI reference | `AIActionsMenu` · `EntityView` |
|  | Delete the entity, or see why it can't be deleted while it still has children | `EntityView` |
|  | Mark entity as dropped, cascading the status to all children | `EntityView` · `Status Picker` |
| **Track signals** | Switch to the Signals tab on a Business Outcome to see the metrics feeding its own | `EntityView` · `SignalsTab` |
|  | Add a signal inline; it becomes a child metric under this outcome's metric in the metric tree | `SignalsTab` |
|  | Record a data point on a signal with the inline record form | `SignalCard` |
|  | Click a signal card to jump to the metric tree with that metric centred, to see what it feeds and what feeds it | `SignalCard` · `MetricTreeView` |
| **Add Product Outcome children** | Add a child Product Outcome from the children section | `EntityView` · `Add Child Button` |


### Activity 5: Define a Product Outcome
> Break a business outcome into measurable product-level results.

| Step | Story | Components |
|:-----|:------|:-----------|
| **Navigate to parent** | Open the parent Business Outcome via the Entity Tree or Breadcrumb, back at the place it was left | `SectionNav` · `EntityBreadcrumb` |
| **Add Product Outcome** | Create a new Product Outcome with title and description | `EntityView` · `Add Child Button` |
| **Refine the entity** | Edit the entity title inline | `EntityView` · `EditableText` |
|  | Edit the entity description with markdown formatting and preview; unsaved text is saved when moving to another item | `EntityView` · `EditableText` · `MarkdownToolbar` |
|  | Add a content block (section, labels or quote), each with a line that says what it is for | `EntityView` · `Add Block Button` |
|  | See the first line of each folded section, or that it is not filled in yet, and edit or delete a content block | `EntityView` · `Block Toolbar` · `MarkdownToolbar` |
|  | Configure the outcome's metric — name, cadence, value format, starting value, target and date range — from the metric card | `EntityBlocks` · `MetricSettingsForm` · `BlockRenderer` |
|  | Record a metric data point and view progress in the interactive area chart with hover tooltips | `MetricCard` · `MetricChart` · `RecordValueForm` · `MetricRecordForm` |
|  | View solution completion markers on the metric chart showing when child solutions were marked done | `MetricCard` · `MetricChart` |
|  | Change the status from a menu that says what each status means | `EntityView` · `Status Picker` |
|  | Copy the context anchor for AI reference | `AIActionsMenu` · `EntityView` |
|  | Delete the entity, or see why it can't be deleted while it still has children | `EntityView` |
|  | Mark entity as dropped, cascading the status to all children | `EntityView` · `Status Picker` |
| **Assign Personas** | Assign a primary persona via the Persona Picker | `EntityView` · `PersonaPicker` |
|  | Add or remove secondary personas via the multi-select picker | `EntityView` · `SecondaryPersonaPicker` |
| **Track signals** | Switch to the Signals tab on a Business or Product Outcome to see the metrics feeding its own | `EntityView` · `SignalsTab` |
|  | Add a signal inline with name, frequency, and format; it becomes a child metric and appears under this metric in the metric tree | `SignalsTab` |
|  | Record a data point on a signal with the inline record form | `SignalCard` |
|  | See a signal that has grown into an outcome of its own badged with that outcome's status and linking through to it | `SignalCard` |
|  | Edit, pause, resume, reorder or delete a signal | `SignalCard` · `SignalsTab` |
|  | Click a signal card to jump to the metric tree with that metric centred, to see what it feeds and what feeds it | `SignalCard` · `MetricTreeView` |
| **Add Opportunity children** | Add a child Opportunity from the children section | `EntityView` · `Add Child Button` |


### Activity 6: Map Opportunities
> Identify user needs and pain points that a product outcome could address.

| Step | Story | Components |
|:-----|:------|:-----------|
| **Navigate to parent** | Open the parent Product Outcome via the Entity Tree or Breadcrumb, back at the place it was left | `SectionNav` · `EntityBreadcrumb` |
| **Add Opportunity** | Create a new Opportunity with title and description | `EntityView` · `Add Child Button` |
| **Assign a Persona** | Assign a primary persona to the opportunity (primary only — secondary personas are available only on Product Outcomes) | `EntityView` · `PersonaPicker` |
| **Score opportunity with ICE** | Rate the opportunity using Impact, Confidence, and Ease sliders (1–10 each) to compute an ICE score | `EntityView` · `IceScorePanel` |
| **Refine the entity** | Edit the entity title inline | `EntityView` · `EditableText` |
|  | Edit the entity description with markdown formatting and preview; unsaved text is saved when moving to another item | `EntityView` · `EditableText` · `MarkdownToolbar` |
|  | Add a content block (section, labels or quote), each with a line that says what it is for | `EntityView` · `Add Block Button` |
|  | See the first line of each folded section, or that it is not filled in yet, and edit or delete a content block | `EntityView` · `Block Toolbar` · `MarkdownToolbar` |
|  | Change the status from a menu that says what each status means | `EntityView` · `Status Picker` |
|  | Copy the context anchor for AI reference | `AIActionsMenu` · `EntityView` |
|  | Delete the entity, or see why it can't be deleted while it still has children | `EntityView` |
|  | Mark entity as dropped, cascading the status to all children | `EntityView` · `Status Picker` |
|  | Copy an opportunity writing prompt to capture or refine the opportunity via the AI skill | `EntityView` · `AIActionsMenu` |
| **Add Solution children** | Add a child Solution from the children section | `EntityView` · `Add Child Button` |


### Activity 7: Design Solutions
> Propose concrete solutions that address an identified opportunity.

| Step | Story | Components |
|:-----|:------|:-----------|
| **Navigate to parent** | Open the parent Opportunity via the Entity Tree or Breadcrumb, back at the place it was left | `SectionNav` · `EntityBreadcrumb` |
| **Add Solution** | Create a new Solution with title and description | `EntityView` · `Add Child Button` |
| **Refine the entity** | Edit the entity title inline | `EntityView` · `EditableText` |
|  | Edit the entity description with markdown formatting and preview; unsaved text is saved when moving to another item | `EntityView` · `EditableText` · `MarkdownToolbar` |
|  | Add a content block (section, labels or quote), each with a line that says what it is for | `EntityView` · `Add Block Button` |
|  | See the first line of each folded section, or that it is not filled in yet, and edit or delete a content block | `EntityView` · `Block Toolbar` · `MarkdownToolbar` |
|  | Change the status from a menu that says what each status means | `EntityView` · `Status Picker` |
|  | Copy the context anchor for AI reference | `AIActionsMenu` · `EntityView` |
|  | Delete the entity, or see why it can't be deleted while it still has children | `EntityView` |
|  | Mark entity as dropped, cascading the status to all children | `EntityView` · `Status Picker` |
| **Add Assumption children** | Add a child Assumption from the children section | `EntityView` · `Add Child Button` |


### Activity 8: Slice the User Journey into Stories
> Turn a solution's high-level user journey into a structured set of INVEST-compliant stories that can be reviewed, refined, and handed to the agent.

| Step | Story | Components |
|:-----|:------|:-----------|
| **Slice empty user journey to populate the map** | Copy the slicer prompt from a Solution's empty Stories tab to start populating the story map | `EntityView` · `StoriesTab` · `buildUserStorySlicerPrompt` · `Toaster` |
|  | Answer one message at the start, then review the finished story map once: the first slice as a short story, the decisions the agent made and why, and the open questions with its assumptions | `ProductSkills/user-story-slicer/SKILL.md` · `ProductSkills/code-to-story-map-archeologist/SKILL.md` |
|  | Accept the input metrics the agent proposes for each slice, so they are added under the product outcome's metric and get analytics events with the acceptance criteria | `ProductSkills/user-story-slicer/SKILL.md` · `ProductSkills/user-story-ac-writer/SKILL.md` |
|  | [system] Slicer skill writes structured Story records into solution.stories[] in store.json (replaces previous MD-file output) | `ProductSkills/user-story-slicer/SKILL.md` · `schemas.ts (Story, StoryIteration)` · `store.ts (hydrate backfill)` |
| **Add a single story to a task cell** | Click the '+' affordance in a task cell to create a new story inline without re-running the full slicer | `PattonMap` · `AddStoryCell` · `addStoryToCell` |
| **Read the story map** | View activities, tasks, and iteration rows (one Walking Skeleton row, one or more Enhancement rows, one GA row — each with the team's chosen label) as a Patton-style grid with story cards at each task × iteration intersection | `StoriesTab` · `PattonMap` · `PattonMapCard` |
|  | See everyone's journey on one map, with who does it named above each activity, and on each story when more than one persona does the activity | `PattonMap` · `PattonMapCard` · `PersonaLabel` · `personasOfActivity` |
|  | See a story count next to each iteration label to size the slice at a glance | `PattonMap` |
|  | Scroll a wide map sideways from a scroll bar at the top that stays in view while moving down a deep map; the slice names stay in place | `PattonMap` · `ScrollMirror` |
|  | Open the map in full screen for more room, with the solution named at the top, and leave with the button or Escape | `StoriesTab` · `StoryMapToolbar` · `PattonMap` |
|  | Read and edit the story map's decisions, its open questions and the first slice told as a story, each on a tab of the solution that shows only when it has content | `EntityView` · `SectionTabContent` · `sectionTabOf` |
| **Open a story's details** | Open a story card from the Patton map to see its full details — id, title, iteration kind + label, activity → task crumb, acceptance criteria, and analytics events | `PattonMapCard` · `StoryDetailSlideOver` · `DashboardLayout` |
|  | Mark a story as done from the story detail slide-over so the Patton map card reflects shipped progress with a green check | `StoryDetailSlideOver` · `PattonMapCard` · `setStoryDone` |
|  | Navigate to the previous or next story in map reading order (WS → ENH → GA, left-to-right within each row) using ← / → buttons in the footer or ArrowLeft / ArrowRight keyboard shortcuts, staying within the active persona | `StoryDetailSlideOver` · `navigateStoryDetail` · `orderStoriesForTraversal` |
|  | Share a direct link to an open story via the ?story=<id> URL param — pasting the URL in a fresh tab opens the panel to that exact story | `StoryDetailSlideOver` · `useSearchParams` · `history.replaceState` |
| **Hand off a single story to the agent** | Click 'Plan & Implement story' in the slide-over footer — if codebase path and design system are configured, copies a prompt that runs the spec-to-build skill on that story with the product line's settings; otherwise redirects to Settings with a banner listing the missing fields | `StoryDetailSlideOver` · `buildSpecToBuildPrompt` · `runGatedPlanImplement` · `ProductLineSettingsView` · `Toaster` |
|  | Click 'Plan & Implement' on a slice of the story map to copy the same prompt for that slice's unfinished stories, with the same settings check; the button is gone once every story in the slice is done | `PattonMap` · `buildSpecToBuildPrompt` · `ProductLineSettingsView` · `Toaster` |
|  | See muted helper text instead of the button when the open story has no acceptance criteria, so only ready stories can be handed off | `StoryDetailSlideOver` |
| **Add acceptance criteria + analytics events to stories** | Click the toolbar 'Add acceptance criteria' button — if an analytics platform is configured, copies the AC writer prompt with the platform's event-tracking syntax resolved from product-line settings; otherwise redirects to Settings with a banner listing the missing analytics-platform field | `StoryMapToolbar` · `StoriesTab` · `buildUserStoryAcWriterPrompt` · `settings-redirect` · `openSettingsWithRedirect` |
|  | [system] AC writer skill writes structured acceptance_criteria + analytics_events into solution.stories[] in store.json (replaces previous MD-file output) | `ProductSkills/user-story-ac-writer/SKILL.md` |
|  | See that a story added by hand still needs refining, and click 'Refine story' to copy a single prompt that fills in its definition and acceptance criteria | `StoryDetailSlideOver` · `buildRefineStoryPrompt` · `Toaster` |


### Activity 9: Validate Assumptions
> Surface and test the riskiest assumptions behind a solution.

| Step | Story | Components |
|:-----|:------|:-----------|
| **Navigate to parent** | Open the parent Solution via the Entity Tree or Breadcrumb, back at the place it was left | `SectionNav` · `EntityBreadcrumb` |
| **Add Assumption** | Create a new Assumption with title and description (auto-generates Impact if True and Evidence blocks) | `EntityView` · `Add Child Button` |
| **Classify the Assumption** | Assign an assumption type (Desirability, Usability, Feasibility, Viability, or Ethical) via the type picker | `EntityView` · `AssumptionTypePicker` |
|  | View the colored type pill on the entity and on child cards in the parent grid | `EntityView` · `ChildEntityCard` |
| **Refine the Assumption** | Edit the entity title inline | `EntityView` · `EditableText` |
|  | Edit the entity description with markdown formatting and preview; unsaved text is saved when moving to another item | `EntityView` · `EditableText` · `MarkdownToolbar` |
|  | Add a content block (section, labels or quote), each with a line that says what it is for | `EntityView` · `Add Block Button` |
|  | See the first line of each folded section, or that it is not filled in yet, and edit or delete a content block | `EntityView` · `Block Toolbar` · `MarkdownToolbar` |
|  | Change the status from a menu that says what each status means | `EntityView` · `Status Picker` |
|  | Copy the context anchor for AI reference | `AIActionsMenu` · `EntityView` |
|  | Delete the entity, or see why it can't be deleted while it still has children | `EntityView` |
|  | Mark entity as dropped, cascading the status to all children | `EntityView` · `Status Picker` |
| **Add Test children** | Create a new Test under the assumption (auto-generates Define Test and Pass/Fail Criteria blocks) | `EntityView` · `Add Child Button` |
| **Classify the Test** | Assign a test type (Prototype Test, One-Question Survey, Data Mining, or Research Spike) via the type picker | `EntityView` · `TestTypePicker` |
|  | View the colored type pill on the entity and on child cards in the parent grid | `EntityView` · `ChildEntityCard` |
| **Refine the Test** | Edit the entity title inline | `EntityView` · `EditableText` |
|  | Edit the entity description with markdown formatting and preview; unsaved text is saved when moving to another item | `EntityView` · `EditableText` · `MarkdownToolbar` |
|  | Add a content block (section, labels or quote), each with a line that says what it is for | `EntityView` · `Add Block Button` |
|  | See the first line of each folded section, or that it is not filled in yet, and edit or delete a content block | `EntityView` · `Block Toolbar` · `MarkdownToolbar` |
|  | Change the status from a menu that says what each status means | `EntityView` · `Status Picker` |
|  | Copy the context anchor for AI reference | `AIActionsMenu` · `EntityView` |
|  | Delete the entity, or see why it can't be deleted while it still has children | `EntityView` |
|  | Mark entity as dropped, cascading the status to all children | `EntityView` · `Status Picker` |


### Activity 10: Organize & Prioritize
> Manage entity statuses and views to focus on what matters most.

| Step | Story | Components |
|:-----|:------|:-----------|
| **Change entity status** | Change an entity's status (draft, explore, commit, done, archived, dropped) via the Status Picker | `EntityView` · `Status Picker` |
| **Switch view modes** | Switch between Grid and Kanban views using the view mode toggle | `EntityView` · `View Toggle` |
| **Move entities between statuses in Kanban** | Drag a child card from one Kanban column to another to change its status | `Kanban View` · `ChildEntityCard` · `Drag Overlay` |
| **Stack-rank entities by priority** | Drag cards up or down within a Kanban column to reorder by priority | `Kanban View` · `ChildEntityCard` · `SortableContext` |
|  | Reorder root Business Outcome cards within a column on the Overview page | `RootView` · `ChildEntityCard` · `SortableContext` |
| **Show/hide archived and dropped** | Toggle visibility of archived and dropped items in the Done column | `Kanban View` · `Archived Toggle` |
| **View priority-sorted grid** | View cards in Grid mode grouped by status priority: commit, explore, draft, done, archived, dropped | `Grid View` · `ChildEntityCard` |
| **Compare ICE scores** | Compare ICE score badges on opportunity cards to prioritize across the grid | `ChildEntityCard` · `ICE Badge` |


### Activity 11: Map the Metric Tree
> Map what you measure and what drives it, then pick the metrics worth moving by attaching outcomes to them.

| Step | Story | Components |
|:-----|:------|:-----------|
| **Switch to Metric Tree view** | Toggle from Discovery Tree to Metric Tree using the sidebar segmented control | `SectionNav` · `ViewModeToggle` |
| **Browse metric relationships** | View every metric arranged as a recursive tree, with a solid connector into a metric that carries an outcome and a dashed one into a plain tracking metric | `MetricTreeView` · `MetricTreeCard` |
|  | Read each card metric-first: the metric name, its current value with how often it is recorded, then the outcome being worked on it, the move that outcome is going for, and chips for its status and the metric's type | `MetricTreeCard` |
|  | Open an outcome's detail view from its title on the metric card, or from Open outcome in the card's actions menu | `MetricTreeCard` · `EntityView` |
|  | Zoom in or out on large metric trees using the zoom controls | `MetricTreeView` |
| **Focus on one metric** | Click a metric to read it alongside its parent and all of its children at full size, while every other card shrinks to a tile that keeps its place in the tree | `MetricTreeView` · `MetricTreeCard` |
|  | See the board scroll so the focused metric and its family sit in the middle of the view | `MetricTreeView` |
|  | Hover a shrunken tile to read its full card in a popover, so you can find your way around the rest of the tree without leaving the metric you are on | `MetricTilePreview` · `MetricTreeCard` |
|  | Click a shrunken tile to move the focus there, or press Escape to go back to the root | `MetricTreeView` · `MetricTreeCard` |
|  | Return to the tree later and find it focused on the metric you left it on | `MetricTreeView` · `tree-focus-memory` |
|  | See the tree open folded to just the focused metric and its ancestors, with every other branch collapsed behind a pill showing how many active metrics are hidden underneath, and expand or collapse a branch without losing your place or changing focus | `MetricTreeView` · `BranchToggle` |
| **Add a metric** | Add a metric from a modal, choosing whether it sits at the top of the tree or feeds an existing one, with a searchable parent picker; the tree then scrolls to centre the new card | `MetricTreeView` · `MetricSettingsForm` · `MetricParentPicker` |
|  | Add an input metric under an existing metric from the card's actions menu; it inherits the parent's type and cadence as defaults, and the tree centres on it once created | `MetricTreeCard` · `MetricSettingsForm` |
|  | Record a plain metric's current value straight from its edit form, logged against the period you are in now | `MetricSettingsForm` |
|  | Edit a metric in place from its actions menu: name, type, cadence, format and its current value. Target and date fields only appear once an outcome is driving the metric. | `MetricTreeCard` · `MetricSettingsForm` |
|  | Label a metric as a business or a product metric and see that label on its card | `MetricSettingsForm` · `MetricTreeCard` |
|  | Record a metric daily, weekly, monthly or quarterly; a value dated mid-period snaps to the period's start | `MetricSettingsForm` · `MetricRecordForm` |
|  | Delete a metric from its actions menu, confirming in a dialog; its children rise to take its place | `MetricTreeCard` |
| **Attach an outcome to a metric** | Turn a plain metric into something you are actively moving by naming an outcome for it; the level is derived from the tree, so a metric with no outcome above it becomes a Business Outcome and any other becomes a Product Outcome | `MetricTreeCard` · `AddOutcomeForm` |
|  | See the new outcome appear in the discovery tree under the outcome on the nearest ancestor metric | `SectionNav` · `EntityView` |
|  | Mark an outcome done, dropped or archived and watch its metric card go back to being a plain metric, keeping a status-badged link to the finished outcome | `MetricTreeCard` |
|  | Attach a fresh outcome to a metric whose previous outcome is finished, so the same metric can be worked again later | `MetricTreeCard` · `AddOutcomeForm` |
| **Reparent a metric** | Move a metric under a different parent, or to the top of the tree, from a searchable picker; the tree scrolls to centre the metric wherever it lands | `MetricTreeCard` · `MetricParentPicker` |
|  | See every outcome on the moved metric follow it in the discovery tree, finished ones included, since the two trees are locked together | `MetricTreeCard` · `SectionNav` |
|  | Be blocked from a move that would put a Business Outcome underneath a Product Outcome, or create a cycle | `ReparentDropdown` |


### Activity 12: Navigate & Review
> Move through the discovery tree to review and connect ideas.

| Step | Story | Components |
|:-----|:------|:-----------|
| **Open Overview** | Navigate to the product line overview by selecting Discovery Tree in the sidebar view toggle | `SectionNav` · `ViewModeToggle` |
| **Browse the entity tree** | Navigate to any entity by clicking it in the sidebar tree; finished ones are left out unless open | `SectionNav` |
| **Use breadcrumbs** | Jump to any ancestor entity using the breadcrumb trail | `EntityBreadcrumb` |
| **Switch product line** | Switch to a different product line via the Product Line Selector | `Product Line Selector` |
| **Toggle sidebar** | Collapse or expand the sidebar to control workspace layout | `DashboardLayout` · `Sidebar Toggle` |


### Activity 13: Manage Preferences
> Customize how the workspace looks and behaves.

| Step | Story | Components |
|:-----|:------|:-----------|
| **Set display theme** | Open the account menu to access display preferences | `AccountMenu` |
|  | Choose between automatic (time-based) or manual light/dark theme | `AccountMenu` · `ThemePreferenceContext` |
| **Configure analytics consent** | Accept or decline anonymous analytics consent on first launch via the consent banner | `ConsentBanner` |


### Activity 14: Export Context for AI Agent
> Generate context-rich prompts from the discovery tree to drive AI-assisted planning and coding.

| Step | Story | Components |
|:-----|:------|:-----------|
| **Copy entity anchor** | Copy a context anchor for any entity to reference it in an AI agent | `AIActionsMenu` · `EntityView` |
| **Ask the agent without an anchor** | Ask a coding agent a question or give it a task about the product without pasting an anchor, and the agent finds the relevant entities itself from the tree outline, including done, dropped and archived work | `pa_get_outline` · `MCP server instructions` |
| **Reorganise the tree with the agent** | Ask a coding agent to move an item, with everything under it, to another parent, such as an opportunity that belongs to a different outcome; an outcome takes its metric along, and a move that doesn't fit the tree is refused with the reason | `pa_move_entity` |
| **Generate solution planning prompt** | Click 'Plan & implement this solution' on a Solution entity — once it has an unfinished story with acceptance criteria, copies a prompt that runs the spec-to-build skill and asks which slice to build; until then the action says what is missing. Without a codebase path and design system it redirects to Settings with a banner listing the missing fields | `AIActionsMenu` · `EntityView` · `buildSpecToBuildPrompt` · `ProductLineSettingsView` |
| **Generate opportunity writing prompt** | Copy an AI writing prompt from a Product Outcome to launch the opportunity writer skill for a new opportunity | `AIActionsMenu` · `EntityView` · `buildOpportunityWriterPrompt` |
|  | Copy an AI writing prompt from an existing Opportunity to launch the opportunity writer skill for editing | `AIActionsMenu` · `EntityView` · `buildOpportunityWriterPrompt` |
| **Brainstorm solutions for an opportunity** | Copy an AI prompt from an Opportunity to launch the solutions brainstormer skill, which starts from the builder's ideas and today's journey and adds up to 5 independent approaches | `AIActionsMenu` · `EntityView` · `buildSolutionsBrainstormerPrompt` |
| **Generate WIP briefing** | Copy an AI prompt from the Product Line overview to generate a WIP briefing covering metric health, management signals, and insights per product outcome | `RootAIActionsButton` · `RootView` · `buildWipBriefingPrompt` |
| **Generate product line setup prompt** | Copy a co-worker setup prompt from the Root AI Actions menu to define a product line's Business Outcome, Product Outcome, and Opportunities via the new-product-line-setup skill | `RootAIActionsButton` · `RootView` · `buildNewProductLineSetupPrompt` |


---

## Maintenance

- **Source of truth:** `app/lib/story-map.json`
- **Types:** `app/lib/story-map-schema.ts`
- **Regenerate:** `npm run generate:story-map`
- **Component names** should match actual component/element names in the codebase
- When adding a new feature, add its stories to the relevant activity (or create a new activity)
- When a feature ships, update the JSON and regenerate this file
