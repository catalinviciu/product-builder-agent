# Checking what's already there

A product line often has work in it before this skill runs: research, a proof of concept, a pilot, outcomes somebody thought about. Respect it. Your job is to find what breaks the rules, say why, and leave the rest alone.

**The number of outcomes is never a problem by itself.** A new product can have found several jobs and written an outcome for each one. Several teams can work on the same product line, each on its own outcome. Judge each outcome on its own, then help the builder choose where to start.

## What to check

Look at everything that isn't done, dropped or archived. Read finished work for what it teaches, and don't correct it.

**The structure**

| Check | When it fails |
|:--|:--|
| Each product outcome sits under the business outcome it drives, or under a product outcome it's a step towards | The builder can't say how one leads to the other |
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

**Each product outcome:** the three questions in `product-outcomes.md`, a goal and a job behind it, a metric that counts what the title says, and a guardrail of its own. Propose one for every outcome that's still being worked on and has none. An outcome that's a step towards another one, or a driver with its own team, only needs questions 2 and 3, and only when the product line has another outcome that passes all three.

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
- **Move** it, when it's fine but in the wrong place. `pa_move_entity` moves an outcome or an opportunity with everything under it, and an outcome takes its metric along. Say where it goes and why, and move it only after the builder agrees.
- **Merge** two that count the same thing: keep the one with the most history and suggest closing the other.
- **Turn it into an input metric,** when it's a stage nobody works on as a goal. Suggest the builder closes the outcome. Its metric stays, so move that under the metric it moves with `pa_reparent_metric`. Don't create a second one.
- **Give it a metric,** when it has none. Create one with `pa_create_metric` under the metric of the outcome above it, then use `pa_attach_outcome` with the outcome's `entityId`.

Before you suggest closing an outcome, say where its open opportunities go, and move them with `pa_move_entity` once the builder agrees.

Never suggest closing an outcome only because there are others.

## Which one to work on first

When several product outcomes pass, propose the one with the biggest impact as the first step. Compare them on:

1. **Impact:** how much of the business outcome would follow if it moved? How many people have the job, how often, and how much does it cost them today?
2. **Evidence:** what people already did counts most, such as a workaround they built, a pilot they signed up for or money they paid. Then what they said, then what the team believes.
3. **What depends on it:** an outcome the others need comes first.
4. **How soon you'll learn:** when two are close, take the one with a pilot ready to start.

Impact leads. A ready pilot doesn't make a small outcome a big one.

> "I'd start with **<title>**, because <the reason, with the evidence>. The others stay as they are. Is one team working on this, or several?"

- **One team:** one outcome at a time is easier, because each one needs its own interviews, tests and numbers. Say that once.
- **Several teams:** several outcomes can be active together, one for each team. Check that two teams aren't working on the same behaviour.

**It's the PM's call.** If they want several active with one team, or a different one first, go with it.
