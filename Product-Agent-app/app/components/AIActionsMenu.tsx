"use client";

import { useState } from "react";
import { Sparkles, ChevronDown, Copy, FileText, PenLine, Clipboard, Check, Lightbulb, FlaskConical, LayoutTemplate, Repeat, type LucideIcon } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import type { Entity, EntityStore, ProductLine } from "@/app/lib/schemas";
import { cn, buildEntityAnchor, buildOpportunityWriterPrompt, buildSpecToBuildPrompt, buildSolutionsBrainstormerPrompt, buildAssumptionTesterPrompt, buildPrototypePrompt, buildSolutionSpecLoopPrompt } from "@/app/lib/utils";
import type { SettingsFieldKey } from "@/app/lib/settings-redirect";
import { useAppStore } from "@/app/lib/store";
import { runGatedAIAction } from "@/app/lib/ai-action-gate";
import { getBuildMissing, getSpecLoopMissing, getSolutionSpecLoopMissing } from "@/app/lib/opportunity-readiness";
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
  analyticsAction?: "plan-implement" | "prototype" | "spec-loop";
  /** Entity content the action needs but doesn't have yet. Non-empty blocks the copy. */
  missingContent?: string[];
  /** How to fill in what's missing; defaults to pointing at "Refine this opportunity". */
  missingHint?: string;
  /** Shown after the copy instead of the default paste hint. */
  copiedHint?: string;
}

const DEFAULT_COPIED_HINT = "Paste it in Claude Code (or your AI tool) in plan mode to get started";

interface AIActionsMenuProps {
  entity: Entity;
  entities: EntityStore;
  productLine: ProductLine;
}

function getActions(entity: Entity, entities: EntityStore, productLine: ProductLine): AIAction[] {
  const actions: AIAction[] = [];

  // Context anchor — available for all levels
  actions.push({
    id: "copy-anchor",
    label: "Copy AI context anchor",
    description: "Reference this entity in an AI conversation",
    icon: Copy,
    getText: () => buildEntityAnchor(entities, productLine.name, entity.id),
  });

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
    actions.push({
      id: "solution-spec-loop",
      label: "Run solution spec loop",
      description: "Design-review this solution's prototype or test its usability and feasibility assumptions, evolving it in up to 2 rounds",
      icon: Repeat,
      getText: () => buildSolutionSpecLoopPrompt(entities, productLine, entity.id) ?? "",
      getGatedText: () => buildSolutionSpecLoopPrompt(entities, productLine, entity.id),
      requiredSettings: ["designSystem"] as SettingsFieldKey[],
      actionName: "Run Solution Spec Loop",
      analyticsAction: "spec-loop",
      missingContent: getSolutionSpecLoopMissing(entities, productLine, entity.id),
      missingHint: "Fill in the opportunity with \u201cRefine this opportunity\u201d and this solution\u2019s High-Level User Journey.",
      copiedHint: "Paste it in your AI agent with edits allowed, not plan mode. It asks about the codebase and whether to start with a design review or the test loop, then runs on its own.",
    });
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
      description: "Use AI to surface critical assumptions and design lightweight tests before building",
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
      description: "Use AI as a thought partner to explore and define a new opportunity",
      icon: FileText,
      getText: () => buildOpportunityWriterPrompt(entities, productLine, entity.id),
    });
  }

  if (entity.level === "opportunity") {
    actions.push({
      id: "refine-opportunity",
      label: "Refine this opportunity",
      description: "Use the AI writing skill to refine this opportunity",
      icon: PenLine,
      getText: () => buildOpportunityWriterPrompt(entities, productLine, entity.id),
    });
    actions.push({
      id: "brainstorm-solutions",
      label: "Brainstorm solutions",
      description: "Use the AI skill to generate 5 distinct solution approaches",
      icon: Lightbulb,
      getText: () => buildSolutionsBrainstormerPrompt(entities, productLine, entity.id),
    });
    actions.push({
      id: "solution-spec-loop",
      label: "Run solution spec loop",
      description: "Spec at least 2 solution options and test their usability and feasibility assumptions in up to 2 prototype rounds",
      icon: Repeat,
      getText: () => buildSolutionSpecLoopPrompt(entities, productLine, entity.id) ?? "",
      getGatedText: () => buildSolutionSpecLoopPrompt(entities, productLine, entity.id),
      requiredSettings: ["designSystem"] as SettingsFieldKey[],
      actionName: "Run Solution Spec Loop",
      analyticsAction: "spec-loop",
      missingContent: getSpecLoopMissing(entities, productLine, entity.id),
      copiedHint: "Paste it in your AI agent with edits allowed, not plan mode. It asks you about the codebase, the options and the story maps, and runs the rest on its own. Run it again later for a follow-up run.",
    });
  }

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
        <button className="cursor-pointer inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-muted-foreground/60 hover:text-foreground text-xs transition-colors">
          <Sparkles size={12} />
          <span>AI Actions</span>
          <ChevronDown size={10} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72">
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
                <span className="text-[11px] text-muted-foreground/60 leading-tight">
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

const TOOLTIP_KEY = "pa-ai-actions-seen";

export function AIActionsMenu({ entity, entities, productLine }: AIActionsMenuProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showTip, setShowTip] = useState(() => {
    if (typeof window === "undefined") return false;
    return !localStorage.getItem(TOOLTIP_KEY);
  });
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
        scope: entity.level === "opportunity" ? "opportunity" : "solution",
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

  const dismissTip = () => {
    localStorage.setItem(TOOLTIP_KEY, "1");
    setShowTip(false);
  };

  return (
    <div className="relative">
      <DropdownMenu open={menuOpen} onOpenChange={(open) => {
        setMenuOpen(open);
        if (!open) setCopiedId(null);
        if (open && showTip) dismissTip();
      }}>
        <DropdownMenuTrigger asChild>
          <button className="cursor-pointer inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-muted-foreground/60 hover:text-foreground text-xs transition-colors">
            <Sparkles size={12} />
            <span>AI Actions</span>
            <ChevronDown size={10} />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-72">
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
                    <action.icon size={14} className={action.missingContent?.length ? "text-muted-foreground/40" : "text-muted-foreground"} />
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
                    <span className="text-[11px] text-muted-foreground/60 leading-tight">
                      {copiedId === action.id ? (action.copiedHint ?? DEFAULT_COPIED_HINT) : action.description}
                    </span>
                  )}
                </div>
              </DropdownMenuItem>
            </div>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      {/* First-run tooltip */}
      {showTip && (
        <div className="absolute top-full left-0 mt-2 z-50 w-64 px-3 py-2.5 rounded-lg bg-popover border border-border-default shadow-lg">
          <p className="text-xs text-foreground/80 mb-2">
            All AI interactions for this entity live here.
          </p>
          <button
            onClick={dismissTip}
            className="cursor-pointer text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            Got it
          </button>
        </div>
      )}
    </div>
  );
}
