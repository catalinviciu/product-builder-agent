"use client";

import { useState } from "react";
import { ArrowLeft, ArrowRight, Trash2 } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CopyAnchorButton } from "@/app/components/CopyAnchorButton";
import { FIELD_INPUT_CLASS, FieldDropdown } from "@/app/components/FormFields";
import { analyticsEmitter } from "@/app/lib/analytics-events";
import { useAppStore } from "@/app/lib/store";
import { cn } from "@/app/lib/utils";
import {
  STORY_STEP_STATUS_META,
  type StoryMapActivity,
  type StoryMapStep,
  type StoryStepStatus,
} from "@/app/lib/schemas";
import {
  addStep,
  deleteStep,
  isOutsideProduct,
  moveActivity,
  moveStep,
  updateActivity,
  updateStep,
} from "@/app/lib/story-backbone";

const NEW_ACTIVITY = "+";
const STATUS_OPTIONS = Object.fromEntries(
  Object.entries(STORY_STEP_STATUS_META).map(([key, meta]) => [key, meta.label]),
);
const LABEL_CLASS = "text-xs text-muted-foreground";
const ICON_BUTTON_CLASS =
  "inline-flex items-center justify-center w-8 h-8 rounded-md text-muted-foreground transition-colors cursor-pointer hover:text-foreground hover:bg-surface-hover disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-muted-foreground";

/** Index in the full, unfiltered list of the neighbour to swap with. Null at an edge. */
export interface MoveTargets {
  left: number | null;
  right: number | null;
}

function EditorPopover({ trigger, children }: {
  trigger: React.ReactNode;
  children: (close: () => void) => React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align="start" collisionPadding={8}>
        {children(() => setOpen(false))}
      </PopoverContent>
    </Popover>
  );
}

function EditorForm({ title, canSave, error, onSave, onCancel, children }: {
  title: string;
  canSave: boolean;
  error: string | null;
  onSave: () => void;
  onCancel: () => void;
  children: React.ReactNode;
}) {
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (canSave) onSave();
      }}
    >
      <span className="text-sm font-medium text-foreground">{title}</span>
      {children}
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="px-3 py-1.5 rounded-md text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors cursor-pointer"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={!canSave}
          className="px-3 py-1.5 rounded-md text-xs font-medium bg-foreground text-background hover:bg-foreground/90 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >
          Save
        </button>
      </div>
    </form>
  );
}

function MoveButtons({ what, targets, onMove }: {
  what: string;
  targets: MoveTargets;
  onMove: (toIndex: number) => void;
}) {
  return (
    <>
      <span className={cn(LABEL_CLASS, "mr-1")}>Move</span>
      <button
        type="button"
        aria-label={`Move ${what} left`}
        title="Move left"
        disabled={targets.left === null}
        onClick={() => targets.left !== null && onMove(targets.left)}
        className={ICON_BUTTON_CLASS}
      >
        <ArrowLeft size={14} />
      </button>
      <button
        type="button"
        aria-label={`Move ${what} right`}
        title="Move right"
        disabled={targets.right === null}
        onClick={() => targets.right !== null && onMove(targets.right)}
        className={ICON_BUTTON_CLASS}
      >
        <ArrowRight size={14} />
      </button>
    </>
  );
}

function DescriptionField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <label className="flex flex-col gap-1">
      <span className={LABEL_CLASS}>Description (optional)</span>
      <textarea
        rows={3}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`${FIELD_INPUT_CLASS} resize-y`}
      />
    </label>
  );
}

interface StepEditorProps {
  solutionId: string;
  trigger: React.ReactNode;
  /** Names of every activity on the map, to move the step to. */
  activityNames: string[];
  /** Activity the step is in, or the one to add it to. Null starts a new activity. */
  activityName: string | null;
  /** Persona whose map a new step is added to. */
  persona?: string;
  /** Absent when adding a step. */
  existing?: { step: StoryMapStep; storyCount: number; pointer: string; moveTargets: MoveTargets };
}

/** Popover to add a step, or to edit, move and delete one. */
export function StepEditor({ trigger, ...props }: StepEditorProps) {
  return (
    <EditorPopover trigger={trigger}>
      {(close) => <StepForm {...props} onClose={close} />}
    </EditorPopover>
  );
}

function StepForm({ solutionId, activityNames, activityName, persona, existing, onClose }: Omit<StepEditorProps, "trigger"> & {
  onClose: () => void;
}) {
  const editStoryMap = useAppStore((s) => s.editStoryMap);
  const step = existing?.step;
  const storyCount = existing?.storyCount ?? 0;
  const [name, setName] = useState(step?.name ?? "");
  const [activity, setActivity] = useState(activityName ?? NEW_ACTIVITY);
  const [newActivity, setNewActivity] = useState("");
  const [status, setStatus] = useState<StoryStepStatus>(step?.status ?? "in_product");
  const [description, setDescription] = useState(step?.description ?? "");
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Opened from "Activity": the new activity comes first, and it needs a step to show on the map
  const startsActivity = !step && activityName === null;
  const targetActivity = activity === NEW_ACTIVITY ? newActivity.trim() : activity;
  const activityOptions = {
    ...Object.fromEntries(activityNames.map((n) => [n, n])),
    [NEW_ACTIVITY]: "New activity…",
  };

  function handleSave() {
    const details = storyCount > 0
      ? {}
      : { status, description: isOutsideProduct(status) ? description : "" };
    const failure = editStoryMap(solutionId, (solution) => {
      if (step) updateStep(solution, step.id, { name, activity: targetActivity, ...details });
      else addStep(solution, { activity: targetActivity, name, status, description: details.description, persona });
    });
    if (failure) return setError(failure);
    if (!step) analyticsEmitter.emit("story_step_added", { solution_id: solutionId, status });
    onClose();
  }

  function handleDelete() {
    if (!step) return;
    const failure = editStoryMap(solutionId, (solution) => deleteStep(solution, step.id));
    if (failure) setError(failure);
    else onClose();
  }

  return (
    <EditorForm
      title={step ? "Edit step" : startsActivity ? "New activity" : "New step"}
      canSave={name.trim() !== "" && targetActivity !== ""}
      error={error}
      onSave={handleSave}
      onCancel={onClose}
    >
      {startsActivity && (
        <label className="flex flex-col gap-1">
          <span className={LABEL_CLASS}>Activity</span>
          <input
            type="text"
            value={newActivity}
            onChange={(e) => setNewActivity(e.target.value)}
            placeholder="Such as Checkout"
            className={FIELD_INPUT_CLASS}
          />
        </label>
      )}
      <label className="flex flex-col gap-1">
        <span className={LABEL_CLASS}>{startsActivity ? "First step" : "Step"}</span>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="What the user does"
          className={FIELD_INPUT_CLASS}
        />
      </label>

      {!startsActivity && (
        <div className="flex flex-col gap-1">
          <span className={LABEL_CLASS}>Activity</span>
          <FieldDropdown value={activity} onChange={setActivity} options={activityOptions} />
          {activity === NEW_ACTIVITY && (
            <input
              type="text"
              aria-label="New activity name"
              value={newActivity}
              onChange={(e) => setNewActivity(e.target.value)}
              placeholder="Activity name"
              className={FIELD_INPUT_CLASS}
            />
          )}
        </div>
      )}

      {storyCount === 0 && (
        <div className="flex flex-col gap-1">
          <span className={LABEL_CLASS}>How it happens today</span>
          <FieldDropdown value={status} onChange={(v) => setStatus(v as StoryStepStatus)} options={STATUS_OPTIONS} />
        </div>
      )}
      {storyCount === 0 && isOutsideProduct(status) && (
        <DescriptionField value={description} onChange={setDescription} />
      )}

      {confirmDelete && (
        <div className="flex items-center gap-1 text-xs text-muted-foreground">
          <span className="mr-auto">Delete this step?</span>
          <button
            type="button"
            onClick={handleDelete}
            className="cursor-pointer px-2 py-1.5 rounded-md text-destructive hover:bg-destructive-surface transition-colors focus-visible:outline-2 focus-visible:outline-border-focus"
          >
            Delete
          </button>
          <button
            type="button"
            autoFocus
            onClick={() => setConfirmDelete(false)}
            className="cursor-pointer px-2 py-1.5 rounded-md hover:text-foreground hover:bg-surface-hover transition-colors focus-visible:outline-2 focus-visible:outline-border-focus"
          >
            Keep
          </button>
        </div>
      )}
      {existing && step && !confirmDelete && (
        <div className="flex items-center gap-0.5">
          <MoveButtons
            what="step"
            targets={existing.moveTargets}
            onMove={(toIndex) => setError(editStoryMap(solutionId, (solution) => moveStep(solution, step.id, toIndex)))}
          />
          {existing.pointer && (
            <CopyAnchorButton
              text={existing.pointer}
              tooltip="Copy a pointer to this step, then paste it to your coding agent and say what to change"
              toast="Step pointer copied"
            />
          )}
          <button
            type="button"
            aria-label="Delete step"
            title="Delete step"
            disabled={storyCount > 0}
            onClick={() => setConfirmDelete(true)}
            className={cn(ICON_BUTTON_CLASS, "ml-auto text-destructive hover:text-destructive disabled:hover:text-destructive")}
          >
            <Trash2 size={14} />
          </button>
        </div>
      )}
      {storyCount > 0 && (
        <p className="text-[11px] text-muted-foreground">
          To delete this step, first move or delete its {storyCount === 1 ? "story" : `${storyCount} stories`}.
        </p>
      )}
    </EditorForm>
  );
}

interface ActivityEditorProps {
  solutionId: string;
  trigger: React.ReactNode;
  activity: StoryMapActivity;
  /** True when every step happens outside the product, which allows a description. */
  outside: boolean;
  moveTargets: MoveTargets;
}

/** Popover to rename, describe and move an activity. */
export function ActivityEditor({ trigger, ...props }: ActivityEditorProps) {
  return (
    <EditorPopover trigger={trigger}>
      {(close) => <ActivityForm {...props} onClose={close} />}
    </EditorPopover>
  );
}

function ActivityForm({ solutionId, activity, outside, moveTargets, onClose }: Omit<ActivityEditorProps, "trigger"> & {
  onClose: () => void;
}) {
  const editStoryMap = useAppStore((s) => s.editStoryMap);
  const [name, setName] = useState(activity.name);
  const [description, setDescription] = useState(activity.description ?? "");
  const [error, setError] = useState<string | null>(null);

  function handleSave() {
    const failure = editStoryMap(solutionId, (solution) => {
      updateActivity(solution, activity.id, outside ? { name, description } : { name });
    });
    if (failure) setError(failure);
    else onClose();
  }

  return (
    <EditorForm
      title="Edit activity"
      canSave={name.trim() !== ""}
      error={error}
      onSave={handleSave}
      onCancel={onClose}
    >
      <label className="flex flex-col gap-1">
        <span className={LABEL_CLASS}>Activity</span>
        <input type="text" value={name} onChange={(e) => setName(e.target.value)} className={FIELD_INPUT_CLASS} />
      </label>
      {outside && <DescriptionField value={description} onChange={setDescription} />}
      <div className="flex items-center gap-0.5">
        <MoveButtons
          what="activity"
          targets={moveTargets}
          onMove={(toIndex) => setError(editStoryMap(solutionId, (solution) => moveActivity(solution, activity.id, toIndex)))}
        />
      </div>
    </EditorForm>
  );
}
