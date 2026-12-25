"use client";

import type { CheckReply } from "@/app/lib/sharing/types";
import { DIALOG_BUTTON_CLASS, DIALOG_GHOST_BUTTON_CLASS } from "./DialogShell";

interface PublicRepoBoxProps {
  /** What the check found: the repo is public, or there was no clear answer. */
  found: CheckReply;
  confirmLabel: string;
  canConfirm?: boolean;
  onConfirm: () => void;
  onUseAnother: () => void;
}

/** Asks for a clear yes before a product line is linked to a repo that anyone can read. */
export function PublicRepoBox({ found, confirmLabel, canConfirm = true, onConfirm, onUseAnother }: PublicRepoBoxProps) {
  const isPublic = found.access === "public";
  return (
    <div role="alert" className="flex flex-col gap-2 rounded-md border border-warning-border bg-warning-surface p-2.5 text-[11px] text-foreground">
      <p className="text-xs font-medium break-words">
        {isPublic ? `${found.repoName} is public` : `Couldn't check if ${found.repoName} is public`}
      </p>
      <p>
        {isPublic
          ? "Anyone can read this repo without signing in. That will include this product line once you push it."
          : "If it is, anyone can read this product line once you push it."}
      </p>
      <div className="flex flex-wrap gap-2">
        <button onClick={onUseAnother} autoFocus className={DIALOG_BUTTON_CLASS}>Use another repo</button>
        <button onClick={onConfirm} disabled={!canConfirm} className={DIALOG_GHOST_BUTTON_CLASS}>{confirmLabel}</button>
      </div>
    </div>
  );
}
