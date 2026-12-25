"use client";

import { useEffect, useMemo, useRef } from "react";
import { AppWindow, ExternalLink, Hand, Pencil, Plus, Server, type LucideIcon, Copy } from "lucide-react";
import { useAppStore } from "@/app/lib/store";
import {
  STORY_STEP_STATUS_META,
  type Story,
  type StoryMapActivity,
  type StoryMapStep,
  type StoryStepStatus,
} from "@/app/lib/schemas";
import { cn, buildSpecToBuildPrompt, buildStepAnchor } from "@/app/lib/utils";
import { runGatedAIAction } from "@/app/lib/ai-action-gate";
import { analyticsEmitter } from "@/app/lib/analytics-events";
import { showToast } from "@/components/ui/toast";
import {
  deriveIterationRows,
  filterStoriesForPersona,
  getStoriesAt,
  isSystemTask,
  iterationKindName,
  resolvePrimaryPersona,
  type IterationRow,
} from "@/app/lib/story-map-utils";
import {
  backboneForPersona,
  isActivityOutside,
  isOutsideProduct,
  resolveBackbone,
  storiesOfStep,
} from "@/app/lib/story-backbone";
import { PattonMapCard } from "./PattonMapCard";
import { AddStoryCell } from "./AddStoryCell";
import { ScrollMirror } from "./ScrollMirror";
import { ActivityEditor, StepEditor, type MoveTargets } from "./StoryMapEditors";

const STATUS_ICON: Record<StoryStepStatus, LucideIcon> = {
  in_product: AppWindow,
  manual: Hand,
  other_app: ExternalLink,
};

/** Row shown on a map that has steps but no stories yet, so stories can be added. */
const FIRST_ROW: IterationRow = { kind: "ws", label: "Walking Skeleton" };

/** Where a move puts an item: the position of the neighbour shown next to it. */
function moveTargets<T extends { id: string }>(shown: T[], all: T[], id: string): MoveTargets {
  const at = shown.findIndex((item) => item.id === id);
  const indexOf = (neighbour: T | undefined) =>
    neighbour ? all.findIndex((item) => item.id === neighbour.id) : null;
  return { left: indexOf(shown[at - 1]), right: indexOf(shown[at + 1]) };
}

function HeaderBadge({ icon: Icon, label }: { icon: LucideIcon; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <Icon size={11} className="text-muted-foreground shrink-0" />
      <span className="text-[9px] font-mono uppercase px-1 py-px rounded bg-surface-3 text-muted-foreground">
        {label}
      </span>
    </span>
  );
}

interface PattonMapProps {
  entityId: string;
  stories: Story[];
  backbone?: StoryMapActivity[];
  activePersona?: string;
  /** Fills the parent and scrolls both ways inside it, instead of growing with the page. */
  fullScreen?: boolean;
}

/** The slice names stay in place while the map scrolls sideways. The surface colors are see-through, so they get a solid layer below. */
const SLICE_COLUMN_CLASS = "md:sticky md:left-0 md:z-[2] bg-background bg-[image:linear-gradient(var(--tint),var(--tint))]";

export function PattonMap({ entityId, stories, backbone: savedBackbone, activePersona, fullScreen = false }: PattonMapProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const openStoryDetail = useAppStore((s) => s.openStoryDetail);
  const openSettingsWithRedirect = useAppStore((s) => s.openSettingsWithRedirect);
  const productLines = useAppStore((s) => s.productLines);
  const currentProductLineId = useAppStore((s) => s.currentProductLineId);
  const productLine = Object.values(productLines).find((pl) => pl.id === currentProductLineId);
  const entityStore = productLine?.entities ?? {};
  const productLineName = productLine?.name ?? "";

  async function handlePlanImplement(row: IterationRow, iterStories: { id: string; title: string }[]) {
    if (!productLine) return;
    const copied = await runGatedAIAction({
      action: "plan-implement",
      productLine,
      requiredSettings: ["codebasePath", "designSystem"],
      actionName: "Plan & Implement",
      returnEntityId: entityId,
      scope: "iteration",
      buildPrompt: () => buildSpecToBuildPrompt(productLine, entityId, { kind: "slice", label: row.label, stories: iterStories }),
      openSettingsWithRedirect,
    });
    if (!copied) return;
    analyticsEmitter.emit("plan_implement_prompt_copied", {
      solution_id: entityId,
      scope: "iteration",
      story_count: iterStories.length,
    });
    showToast({ message: "Prompt copied. Paste it into your coding agent.", tone: "success" });
  }

  const { visibleStories, fullBackbone, backbone, columns } = useMemo(() => {
    const primary = activePersona ?? resolvePrimaryPersona(stories);
    const visible = filterStoriesForPersona(stories, primary);
    const full = resolveBackbone({ stories, backbone: savedBackbone });
    const shown = backboneForPersona(full, stories, visible, primary);
    return {
      visibleStories: visible,
      fullBackbone: full,
      backbone: shown,
      columns: shown.flatMap((a) => a.steps.map((step) => ({ step, activity: a.name, task: step.name }))),
    };
  }, [stories, savedBackbone, activePersona]);

  useEffect(() => {
    analyticsEmitter.emit("story_map_rendered", {
      solution_id: entityId,
      story_count: visibleStories.length,
      activity_count: backbone.length,
    });
    // Fire once per entity change — visibleStories/backbone derived from stories.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entityId]);

  if (columns.length === 0) {
    return (
      <div className="rounded-xl border border-border-subtle bg-surface-1 px-6 py-10 text-center text-sm text-muted-foreground">
        No stories for the active persona.
      </div>
    );
  }

  const lastColumn = columns[columns.length - 1];
  const activityNames = fullBackbone.map((a) => a.name);

  const storyRows = deriveIterationRows(visibleStories);
  const visibleIterationRows = storyRows.length > 0 ? storyRows : [FIRST_ROW];
  const lastIterRow = visibleIterationRows[visibleIterationRows.length - 1];

  return (
    // overflow-clip, not hidden: the top scroll bar must stick to the page, not to this box.
    <div
      className={cn(
        "rounded-xl border border-border-subtle bg-surface-1 overflow-clip",
        fullScreen && "min-h-0 flex flex-col",
      )}
    >
      <ScrollMirror
        targetRef={scrollRef}
        className={cn(
          "shrink-0 bg-background border-b border-border-subtle",
          !fullScreen && "sticky top-[var(--breadcrumb-height,0px)] z-10",
        )}
      />
      <div ref={scrollRef} className={cn("pb-1", fullScreen ? "min-h-0 overflow-auto overscroll-contain" : "overflow-x-auto")}>
        <div
          className="grid [--slice-col:118px] md:[--slice-col:168px]"
          style={{
            gridTemplateColumns: `var(--slice-col) repeat(${columns.length}, minmax(180px, 1fr)) 88px`,
            minWidth: `calc(var(--slice-col) + ${columns.length * 180 + 88}px)`,
          }}
        >
          {/* Row 1: corner + activity backbone */}
          <div
            className={cn(SLICE_COLUMN_CLASS, "[--tint:var(--surface-3)] border-b border-r border-border-default")}
            aria-hidden
          />
          {backbone.map((activity, i) => {
            const full = fullBackbone.find((a) => a.id === activity.id) ?? activity;
            const outside = isActivityOutside(full, stories);
            return (
              <div
                key={activity.id}
                className="bg-surface-2 border-b border-border-default pl-3.5 pr-1.5 py-1.5 flex flex-col"
                style={{ gridColumn: `span ${activity.steps.length}` }}
              >
                <div className="flex items-center gap-2">
                  <span className="bg-surface-3 text-[10px] font-mono px-1.5 py-px rounded text-muted-foreground">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <ActivityEditor
                    solutionId={entityId}
                    activity={full}
                    outside={outside}
                    moveTargets={moveTargets(backbone, fullBackbone, activity.id)}
                    trigger={
                      <button
                        type="button"
                        aria-label={`Edit activity: ${activity.name}`}
                        className="group/head min-w-0 flex items-center gap-2 text-left text-[13px] font-semibold text-foreground tracking-tight cursor-pointer rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--border-focus)]"
                      >
                        {activity.name}
                        <Pencil size={11} className="text-muted-foreground group-hover/head:text-foreground shrink-0 transition-colors" />
                      </button>
                    }
                  />
                  <StepEditor
                    solutionId={entityId}
                    activityNames={activityNames}
                    activityName={activity.name}
                    persona={activePersona}
                    trigger={
                      <button
                        type="button"
                        aria-label={`Add step to ${activity.name}`}
                        title="Add step"
                        className="ml-auto shrink-0 inline-flex items-center justify-center w-7 h-7 rounded-md text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors cursor-pointer"
                      >
                        <Plus size={14} />
                      </button>
                    }
                  />
                </div>
                {outside && activity.description && (
                  <p className="pr-2 pb-1 text-[11px] leading-snug text-muted-foreground">{activity.description}</p>
                )}
              </div>
            );
          })}
          <div className="bg-surface-2 border-b border-l border-border-default flex items-center justify-center">
            <StepEditor
              solutionId={entityId}
              activityNames={activityNames}
              activityName={null}
              persona={activePersona}
              trigger={
                <button
                  type="button"
                  aria-label="Add activity"
                  className="inline-flex items-center gap-1 h-7 px-2 rounded-md text-[11px] text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors cursor-pointer"
                >
                  <Plus size={12} />
                  Activity
                </button>
              }
            />
          </div>

          {/* Row 2: corner + step headers */}
          <div
            className={cn(SLICE_COLUMN_CLASS, "[--tint:var(--surface-3)] border-b border-r border-border-default")}
            aria-hidden
          />
          {backbone.map((activity) =>
            activity.steps.map((step) => (
              <StepHeader
                key={step.id}
                entityId={entityId}
                step={step}
                activityName={activity.name}
                activityNames={activityNames}
                stories={stories}
                isSystem={isSystemTask(visibleStories, { activity: activity.name, task: step.name })}
                pointer={buildStepAnchor(entityStore, productLineName, entityId, step.id, step.name)}
                moveTargets={moveTargets(
                  activity.steps,
                  fullBackbone.find((a) => a.id === activity.id)?.steps ?? activity.steps,
                  step.id,
                )}
              />
            )),
          )}
          <div className="bg-surface-1 border-b border-border-default" aria-hidden />

          {/* Rows 3+: iteration label + story cells — only rows with stories render, or a first row when there are none */}
          {visibleIterationRows.map((iter) => {
            const rowKey = `${iter.kind}-${iter.label}`;
            const isLastRow = iter.kind === lastIterRow.kind && iter.label === lastIterRow.label;
            const iterStoriesFull = visibleStories
              .filter((s) => s.iteration.kind === iter.kind && s.iteration.label === iter.label);
            const unfinished = iterStoriesFull.filter((s) => !s.done);
            const doneCount = iterStoriesFull.length - unfinished.length;
            const kindName = iterationKindName(iter);
            return (
              <div key={`row-${rowKey}`} className="contents">
                <div
                  className={cn(
                    SLICE_COLUMN_CLASS,
                    "[--tint:var(--surface-2)] border-r border-border-default px-2 md:px-3 py-3.5 flex flex-col gap-1 items-start",
                    !isLastRow && "border-b border-border-subtle",
                  )}
                >
                  {kindName && <span className="text-[10px] text-muted-foreground leading-tight">{kindName}</span>}
                  <span className="text-[12px] font-semibold text-foreground leading-tight">{iter.label}</span>
                  <span className="text-[11px] text-muted-foreground leading-tight">
                    {iterStoriesFull.length} {iterStoriesFull.length === 1 ? "story" : "stories"}
                    {doneCount > 0 && `, ${doneCount} done`}
                  </span>
                  {unfinished.length > 0 && (
                    <button
                      type="button"
                      onClick={() => handlePlanImplement(iter, unfinished)}
                      title="Copies a prompt for your coding agent"
                      className="mt-1.5 w-full inline-flex items-center justify-center gap-1 md:gap-1.5 px-1 md:px-2 py-1 whitespace-nowrap rounded-md border border-border-subtle bg-surface-3 hover:bg-surface-hover active:bg-surface-active text-[10px] font-medium text-foreground transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--border-focus)]"
                    >
                      <Copy size={11} className="shrink-0" /> Plan & Implement
                    </button>
                  )}
                </div>
                {columns.map((column) => {
                  const cellStories = getStoriesAt(visibleStories, column, iter);
                  const isLastCol = column === lastColumn;
                  const cellTaskType = isSystemTask(visibleStories, column) ? "system" : "user";
                  const cellPersona = activePersona ?? "Product Builder";
                  if (cellStories.length > 0) {
                    return (
                      <div
                        key={`cell-${rowKey}-${column.step.id}`}
                        className={cn(
                          "relative group p-2.5 flex flex-col gap-2 min-h-[86px]",
                          !isLastCol && "border-r border-border-subtle",
                          !isLastRow && "border-b border-border-subtle",
                        )}
                      >
                        {cellStories.map((story) => (
                          <PattonMapCard
                            key={story.id}
                            story={story}
                            onClick={() => openStoryDetail(entityId, story.id)}
                          />
                        ))}
                        <AddStoryCell
                          solutionId={entityId}
                          activity={column.activity}
                          task={column.task}
                          iteration={iter}
                          persona={cellPersona}
                          taskType={cellTaskType}
                          hasStories
                        />
                      </div>
                    );
                  }
                  return (
                    <div
                      key={`cell-${rowKey}-${column.step.id}`}
                      className={cn(
                        "relative min-h-[86px] opacity-60",
                        !isLastCol && "border-r border-border-subtle",
                        !isLastRow && "border-b border-border-subtle",
                      )}
                      style={{
                        backgroundImage:
                          "repeating-linear-gradient(45deg, transparent 0 6px, var(--surface-1) 6px 12px)",
                      }}
                    >
                      <AddStoryCell
                        solutionId={entityId}
                        activity={column.activity}
                        task={column.task}
                        iteration={iter}
                        persona={cellPersona}
                        taskType={cellTaskType}
                        hasStories={false}
                      />
                    </div>
                  );
                })}
                <div className={cn("border-l border-border-subtle", !isLastRow && "border-b border-border-subtle")} aria-hidden />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

interface StepHeaderProps {
  entityId: string;
  step: StoryMapStep;
  activityName: string;
  activityNames: string[];
  stories: Story[];
  isSystem: boolean;
  pointer: string;
  moveTargets: MoveTargets;
}

function StepHeader({ entityId, step, activityName, activityNames, stories, isSystem, pointer, moveTargets }: StepHeaderProps) {
  const storyCount = storiesOfStep(stories, activityName, step.name).length;
  // Stories say what will be built, so a step only shows its status without them.
  const status = storyCount === 0 ? step.status : undefined;
  return (
    <StepEditor
      solutionId={entityId}
      activityNames={activityNames}
      activityName={activityName}
      existing={{ step, storyCount, pointer, moveTargets }}
      trigger={
        <button
          type="button"
          aria-label={`Edit step: ${step.name}`}
          className="group/head relative min-w-0 bg-surface-1 hover:bg-surface-hover data-[state=open]:bg-surface-hover border-b border-r border-b-border-default border-r-border-subtle pl-3 pr-7 py-2 flex flex-col items-start gap-1 text-left transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--border-focus)]"
        >
          {isSystem && <HeaderBadge icon={Server} label="SYS" />}
          {status && <HeaderBadge icon={STATUS_ICON[status]} label={STORY_STEP_STATUS_META[status].short} />}
          <span className="text-[12px] font-medium text-muted-foreground">{step.name}</span>
          {isOutsideProduct(status) && step.description && (
            <span className="text-[11px] leading-snug text-muted-foreground">{step.description}</span>
          )}
          <Pencil size={11} className="absolute top-2.5 right-2.5 text-muted-foreground group-hover/head:text-foreground transition-colors" />
        </button>
      }
    />
  );
}
