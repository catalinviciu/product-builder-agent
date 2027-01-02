# How people do it today

Map how people get the job done now, with your product, another one, or none. It shows the problems worth solving, and what a new solution would have to beat. This follows Jeff Patton's way of mapping today's journey.

Keep it about today. When a solution idea comes up, keep it on your list of ideas for later.

## How to get the story

Ask what the builder knows it from before you draft anything. Then ask about the last time it happened, to them or to somebody they saw: what started it, what they did first, where it got annoying, how it ended. One real story gives you more than a description of how it usually goes.

From that and everything else you've read, draft the whole map and ask "What have I got wrong? What's missing?" If all they have is a hunch, draft it anyway and mark it as an assumption.

## How to map it

1. **Choose one kind of person and one goal.** Take the person the product line is mostly for, the goal that matters most for the business outcome, and its one job. Another goal gets its own map.
2. **Set the start and the end.** Start at what triggers the need, before they touch any product. End when they have what they wanted, or give up.
3. **Write the typical steps** from start to end as short verb phrases, 5 to 10 of them. Reach the end before you add variations.
4. **Group the steps** under the bigger thing people are doing.
5. **Add to each step what you know:** pains, good moments, questions they have, tools, workarounds, other people involved, how often and how long.
6. **Add the variations that matter:** when it goes wrong, and what the most different group of people does.
7. **Mark the hot spots:** the steps where pains and workarounds pile up, most of all the ones people go through often. Mark the good moments too, because a solution shouldn't ruin them.

**A product people already use** has two parts to its map: how its users do it, from the code and the metrics, and what they still do outside it. Include the people who don't use it.

## Known or assumed

Mark every pain and every step you didn't get from a source:

- **Known:** somebody saw a person do it, a person said it about themselves, or it's in the data. Name the source and how many people, since one person is still only one.
- **Assumed:** everything else, including what the builder believes about their users in general, text in the tree without a source, and what you worked out yourself. Research about a wider group is a hint, so name it and keep the mark.

What people do counts more than what they say they do. Somebody who built a spreadsheet to cope has a real problem. When people have no workaround at all, the problem may be too small to matter, so ask what it costs them.

When it's nearly all assumed, start the block with an `Assumption:` line and add a next step to `Assumptions to Test`, such as watching or asking three to five people. Save it anyway, since it shows what to ask them, and update it as the research comes in.

## Format

Save it like this, in one block of up to 3000 characters. Use one line for each pain, workaround or good moment.

```markdown
**Who:** parent of a young child
**From:** the child wakes up sick
**To:** a visit is booked, or they decide to wait
**Known from:** four interviews. Lines marked (assumed) have no source yet

### Decide whether to see a doctor
1. Notice the child is sick
   - Pain: not sure it's serious enough
2. Ask around - **hot spot**
   - Workaround: asks other parents in a group chat
   - Pain: gets three different answers
   - Good moment: hears that others had the same thing

### Get a visit
3. Call the clinic - **hot spot**
   - Pain: waits on hold while getting everyone ready
   - Pain: has to call again when the line drops (assumed)
4. Agree a time
   - Workaround: writes it on paper and copies it to the calendar later

**When it goes wrong:** no visits left today, so they go to the emergency room
```

Without any source, the fourth line becomes: `**Assumption:** nobody has watched a parent do this. Ask three to five parents about the last time.`

## From pains to opportunities

Each hot spot can become a draft opportunity. Problems people have before they reach the product count too. Say where in the funnel each one holds people back, as in `funnel-and-metric-tree.md`. If people don't know the product exists, that's acquisition.

- Use "I" in the title only when somebody said it: "I wait on hold while three kids need breakfast." Otherwise describe it: "Parents wait on hold while getting children ready."
- `Trigger` is the step and the moment. `Current Workaround` is what they do about it today.
- `Competition View` is how other products and ways of coping deal with it, from a web search, with the source. Write "Not looked up yet" when you couldn't search or found nothing. Never fill it in from memory.
- `Desired end state` is their world without the problem: "The visit is settled before the kids have finished breakfast."
- `Customer Evidence` is who said or did what, when, and how many people. Write "None yet" when there's none.
- `Key Metric` is what people do when this task works for them, with its exact name in the metric tree, where it is in the funnel, and how it moves the product outcome: "Parents who book on their first try. Activation. More of them means more visits booked the same day."
- `Input Metrics` lists what moves that key metric, one line each, such as parents who book without calling twice, or CSAT right after booking. See "The same shape at two levels" in `product-outcomes.md`.
- Leave the solution out. "There's no online booking" is a solution in disguise. The pain is waiting on hold.
- A pain that's only assumed can become an opportunity, marked in its description. When the whole map is assumed, propose one or two at most, and say that asking people comes first. Five guesses in a row look like research.

Bad: "Parents need a booking app with reminders." That names a solution, and it hides which step hurts.
