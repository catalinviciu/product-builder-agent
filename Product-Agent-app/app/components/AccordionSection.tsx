"use client";

import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/app/lib/utils";

export function AccordionSection({ label, preview, children, defaultOpen = false, onToggle }: {
  label: string;
  /** Plain text shown next to the label while the section is folded. */
  preview?: string;
  children: React.ReactNode; defaultOpen?: boolean;
  onToggle?: (open: boolean) => void;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className={cn(
      "rounded-xl border border-border-default overflow-hidden transition-all duration-150",
      open && "border-l-2 border-l-border-strong"
    )}>
      <button
        aria-expanded={open}
        onClick={() => {
          const next = !open;
          setOpen(next);
          onToggle?.(next);
        }}
        className="cursor-pointer flex items-center gap-2 w-full px-[var(--spacing-block-px)] py-[var(--spacing-block-py)] bg-surface-1 hover:bg-surface-2 transition-colors"
      >
        <ChevronRight
          size={14}
          className={cn(
            "text-muted-foreground/40 transition-transform duration-200 shrink-0",
            open && "rotate-90"
          )}
        />
        <span className="text-left text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
          {label}
        </span>
        {preview && !open && (
          <span className="max-md:hidden ml-2 mr-20 min-w-0 flex-1 truncate text-left text-xs text-muted-foreground">{preview}</span>
        )}
      </button>
      {open && (
        <div className="px-[var(--spacing-block-px)] py-[var(--spacing-block-py)] border-t border-border-subtle">
          {children}
        </div>
      )}
    </div>
  );
}
