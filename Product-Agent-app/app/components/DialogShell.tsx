"use client";

import React, { useEffect, useId } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import { cn } from "@/app/lib/utils";

const BUTTON_CLASS =
  "cursor-pointer flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md focus:outline-2 focus:outline-border-focus transition-colors disabled:opacity-40 disabled:cursor-not-allowed";
export const DIALOG_BUTTON_CLASS = cn(BUTTON_CLASS, "bg-surface-3 hover:bg-surface-active active:bg-surface-active text-foreground");
export const DIALOG_GHOST_BUTTON_CLASS = cn(BUTTON_CLASS, "hover:bg-surface-hover active:bg-surface-active text-muted-foreground");
export const DIALOG_DESTRUCTIVE_BUTTON_CLASS = cn(BUTTON_CLASS, "bg-destructive text-white hover:opacity-90 active:opacity-80");

interface DialogShellProps {
  open: boolean;
  title: string;
  /** Escape or a click outside. */
  onClose: () => void;
  children: React.ReactNode;
}

/** The centred panel, its backdrop and its title. */
export function DialogShell({ open, title, onClose, children }: DialogShellProps) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  // Rendered into <body> so a transformed ancestor cannot capture the fixed
  // positioning. The metric tree scales its canvas, which would otherwise put
  // this dialog somewhere off-screen instead of centred on the viewport.
  if (typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 z-40 bg-overlay backdrop-blur-[4px]"
            aria-hidden="true"
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed left-1/2 top-1/2 z-50 -translate-x-1/2 -translate-y-1/2 w-[min(480px,calc(100vw-32px))] rounded-2xl border border-border-subtle bg-card p-6 shadow-2xl"
          >
            <h2 id={titleId} className="text-base font-semibold text-foreground">
              {title}
            </h2>
            {children}
          </motion.div>
        </>
      )}
    </AnimatePresence>,
    document.body,
  );
}
