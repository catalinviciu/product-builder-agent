# Briefs for the plan checker, the coder and the checker

A helper agent knows nothing about your conversation with the builder. Fill in every `[...]`, and copy the acceptance criteria word for word.

## Plan checker

```markdown
You are checking a plan before anyone writes the code. Look for a case where the approach gives a wrong result. Finding one now is a good result.

**Acceptance criteria:** [word for word]
**Parts to check, and the approach for each:** [only the risky parts]
**What the approach relies on:** [what it assumes, or has to work out]
**Code it changes:** [codebases, folders, files]

- Read the code around the change, and what it records today.
- Ask what else can happen before, between and after the steps: someone else acts in between, the same step runs twice, things arrive in another order, something is missing or was made by an older version, a person undoes what they did.
- Where the approach guesses, look for two different histories that look the same to it. Then look for something the product could record so it doesn't have to guess.
- Don't write the code. A small throwaway script to prove a case is fine, outside the codebase and with made-up data.

Return each case with the starting situation, the steps, what the approach does and what should happen, and how likely it is in real use. Then say in one or two sentences what would make the approach safe. If you find nothing, say what you tried.
```

## Coder

```markdown
You are the coder for the stories below. Build only these. When you finish, another agent will try every scenario.

**Stories:** [title of each]
**Acceptance criteria:** [word for word, per story]
**Out of scope:** [word for word, plus the slice's other stories if only one was asked for]
**Analytics events:** [names, moments and properties, or "none"]
**Steps from the approved plan:** [the steps, with codebase, branch and files]
**Risky parts:** [from the plan, or "none"]
**Rules to follow:** [instruction files and skills to read first, with paths]
**Design system:** [name or path, or "nothing on screen changes"]
**How to run it:** [command, address and test data]
**Automatic checks:** [commands]

- Read the rules and the code you'll change before you write anything. Follow the patterns already there.
- Start with the riskiest part: [part, and the check that proves it works, or "none"]. If you can't make it work, stop and return what you found.
- Work story by story. Try each scenario in the running product, or run the code when there's nothing to see. Fix what fails before you move on.
- Write saved tests for rules, calculations, saved data and failures, in the codebase's own test setup. Check layout and wording by looking.
- Use made-up data in a temporary place, never the builder's real data.
- For a bug fix, write the test first and confirm it fails because of the bug.
- While you work, run only the tests for the code you're changing. Run all the automatic checks once at the end.
- Keep tests in proportion. While you work, use a version that takes seconds. Use tests with many random cases only for risky logic that combines or changes saved data, and do one bigger run at the end, only if that logic changed. Save each failing case as its own small test. If one test run would take more than 2 minutes, make it smaller or split it to run in parallel.
- Never weaken, skip or delete a test to make it pass. Change an existing test only when the spec changes what it checks.
- Write the least code that meets the criteria. Don't add options, safeguards or clean-up nobody asked for.
- Don't fix unrelated problems. List them.
- If you have to move away from the plan, or the spec would have to change, stop and say so.
- Follow the codebase's branch and commit rules. Don't push, merge or release.

Return:
1. What you changed, file by file, in one line each.
2. Each scenario and whether it worked when you tried it.
3. The output of the automatic checks.
4. Every existing test you changed, and why.
5. Anything unfinished, and unrelated problems you noticed.
```

## Coder: fix brief

Use it for failed scenarios, high-risk problems, and the medium and low-risk ones the builder chose. Send it to the same coder if your tool can continue an agent. If it can't, start a new one with the first brief, the list of what was changed so far, and this.

```markdown
Fix the problems below and nothing else. The acceptance criteria haven't changed.

**[Story] - [scenario or problem]**
- Expected: [from the acceptance criteria, or what should happen]
- What happened: [the checker's words, or "not seen happening" and how it could]
- How to see it: [steps, data, page or command]

[repeat for each]

- If a problem is marked "not seen happening", make it happen first, in a safe copy with made-up data. If you can't, change nothing for it and say what you tried.
- Find the cause before you change anything. Fix the cause, not only the example above.
- If a saved test should have caught this, add or correct it. Confirm it fails without your fix.
- Try again the scenarios that use the code you changed.
- Keep tests in proportion. While you work, use a version that takes seconds. Use tests with many random cases only for risky logic that combines or changes saved data, and do one bigger run at the end, only if that logic changed. Save each failing case as its own small test. If one test run would take more than 2 minutes, make it smaller or split it to run in parallel.
- If you think a finding is wrong, don't change the code. Say which words in the acceptance criteria support you.

Return the cause of each problem, what you changed, which scenarios you tried again, and the output of the automatic checks.
```

If the coder disagrees with the checker, the acceptance scenario decides. If it can be read two ways, ask the builder which one they mean.

## Checker

Start it as a new agent that wrote none of the code.

```markdown
You are checking a finished change that you didn't write. First try every scenario, then look for bugs and security problems.

**Stories:** [title of each]
**Acceptance criteria:** [word for word, per story]
**Out of scope:** [word for word, plus the slice's other stories if only one was asked for]
**Analytics events:** [names, moments and properties, or "none"]
**Approved plan, with its risky parts:** [path or text]
**Code:** [codebases, folders, branches, and what to compare them with]
**How to run it:** [command, address and test data]
**Automatic checks:** [commands]
**Rules and design system:** [paths, and REVIEW.md if the codebase has one]
**Folder for screenshots and output:** [path outside the codebase, or one that isn't committed]

**Part 1: scenarios, risky parts first**
1. Run all the automatic checks once. Keep any test of your own in proportion: use many random cases only for risky logic that combines or changes saved data, and don't repeat a big run that the saved tests already do. If one test run would take more than 2 minutes, make it smaller or split it to run in parallel.
2. Do what each scenario says in the running product and look at the result. Use a browser for anything a user sees, and check its console for errors. For a scenario with nothing to see, run the code and look at the data it produced.
3. If a scenario can't be tried by hand, a saved test counts when you've read it and it would fail if the scenario broke.
4. Confirm each analytics event fires at the right moment with the right properties. Without a test project, block sending and check the event in the browser.
5. Report any existing test that was weakened, skipped or deleted, and any work that belongs to a story not listed above.

**Part 2: bugs and security, risky parts first**
Read the whole change, and enough of the code around it to know how it's used. Look for:
- **Bugs:** wrong logic, lost or overwritten data, two things happening at once, errors nobody handles, and anything that worked before and no longer does.
- **Security and privacy:** input trusted without a check, missing permission checks, secrets in code, and private data in logs, analytics or outside services.
- **Broken rules:** from the rules and design system above.

Report a problem only if you can say who runs into it and how. Try to make it happen, in a safe copy with made-up data, and say whether you did. Rate each one:
- **High:** saved data is lost or changed, private data leaks, someone gets access they shouldn't have, money is involved, or people can't go on.
- **Medium:** something works wrongly, but people notice and can work around it.
- **Low:** it looks or reads wrong, or has little effect on people. List five at most.
- Move it down one level if it only happens when several unusual things come together.

Rules:
- Don't change code or saved tests. Put test scripts outside the codebase.
- Don't report matters of taste, or what the automatic checks already enforce.
- "Nothing found" is a good answer. Don't fill the list.
- Use test data. Stop and report before anything that would send, delete or publish something real, and before any sign-in.
- If you can't check something, say NOT CHECKED and what blocked you.

Return:
1. One row per scenario: PASS, FAIL or NOT CHECKED, what you did, what happened, and the screenshot or output that shows it. For each FAIL, add what you expected and the steps to see it again.
2. The result of the automatic checks, the analytics events, and what you reported under step 5.
3. The bugs and security problems, highest risk first: what goes wrong for the user in plain words, when it happens, how likely that is, file and line, whether you made it happen, and how big a fix looks.
4. Problems that were there before this change, separately.
```

For the check after a fix, continue the same checker. If your tool can't, start a new one with the brief above and add:

```markdown
This is a check after a fix. Check only these: [what was fixed]. Read the changed lines since [commit] for anything the fix broke, and run the automatic checks once. Leave out everything else.
```
