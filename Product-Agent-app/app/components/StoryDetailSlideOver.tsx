"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import { X, ChevronRight, ChevronLeft, CheckCircle2, Circle, User, Server, Copy } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useSearchParams } from "next/navigation";
import type { Components } from "react-markdown";
import { useAppStore } from "@/app/lib/store";
import { useProductLine } from "@/app/lib/hooks/useProductLine";
import { analyticsEmitter } from "@/app/lib/analytics-events";
import { buildSpecToBuildPrompt, buildRefineStoryPrompt, buildWriteAcStoryPrompt } from "@/app/lib/utils";
import { runGatedAIAction } from "@/app/lib/ai-action-gate";
import { isSettingsFieldFilled, type SettingsFieldKey } from "@/app/lib/settings-redirect";
import { trackEvent } from "@/app/lib/analytics";
import { showToast } from "@/components/ui/toast";
import { MarkdownBlock } from "@/app/components/MarkdownToolbar";
import {
  filterStoriesForPersona,
  orderStoriesForTraversal,
  resolvePrimaryPersona,
  iterationKindName,
} from "@/app/lib/story-map-utils";
import { resolveBackbone } from "@/app/lib/story-backbone";

// Keeps the panel's compact text size and list spacing when text fields render as markdown
const STORY_TEXT =
  "text-[13px] leading-relaxed text-foreground/85 [&>*:first-child]:mt-0 [&>*:last-child]:mb-0";

// ── Gherkin keyword highlighter ────────────────────────────────────────────
const GHERKIN_KEYWORDS =
  /\b(Scenario|Feature|Background|Given|When|Then|And|But|Examples|Prerequisites)\b/g;

// Analytics-event comment markers, parametrized per the product line's platform
// (e.g. `# Mixpanel:`, `# Pendo:`). Highlighted distinctly from generic `#` comments.
const ANALYTICS_COMMENT = /^# (Mixpanel|Pendo|Amplitude|Google Analytics):/;

function renderGherkinLine(line: string, key: number) {
  const trimmed = line.trimStart();
  if (ANALYTICS_COMMENT.test(trimmed)) {
    return (
      <span key={key} className="text-amber-600 dark:text-amber-400">
        {line}
      </span>
    );
  }
  if (trimmed.startsWith("#")) {
    return (
      <span key={key} className="text-muted-foreground">
        {line}
      </span>
    );
  }
  const parts = line.split(GHERKIN_KEYWORDS);
  return (
    <span key={key}>
      {parts.map((p, j) =>
        /^(Scenario|Feature|Background|Given|When|Then|And|But|Examples|Prerequisites)$/.test(p) ? (
          <span key={j} className="text-violet-600 dark:text-violet-400 font-medium">
            {p}
          </span>
        ) : (
          <span key={j}>{p}</span>
        )
      )}
    </span>
  );
}

function renderGherkin(src: string) {
  return src.split(/(\r?\n)/).map((seg, i) =>
    seg === "\n" || seg === "\r\n" ? <span key={i}>{seg}</span> : renderGherkinLine(seg, i)
  );
}

// Criteria written by the AC writer are markdown; older ones are plain Gherkin, where
// indentation and `#` comments would be misread as markdown.
const MARKDOWN_CRITERIA = /^\s*(#{2,6} |[-*] )|\*\*[^*\n]+\*\*/m;

const GHERKIN_LABEL = /^(Scenario|Feature|Background|Given|When|Then|And|But|Examples|Prerequisites):?$/;
const ANALYTICS_LABEL = /^(Mixpanel|Pendo|Amplitude|Google Analytics):?$/;

const CRITERIA_TEXT = `text-[12px] leading-[1.7] text-foreground [&>*:first-child]:mt-0 [&>*:last-child]:mb-0
  [&_h1]:text-[12px] [&_h2]:text-[12px] [&_h3]:text-[12px] [&_h4]:text-[12px]
  [&_h1]:text-foreground [&_h2]:text-foreground [&_h3]:text-foreground [&_h4]:text-foreground
  [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold [&_h4]:font-semibold
  [&_h1]:mt-5 [&_h2]:mt-5 [&_h3]:mt-5 [&_h4]:mt-5
  [&_code]:break-words
  [&_table]:my-2 [&_th]:text-left [&_th]:font-semibold
  [&_th]:border [&_td]:border [&_th]:border-border-default [&_td]:border-border-default
  [&_th]:px-2 [&_td]:px-2 [&_th]:py-1 [&_td]:py-1`;

const CRITERIA_COMPONENTS: Components = {
  strong: ({ children }) => {
    const label = typeof children === "string" ? children : "";
    if (GHERKIN_LABEL.test(label)) {
      return <span className="text-violet-600 dark:text-violet-400 font-medium">{children}</span>;
    }
    if (ANALYTICS_LABEL.test(label)) {
      return <span className="text-amber-600 dark:text-amber-400 font-medium">{children}</span>;
    }
    return <strong>{children}</strong>;
  },
};

function AcceptanceCriteria({ content }: { content: string }) {
  const box = "bg-surface-2 border border-border-subtle rounded-md px-3.5 py-3";
  if (MARKDOWN_CRITERIA.test(content)) {
    return (
      <div className={box}>
        <MarkdownBlock content={content} className={CRITERIA_TEXT} components={CRITERIA_COMPONENTS} />
      </div>
    );
  }
  return (
    <div className={`${box} font-mono text-[12px] leading-[1.7] text-foreground whitespace-pre-wrap`}>
      {renderGherkin(content)}
    </div>
  );
}

function formatDoneAt(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString();
  } catch {
    return iso;
  }
}

// ── Footer sub-component (isolated to satisfy TypeScript non-null story) ──
import type { Story, ProductLine } from "@/app/lib/schemas";

interface FooterProps {
  story: Story;
  solutionId: string | null;
  prev: Story | null;
  next: Story | null;
  navigateStoryDetail: (storyId: string) => void;
  productLine: ProductLine;
  openSettingsWithRedirect: (plId: string, redirect: { actionName: string; missingFields: SettingsFieldKey[]; returnEntityId: string | null }) => void;
  close: () => void;
}

function StoryDetailFooter({ story, solutionId, prev, next, navigateStoryDetail, productLine, openSettingsWithRedirect, close }: FooterProps) {
  const hasAc = !!(story.acceptanceCriteria && story.acceptanceCriteria.trim() !== "");
  const isManual = !story.narrative;
  const setStoryDone = useAppStore((s) => s.setStoryDone);
  const isDone = !!story.done;

  const entityStore = productLine?.entities ?? {};
  const productLineName = productLine?.name ?? "";

  async function handleRefine() {
    if (!solutionId) return;
    const text = buildRefineStoryPrompt(entityStore, productLineName, solutionId, story);
    await navigator.clipboard.writeText(text);
    analyticsEmitter.emit("refine_story_prompt_copied", {
      solution_id: solutionId,
      story_id: story.id,
    });
    showToast({ message: "Prompt copied. Paste it into your coding agent.", tone: "success" });
  }

  async function handleWriteAc() {
    if (!solutionId) return;
    if (!isSettingsFieldFilled(productLine.settings, "analyticsPlatform")) {
      openSettingsWithRedirect(productLine.id, {
        actionName: "Add acceptance criteria",
        missingFields: ["analyticsPlatform"],
        returnEntityId: solutionId,
      });
      trackEvent("AIActionBlocked", { Action: "ac-writer", MissingFields: "analyticsPlatform" });
      close();
      return;
    }
    const text = buildWriteAcStoryPrompt(entityStore, productLineName, solutionId, {
      id: story.id,
      title: story.title,
    }, productLine.settings.analyticsPlatform);
    await navigator.clipboard.writeText(text);
    analyticsEmitter.emit("write_ac_story_prompt_copied", {
      solution_id: solutionId,
      story_id: story.id,
    });
    showToast({ message: "Prompt copied. Paste it into your coding agent.", tone: "success" });
  }

  async function handleCopy() {
    if (!solutionId) return;
    const copied = await runGatedAIAction({
      action: "plan-implement",
      productLine,
      requiredSettings: ["codebasePath", "designSystem"] as SettingsFieldKey[],
      actionName: "Plan & Implement",
      returnEntityId: solutionId,
      scope: "story",
      buildPrompt: () => buildSpecToBuildPrompt(productLine, solutionId, { kind: "story", story }),
      openSettingsWithRedirect,
    });
    if (copied) {
      showToast({ message: "Prompt copied. Paste it into your coding agent.", tone: "success" });
    } else {
      close();
    }
  }

  function handleToggleDone() {
    if (!solutionId) return;
    const nowDone = !isDone;
    setStoryDone(solutionId, story.id, nowDone);
    showToast({
      message: nowDone ? "Story marked as done" : "Marked as not done",
      tone: "success",
    });
  }

  // Shared prev/next nav row
  const navButtons = (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        aria-label="Previous story"
        disabled={!prev}
        onClick={() => prev && navigateStoryDetail(prev.id)}
        className="cursor-pointer w-9 h-9 rounded-md border border-border-default bg-surface-2 hover:bg-surface-hover text-muted-foreground hover:text-foreground transition-colors flex items-center justify-center shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--border-focus)] disabled:opacity-50 disabled:cursor-not-allowed"
      >
        <ChevronLeft size={16} />
      </button>
      <button
        type="button"
        aria-label="Next story"
        disabled={!next}
        onClick={() => next && navigateStoryDetail(next.id)}
        className="cursor-pointer w-9 h-9 rounded-md border border-border-default bg-surface-2 hover:bg-surface-hover text-muted-foreground hover:text-foreground transition-colors flex items-center justify-center shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--border-focus)] disabled:opacity-50 disabled:cursor-not-allowed"
      >
        <ChevronRight size={16} />
      </button>
    </div>
  );

  // Manually-added stories (no narrative yet): show only the Refine story button
  if (isManual) {
    return (
      <div className="sticky bottom-0 flex flex-col items-stretch gap-2 px-5 py-4 border-t border-border-subtle bg-surface-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {navButtons}
          <button
            onClick={handleRefine}
            title="Copies a prompt for your coding agent"
            className="cursor-pointer inline-flex items-center justify-center gap-2 bg-surface-3 hover:bg-surface-hover active:bg-surface-active text-foreground rounded-lg px-4 py-2 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--border-focus)]"
          >
            <Copy size={14} className="shrink-0" /> Refine story
          </button>
        </div>
      </div>
    );
  }

  // Refined stories: show Mark as done + Plan & Implement (or helper text if no AC)
  return (
    <div className="sticky bottom-0 flex flex-col items-stretch gap-2 px-5 py-4 border-t border-border-subtle bg-surface-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {navButtons}
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleToggleDone}
            className="cursor-pointer inline-flex items-center justify-center gap-2 bg-surface-3 hover:bg-surface-hover active:bg-surface-active text-foreground rounded-lg px-4 py-2 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--border-focus)]"
          >
            {isDone ? (
              <CheckCircle2 size={15} className="text-[var(--accent-green)] shrink-0" />
            ) : (
              <Circle size={15} className="text-muted-foreground shrink-0" />
            )}
            {isDone ? "Mark as not done" : "Mark as done"}
          </button>
          {hasAc ? (
            <button
              onClick={handleCopy}
              title="Copies a prompt for your coding agent"
              className="cursor-pointer inline-flex items-center justify-center gap-2 bg-surface-3 hover:bg-surface-hover active:bg-surface-active text-foreground rounded-lg px-4 py-2 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--border-focus)]"
            >
              <Copy size={14} className="shrink-0" /> Plan &amp; Implement story
            </button>
          ) : (
            <button
              onClick={handleWriteAc}
              className="cursor-pointer inline-flex items-center justify-center gap-2 bg-surface-3 hover:bg-surface-hover active:bg-surface-active text-foreground rounded-lg px-4 py-2 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--border-focus)]"
            >
              Write AC
            </button>
          )}
        </div>
      </div>
      {isDone && story.doneAt && (
        <span className="text-[11px] text-muted-foreground text-center">
          Done · {formatDoneAt(story.doneAt)}
        </span>
      )}
    </div>
  );
}

// ── Component ─────────────────────────────────────────────────────────────
export function StoryDetailSlideOver() {
  const open = useAppStore((s) => s.storyDetailOpen);
  const solutionId = useAppStore((s) => s.storyDetailSolutionId);
  const storyId = useAppStore((s) => s.storyDetailStoryId);
  const close = useAppStore((s) => s.closeStoryDetail);
  const navigateStoryDetail = useAppStore((s) => s.navigateStoryDetail);
  const openStoryDetail = useAppStore((s) => s.openStoryDetail);
  const navigateTo = useAppStore((s) => s.navigateTo);
  const productLines = useAppStore((s) => s.productLines);
  const openSettingsWithRedirect = useAppStore((s) => s.openSettingsWithRedirect);

  const productLine = useProductLine();

  // Resolve story from the active product line
  const solution = solutionId ? productLine.entities?.[solutionId] : null;
  const story = solution?.stories?.find((s) => s.id === storyId) ?? null;

  // Derive prev/next for traversal (active persona only)
  const { prev, next } = useMemo(() => {
    if (!solution?.stories || solution.stories.length === 0) {
      return { prev: null, next: null };
    }
    // Mirror PattonMap's activePersona derivation
    const activePersona = resolvePrimaryPersona(solution.stories);
    const visible = filterStoriesForPersona(solution.stories, activePersona);
    const columns = resolveBackbone(solution).flatMap((a) =>
      a.steps.map((step) => ({ activity: a.name, task: step.name })),
    );
    const ordered = orderStoriesForTraversal(visible, columns);
    const idx = ordered.findIndex((s) => s.id === storyId);
    return {
      prev: idx > 0 ? ordered[idx - 1] : null,
      next: idx >= 0 && idx < ordered.length - 1 ? ordered[idx + 1] : null,
    };
  }, [solution, storyId]);

  // URL write: reflect open story in URL without triggering a Next.js navigation
  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (open && storyId) {
      url.searchParams.set("story", storyId);
    } else {
      url.searchParams.delete("story");
    }
    window.history.replaceState(null, "", url.toString());
  }, [open, storyId]);

  // URL read: hydrate panel from ?story=<id> on mount / when URL changes
  const searchParams = useSearchParams();
  useEffect(() => {
    const urlStoryId = searchParams.get("story");
    if (!urlStoryId || urlStoryId === storyId) return;
    // Search across all product lines for the story's owning solution
    let foundSolutionId: string | null = null;
    outer: for (const pl of Object.values(productLines)) {
      for (const entity of Object.values(pl.entities ?? {})) {
        if (entity.stories?.some((s) => s.id === urlStoryId)) {
          foundSolutionId = entity.id;
          break outer;
        }
      }
    }
    if (!foundSolutionId) {
      // Story not found — strip the param silently
      const url = new URL(window.location.href);
      url.searchParams.delete("story");
      window.history.replaceState(null, "", url.toString());
      return;
    }
    navigateTo(foundSolutionId);
    openStoryDetail(foundSolutionId, urlStoryId);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  // Auto-close if story can't be resolved (race / stale state)
  useEffect(() => {
    if (open && (!solution || !story)) {
      close();
    }
  }, [open, solution, story, close]);

  // Keyboard handler: Escape to close, ←/→ to navigate (guarded against input fields)
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (!open) return;
      if (e.key === "Escape") { e.preventDefault(); close(); return; }
      const target = e.target as HTMLElement;
      if (target.matches("input, textarea, [contenteditable='true']")) return;
      if (e.key === "ArrowRight" && next) { e.preventDefault(); navigateStoryDetail(next.id); }
      if (e.key === "ArrowLeft" && prev) { e.preventDefault(); navigateStoryDetail(prev.id); }
    },
    [open, close, prev, next, navigateStoryDetail]
  );
  useEffect(() => {
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);

  // Analytics: fire once per story open
  useEffect(() => {
    if (open && story) {
      analyticsEmitter.emit("story_detail_opened", {
        story_id: story.id,
        iteration_kind: story.iteration.kind,
        has_ac: !!story.acceptanceCriteria,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, story?.id]);

  // Capture the opener once when the panel opens; restore focus when it closes.
  // Captured once at open so prev/next navigation doesn't overwrite the originator.
  const originatingElementRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (open) {
      if (!originatingElementRef.current) {
        originatingElementRef.current = document.activeElement as HTMLElement | null;
      }
      return;
    }
    const el = originatingElementRef.current;
    if (!el) return;
    originatingElementRef.current = null;
    if (document.contains(el)) {
      el.focus();
    } else {
      (document.getElementById("story-map-header") as HTMLElement | null)?.focus();
    }
  }, [open]);

  return (
    <AnimatePresence>
      {open && story && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={close}
            className="fixed inset-0 bg-overlay z-40"
          />

          {/* Panel */}
          <motion.div
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ duration: 0.25, ease: [0.32, 0.72, 0.24, 1] }}
            className="fixed top-0 right-0 bottom-0 w-[min(520px,100vw)] bg-card border-l border-border-subtle shadow-[-10px_0_40px_var(--shadow-color)] z-50 flex flex-col"
          >
            {/* ── Header ── */}
            <div className="px-5 pt-[18px] pb-3.5 border-b border-border-subtle flex flex-col gap-2">
              {/* Top line: crumb + close */}
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                  <span>{story.activity}</span>
                  <ChevronRight size={11} className="text-muted-foreground/40" />
                  <span>{story.task}</span>
                </span>
                <button
                  aria-label="Close"
                  onClick={close}
                  className="cursor-pointer w-9 h-9 rounded-md border border-border-default bg-surface-2 hover:bg-surface-hover text-muted-foreground hover:text-foreground transition-colors flex items-center justify-center shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--border-focus)]"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Story id */}
              <span className="text-[10px] font-mono text-muted-foreground tracking-wide">
                {story.id}
              </span>

              {/* Title */}
              <h2 className="text-[16px] font-semibold text-foreground leading-snug tracking-tight">
                {story.title}
              </h2>

              {/* Pills row */}
              <div className="flex gap-1.5 items-center mt-0.5 flex-wrap">
                {iterationKindName(story.iteration) && (
                  <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-surface-2 border border-border-subtle text-muted-foreground">
                    {iterationKindName(story.iteration)}
                  </span>
                )}
                <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-surface-2 border border-border-subtle text-foreground">
                  {story.iteration.label}
                </span>
                {story.persona && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-md bg-surface-2 border border-border-subtle text-muted-foreground">
                    {story.taskType === "system" ? (
                      <Server size={10} className="shrink-0" />
                    ) : (
                      <User size={10} className="shrink-0" />
                    )}
                    {story.persona}
                  </span>
                )}
                {story.done && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-md bg-[color-mix(in_oklch,var(--accent-green)_12%,transparent)] border border-[color-mix(in_oklch,var(--accent-green)_30%,transparent)] text-[var(--accent-green)]">
                    <CheckCircle2 size={11} />
                    Done
                  </span>
                )}
              </div>
            </div>

            {/* ── Body ── */}
            <div className="flex-1 overflow-y-auto px-5 pt-4 pb-6 flex flex-col gap-[18px]">
              {/* Narrative */}
              {story.narrative && (
                <section className="flex flex-col gap-1">
                  <div className="text-[13px] leading-relaxed text-foreground/90 italic bg-surface-1 border border-border-subtle rounded-md px-3.5 py-3">
                    <span className="font-semibold not-italic">As a</span>{" "}
                    {story.narrative.role}, I {story.narrative.action}{" "}
                    <span className="font-semibold not-italic">so that</span>{" "}
                    {story.narrative.benefit}.
                  </div>
                </section>
              )}

              {/* Context */}
              {story.context && (
                <section className="flex flex-col gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.09em] text-muted-foreground">
                    Context
                  </span>
                  <MarkdownBlock content={story.context} className={STORY_TEXT} />
                </section>
              )}

              {/* Out of Scope */}
              {story.outOfScope && story.outOfScope.length > 0 && (
                <section className="flex flex-col gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.09em] text-muted-foreground">
                    Out of Scope
                  </span>
                  <ul className="list-disc pl-5 text-[13px] leading-relaxed text-foreground/85 flex flex-col gap-1">
                    {story.outOfScope.map((item, i) => (
                      <li key={i}><MarkdownBlock content={item} className={STORY_TEXT} /></li>
                    ))}
                  </ul>
                </section>
              )}

              {/* Dependencies */}
              {story.dependencies && story.dependencies.length > 0 && (
                <section className="flex flex-col gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.09em] text-muted-foreground">
                    Dependencies
                  </span>
                  <ul className="list-disc pl-5 text-[13px] leading-relaxed text-foreground/85 flex flex-col gap-1">
                    {story.dependencies.map((item, i) => (
                      <li key={i}><MarkdownBlock content={item} className={STORY_TEXT} /></li>
                    ))}
                  </ul>
                </section>
              )}

              {/* Human Verification */}
              {story.humanVerification && (
                <section className="flex flex-col gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.09em] text-muted-foreground">
                    Human Verification
                  </span>
                  <MarkdownBlock content={story.humanVerification} className={STORY_TEXT} />
                </section>
              )}

              {/* Acceptance Criteria */}
              <section className="flex flex-col gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-[0.09em] text-muted-foreground">
                  Acceptance Criteria
                </span>
                {story.acceptanceCriteria ? (
                  <AcceptanceCriteria content={story.acceptanceCriteria} />
                ) : (
                  <div className="text-[12px] text-muted-foreground italic px-3 py-2.5 border border-dashed border-border-default rounded-md bg-surface-1">
                    No acceptance criteria yet
                  </div>
                )}
              </section>
            </div>

            {/* ── Footer ── */}
            <StoryDetailFooter story={story} solutionId={solutionId} prev={prev} next={next} navigateStoryDetail={navigateStoryDetail} productLine={productLine} openSettingsWithRedirect={openSettingsWithRedirect} close={close} />
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
