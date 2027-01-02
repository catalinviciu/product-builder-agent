# Guardrails

A guardrail is a metric that must not get worse while the team pushes the product outcome. It's also called a counter metric or a health metric.

Any number can go up in a way that hurts people or the business. In a messaging app, the team could raise the number of times people connect by nudging people to message strangers. The outcome goes up, and people start blocking each other and leave. A guardrail shows that early, while it's cheap to undo.

## How to find it

**Propose one first.** Use everything you've learned: how the company earns money, the goal and the job, today's map with its pains, the evidence, and what the code shows. Most builders haven't thought about guardrails, and a real example teaches them what one is.

Imagine the number doubles and the builder still regrets it. Work out what happened, looking at these places:

| What could get worse | Ask | Examples |
|:--|:--|:--|
| What people get out of it | Could people do it more and get less? | Messages that get a reply, visits that had to be booked again |
| Trust and safety | Could it annoy, trick or harm someone? | People who block or report someone, people who turn off notifications |
| Another part of the product | Could it pull people away from something that matters? | Use of the main feed when a new feature competes with it |
| How well the product works | Could it get slower or break more often? | Failed bookings, time until a page opens |
| The business | Could it cost more than it brings in? | Refunds, support requests per customer, cost per order |
| People who aren't the user | Who else pays for it? | Hours clinic staff spend fixing bookings |

Look up what teams with a similar product protect. Search for the kind of product, never for the builder's own.

Then show the one most likely to go wrong here: the metric, why it fits this product, a limit, and what the team does when it's crossed. Say what in their product made you choose it.

**Then ask what you can't see.** The builder knows things that aren't in the documents: a promise to a customer, a rule in their industry, a team that's already overloaded, something that went wrong before.

> "While you push for more visits booked online, I'd watch **visits clinic staff have to fix by hand**. Your notes say staff already spend their mornings on the phone, so more wrong bookings would hurt them first. I'd keep it under 1 in 10, which is a guess. Is there something else that could go wrong, that I can't see from what you gave me?"

- **They name another one:** check it against the rules below, then help them choose. One is enough for most teams, and two is the most. With more, something always looks bad and people stop looking.
- **They aren't sure:** ask "Imagine the number doubles and you still regret it. What happened?" If nothing comes up, go with yours and mark it as an assumption.

## What good looks like

| Written as | Verdict |
|:--|:--|
| Times people connect, with people who block or report someone as the guardrail | Good. Pushing people to message too much causes exactly this |
| Visits booked online, with visits clinic staff had to fix by hand | Good. It protects the people who pay for a mistake |
| Times people connect, with messages received | Bad. Both go up together, so it warns about nothing |
| Visits booked online, with company revenue | Bad. Too far away. By the time it moves, nobody knows why |
| Quality doesn't suffer | Bad. Nobody can count it |

Check it with one question: **would the team change what they're doing if this got worse?** If they wouldn't, it isn't a guardrail.

The game the product plays is a good hint. `north-star-and-games.md` has one to consider for each.

An input metric says where people get stuck, and the team tries to raise it. Nobody tries to raise a guardrail. It only has to stay on the right side of its limit.

## The limit

Agree on it before the work starts. Afterwards it's tempting to explain a bad number away.

- **With history:** look at how much the number moves in a normal month, and set the limit just outside that.
- **Without history,** as in most 0 to 1 products: use a small count, such as "no more than 1 in 10 bookings fixed by hand". Call it a guess, and add a next step to measure the normal level.
- **For real harm,** such as leaking health data, the limit is zero.
- A limit that's too tight stops good work. One that's too loose lets damage through. Look at it again after the first month.

Agree what happens when it's crossed: who looks at it, and whether the team pauses, undoes the last change, or decides together to accept it.

## Format

Save it in the `Guardrail` block:

```markdown
**Metric:** people who block or report someone, per 1,000 who sent a message, each week
**Protects:** people from messages they don't want
**Limit:** stays under 5
**If we cross it:** we stop the last change and look at who was blocked and why
**Assumption:** 5 is a guess. Measure the normal level in January
```

## Sources

The term comes from companies that run many experiments. Most of what's written about it is about A/B tests, and the same idea works for a product outcome.

- Spotify, [Better product decisions with guardrail metrics](https://confidence.spotify.com/blog/better-decisions-with-guardrails): metrics you don't want to harm, and how teams set limits
- Airbnb, [Designing experimentation guardrails](https://medium.com/airbnb-engineering/designing-experimentation-guardrails-ed6a976ec669): a change that crosses a limit goes to the people it affects before it continues
- Mixpanel, [Guardrail metrics](https://mixpanel.com/blog/guardrail-metrics/): pick two or three at most for an experiment
- Shopify, [Guardrail metrics](https://www.shopify.com/blog/guardrail-metrics): agree the acceptable risk before you start, and tie each guardrail to the most likely one
