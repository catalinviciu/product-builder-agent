"use client";

import React, { useState } from "react";
import { ArrowDownToLine, ArrowUpFromLine, Check, Copy, ExternalLink, GitBranch, Loader2, Share2, X } from "lucide-react";
import { requestName, useAppStore, type RepoNote } from "@/app/lib/store";
import type { ClashBoxState } from "@/app/lib/sharing/clash-memory";
import { buildClashPrompt } from "@/app/lib/sharing/clash-prompt";
import { isAboutDeleted } from "@/app/lib/sharing/clashes";
import { NEEDS_UPDATE } from "@/app/lib/sharing/errors";
import { buildSummaryPrompt } from "@/app/lib/sharing/summary-prompt";
import type { PushedBox, SharingInfo } from "@/app/lib/sharing/types";
import { cn } from "@/app/lib/utils";
import { showToast } from "@/components/ui/toast";
import { ConfirmDialog } from "./ConfirmDialog";
import { ShareProductLineDialog } from "./ShareProductLineDialog";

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

const NOTE_BOX_CLASS = "flex items-start gap-2 rounded-md border px-2.5 py-2 text-[11px]";
const LINK_CLASS = cn("cursor-pointer self-start rounded-md text-[11px] underline underline-offset-2", FOCUS_CLASS);

function DismissButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      aria-label="Dismiss"
      className={cn("cursor-pointer shrink-0 rounded-md p-0.5 text-muted-foreground hover:text-foreground hover:bg-surface-hover active:bg-surface-active transition-colors", FOCUS_CLASS)}
    >
      <X size={12} />
    </button>
  );
}

/** Copies a prompt for the coding agent. False when the browser refuses. */
async function copyPrompt(prompt: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(prompt);
  } catch {
    showToast({ message: "The prompt couldn't be copied. Try again.", tone: "error" });
    return false;
  }
  showToast({ message: "Prompt copied. Paste it into your coding agent.", tone: "success" });
  return true;
}

/** What the check found when the product line was opened. */
function NewerNote({ id }: { id: string }) {
  const newer = useAppStore((s) => s.newerNotes[id]);
  // The box about the clashes is about a newer version already
  const hasClashes = useAppStore((s) => !!s.clashLists[id] && !s.clashLists[id].isHidden);
  const dismissNewerNote = useAppStore((s) => s.dismissNewerNote);
  if (!newer || (hasClashes && newer !== "needs-update")) return null;
  return (
    <div role="status" className={cn(NOTE_BOX_CLASS, NOTE_CLASS.warning)}>
      <p className="min-w-0 flex-1">
        {newer === "newer"
          ? "A newer version is approved. Pull it before you start editing."
          : newer === "needs-update"
          ? NEEDS_UPDATE
          : "Git isn't signed in, so the app can't check for a newer version. Open Git and sign in."}
      </p>
      <DismissButton onClick={() => dismissNewerNote(id)} />
    </div>
  );
}

/** What to do after a push: get a summary from the coding agent, then create the request. */
function PushedNote({ id, name, sharing, busy }: { id: string; name: string; sharing: SharingInfo; busy: boolean }) {
  const markSummaryPromptCopied = useAppStore((s) => s.markSummaryPromptCopied);
  const closePushedBox = useAppStore((s) => s.closePushedBox);
  const { pushed, requestUrl, host } = sharing;
  if (!pushed) return null;

  const onCopy = async () => {
    if (await copyPrompt(buildSummaryPrompt({ id, name }, pushed))) markSummaryPromptCopied(id);
  };
  const onCreate = () => {
    window.open(requestUrl, "_blank", "noopener,noreferrer");
    closePushedBox(id);
  };
  return (
    <PushedBoxNote
      box={pushed}
      host={host}
      busy={busy}
      onCopy={onCopy}
      onCreate={requestUrl ? onCreate : undefined}
      onClose={() => closePushedBox(id)}
    />
  );
}

function pushedTitle({ isNew, changes }: PushedBox): string {
  if (isNew) return "Pushed: a new product line to approve";
  if (changes === undefined) return "Pushed: changes to approve";
  return `Pushed: ${changes === 1 ? "1 change" : `${changes} changes`} to approve`;
}

interface PushedBoxNoteProps {
  box: PushedBox;
  host: SharingInfo["host"];
  busy: boolean;
  onCopy: () => void;
  /** Missing when the page for creating the request isn't known. */
  onCreate?: () => void;
  onClose: () => void;
}

export function PushedBoxNote({ box, host, busy, onCopy, onCreate, onClose }: PushedBoxNoteProps) {
  const text = box.promptCopied
    ? box.isSameBranch
      ? "Prompt copied. If your request is still open, it already has these changes, so paste the new summary there. If not, create a new one."
      : "Prompt copied. When you have the summary, create the request and paste it there."
    : "Copy the prompt, and your coding agent shows you what changed and writes a summary for the reviewer.";
  return (
    <div role="status" className={cn(NOTE_BOX_CLASS, NOTE_CLASS.warning)}>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div>
          <p className="font-medium">{pushedTitle(box)}</p>
          <p className="mt-1">{text}</p>
        </div>
        {box.promptCopied ? (
          <>
            {onCreate && (
              <button onClick={onCreate} disabled={busy} className={ACTION_CLASS}>
                <ExternalLink size={12} />
                {`Create the ${requestName(host)}`}
              </button>
            )}
            <button onClick={onCopy} className={LINK_CLASS}>Copy the prompt again</button>
          </>
        ) : (
          <button onClick={onCopy} disabled={busy} className={ACTION_CLASS}>
            <Copy size={12} />
            Copy prompt
          </button>
        )}
      </div>
      {box.promptCopied && <DismissButton onClick={onClose} />}
    </div>
  );
}

const clashCount = (count: number) => (count === 1 ? "1 clash" : `${count} clashes`);

/** Clashes of the last Pull. The coding agent gets them through the prompt, so they aren't listed here. */
function ClashNote({ id, name, busy }: { id: string; name: string; busy: boolean }) {
  const list = useAppStore((s) => s.clashLists[id]);
  const finishPull = useAppStore((s) => s.finishPull);
  const markClashPromptCopied = useAppStore((s) => s.markClashPromptCopied);
  const hideClashes = useAppStore((s) => s.hideClashes);
  if (!list || list.isHidden) return null;

  const onCopy = async () => {
    if (await copyPrompt(buildClashPrompt({ id, name }, list))) markClashPromptCopied(id);
  };

  return <ClashBox box={list} busy={busy} onCopy={onCopy} onFinish={() => finishPull(id)} onHide={() => hideClashes(id)} />;
}

interface ClashBoxProps {
  box: ClashBoxState;
  busy: boolean;
  onCopy: () => void;
  onFinish: () => void;
  onHide: () => void;
}

export function ClashBox({ box, busy, onCopy, onFinish, onHide }: ClashBoxProps) {
  const left = box.clashes.filter((clash) => !clash.isSettled);
  // There is nothing to settle about a deleted thing, so it doesn't keep the rest open
  const isDone = left.length < box.clashes.length && left.every(isAboutDeleted);
  const nothingYet = box.sentBlob ? "Nothing was changed yet." : "Nothing was pulled yet.";
  const isOne = left.length === 1;
  const text = isDone
    ? `${nothingYet} Finish the pull to get the approved version.`
    : box.promptCopied
      ? `Prompt copied. When the ${isOne ? "clash is" : "clashes are"} settled, finish the pull.`
      : `${nothingYet} Copy the prompt, and your coding agent goes through ${isOne ? "it" : "them"} with you.`;
  return (
    <div role="status" className={cn(NOTE_BOX_CLASS, NOTE_CLASS.warning)}>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div>
          <p className="font-medium">{isDone ? (box.clashes.length === 1 ? "The clash is settled" : "All clashes are settled") : `${clashCount(left.length)} to settle`}</p>
          <p className="mt-1">{text}</p>
        </div>
        {box.promptCopied || isDone ? (
          <>
            <button onClick={onFinish} disabled={busy} className={ACTION_CLASS}>
              <Check size={12} />
              Finish pull
            </button>
            <button onClick={onCopy} className={LINK_CLASS}>{box.promptCopied ? "Copy the prompt again" : "Copy prompt"}</button>
          </>
        ) : (
          <button onClick={onCopy} disabled={busy} className={ACTION_CLASS}>
            <Copy size={12} />
            Copy prompt
          </button>
        )}
      </div>
      <DismissButton onClick={onHide} />
    </div>
  );
}

/** How the last Push or Pull went. */
function LastNote({ id }: { id: string }) {
  const note = useAppStore((s) => s.repoNotes[id]);
  const dismissRepoNote = useAppStore((s) => s.dismissRepoNote);
  if (!note) return null;
  return (
    <div
      role={note.tone === "error" ? "alert" : "status"}
      className={cn(NOTE_BOX_CLASS, NOTE_CLASS[note.tone])}
    >
      <div className="min-w-0 flex-1 break-words">
        <p>{note.text}</p>
        {note.path && <p className="mt-1 font-mono break-all">{note.path}</p>}
        {note.link && (
          <a href={note.link.url} target="_blank" rel="noopener noreferrer" className={cn(LINK_CLASS, "mt-1 inline-block")}>{note.link.label}</a>
        )}
      </div>
      <DismissButton onClick={() => dismissRepoNote(id)} />
    </div>
  );
}

/** Repo, Push and Pull for the product line on screen. One without a repo link has a button to share it. */
export function RepoPanel() {
  const id = useAppStore((s) => s.currentProductLineId);
  const name = useAppStore((s) => s.productLines[s.currentProductLineId]?.name);
  const sharing = useAppStore((s) => s.sharing[s.currentProductLineId]);
  const busy = useAppStore((s) => s.repoBusy[s.currentProductLineId]);
  const isChecking = useAppStore((s) => !!s.checkingMerge[s.currentProductLineId]);
  const starting = useAppStore((s) => (s.startConfirm?.id === s.currentProductLineId ? s.startConfirm : null));
  const pushProductLine = useAppStore((s) => s.pushProductLine);
  const pullProductLine = useAppStore((s) => s.pullProductLine);
  const closePushedBox = useAppStore((s) => s.closePushedBox);
  const goBack = useAppStore((s) => s.goBack);
  const cancelStart = useAppStore((s) => s.cancelStart);
  const finishing = useAppStore((s) => (s.finishConfirm?.id === s.currentProductLineId ? s.finishConfirm : null));
  const finishPull = useAppStore((s) => s.finishPull);
  const cancelFinish = useAppStore((s) => s.cancelFinish);
  const [isShareOpen, setIsShareOpen] = useState(false);

  if (name === undefined) return null;
  if (!sharing) {
    return (
      <div className="px-2 mb-3 flex flex-col gap-2">
        <button onClick={() => setIsShareOpen(true)} className={ACTION_CLASS}>
          <Share2 size={12} />
          Share this product line
        </button>
        <LastNote id={id} />
        <ShareProductLineDialog open={isShareOpen} id={id} name={name} onClose={() => setIsShareOpen(false)} />
      </div>
    );
  }

  const unsettled = finishing?.unsettled ?? 0;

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
        <button onClick={() => pushProductLine(id)} title="Send your changes to the repo for approval" disabled={!!busy} className={ACTION_CLASS}>
          {busy === "push" ? <Loader2 size={12} className="animate-spin" /> : <ArrowUpFromLine size={12} />}
          {busy === "push" ? "Pushing" : "Push"}
        </button>
        <button onClick={() => pullProductLine(id)} title="Bring in the latest approved version" disabled={!!busy} className={ACTION_CLASS}>
          {busy === "pull" ? <Loader2 size={12} className="animate-spin" /> : <ArrowDownToLine size={12} />}
          {busy === "pull" ? "Pulling" : "Pull"}
        </button>
      </div>
      <NewerNote id={id} />
      <PushedNote id={id} name={name} sharing={sharing} busy={!!busy} />
      {isChecking && !sharing.pushed && (
        <p role="status" className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <Loader2 size={12} className="shrink-0 animate-spin" />
          Checking if your request was merged…
        </p>
      )}
      {sharing.requestUrl && !sharing.pushed && !isChecking && (
        <div className="flex items-center justify-between gap-2">
          <a
            href={sharing.requestUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => closePushedBox(id)}
            className={cn("flex items-center gap-1.5 rounded-md text-xs text-foreground underline underline-offset-2", FOCUS_CLASS)}
          >
            <ExternalLink size={12} className="shrink-0" />
            {requestLinkLabel(sharing.host)}
          </a>
          <DismissButton onClick={() => closePushedBox(id)} />
        </div>
      )}
      {sharing.canGoBack && !sharing.pushed && !isChecking && (
        <button onClick={() => goBack(id)} title="Takes what you pushed out of your tree and keeps what you changed since" disabled={!!busy} className={cn(LINK_CLASS, "disabled:opacity-40 disabled:cursor-not-allowed")}>
          Go back to the approved version
        </button>
      )}
      <LastNote id={id} />
      <ClashNote id={id} name={name} busy={!!busy} />
      <ConfirmDialog
        open={!!finishing}
        title={`Keep your version of ${clashCount(unsettled)}?`}
        message={unsettled === 1
          ? "1 clash hasn't been settled. If you finish now, it keeps what's in your tree."
          : `${clashCount(unsettled)} haven't been settled. If you finish now, they keep what's in your tree.`}
        confirmLabel="Finish pull"
        onConfirm={() => finishPull(id, true)}
        onCancel={cancelFinish}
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
