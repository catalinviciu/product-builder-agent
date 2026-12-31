# Product outcomes

## The levels

| Part | Question | Example: a messaging app |
|:--|:--|:--|
| User's goal | What do people want to achieve in their lives? | Stay close to friends who live far away |
| Job | What do they hire the product to do? | "When something happens in my day, I want to share it with a friend right away, so we stay part of each other's lives" |
| Business outcome | Which business result matters now? | Increase revenue |
| Product outcome | What do people do in the product to get the job done? | People send messages to friends |
| Opportunity | Which problem stands in the way? | "I didn't know this app existed" |
| Input metric | Which behaviour does that problem hold back? | Acquisition: people who open the app for the first time |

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

Find it by asking about the last time it happened: what was going on, what they tried first, and what "done" looked like. A product can be hired for several jobs. When you already know several, keep them, because each can have its own product outcome. When you're starting from nothing, take the one that comes up most for the people it's mainly for.

## The check

A product outcome has to pass all three:

1. **Would people want to do this in their own lives, even if our company gained nothing?** It should get the job done and bring them closer to their goal.
2. **Can we see them do it?** Someone has to be able to count it again and again: in the product, or by asking everyone while there are only a few. If the exact thing can't be counted, use the closest thing that can, and say what it stands in for.
3. **If more people did it, would the business outcome follow?** Say how. Until there's evidence, this is an assumption, so mark it.

| Written as | 1 | 2 | 3 | Verdict |
|:--|:--|:--|:--|:--|
| People send messages to friends | Yes | Yes | Yes | Good |
| Parents book a doctor's visit the day their child gets sick | Yes | Yes | Yes | Good |
| More accounts created | No | Yes | Perhaps | Fails. Nobody's goal is to have an account. It's acquisition |
| People spend more time in the app | No | Yes | Perhaps | Fails. That's what the company wants |
| People feel more connected | Yes | No | Perhaps | Fails. Find what they do when they feel it |
| People use the new export button | No | Yes | No | Fails. That's one feature, so it belongs with its solution |
| Higher satisfaction score | No | Yes | Perhaps | Fails. It's happiness, an input metric |

When one fails, ask: "That's what we want. What do they get out of it?" Then write what they do to get it.

## Input metrics

An input metric is something that drives the product outcome and that the team can influence. Builders also call them product outcome levers. The app lists them on the outcome's Signals tab and in the metric tree. Every product line can have these kinds:

| Stage | What it counts | Example |
|:--|:--|:--|
| Acquisition | People who find the product and try it | New people who open the app each week |
| Activation | New people who get the job done for the first time | New people who send a first message |
| Retention | People who come back to do it again | People who sent messages this month and last month |
| Referral | People who bring in someone else | People whose invite was accepted |
| Happiness | How people say it went | Answers to one question after they finish |

Revenue isn't in this list. It's a business outcome.

- **They're optional.** With no opportunities yet, there may be none yet. Propose them anyway when you can say which behaviour an opportunity holds back or where the numbers show people stopping.
- **Suggest only what matters now.** Find the stage where people stop. Bringing in more people doesn't help while the ones who arrive never get the job done.
- **Define each one so that somebody could calculate it:** who counts, doing what, over how long.
- **Small numbers:** below about 20 people, use counts and leave percentages out. Suggest talking to the people who stopped.
- **No way to measure it yet:** say so. Watching or asking a handful of people counts as measuring.
- **No target.** A target belongs to an outcome. If the builder wants one, that's a sign it should be a product outcome of its own.

## Input metric or product outcome of its own

The builder decides. Give a recommendation with one reason:

| Recommend | When |
|:--|:--|
| Input metric | You want to watch it, and the work still goes to the product outcome above it. This is the default, and nearly always right for 0 to 1 |
| Product outcome of its own | Someone will work on it as a goal, with a target and its own opportunities. Common in mature products, such as a team that only works on activation |

A product outcome of this kind doesn't have to pass question 1, since nobody's goal in life is to be acquired. It passes when it's a step towards a product outcome that does, or drives a business outcome by itself. Questions 2 and 3 still apply.

It's one or the other. Don't save the same number as both.

## Metric and target

- Count people who got the job done, over a period that fits how often they have the job. Somebody books a doctor a few times a year, so a weekly count per person would say nothing.
- For 0 to 1, a small count is a good target: "5 clinics book their visits with it by 31 March". Call it a guess.
- For a mature product, start from the real current value.
