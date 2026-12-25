"use client";

import { useEffect, useCallback } from "react";
import { DIALOG_BUTTON_CLASS, DIALOG_DESTRUCTIVE_BUTTON_CLASS, DIALOG_GHOST_BUTTON_CLASS, DialogShell } from "./DialogShell";

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  destructive = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      // A focused button answers Enter itself, so Enter on Cancel cancels.
      if (open && e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) onConfirm();
    },
    [open, onConfirm]
  );

  useEffect(() => {
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);

  return (
    <DialogShell open={open} title={title} onClose={onCancel}>
      <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
        {message}
      </p>
      <div className="mt-6 flex items-center justify-end gap-2">
        <button onClick={onCancel} className={DIALOG_GHOST_BUTTON_CLASS}>
          {cancelLabel}
        </button>
        <button onClick={onConfirm} autoFocus className={destructive ? DIALOG_DESTRUCTIVE_BUTTON_CLASS : DIALOG_BUTTON_CLASS}>
          {confirmLabel}
        </button>
      </div>
    </DialogShell>
  );
}
