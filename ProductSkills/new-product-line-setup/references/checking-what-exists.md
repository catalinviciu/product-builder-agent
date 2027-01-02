# Checking what's already there

A product line often has work in it before this skill runs: research, a proof of concept, a pilot, outcomes somebody thought about. Respect it. Your job is to find what breaks the rules, say why, and leave the rest alone.

**Several product outcomes are fine when each has its own goal.** A new product can have found several goals, and several teams can each work on one. Never try to bring them down to one.

## See the whole before the parts

Do this first when the tree already has outcomes or opportunities. A question about one job or one outcome comes later. With only a few items in the tree, do the same and keep it short.

**1. Read all of it.** Every outcome and every opportunity, with their evidence, and the research the builder gave you. Include finished opportunities and the results of finished tests, because they show what was learned. For each opportunity, note who it's about, what they were trying to do, what stopped them, and what shows it.

**2. Set the current structure aside and group what you read.** Put together what the same people were trying to achieve, in their words, wherever it sits in the tree today. For each group, work out if it's a goal of its own or a part of another one's job, with "One goal, one job, one product outcome" in `product-outcomes.md`. Then give each goal its one job, its product outcome and its opportunities. Several goals side by side are fine.

**3. Write down your view:** how you understand these people, and how you'd structure it. Say how much evidence each goal has, and what you can't place.

**4. Compare it with the tree.** Every outcome and every open opportunity gets a place: it stays, moves, changes level, joins another one, or you don't know. **Keep what's there unless the evidence gives you a reason to change it.** Different words for the same thing aren't a reason. If the structure already fits, say so.

**5. Show both to the builder,** as in "The first message" of `SKILL.md`, and agree on the view first. They know things the tree doesn't say. When they see it differently, ask what they've seen and update your view.

**6. Agree on the changes.** Show the full list, grouped by goal, with the reason for each. They can take all, some or none. Change nothing before they say yes. Then go on with the checks below, for what's left.

## What to check

Look at everything that isn't done, dropped or archived. Read finished work for what it teaches, and don't correct it.

**The structure**

| Check | When it fails |
|:--|:--|
| Each goal has one job and one product outcome | Several outcomes share a goal, several jobs are listed under one goal, or an outcome is only a part of another one's job |
| Each product outcome sits directly under the business outcome it drives | It sits under another product outcome, or the builder can't say how it leads to the business outcome |
| Each opportunity sits under the product outcome it holds back | Solving it would move a different outcome |
| Something is at the right level | A business outcome says what users do, an opportunity is a feature, an outcome is really an input metric |
| Nothing is there twice | Two outcomes count the same behaviour, or two opportunities describe the same pain |
| It's one product | Some outcomes belong to something people would choose and pay for separately |

**The metric tree.** Read it together with the discovery tree:

| Check | When it fails |
|:--|:--|
| You can follow every metric up to a business outcome | A metric stands alone, so nobody knows what it moves |
| At least one product outcome counts people getting a job done | They're all stages, such as sign-ups |
| The funnel has no big hole | There are metrics for getting people in, and none for whether they get the job done |
| Activation counts people getting what they came for | It counts a setup step |
| Each open opportunity has a place in the funnel | You can't say which metric would go up if it were solved |

**Each business outcome:** a business result, one direction, and a growth strategy when it's to increase revenue. See `business-outcomes.md`.

**Each product outcome:** the three questions in `product-outcomes.md`, a goal and a job behind it, a metric that counts what the title says, and a guardrail of its own. Propose one for every outcome that's still being worked on and has none.

**Each opportunity:** a problem that names no solution, with somebody who has it.

**Solutions and below:** use only the outline. A solution in `commit` with no assumptions under it is worth a mention. Leave the rest to the skills for those levels.

**Evidence:** look for what supports each claim in the builder's research, notes and metrics. Add the source when you find it. When you don't, mark the claim as an assumption, with a next step to test it.

## How to sort what you find

| Kind | What it means | Example |
|:--|:--|:--|
| Fix first | It would send the work in the wrong direction | The product outcome is "10,000 accounts" |
| Worth fixing | Right idea, badly written or in the wrong place | An opportunity under the wrong outcome |
| Missing | Nothing's wrong, a field from the output schema is empty | No job written down, or an outcome without its own guardrail |
| Fine | Leave it alone, and say so | |

**Work that was stopped halfway is fine.** A business outcome with no product outcome yet, or with a `Where We Stopped` block and the user's goal, job and today's map on it, is waiting to be continued. Don't report it as a problem.

Something missing isn't a mistake, so don't present it as one. Offer to fill it in, starting with the outcome they'll work on first.

For each finding, name the item by its title, say which rule it breaks and why that matters for this product, and give your fix. Show the five that matter most and say how many more there are.

When a rule and the builder's evidence disagree, ask. People paying for something you wouldn't have expected is evidence.

## What to do with each outcome

- **Keep** it. This is the usual answer for one that passes. Suggest a new date if the old one has passed.
- **Change** it, when it's the same outcome badly worded and its metric still fits. Show old and new.
- **Replace** it, when it should measure something else. Add a new outcome with its own metric and suggest the builder closes the old one, so its history keeps its meaning.
- **Move** it, when it's fine but in the wrong place. A product outcome with its own goal that sits under another product outcome goes directly under the business outcome. `pa_move_entity` moves an outcome or an opportunity with everything under it, and an outcome takes its metric along. An opportunity doesn't: when its `Key Metric` block names a metric in the tree, move that one too with `pa_reparent_metric`. Say where it goes and why, and move it only after the builder agrees.
- **Merge** two that count the same thing: keep the one with the most history and suggest closing the other.
- **Turn it into an opportunity,** when the evidence shows it's a step in another outcome's job. When no outcome covers that job yet, agree on that one first, with its goal, job and guardrail, and save it. The app can't change its level, so once the builder agrees:
  1. Create an opportunity under the outcome that covers the whole job, with the evidence from the old one. Write only the problem somebody has in that part. When nobody has one, don't create it.
  2. Move the old outcome's open opportunities to that same outcome with `pa_move_entity`. One that says the same as the new one is enough, so don't create a second.
  3. Put the old outcome's metric under the metric it moves with `pa_reparent_metric`, and name it in the new opportunity's `Key Metric` block.
  4. The old outcome now shows under the other one. Ask if you can archive it, with `pa_update_entity`, and do it on a yes. Its history stays.
- **Turn it into an input metric,** when it's a stage of the funnel, such as sign-ups, also when a team works on it. Move its open opportunities to the outcome it helps. Its metric stays, so move that under the metric it moves with `pa_reparent_metric`. Don't create a second one. Then ask if you can archive the outcome.
- **Give it a metric,** when it has none. Create one with `pa_create_metric` under the metric of the outcome above it, then use `pa_attach_outcome` with the outcome's `entityId`.

Before you suggest closing an outcome, say where its open opportunities go, and move them with `pa_move_entity` once the builder agrees.

Never suggest closing an outcome only because there are others.

## Which one to work on first

When several product outcomes pass, propose the one with the biggest impact as the first step. Compare them on:

1. **Impact:** how much of the business outcome would follow if it moved? How many people have the goal, how often, and how much does it cost them today?
2. **Evidence:** what people already did counts most, such as a workaround they built, a pilot they signed up for or money they paid. Then what they said, then what the team believes.
3. **What depends on it:** an outcome the others need comes first.
4. **How soon you'll learn:** when two are close, take the one with a pilot ready to start.

Impact leads. A ready pilot doesn't make a small outcome a big one.

> "I'd start with **<title>**, because <the reason, with the evidence>. The others stay as they are. Is one team working on this, or several?"

- **One team:** one outcome at a time is easier, because each one needs its own interviews, tests and numbers. Say that once.
- **Several teams:** several outcomes can be active together, one for each team. Check that two teams aren't working on the same behaviour.

**It's the PM's call.** If they want several active with one team, or a different one first, go with it.
