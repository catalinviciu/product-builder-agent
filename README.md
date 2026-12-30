# Product Agent

Product Agent is an app that keeps a team's product thinking in one tree. It runs on your own computer, and your coding agent can read and change the tree. To set it up, give your coding agent the link of this page and ask: "Set up Product Agent for me."

## Setup steps for the coding agent

You are helping a teammate who may never have used Git or a terminal. Run the commands yourself and explain in plain words. This page as plain text: https://raw.githubusercontent.com/catalinviciu/product-builder-agent/main/README.md

If you can't open this page, say so and ask the teammate to open it and paste these steps into the chat.

Rules:

- Ask before you install a program.
- Never ask for a password or access token in the chat. The teammate types it in their own terminal or sign-in window.
- The teammate's product lines are only in `Product-Agent-app/data`. Never delete or replace that folder or the copy it's in, and never run `git clean` or `git reset` there.
- If a step fails and you can't fix it, say which step, show the error, and don't say that the setup is finished.

### 1. Look for an existing copy

A copy is a folder with `Product-Agent-app` and `mcp-server` in it. Check the open folder, then `product-agent` in the home folder, and ask the teammate if they set it up before. Also check if http://localhost:3000 shows a page with the title "Product Agent". If there is a copy, don't download a second one. Start it as in "Start it on another day", create the desktop shortcut as at the end of step 3, then go on with step 4.

### 2. Check Node.js and Git

Run `node --version` (20.9 or later) and `git --version`. Say what is missing or too old, and ask before installing it.

- Windows: `winget install OpenJS.NodeJS.LTS` and `winget install Git.Git`
- Mac: the Node.js installer from https://nodejs.org, and `xcode-select --install` for Git

If you can't install it, say so and give the download page: https://nodejs.org for Node.js, https://git-scm.com for Git. Continue when the teammate says it's installed.

A terminal that was open during an installation doesn't find the new program. Open a new one, or restart the coding tool. If PowerShell blocks `npm`, use `npm.cmd`.

### 3. Download and start

```
git clone https://github.com/catalinviciu/product-builder-agent "$HOME/product-agent"
cd "$HOME/product-agent/Product-Agent-app"
npm install
npm run dev
```

In Command Prompt, write `%USERPROFILE%` instead of `$HOME`. `npm install` can take five minutes or more. `npm run dev` has to keep running, so start it in the background or in a terminal that stays open. Wait for "Ready" and check that the address it prints opens.

If it prints another port than 3000, another program uses 3000, and you can't read the tree. Stop the app, ask the teammate to close that program, and start again. If they can't, use the app at the printed address and say that the coding agent isn't connected.

Then, in `Product-Agent-app`, run `npm run shortcut`. It puts a "Product Agent" shortcut on the teammate's desktop.

- If it says that there is already a shortcut that starts another copy, tell the teammate which copy that is. Leave the shortcut as it is, unless they ask you to replace it.
- If it fails, for example because the company blocks it, say that there is no shortcut and that they can ask you to start Product Agent. Go on with the other steps.

### 4. Check access to the shared product line

Ask for the link of the repo with the shared product line, and check it without letting Git ask for a sign-in:

- PowerShell: `$env:GIT_TERMINAL_PROMPT="0"; $env:GCM_INTERACTIVE="never"; git ls-remote LINK`
- Mac: `GIT_TERMINAL_PROMPT=0 git ls-remote LINK`

No error means that it works. Otherwise:

- "could not read Username", "Authentication failed" or "user interactivity has been disabled": Git isn't signed in. The teammate opens a terminal of their own and runs `git ls-remote LINK`.
  - Windows: a sign-in window opens.
  - Mac: first run `git config credential.helper`. If it prints nothing, run `git config --global credential.helper osxkeychain`. Then the teammate types their username, and an access token as the password. Nothing shows while they paste it. They create the token in their GitLab account settings, with `read_repository` and `write_repository`, or in GitHub, with read and write access to the repo's contents.
  - Check again when they're done.
- "not found", "403" or "permission": the account that is signed in has no access. Someone who manages the repo has to give it. Product Agent works without it, so finish the other steps.

### 5. Check the name and email in Git

Run `git config --global user.name` and `git config --global user.email`. If one is empty, ask the teammate for it and set it, for example `git config --global user.name "Ana Pop"`. Without them, Git refuses the first push.

### 6. Tell the teammate

- The address of the app, usually http://localhost:3000. It works while `npm run dev` runs.
- To open Product Agent on another day: double-click "Product Agent" on the desktop. The first page can take a minute. The app runs in a window of its own, which is minimized on Windows. Closing that window stops the app. Leave this out if there is no shortcut.
- To open the shared product line: click the product line's name at the top left, choose "Open shared product line", paste the repo link, click "Find product lines" and pick it.
- To ask you about the tree: open the `product-agent` folder in the coding tool, while the app runs. Claude Code asks to approve the `product-agent` server. In VS Code, Copilot has to be in Agent mode. Restart the tool if it doesn't connect. If Kiro still doesn't, add the server from `.kiro/settings/mcp.json` to `.kiro/settings/mcp.json` in the home folder, as `product-agent-local` and with the full path of `server.js`.

## Start it on another day

The teammate can double-click "Product Agent" on the desktop. When they ask you instead, and http://localhost:3000 already shows Product Agent, give them that address. Otherwise run `npm run dev` in the `Product-Agent-app` folder of their copy. If that folder has no `node_modules`, the setup wasn't finished: run `npm install` first.

## Update it

1. Stop the app. If it runs in the teammate's own terminal, ask them to press Ctrl+C there. If they opened it from the desktop, ask them to close the Product Agent window.
2. In the copy, run `git pull --ff-only`. If only `package-lock.json` is in the way, run `git checkout -- Product-Agent-app/package-lock.json` and pull again. If anything else is, stop and show the message.
3. In `Product-Agent-app`, run `npm install` and then `npm run dev`, and check that the address opens.
4. If there is no "Product Agent" shortcut on the desktop, offer to create it with `npm run shortcut`.

Product lines, repo links and changes that weren't pushed stay in `Product-Agent-app/data`, which the update doesn't touch.

## Explain a message from the app

When the teammate pastes a message, say in plain words what is wrong and what to do next. Step 4 covers sign-in and access, and step 5 the name and email.

- "Git was not found": install Git (step 2), then stop and start the app.
- "Could not resolve host", "Failed to connect" or "The repo did not answer": check the internet connection or the company VPN.
- "SSL certificate problem": the company network needs its own certificate. Ask IT, and don't turn the check off.
- "needs the latest version of the Product Agent app": update it.

## More about Product Agent

[Product-Agent-app/README.md](./Product-Agent-app/README.md) says what the app does and how to use it with your own code.
