# Product outcomes

## The levels

| Part | Question | Example: a messaging app |
|:--|:--|:--|
| Business outcome | Which business result matters now? | Increase revenue |
| User's goal | What do people want to achieve in their lives? | Stay close to friends who live far away |
| Job | What do they hire the product to do? | "When a friend is on my mind, I want to connect with them right away, so we stay part of each other's lives" |
| Product outcome | What do people do in the product to get the job done? | People connect with their friends |
| Opportunity | Which task in that job goes wrong for them? | "I have files on my phone that I want to share with my friends, and I can't" |

## One goal, one job, one product outcome

**Each goal has one job and one product outcome, with one or two guardrails.** That's a set. A product line can have several sets, side by side under the business outcome. That's normal, in a new product too, and the same people can have more than one goal.

**Never pull the sets together** under one top goal or one top product outcome, with the others below it. A product outcome never sits under another product outcome. If you need a vague word or an "and" to cover two goals, they're two.

**When the research shows several jobs,** don't list them under one goal. Look at the moment when people do each one, and ask: **when they've done it, have they got what they wanted, or was it a step in something else they were doing?**

| Answer | Then it is | Messaging app |
|:--|:--|:--|
| They've got what they wanted | A set of its own: its goal, its job, its product outcome, its guardrail | Tell all the parents that training is cancelled. The coach is done when everyone knows |
| It was a step in another job | A smaller job inside that one. Where something stops people in it, it's an opportunity under that job's product outcome. Where nothing does, it's a step in today's map | Get a photo off the phone while chatting with a friend |

Call it a smaller job only when something people said or did shows that. When you can't tell, keep it as a set of its own, mark that as an assumption, and ask the builder.

**An opportunity is the same thing one level down:** a smaller goal, with a smaller job, a key metric that shows it's done and input metrics that move it. Its key metric does for the opportunity what the product outcome does for the whole job. **Never save a product outcome for an opportunity.** Its `Key Metric` and `Input Metrics` blocks are enough.

## Keep the levels apart

| | Messaging app | What it's for |
|:--|:--|:--|
| Goal | Feel close to friends who live far away | Tells you why any of this matters to people |
| Job | Connect with them | **The product outcome counts this getting done** |
| How they do it in this product | Send a message | How you count it: times people connect, counted as messages sent to friends |
| Task inside it | Attach a file | An input. It can be an opportunity when it stops people |
| Use case | Tell a friend I'm running late | One of many reasons to do the job. Never the product outcome |

People don't want to send files. They want to connect, and sending a file is part of that story. When a product outcome sounds like a task, ask "What is that part of?" until you reach the job. When it can't be counted any more, you've gone up to the goal, so come back down one level.

## The same shape at two levels

A product outcome and an opportunity are built the same way. Each has a key metric that shows people succeeding, and input metrics that move it. The difference is how closely you look: the product outcome is about the whole job, and the opportunity is about one task in it, where a pain, a need or a desire stops people.

| | Product outcome | Opportunity |
|:--|:--|:--|
| Looks at | The job: connect with my friends | A task in the job: share the files on my phone |
| Key metric | Times people connect with friends, counted as messages sent to friends | People who share a file from their phone |
| Input metrics | Acquisition, activation, retention, referral, and the Sean Ellis score | What moves that task, such as people who try it, manage it and do it again, and CSAT |
| Where it's saved | The outcome's own metric, with its input metrics on the Signals tab | In the metric tree, under the funnel metric it helps. The opportunity names it in its `Key Metric` block |

More people sharing files means they connect more often, so the opportunity moves the product outcome. If you can't say that sentence, the opportunity sits under the wrong outcome.

The key metric of an opportunity counts the task getting done, whichever solution does it. "People who share a file from their phone" is good. "People who tap the attach button" belongs to one solution.

```markdown
**Key metric:** People who share a file from their phone
**Where in the funnel:** retention. People who can't do it here go back to email (assumed)
**Moves the product outcome:** sharing a file is one more time they connect (assumed)
**Assumption:** we don't know how many people try and give up. Ask ten people about the last file they sent
```

## The user's goal

Start from people's lives, the way Jeff Patton does. Ask what they'd still be trying to do if the product, and every product like it, disappeared tomorrow.

- Good: "Stay close to friends who live far away." "Keep my children healthy."
- Bad: "Have an account." "Use a dashboard." "Manage messages in one place." Nobody wakes up wanting these.

Say who has the goal. "Everyone" is too wide: name the people who have it most. Separate two groups only when they need something different from the product. The person who pays may want something else than the person who uses it, and the product outcome follows the person who uses it.

## The job they hire the product for

In the jobs to be done framework, people hire a product to make progress in a particular situation, and fire it when something does the job better. The goal is bigger and lasts for years. The job comes up at a moment, again and again, and gets them closer to the goal.

Write it as one sentence:

> When **[the situation]**, I want to **[what they want to do]**, so I can **[what it gets them]**.

Then add what they hire for it today: another product, a spreadsheet, a colleague, or doing nothing. That's what the product has to beat.

| Goal | Job | Verdict |
|:--|:--|:--|
| Keep my children healthy | When my child wakes up sick, I want to know today if a doctor needs to see them, so I can plan the day and stop worrying | Good. A real moment, and any product could do it |
| Keep my children healthy | When I open the app, I want to tap a doctor's name, so I can book | Bad. It describes a screen |
| Keep my children healthy | I want healthcare to be easier | Bad. No situation, so nobody can tell when the job is done |

Find it by asking about the last time it happened: what was going on, what they tried first, and what "done" looked like. When you hear several, sort them with "One goal, one job, one product outcome" above. When you're starting from nothing, take the goal that comes up most for the people it's mainly for.

## Choose what it counts

`three-games.md` helps you find what each product outcome should count, from the goal, the job and the way the company earns money. Then run the check below on it.

## The check

A product outcome has to pass all three:

1. **Do people need this, want it, or do it willingly because of what they get out of it, even if our company gained nothing?** It should get the job done and bring them closer to their goal. The proof is that they consciously choose to do it more. Activity that happens without a choice, such as a video that plays on by itself, proves nothing until they show they're still there.
2. **Can we see them do it?** Someone has to be able to count it again and again: in the product, or by asking everyone while there are only a few. If the exact thing can't be counted, use the closest thing that can, and say what it stands in for.
3. **If people did it more, would the business outcome follow?** Say how. Until there's evidence, this is an assumption, so mark it.

**It needs both: the main reason people get value, and what the business wants.** When only the business wants it, the product outcome is wrong, and there's nothing to balance. Go back to the goal and the job and choose again. When only the users want it, it's wrong too: look for the part of their job that also helps the business.

| Written as | 1 | 2 | 3 | Verdict |
|:--|:--|:--|:--|:--|
| People connect with their friends, counted as messages sent to friends | Yes | Yes | Yes | Good. Spam can raise it too, so that's what the guardrail watches |
| People share files | Partly | Yes | Perhaps | Fails. It's a task in connecting. Keep it as an input |
| Parents book a doctor's visit the day their child gets sick | Yes | Yes | Yes | Good |
| More accounts created | No | Yes | Perhaps | Fails. Nobody's goal is to have an account. It's acquisition |
| People spend more time in the app | No | Yes | Perhaps | Fails. That's what the company wants. Time counts only when it's what people came for, such as listening to music |
| People feel more connected | Yes | No | Perhaps | Fails. Find what they do when they feel it |
| People use the new export button | No | Yes | No | Fails. That's one feature, so it belongs with its solution |
| A higher satisfaction score | No | Yes | Perhaps | Fails. It says how people feel about it. Write what they do |

When one fails, ask: "That's what we want. What do they get out of it?" Then write what they do to get it.

## Input metrics

An input metric is something that drives the product outcome and that the team can influence. Builders also call them product outcome levers. The app lists them on the outcome's Signals tab and in the metric tree. Every product line can have these kinds:

| Input metric | What it counts for the whole job | Example |
|:--|:--|:--|
| Acquisition | New people who have the job and try the product | New people who open the app each week |
| Activation | New people who get what they came for, for the first time | New people who send a friend their first message |
| Retention | People who come back when they have the job again | People who connected with a friend this month and last month |
| Referral | People who bring in someone else | People whose invite was accepted |
| Sean Ellis score | People who'd be very disappointed if they could no longer use the product | People who answer "very disappointed" |

The first four are the stages of the funnel. `funnel-and-metric-tree.md` shows how to write them, how to split activation into steps, and how opportunities connect to them.

An opportunity holds back one place in that funnel. Its key metric sits there, and **CSAT** under it shows how satisfied people were with the task.

**The Sean Ellis score.** Ask "How would you feel if you could no longer use <product>?" with three answers: very disappointed, somewhat disappointed, not disappointed. The score is the share who say very disappointed. Sean Ellis compared nearly a hundred startups, and the ones that grew well almost always had more than 40%.

- Ask people who know the product: he suggests those who used it at least twice in the last two weeks. For a job that comes up less often, ask those who did it the last time they needed to.
- The result starts to be useful at around 40 answers. With fewer, count them and read the reasons, and don't compare with 40%.
- Ask the same person only once.
- It's about the whole product, so a product line has one. With several product outcomes, put it under the one you work on first.

**CSAT.** Ask "How satisfied were you with <the task>?" right after people finish it, from 1 to 5. The score is the share who answer 4 or 5. People who gave up never see the question, so look at activation next to it.

**Open feedback isn't an input metric.** Every product should let people say what bothers them at any moment, so the builder finds pains. What comes in goes to `Customer Evidence` on an opportunity.

Revenue isn't in this list. It's a business outcome.

- **Saving them is optional.** Show the whole tree, so the builder sees what moves what, and recommend the one or two that matter now. With no data, see "How much to propose" in `funnel-and-metric-tree.md`.
- **Define each one so that somebody could calculate it:** who counts, doing what, over how long.
- **Small numbers:** below about 20 people, use counts and leave percentages out. Suggest talking to the people who stopped.
- **No way to measure it yet:** say so. Watching or asking a handful of people counts as measuring.
- **No target.** A target belongs to an outcome. If the builder wants one, ask what they want to reach with it, and put that in the opportunity it belongs to.

## Stages and drivers stay input metrics

Activation or retention belongs to the same goal and job as the product outcome above it, so it stays an input metric. A team can work on it through the opportunities that hold it back.

A product outcome made from a stage would share its goal and job with another one. If the builder wants a target for a stage, say so, and suggest writing the target in the `Input Metrics` or `Key Metric` block of the opportunity it's about.

## Metric and target

- Count people who got the job done, over a period that fits how often they have the job. Count how often they did it, such as times people connect with a friend, when doing it more means they get more out of it. Somebody books a doctor a few times a year, so a weekly count per person would say nothing.
- For 0 to 1, a small count is a good target: "5 clinics book their visits with it by 31 March". Call it a guess.
- For a mature product, start from the real current value.

## Sources

- Sean Ellis's question, who to ask and the 40%: Rahul Vohra, [How Superhuman built an engine to find product-market fit](https://review.firstround.com/how-superhuman-built-an-engine-to-find-product-market-fit/)
- Counting 4 and 5 as satisfied: SurveyMonkey, [How to calculate CSAT](https://www.surveymonkey.com/learn/customer-feedback/how-to-calculate-csat/)
