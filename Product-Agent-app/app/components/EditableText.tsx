"use client";

import { useState, useRef, useEffect } from "react";
import { Pencil, Check, X } from "lucide-react";
import { cn } from "@/app/lib/utils";
import { starterHint } from "@/app/lib/schemas";
import { useKeepDraft } from "@/app/lib/hooks/useKeepDraft";
import { MarkdownBlock, MarkdownToolbar } from "./MarkdownToolbar";

function useAutoResize(ref: React.RefObject<HTMLTextAreaElement | null>, value: string) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = el.scrollHeight + "px";
  }, [ref, value]);
}

export function EditableText({ value, onSave, as = "input", placeholder, maxLength }: {
  value: string; onSave: (v: string) => void; as?: "input" | "textarea"; placeholder?: string; maxLength?: number;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [showPreview, setShowPreview] = useState(false);
  const ref = useRef<HTMLInputElement | HTMLTextAreaElement>(null);
  // A starter question is there to answer, not to edit: the field opens empty with the question behind it
  const hint = starterHint(value);

  useEffect(() => {
    if (editing && ref.current) ref.current.focus();
  }, [editing]);

  // Must be called unconditionally (Rules of Hooks) — no-ops when ref.current is null
  const textareaRef = ref as React.RefObject<HTMLTextAreaElement>;
  useAutoResize(textareaRef, draft);

  const isChanged = editing && draft !== (hint ? "" : value) && !!draft.trim();
  const settleDraft = useKeepDraft(isChanged, () => onSave(draft));

  if (!editing) {
    const display = as === "textarea" && value
      ? <MarkdownBlock content={value} />
      : <span>{value || <span className="text-muted-foreground italic">{placeholder || "Click to edit"}</span>}</span>;

    return (
      <button
        onClick={() => { setDraft(hint ? "" : value); setEditing(true); }}
        className="cursor-pointer text-left group inline-flex items-start gap-1.5 hover:bg-surface-hover rounded-md px-1 -mx-1 transition-colors"
      >
        {display}
        <Pencil size={12} className="text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 pointer-coarse:opacity-100 transition-opacity shrink-0 mt-1" />
      </button>
    );
  }

  const save = () => { settleDraft(); onSave(hint && !draft.trim() ? value : draft); setEditing(false); };
  const cancel = () => { settleDraft(); setEditing(false); };

  const common = {
    value: draft,
    placeholder: hint ?? placeholder,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft(e.target.value),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Enter" && as === "input") save();
      // Escape closes a long text only when nothing was typed, so a stray key never throws text away
      if (e.key === "Escape" && !(as === "textarea" && isChanged)) cancel();
    },
    className: "w-full bg-surface-hover border border-border-strong rounded-lg px-3 py-2 text-sm text-foreground focus:outline-none focus:border-border-focus",
  };

  const charCounter = maxLength ? (
    <div className={cn("text-right text-[10px]",
      draft.length >= maxLength        ? "text-destructive" :
      draft.length >= maxLength * 0.85 ? "text-warning" :
      "text-muted-foreground"
    )}>
      {draft.length}/{maxLength}
    </div>
  ) : null;

  return (
    <div className="flex flex-col gap-2">
      {as === "textarea" ? (
        <div className="flex flex-col">
          <MarkdownToolbar
            textareaRef={ref as React.RefObject<HTMLTextAreaElement | null>}
            draft={draft}
            setDraft={setDraft}
            showPreview={showPreview}
            setShowPreview={setShowPreview}
          />
          {showPreview ? (
            <div className="w-full bg-surface-hover border border-border-strong rounded-lg px-3 py-2 text-sm min-h-[6rem] max-h-[24rem] overflow-y-auto">
              {draft ? <MarkdownBlock content={draft} /> : <span className="text-muted-foreground italic">Nothing to preview</span>}
            </div>
          ) : (
            <textarea ref={textareaRef} {...(maxLength ? { maxLength } : {})} {...common}
              className={cn(common.className, "min-h-[6rem] max-h-[24rem] overflow-y-auto resize-none")} />
          )}
          {charCounter}
        </div>
      ) : (
        <>
          <input ref={ref as React.RefObject<HTMLInputElement>} {...(maxLength ? { maxLength } : {})} {...common} />
          {charCounter}
        </>
      )}
      <div className="flex gap-2">
        <button onClick={save} className="cursor-pointer text-xs px-2.5 py-1 rounded-md bg-surface-3 hover:bg-surface-active text-foreground transition-colors flex items-center gap-1">
          <Check size={12} /> Save
        </button>
        <button onClick={cancel} className="cursor-pointer text-xs px-2.5 py-1 rounded-md hover:bg-surface-hover text-muted-foreground transition-colors flex items-center gap-1">
          <X size={12} /> Cancel
        </button>
      </div>
    </div>
  );
}
