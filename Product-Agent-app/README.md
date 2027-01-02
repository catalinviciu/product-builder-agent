# Product Builder Agent

An open-source agentic product builder that helps you structure your product thinking using Teresa Torres's Opportunity Solution Tree framework — powered by AI skills that understand your full context.

Built with Next.js 16, React 19, and Zustand. Runs entirely on your machine. Your data stays local.

## What It Does

- **Discovery Tree Dashboard** — manage your product thinking from business outcomes down to assumptions and tests in a single interactive tree
- **AI Actions** — context-aware AI skill invocations at every entity level. One click copies a prompt, paste it into your AI agent, and the AI works with your full product context
- **Metric Tracking** — track outcome metrics with time-series data, targets, runway dates, and trend indicators
- **Personas** — define and assign user personas to opportunities and product outcomes
- **WIP Briefing** — AI reads your entire discovery tree and generates a structured health report per product outcome: metric health, management signals, critical proposals, shipped solution impact analysis
- **Solutions Brainstorming** — AI asks for your ideas first, reads your code and past solutions, researches the problem, and adds up to 5 independent approaches
- **Assumption Testing** — AI surfaces critical assumptions behind your solutions and designs lightweight tests
- **Story Map** — AI slices solutions into INVEST-compliant user stories organised in a Jeff Patton-style story map, with walking skeleton, enhancement, and GA iterations. One map holds everyone's journey, with who does it named above each activity, and tabs next to it keep the decisions, the open questions and the first slice as a story. Each story gets Gherkin acceptance criteria and analytics events written directly into it
- **Planning Prompts** — generate rich implementation prompts for your AI agent that include opportunity context, solution details, persona, and codebase path

## Prerequisites

Before you start, make sure you have the following installed on your machine:

### 1. Node.js (v20 or later)

Download and install from [nodejs.org](https://nodejs.org/).

After installing, verify it works by opening a terminal and running:

```bash
node --version
# Should show v20.x.x or higher

npm --version
# Should show 10.x.x or higher (comes bundled with Node.js)
```

### 2. Git

Download and install from [git-scm.com](https://git-scm.com/).

Verify:

```bash
git --version
```

### 3. AI agent (optional, for the AI workflow)

Product Agent works with these AI coding tools. They are optional — you can use the app without them — but you need one to run the AI skills workflow.

- **Claude Code** — install from [docs.anthropic.com](https://docs.anthropic.com/en/docs/claude-code). See [SETUP.md](./SETUP.md) for setup.
- **GitHub Copilot in VS Code** — requires VS Code 1.99+ with the GitHub Copilot extension. See [SETUP-COPILOT.md](./SETUP-COPILOT.md) for setup.
- **Kiro** — open the repo folder in it. The connection to the app is in `.kiro/settings/mcp.json`.

## Getting Started

Your coding agent can do these steps for you, on Windows and Mac. Give it the link of [the repo's README](../README.md) and ask it to set up Product Agent. It also starts and updates the app, and helps when Git isn't signed in.

### Step 1: Clone the repository

```bash
git clone https://github.com/catalinviciu/product-builder-agent.git
cd product-builder-agent
```

### Step 2: Install and run

```bash
cd Product-Agent-app
npm install
npm run dev
```

You should see output like:

```
▲ Next.js 16.1.6 (Turbopack)
- Local: http://localhost:3000
```

This also builds the MCP server, the bridge between your AI agent and the app. The first start takes a little longer because of it. Later starts rebuild it only when something changed.

> **Note:** You don't need to start the MCP server yourself. Claude Code will start the MCP server automatically when you run it in this folder. If you're using VS Code / GitHub Copilot, the server starts automatically when you open Copilot Chat in Agent mode.

To start it from your desktop next time, run `npm run shortcut` once. It creates a "Product Agent" shortcut on Windows and Mac.

### Step 3: Open in your browser

Go to [http://localhost:3000](http://localhost:3000)

You'll see the discovery tree dashboard with sample data (FreshCart Grocery) pre-loaded.

## Available Commands

Run these from the `Product-Agent-app/` folder:

| Command | What it does |
|---------|-------------|
| `npm run dev` | Build the MCP server if it changed, then start the dev server (auto-reloads on code changes) |
| `npm run shortcut` | Put a "Product Agent" shortcut on your desktop that starts this copy and opens it in the browser (Windows and Mac) |
| `npm run build` | Build the MCP server if it changed, then create a production build (use to verify everything compiles) |
| `npm start` | Serve the production build (run `npm run build` first) |
| `npm test` | Check types, lint and the saved tests, all at once. GitHub runs it on every pull request |
| `npm run test:browser` | Open the app in Chrome or Edge with made-up data and try the main sharing steps. Builds first if the code changed. Nothing is sent to the internet. To run your own file, add ` -- path/to/file.browser.ts` |
| `npm run lint` | Run the linter to check for code issues |

Changed only the MCP server? Run `npm run build` here too, then restart your AI agent so it loads the new version.

## How It Works

- **All data is stored locally** in `Product-Agent-app/data/store.json` (auto-generated on first use)
- The app runs entirely on your machine — no external database or cloud services needed
- Changes you make in the UI are automatically saved to the local JSON file
- A product line can be **linked to a GitLab or GitHub repo** when you create it, or later with "Share this product line". If anyone can read the repo without signing in, the app asks you first. Push sends it to the repo for approval, says how many changes there are and gives you a prompt. Your coding agent sums up the changes for the reviewer, and then you create the request. The button for that goes away once you use or close it, or the request is merged, and the next push offers it again. The app checks that when you open the product line and when you come back to the app from another window, and says so while it looks. If the request isn't merged yet, it looks again every 30 seconds for 5 minutes while the app is on screen. While it waits, the next push goes to the same request. Only the very first push to an empty repo goes straight to the default branch, after you confirm. When you open the product line, the app tells you if a newer version is approved. If that version was saved by a newer app than yours, Push and Pull stop and ask you to update the app first. Your tree stays as it is. Otherwise, Pull brings it in and keeps your unsent changes. If a request is declined, "Go back to the approved version" takes out what you pushed and keeps what you changed after it. If you and a teammate changed the same thing, it says how many changes clash and gives you a prompt. Your coding agent settles them with you, and then you finish the pull. Teammates open it with "Open shared product line". The app uses the Git sign-in already on your computer. Product lines without a repo link stay on your machine, and settings are never sent
- The **MCP server** (`mcp-server/`) is a local bridge between your AI agent and the app — skills read and write through it instead of accessing `data/store.json` directly

## Using Product Agent with Your Codebase

Product Agent is designed to sit alongside your application code and help you plan features using AI agents like Claude Code or GitHub Copilot. Here's the full workflow, step by step.

### 1. Set up your workspace folder

Place your codebase in the same parent folder as Product Agent:

```
your-workspace/
├── Product-Agent-app/      # This app
├── ProductSkills/          # Agent skills (AI capabilities)
├── mcp-server/             # MCP server (bridge between AI agent and app)
├── your-app/               # Your application code
└── CLAUDE.md / .github/    # Agent context (created during setup)
```

If you don't have a codebase yet, just create an empty folder — you can start building your product thinking first and add code later.

### 2. Teach your AI agent about your setup

Open your AI agent in the workspace root folder (the parent that contains both `Product-Agent-app/` and your codebase). Then follow the setup guide for your tool:

- **Claude Code** — follow **[SETUP.md](./SETUP.md)**
- **GitHub Copilot / VS Code** — follow **[SETUP-COPILOT.md](./SETUP-COPILOT.md)**

These guides will help you:

- Create a project context file that teaches your AI agent about both Product Agent and your codebase
- Set up the ProductSkills
- Bootstrap a User Story Map for your project (skip this if your codebase is empty)
- Set the code path in Product Agent's UI

### 3. Define your product thinking

In the Product Agent UI:

1. **Create a Product Line** — give it a name. This is the top-level container for your product.
2. **Set the code path** — edit the product line and fill in your codebase folder name (e.g. `your-app/`). If you don't have a codebase yet, leave it blank for now.
3. **Use your AI co-worker to set up the structure** — in the empty product line, click the **AI Actions** button and select **Set up product line with co-worker**. A prompt is copied to your clipboard — paste it into your AI agent (Claude Code or GitHub Copilot). Your AI co-worker will interview you in plain language and create the initial Business Outcome, Product Outcome, and first Opportunities for you. You don't need to know any product management terminology.

   > **Don't fill in the tree manually.** Product Agent is built around the co-worker model: your AI agent does the thinking and writing, the app shows you what you built together. The manual fields exist for edits — not for first entry.

4. **Define Personas** — add the user/buyer personas for your product line (you can do this during or after the co-worker interview).
5. **Continue building the tree with AI Actions** — at every level (Opportunity, Solution, Assumption), use the AI Actions menu to write, brainstorm, and test with your co-worker rather than typing manually.

### 4. Use AI Actions

Every entity in the tree has an **AI Actions** dropdown menu with context-aware actions. Click an action, and a prompt is copied to your clipboard — paste it into your AI agent (Claude Code or GitHub Copilot).

**At the product line level:**
- **Copy a reference** — reference the product line in any AI conversation
- **Get a progress briefing** — AI generates a full health report per product outcome

**At the entity level (varies by level):**
- **Write/update opportunity** — AI writes a structured opportunity from your input (product outcome and opportunity levels)
- **Brainstorm solutions** — AI starts from your ideas and how your product works today, and adds up to 5 independent approaches (opportunity level)
- **Test assumptions** — AI surfaces critical assumptions and designs tests (solution level)
- **Build prototype** — AI builds a working prototype from your solution context
- **Plan implementation** — AI generates a full implementation plan with codebase context (solution level)

### 5. Iterate

As you ship features and learn, come back to Product Agent to:

- Update entity status (draft → explore → commit → done)
- Track outcome metrics over time
- Run a WIP Briefing to see the health of your product line at a glance
- Add Assumptions and Tests to validate your decisions
- Refine Opportunities based on what you've learned
- Start the next Solution's planning prompt

## Product Skills

The `ProductSkills/` folder contains AI agent skills — behavioral instructions that extend what Claude Code (or other AI agents) can do when working with your product context:

| Skill | What it does |
|-------|-------------|
| **new-product-line-setup** | Defines a product line, new or existing, in this order: the business outcome that matters now, the user's goal, job and how they do it today, then one product outcome for each goal, with its guardrail. Ends with the metric tree along the funnel and first opportunities. When the tree already has work in it, reads all of it and shows how it would structure it before changing anything. Also helps when you're stuck, and turns assumptions into next steps |
| **opportunity-writer** | Writes structured opportunities from unstructured input, keeping content strictly in problem space |
| **solutions-brainstormer** | Asks for your ideas, maps how the product works today from your code and past solutions, researches the problem, and adds up to 5 independent approaches. Asks once at the start and once at the end |
| **assumption-tester** | Surfaces critical assumptions behind solutions and designs lightweight validation tests |
| **prototype-builder** | Builds working prototypes from solution context |
| **wip-briefing** | Reads your full discovery tree and generates a WIP health report per active product outcome |
| **story-map-updater** | Keeps a Jeff Patton-style User Story Map in sync as features are planned and shipped |
| **user-story-slicer** | Turns a solution into a story map: reads your code, maps what users do today, explores each step, slices it into releases and proposes the input metrics that drive the outcome. Asks once at the start and once at the end |
| **user-story-ac-writer** | Writes Gherkin acceptance criteria per story, and the analytics events that measure the input metrics |
| **vocabulary-miner** | Mines emotional vocabulary from online communities for audience research |
| **code-to-story-map-archeologist** | Reverse-engineers a Jeff Patton style story map from an existing codebase, for one workflow between a start and an end point |
| **codebase-detector** | Scans your codebase and detects the design system and analytics platform, then saves them to the product line settings |
| **interview-evidence-opportunity-documentation** | Routes evidence from an interview snapshot onto the opportunities under a product outcome, for and against |
| **ui-improvement-loop** | Uses your product as its persona would and improves the most confusing things one by one, without adding features |
| **find-and-fix-bugs-loop** | Looks for bugs, makes each one happen, fixes it and saves a test for it, highest risk first |
| **pm-context** | Explains the Opportunity Solution Tree and the rules for staying in problem space vs. solution space |
| **writing** | Writes clear, concise prose free of AI tells; the other skills load it before writing anything |

The two loops start when you ask your AI agent for them. The other skills are invoked through the AI Actions menu in the UI — you don't need to reference them manually.

## Stopping the Server

Press `Ctrl + C` in the terminal where the server is running.
