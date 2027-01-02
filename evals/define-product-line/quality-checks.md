# Quality checks

The AI judge answers each question below with yes or no. Change the wording, add a question or remove one here, and the next run uses it. Nothing else has to change.

- Start each question with `###` and its own short code, such as `BO1`. Keep the code when you reword a question, and use a new one for a new question.
- `Needs: parent` means the item above has to be in the export. `Needs: guardrail` means a guardrail has to be there. When it isn't, the report says "can't be checked".

## Business outcome

### BO1. Is it a result for the business, and neither work to do nor what users do?

- **Yes:** it says what the business earns, keeps or saves, in money or something very close to it, such as paying customers or contracts renewed.
- **No:** it's work ("Launch the mobile app"), what users do ("1,000 people use it every week"), or an ambition ("Become the leading platform").

### BO2. Does it have one direction: increase revenue, protect revenue or reduce costs?

- **Yes:** the title, the description and the `Strategic Alignment` block all point to the same one.
- **No:** it has two directions, such as growing revenue and cutting costs, none at all, or the direction it names doesn't fit the result. A product without revenue can't protect any.

### BO3. Could someone measure it?

- **Yes:** two people would count it the same way, and the metric counts what the title says. A missing current value or target is fine.
- **No:** it's too vague to count, or the metric counts something else than the title.

## Product outcome

### PO1. Does it count people getting their job done, and neither a task inside it nor a feature?

- **Yes:** it's the whole job, or the closest thing to it that can be counted, such as messages sent to friends for connecting with friends. It would still make sense if any single feature were replaced.
- **No:** it's one task in the job ("People share files"), one feature ("People use the export button"), a feeling or a score, or something only the company wants, such as accounts or time in the app. Time counts only when it's what people came for, such as listening to music.
- **Exception, also yes:** it's a step towards another product outcome, or a driver with its own team, and another product outcome in the export counts the whole job. Say in the reason that you used this exception. The only product outcome can't use it.

### PO2. Would users choose to do more of it because of what they get out of it?

- **Yes:** people would want it even if the company gained nothing, and doing it is their own choice.
- **No:** only the company gets something from it, or the number can grow without anybody choosing it.
- **Exception, also yes:** the same one as in PO1. Say so in the reason.

### PO3. Does it make sense that the business outcome follows from it?

Needs: parent

- **Yes:** you can say in one sentence how more of this leads to the outcome above it, and the sentence has no gap. It may be an assumption.
- **No:** the link is missing, goes through something unlikely, or only works for people who can't change the business outcome.

### PO4. Does the guardrail cover something that could really go wrong?

Needs: guardrail

- **Yes:** pushing this outcome could cause it, in this product, and the team would change what they're doing if it got worse. Damage to people or the business counts, and so does activity that isn't real, such as spam.
- **No:** it goes up together with the outcome, it's too far away to warn anybody, such as company revenue, or nobody can count it.

### PO5. Does it have one goal of its own, with one job that this outcome counts?

- **Yes:** the goal, the job and the outcome are about the same thing: when people do what the outcome says, the job is done and they're closer to the goal. Smaller jobs inside it are opportunities, so they aren't written as jobs here.
- **No:** it has several jobs, the job is only a part of what the goal needs while another outcome has the next part, another product outcome has the same goal in other words, or the goal or the job is missing.

## Opportunity

### OP1. Is it a pain, a need or a desire, with no solution hidden in it?

- **Yes:** the title, the description and the blocks describe what people go through or want, and several different solutions could help.
- **No:** it names or assumes a feature ("Parents need a booking calendar"), or the `Desired end state` describes what the product does. Describing what competitors or today's tools do is fine.

### OP2. Is it about one task within the job?

Needs: parent

- **Yes:** it's one thing people try to do on the way to getting the job done, where something stops them.
- **No:** it's as wide as the whole job, it covers several tasks, or it belongs to a different job.

### OP3. Would solving it move the product outcome?

Needs: parent

- **Yes:** you can finish this sentence without a gap: "When this is solved, the product outcome goes up, because...". It may be an assumption.
- **No:** it would move a different outcome, or you can't name the reason.

## All three

### EV1. Is everything without evidence marked as an assumption?

Go through the title, the description, the metric's values and every block. Look for claims about what users do, need or feel, about the market, and for current values, targets and limits.

- **Yes:** each claim either names its evidence or is marked. Evidence is a source somebody could look up: who or what, and how many or when. A mark is `Assumption:`, `(assumed)`, or plain words such as "this is a guess" or "not known yet".
- **No:** at least one claim has neither. Name the clearest one or two in the reason, in their own words.
- Evidence or a mark counts for the same claim everywhere in the item. The title and the description don't have to repeat a source that's in a block, such as `Customer Evidence`.
- One mark covers the whole block it's in when it says so, such as "everything here is assumed".
- A line under `Known from:` counts as evidence only when it names a source. "The team knows this" isn't one.
- These need no mark: the `Desired end state`, what the company wants or has decided, the direction, what the metric counts, and what the team will do. Entries in `Assumptions to Test` are already marked.
