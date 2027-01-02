---
name: product-line-evaluator
description: Checks the business outcomes, product outcomes and opportunities that the define product line skill (new-product-line-setup) wrote, from a Product Agent JSON export. A script checks the schema, two separate AI judges answer yes or no questions about the quality, and the result is a report to read in the browser. Use it when the builder wants to evaluate an export, or to see if a change to the skill made its results worse. It never changes the product line.
version: 1.0
---

# WHAT THIS IS FOR

The builder uses the define product line skill on real work, exports the result and runs this on it. It shows what passes, what fails and why. They use it to find out how the skill goes wrong, and to check that a later change didn't break something that worked.

It judges what was written. It doesn't judge how the conversation went, and it can't tell if the outcome is the right one for the company.

**Real product data stays on this computer.** Everything goes to `private/` in this folder, which Git ignores. Never commit an export or a result, and never put one in a pull request or a web search. The judges read the items, so that text goes to the AI the builder already uses.

# WHAT YOU NEED

A JSON file with one of these:

- a whole product line
- one business outcome, product outcome or opportunity, with or without what's around it

With a single item, some checks can't be done, because the item above it or its metrics aren't in the file. The report says so. It never counts them as passed or failed.

If the builder didn't give a file, ask for its path. Read only that file.

# STEPS

Run the commands from the repo's main folder. If the builder runs the skill somewhere else, use full paths.

**1. Prepare.**

```
node ProductSkills/product-line-evaluator/scripts/evaluate.mjs prepare "<export.json>"
```

- `--line "<name>"` when the file has several product lines.
- `--since 2027-01-02` to check only what was created from that day on.
- `--only "<part of a title>"` to check only items with those words in the title.

Finished items are left out. When more than 16 are left, ask the builder which ones to check before you go on. Older items that the skill didn't write will fail many schema checks, so `--since` usually helps.

**2. Judge.** The script lists the files for the judges, two for each group of items. Start a fresh subagent for each file, all at the same time, with `model: "sonnet"`. Use the same model every time, or the results can't be compared. Give each one only this:

> Read `<judge file>` and do what it says. Read no other file.

Never answer for them, and don't tell them what you expect, which skill wrote the items or what the other judge said. If you wrote the items in this conversation, that's even more important.

If your tool has no subagents, ask the builder to open a new chat for each file and paste that line.

**3. Report.**

```
node ProductSkills/product-line-evaluator/scripts/evaluate.mjs report "<run folder>"
```

If it says that answers are missing or unreadable, ask that judge again. Don't fill them in yourself.

It compares the result with the last run of the same product line and the same filters. To compare with another one, such as a product line made before the skill changed, add `--compare "<that run folder>"`.

**4. Tell the builder.** Give the path of `report.html` and open it if you can. Then, in a few lines: what failed most, where the judges disagree, and what got worse since the last run. Don't fix anything in the product line.

Ask which results they disagree with. When they name one, or something the checks missed, add it to `private/failure-notes.md`: what was written, what they would have written, and why. Keep good results they want to protect there too.

# CHANGING THE CHECKS

| What | Where |
|:--|:--|
| The quality questions | `quality-checks.md`. Plain text that the builder can edit |
| The schema checks | `scripts/schema-checks.mjs` |

- Change a check only when the builder asks for it. Suggest a change when several notes in `private/failure-notes.md` point to the same problem.
- **Judges that disagree often on one question** mean the question is unclear. Suggest better wording.
- When the output schema in `ProductSkills/new-product-line-setup/SKILL.md` changes on purpose, update `scripts/schema-checks.mjs` as well.
- One run is a small sample, and the judges can be wrong. One result that got worse is a reason to look, and the same one in several runs is a reason to fix the skill.
