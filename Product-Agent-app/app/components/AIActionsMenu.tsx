"use client";

import { useState } from "react";
import { Sparkles, ChevronDown, Copy, FileText, PenLine, Clipboard, Check, Lightbulb, FlaskConical, LayoutTemplate, type LucideIcon } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { LEVEL_META, type Entity, type EntityStore, type ProductLine } from "@/app/lib/schemas";
import { cn, buildEntityAnchor, buildOpportunityWriterPrompt, buildSpecToBuildPrompt, buildSolutionsBrainstormerPrompt, buildAssumptionTesterPrompt, buildPrototypePrompt } from "@/app/lib/utils";
import type { SettingsFieldKey } from "@/app/lib/settings-redirect";
import { useAppStore } from "@/app/lib/store";
import { runGatedAIAction } from "@/app/lib/ai-action-gate";
import { getBuildMissing } from "@/app/lib/build-readiness";
import { trackEvent } from "@/app/lib/analytics";

export interface AIAction {
  id: string;
  label: string;
  description: string;
  icon: LucideIcon;
  getText: () => string;
  getGatedText?: () => string | null;
  requiredSettings?: SettingsFieldKey[];
  actionName?: string;
  analyticsAction?: "plan-implement" | "prototype";
  /** Entity content the action needs but doesn't have yet. Non-empty blocks the copy. */
  missingContent?: string[];
  /** How to fill in what's missing; defaults to pointing at "Refine this opportunity". */
  missingHint?: string;
}

const DEFAULT_COPIED_HINT = "Paste it into your coding agent, in plan mode, to get started";

function HowItWorks() {
  return (
    <>
      <DropdownMenuLabel className="text-[11px] font-normal leading-snug text-muted-foreground">
        Pick an action to copy its prompt, then paste it into Claude Code or another coding agent.
      </DropdownMenuLabel>
      <DropdownMenuSeparator />
    </>
  );
}

interface AIActionsMenuProps {
  entity: Entity;
  entities: EntityStore;
  productLine: ProductLine;
}

function getActions(entity: Entity, entities: EntityStore, productLine: ProductLine): AIAction[] {
  const actions: AIAction[] = [];

  // Test (prototype type) gets a build action
  if (entity.level === "test" && entity.testType === "prototype") {
    actions.push({
      id: "build-prototype",
      label: "Build this prototype",
      description: "Turn this test definition into a lightweight HTML prototype ready to run with real users",
      icon: LayoutTemplate,
      getText: () => buildPrototypePrompt(entities, productLine, entity.id) ?? "",
      getGatedText: () => buildPrototypePrompt(entities, productLine, entity.id),
      requiredSettings: ["designSystem"] as SettingsFieldKey[],
      actionName: "Build Prototype",
      analyticsAction: "prototype",
    });
  }

  // Solution also gets planning prompt and assumption tester
  if (entity.level === "solution") {
    const buildMissing = getBuildMissing(entity);
    actions.push({
      id: "copy-planning",
      label: "Plan & implement this solution",
      description: "Plan, build and check one slice of this solution\u2019s stories. You pick the slice and approve the plan first",
      icon: Clipboard,
      getText: () => buildSpecToBuildPrompt(productLine, entity.id, { kind: "solution" }),
      requiredSettings: ["codebasePath", "designSystem"] as SettingsFieldKey[],
      actionName: "Plan & Implement (Solution)",
      analyticsAction: "plan-implement",
      missingContent: buildMissing ? [buildMissing.missing] : [],
      missingHint: buildMissing?.hint,
    });
    actions.push({
      id: "identify-assumptions",
      label: "Identify assumptions & tests",
      description: "Find what must be true for this to work, and small tests for it",
      icon: FlaskConical,
      getText: () => buildAssumptionTesterPrompt(entities, productLine, entity.id),
    });
    actions.push({
      id: "build-prototype",
      label: "Build a prototype",
      description: "Design and build a lightweight HTML prototype to test a key assumption before writing production code",
      icon: LayoutTemplate,
      getText: () => buildPrototypePrompt(entities, productLine, entity.id) ?? "",
      getGatedText: () => buildPrototypePrompt(entities, productLine, entity.id),
      requiredSettings: ["designSystem"] as SettingsFieldKey[],
      actionName: "Build Prototype",
      analyticsAction: "prototype",
    });
  }

  // Opportunity writer — for product_outcome (write new) and opportunity (refine)
  if (entity.level === "product_outcome") {
    actions.push({
      id: "write-opportunity",
      label: "Write new opportunity",
      description: "Explore and define a new opportunity with your co-worker",
      icon: FileText,
      getText: () => buildOpportunityWriterPrompt(entities, productLine, entity.id),
    });
  }

  if (entity.level === "opportunity") {
    actions.push({
      id: "refine-opportunity",
      label: "Refine this opportunity",
      description: "Sharpen the problem, the evidence and the wording",
      icon: PenLine,
      getText: () => buildOpportunityWriterPrompt(entities, productLine, entity.id),
    });
    actions.push({
      id: "brainstorm-solutions",
      label: "Brainstorm solutions",
      description: "Get 5 different ways to solve this opportunity",
      icon: Lightbulb,
      getText: () => buildSolutionsBrainstormerPrompt(entities, productLine, entity.id),
    });
  }

  // Last, because the actions above move the work forward
  actions.push({
    id: "copy-anchor",
    label: "Copy a reference",
    description: `Points your AI tool at this ${LEVEL_META[entity.level].label}, for a question of your own`,
    icon: Copy,
    getText: () => buildEntityAnchor(entities, productLine.name, entity.id),
  });

  return actions;
}

// ── Root-level AI Actions button (overview page) ──────────────────────────

export function RootAIActionsButton({ actions }: { actions: AIAction[] }) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = (action: AIAction) => {
    navigator.clipboard.writeText(action.getText());
    setCopiedId(action.id);
    setTimeout(() => setCopiedId((prev) => (prev === action.id ? null : prev)), 2000);
  };

  return (
    <DropdownMenu onOpenChange={(open) => { if (!open) setCopiedId(null); }}>
      <DropdownMenuTrigger asChild>
        <button className="cursor-pointer inline-flex items-center gap-1.5 px-2 py-1 rounded-md border border-border-default bg-surface-1 text-foreground text-xs font-medium hover:bg-surface-hover hover:border-border-strong active:bg-surface-active data-[state=open]:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus transition-colors">
          <Sparkles size={12} />
          <span className="whitespace-nowrap">AI Actions</span>
          <ChevronDown size={10} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72">
        <HowItWorks />
        {actions.map((action, i) => (
          <div key={action.id}>
            {i > 0 && <DropdownMenuSeparator />}
            <DropdownMenuItem
              onSelect={(e) => {
                e.preventDefault();
                handleCopy(action);
              }}
              className="flex items-start gap-3 py-2.5 cursor-pointer"
            >
              <div className="shrink-0 mt-0.5">
                {copiedId === action.id ? (
                  <Check size={14} className="text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <action.icon size={14} className="text-muted-foreground" />
                )}
              </div>
              <div className="flex flex-col gap-0.5 min-w-0">
                <span className={copiedId === action.id ? "text-emerald-600 dark:text-emerald-400 font-medium text-xs" : "font-medium text-xs"}>
                  {copiedId === action.id ? "Prompt copied!" : action.label}
                </span>
                <span className="text-[11px] text-muted-foreground leading-tight">
                  {copiedId === action.id
                    ? DEFAULT_COPIED_HINT
                    : action.description}
                </span>
              </div>
            </DropdownMenuItem>
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function AIActionsMenu({ entity, entities, productLine }: AIActionsMenuProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const openSettingsWithRedirect = useAppStore((s) => s.openSettingsWithRedirect);

  const actions = getActions(entity, entities, productLine);

  const handleCopy = async (action: AIAction, closeMenu: () => void) => {
    if (action.missingContent && action.missingContent.length > 0) {
      trackEvent("AIActionBlocked", { Action: action.analyticsAction, MissingFields: action.missingContent.join(",") });
      return;
    }
    if (action.requiredSettings && action.requiredSettings.length > 0) {
      const copied = await runGatedAIAction({
        action: action.analyticsAction ?? "plan-implement",
        productLine,
        requiredSettings: action.requiredSettings,
        actionName: action.actionName!,
        returnEntityId: entity.id,
        scope: "solution",
        buildPrompt: action.getGatedText ?? action.getText,
        openSettingsWithRedirect,
      });
      if (!copied) {
        closeMenu();
        return;
      }
      setCopiedId(action.id);
      setTimeout(() => setCopiedId((prev) => (prev === action.id ? null : prev)), 2000);
      return;
    }
    // No gate — copy as before
    navigator.clipboard.writeText(action.getText());
    setCopiedId(action.id);
    setTimeout(() => setCopiedId((prev) => (prev === action.id ? null : prev)), 2000);
  };

  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <DropdownMenu open={menuOpen} onOpenChange={(open) => {
        setMenuOpen(open);
        if (!open) setCopiedId(null);
      }}>
        <DropdownMenuTrigger asChild>
          <button className="cursor-pointer inline-flex items-center gap-1.5 px-2 py-1 rounded-md border border-border-default bg-surface-1 text-foreground text-xs font-medium hover:bg-surface-hover hover:border-border-strong active:bg-surface-active data-[state=open]:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus transition-colors">
            <Sparkles size={12} />
            <span className="whitespace-nowrap">AI Actions</span>
            <ChevronDown size={10} />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-72">
          <HowItWorks />
          {actions.map((action, i) => (
            <div key={action.id}>
              {i > 0 && <DropdownMenuSeparator />}
              <DropdownMenuItem
                onSelect={(e) => {
                  e.preventDefault();
                  handleCopy(action, () => setMenuOpen(false));
                }}
                className={cn(
                  "flex items-start gap-3 py-2.5",
                  action.missingContent?.length ? "cursor-not-allowed" : "cursor-pointer",
                )}
              >
                <div className="shrink-0 mt-0.5">
                  {copiedId === action.id ? (
                    <Check size={14} className="text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <action.icon size={14} className={action.missingContent?.length ? "text-muted-foreground" : "text-muted-foreground"} />
                  )}
                </div>
                <div className="flex flex-col gap-0.5 min-w-0">
                  <span className={cn(
                    "font-medium text-xs",
                    copiedId === action.id && "text-emerald-600 dark:text-emerald-400",
                    !!action.missingContent?.length && "text-muted-foreground",
                  )}>
                    {copiedId === action.id ? "Prompt copied!" : action.label}
                  </span>
                  {action.missingContent?.length ? (
                    <span className="text-[11px] text-amber-600 dark:text-amber-400 leading-tight">
                      Fill in first: {action.missingContent.join(", ")}. {action.missingHint ?? "Use \u201cRefine this opportunity\u201d to add them."}
                    </span>
                  ) : (
                    <span className="text-[11px] text-muted-foreground leading-tight">
                      {copiedId === action.id ? DEFAULT_COPIED_HINT : action.description}
                    </span>
                  )}
                </div>
              </DropdownMenuItem>
            </div>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
  );
}
