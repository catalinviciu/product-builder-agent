# The funnel and the metric tree

The metric tree shows what moves what. Each metric is a lever for the one above it, so the builder can see where a push would change the business outcome.

## The shape to aim for

An invented example, for a messaging app:

```
Business outcome     Monthly revenue
  Product outcome    Times people connect with friends (messages sent to friends)
    Acquisition: new people who open the app
    Activation: new people who send a friend their first message
      Activation step 1: new people who finish signing up
      Activation step 2: new people who find a friend here
    Retention: people who connect with a friend this week and last week
      People who share a file from their phone        <- key metric of an opportunity
        CSAT: sharing a file
    Referral: people whose invite was accepted
    Sean Ellis score
    Guardrail: people who block or report someone
```

Revenue is the last stage in the original list of five. Here it's the business outcome, at the top.

**Read it from the bottom up to check it.** For every line except guardrails, finish this sentence: "When this gets better, the one above gets better, because...". If you can't, it's in the wrong place. For a cost, better means lower. Until numbers show it, each link is an assumption.

Every product outcome has its own guardrail, including one that's a step towards another. It sits there to be watched. It doesn't have to move the metric above it.

**One funnel for each job.** A product outcome for a different job has its own funnel under its own metric. Draft the one for the outcome being worked on first. An opportunity's key metric always goes under the metric of the product outcome the opportunity sits under, so the two trees agree.

## The funnel

People don't start by getting the whole job done. They go through stages, and some stop at each one.

| Stage | The question | What it counts |
|:--|:--|:--|
| Acquisition | Do the right people find it and try it? | New people who have the job and try the product |
| Activation | Do they get what they came for the first time? | New people who reach the aha moment, within a period that fits the job |
| Retention | Do they come back when they have the job again? | People who did it in this period and in the one before |
| Referral | Do they bring others? | People whose invite or recommendation brought someone who tried it |

Write each one for this product, with who counts, doing what, over how long. "Activation" on its own isn't a metric.

**The period comes from the job.** People book a doctor a few times a year and send messages every day, so "came back this week" makes sense for one of them only.

## Activation has steps

Activation is where most new people are lost, so it's worth splitting:

1. **Signed up:** they've started.
2. **Set up:** they've done what has to be in place first, such as adding their data or inviting a colleague.
3. **Aha moment:** they got what they came for, for the first time.
4. **Habit:** they did it often enough that it's now how they do it. This is where retention begins.

The activation metric counts people who reach the aha moment. The steps before it go under it, so the builder sees where people stop. Use the steps this product really has, two to four of them.

**Setting up isn't the aha moment.** Somebody who has imported their customers hasn't got anything out of it yet. Counting that as activation sends the team to polish the wrong step.

**How to find the aha moment:**

- Start from the job: what's the first moment when somebody could say "this did it for me"?
- Ask people who stayed: "When did you first think this was worth it? What had you just done?"
- With enough data, compare what people who stayed did early on with what people who left did. That shows the two go together. It doesn't show that one causes the other, so test it by getting more people to that step.
- Before anyone uses the product, it's a guess. Propose one and mark it.

## Opportunities sit along the funnel

People have pains on the way through these stages, so each opportunity holds back a particular place in the funnel. That gives it its key metric:

| The pain | Where it is | Key metric |
|:--|:--|:--|
| "I didn't know there was anything for this" | Acquisition | New people with the job who try it |
| "None of my friends are here" | Activation, step 2 | New people who find a friend here |
| "I can't get the files on my phone to my friends" | Retention | People who share a file from their phone |

- **The key metric can be the funnel metric or step itself,** when the pain is what stops people there. Several opportunities can share one.
- **When the pain is about a task inside a stage,** the key metric counts that task getting done, and sits under the stage it helps.
- **Under it go its own input metrics,** when somebody would act on them: CSAT for the task, or how many people try it, manage it and do it again.

Today's map and the funnel are two views. The map shows how people do the job now, with or without the product. The funnel shows how they come to do it with the product. Take each hot spot in the map and ask which stage it would hold back.

Something that hurts people and doesn't fit any stage may belong to another job. Keep it as a pain on the map, and don't force it in.

## How much to propose

1. **Show the whole tree** as text first, like the one above, with this product's own words. It helps a builder who has never seen one.
2. **Say which one or two matter now,** and why: where the numbers show people stopping, or where the evidence shows the most pain. Bringing in more people doesn't help while the ones who arrive never reach the aha moment.
3. **With no data,** start with activation in a 0 to 1 product, since nothing else can be learned before somebody gets the job done once. In a mature product, first ask for the numbers or where people give up. Without either, the growth strategy table in `business-outcomes.md` gives a first guess. Call it that.
4. **Ask which ones to save.** Recommend only those somebody will look at. The others can come later.

An empty metric is honest. Never fill in a value because the tree looks unfinished.

## What the app can show

- A metric can sit under any other metric, as deep as you need. The `Signals` tab of an outcome shows only the metrics directly under it. The whole tree is in the Metric Tree view.
- Business and product outcomes are attached to their metrics, so they show in the metric tree.
- **An opportunity can't be attached to a metric.** Connect them by name: save the key metric in the tree, and write its exact name in the opportunity's `Key Metric` block.
- Start the four funnel metrics with their stage, such as "Activation: new people who send a friend their first message", and the steps with "Activation step 1: ", so the tree can be read without opening anything. Other metrics keep a plain name. Copy the saved name into the `Key Metric` block letter by letter.

## Typical numbers

Use these to tell a builder if a number looks unusual. They aren't targets, and never current values.

- **Activation:** in a survey of more than 500 products, half had an activation rate of 25% or less, and the average was 34%. Every product chose its own moment, so a high number can just mean an easy one.
- **Retention after six months,** estimated by about 20 growth specialists: social apps 25% is good and 45% is great, consumer shops and bookings 30% and 50%, consumer subscriptions 40% and 70%.

The product's own number from last month is the better comparison. Look up fresh ones for the builder's kind of product when it matters, and name the source.

## Sources

- The stages: Dave McClure, [Startup metrics for pirates](https://www.slideshare.net/slideshow/startup-metrics-for-pirates-nov-2015-platzi/55484897)
- The steps of activation: Amplitude community, [The 4 stages of activation](https://community.amplitude.com/discussion/12791/the-4-stages-of-activation), and Else van der Berg, [Defining aha](https://elsevanderberg.substack.com/p/defining-aha-for-a-multi-use-case), who credits Reforge for splitting it up
- Finding and testing the aha moment: Lenny Rachitsky, [How to determine your activation metric](https://www.lennysnewsletter.com/p/how-to-determine-your-activation)
- Typical numbers: Lenny Rachitsky, [What is a good activation rate](https://www.lennysnewsletter.com/p/what-is-a-good-activation-rate) and [What is good retention](https://www.lennysnewsletter.com/p/what-is-good-retention-issue-29)
- Trees of metrics: Mixpanel, [Metric trees](https://mixpanel.com/blog/metric-tree/)
