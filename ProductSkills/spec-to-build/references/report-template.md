# Build report template

The reader is a product person who didn't watch the build. Use plain words and titles, never raw IDs. Link every evidence file, and show screenshots in the report where the format allows it. Leave out a section that has nothing in it, except "Not checked": there, write "Nothing".

```markdown
# Build report: [story or slice title]

**Result:** [Done / Not done, and why, in one sentence]
**Built on:** [branch per codebase] - [date]

## What was done
[What users can do now that they couldn't before, in 2 to 4 sentences. Then one line per codebase about what changed in it.]

## Results
| Story | Scenario | Risk | Result | How it was tested | Evidence | Round |
|---|---|---|---|---|---|---|

[Round = the round in which the tester last checked it.]

[Say in one sentence what the risk levels changed: which parts got the most checking, and which got a lighter check.]

## Automatic checks
| Check | Result | Evidence |
|---|---|---|

## Code review
| Finding | Risk | What could happen | How likely | Result |
|---|---|---|---|---|

[Result = fixed in round n, not confirmed, or left for you to decide. If nothing was found, say so. A review lowers the risk, but it doesn't prove there are no bugs left.]

## Saved tests
**New saved tests:** [each test and the scenario it protects]
**Existing tests that changed:** [each one and why]

## What failed on the way
| Round | Who found it | What was wrong | Cause | Fix |
|---|---|---|---|---|

## Not checked
[Each scenario or check, what blocked it, and what could go wrong. Say here if the test or the review wasn't independent.]

## Changes from the plan
[What changed and why]

## For you to check
- [from each story's Human Verification]
- [anything to confirm after release]

## Other stories to update
- [scenarios in other stories that this build made out of date]

## Unrelated problems found
- [listed, not fixed]
```
