"use client";

import React from "react";
import { ArrowDownToLine, ArrowUpFromLine, ExternalLink, GitBranch, Loader2, X } from "lucide-react";
import { requestName, useAppStore, type RepoNote } from "@/app/lib/store";
import type { SharingInfo } from "@/app/lib/sharing/types";
import { cn } from "@/app/lib/utils";
import { ConfirmDialog } from "./ConfirmDialog";

const FOCUS_CLASS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus";
const ACTION_CLASS = cn(
  "cursor-pointer flex flex-1 items-center justify-center gap-1.5 rounded-md border border-border-default bg-surface-2 px-2 py-1.5 text-xs font-medium text-foreground transition-colors",
  "hover:bg-surface-hover hover:border-border-strong active:bg-surface-active disabled:opacity-40 disabled:cursor-not-allowed",
  FOCUS_CLASS,
);

const NOTE_CLASS: Record<RepoNote["tone"], string> = {
  info: "border-border-default bg-surface-2 text-foreground",
  warning: "border-warning-border bg-warning-surface text-foreground",
  error: "border-destructive-border bg-destructive-surface text-destructive",
};

function requestLinkLabel(host: SharingInfo["host"]): string {
  const name = `Create the ${requestName(host)}`;
  if (host === "github") return `${name} in GitHub`;
  if (host === "gitlab") return `${name} in GitLab`;
  return name;
}

/** Repo, Push and Pull for the product line on screen. Nothing for one without a repo link. */
export function RepoPanel() {
  const id = useAppStore((s) => s.currentProductLineId);
  const name = useAppStore((s) => s.productLines[s.currentProductLineId]?.name);
  const sharing = useAppStore((s) => s.sharing[s.currentProductLineId]);
  const busy = useAppStore((s) => s.repoBusy[s.currentProductLineId]);
  const note = useAppStore((s) => s.repoNotes[s.currentProductLineId]);
  const confirming = useAppStore((s) => s.pullConfirmId === s.currentProductLineId);
  const starting = useAppStore((s) => (s.startConfirm?.id === s.currentProductLineId ? s.startConfirm : null));
  const pushProductLine = useAppStore((s) => s.pushProductLine);
  const pullProductLine = useAppStore((s) => s.pullProductLine);
  const cancelPull = useAppStore((s) => s.cancelPull);
  const cancelStart = useAppStore((s) => s.cancelStart);
  const dismissRepoNote = useAppStore((s) => s.dismissRepoNote);

  if (!sharing || name === undefined) return null;

  return (
    <div className="px-2 mb-3 flex flex-col gap-2">
      <a
        href={sharing.webUrl}
        target="_blank"
        rel="noopener noreferrer"
        className={cn("flex min-w-0 items-center gap-1.5 rounded-md text-[11px] text-muted-foreground hover:text-foreground transition-colors", FOCUS_CLASS)}
      >
        <GitBranch size={12} className="shrink-0" />
        <span className="truncate">{sharing.repoName}</span>
      </a>
      <div className="flex gap-2">
        <button onClick={() => pushProductLine(id)} disabled={!!busy} className={ACTION_CLASS}>
          {busy === "push" ? <Loader2 size={12} className="animate-spin" /> : <ArrowUpFromLine size={12} />}
          {busy === "push" ? "Pushing" : "Push"}
        </button>
        <button onClick={() => pullProductLine(id)} disabled={!!busy} className={ACTION_CLASS}>
          {busy === "pull" ? <Loader2 size={12} className="animate-spin" /> : <ArrowDownToLine size={12} />}
          {busy === "pull" ? "Pulling" : "Pull"}
        </button>
      </div>
      {sharing.requestUrl && (
        <a
          href={sharing.requestUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={cn("flex items-center gap-1.5 rounded-md text-xs text-foreground underline underline-offset-2", FOCUS_CLASS)}
        >
          <ExternalLink size={12} className="shrink-0" />
          {requestLinkLabel(sharing.host)}
        </a>
      )}
      {note && (
        <div
          role={note.tone === "error" ? "alert" : "status"}
          className={cn("flex items-start gap-2 rounded-md border px-2.5 py-2 text-[11px]", NOTE_CLASS[note.tone])}
        >
          <p className="min-w-0 flex-1 break-words">
            {note.text}
            {note.path && <span className="mt-1 block font-mono break-all">{note.path}</span>}
          </p>
          <button
            onClick={() => dismissRepoNote(id)}
            aria-label="Dismiss"
            className={cn("cursor-pointer shrink-0 rounded-md p-0.5 text-muted-foreground hover:text-foreground hover:bg-surface-hover active:bg-surface-active transition-colors", FOCUS_CLASS)}
          >
            <X size={12} />
          </button>
        </div>
      )}
      <ConfirmDialog
        open={confirming}
        title="Replace your changes?"
        message={`A newer version of ${name} was approved. Pulling it replaces the changes you made that aren't in it. A copy of your version is saved first.`}
        confirmLabel="Save a copy and pull"
        onConfirm={() => pullProductLine(id, true)}
        onCancel={cancelPull}
      />
      <ConfirmDialog
        open={!!starting}
        title="Push without approval?"
        message={`${sharing.repoName} is empty, so there is no approved version to compare with yet. This push puts ${name} straight on the repo's default branch, without approval. Every push after it needs a ${requestName(sharing.host)}.`}
        confirmLabel="Push without approval"
        onConfirm={() => pushProductLine(id, true)}
        onCancel={cancelStart}
      />
    </div>
  );
}
