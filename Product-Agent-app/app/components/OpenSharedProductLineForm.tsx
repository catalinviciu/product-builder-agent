"use client";

import React, { useEffect, useRef, useState } from "react";
import { Loader2, Search, X } from "lucide-react";
import { PRODUCT_LINE_STATUS_META } from "@/app/lib/schemas";
import { flushSave, useAppStore } from "@/app/lib/store";
import { findInRepo, openFromRepo } from "@/app/lib/sharing/client";
import type { FindReply, SharedProductLineSummary } from "@/app/lib/sharing/types";
import { cn } from "@/app/lib/utils";
import {
  FormError,
  FORM_GHOST_BUTTON_CLASS,
  FORM_INPUT_CLASS,
  FORM_PRIMARY_BUTTON_CLASS,
} from "./NewProductLineForm";

export function OpenSharedProductLineForm({ onClose }: { onClose: () => void }) {
  const [repoUrl, setRepoUrl] = useState("");
  const [looking, setLooking] = useState(false);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [found, setFound] = useState<FindReply | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const addSharedProductLine = useAppStore((s) => s.addSharedProductLine);
  const running = useRef(false);
  const search = useRef<AbortController | null>(null);

  useEffect(() => () => search.current?.abort(), []);

  const busy = looking || openingId !== null;

  const handleFind = async () => {
    if (!repoUrl.trim() || running.current) return;
    running.current = true;
    setLooking(true);
    setFound(null);
    setMessage(null);
    setError(null);
    const controller = new AbortController();
    search.current = controller;

    // A product line just deleted here has to reach the file before the app says what is already there.
    await flushSave();
    const reply = await findInRepo(repoUrl.trim(), controller.signal);
    if (controller.signal.aborted) return;
    running.current = false;
    setLooking(false);
    if (reply.ok) setFound(reply.data);
    else setError(reply.error);
  };

  const handlePick = async (line: SharedProductLineSummary) => {
    if (running.current || !found) return;
    setError(null);
    if (line.alreadyHere) {
      setMessage("This product line is already in the app.");
      return;
    }
    running.current = true;
    setMessage(null);
    setOpeningId(line.id);
    await flushSave();
    const reply = await openFromRepo(repoUrl.trim(), line.id);
    if (reply.ok) {
      addSharedProductLine(reply.data, found.productLines.length);
      onClose();
      return;
    }
    running.current = false;
    setOpeningId(null);
    setError(reply.error);
  };

  return (
    <div className="px-2 mb-3">
      <div className="rounded-lg border border-border-strong p-3 flex flex-col gap-2 bg-surface-1">
        <span className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/50">
          Open shared product line
        </span>
        <input
          value={repoUrl}
          onChange={(e) => { setRepoUrl(e.target.value); setFound(null); setMessage(null); setError(null); }}
          placeholder="GitLab or GitHub repo link"
          aria-label="Repo link"
          aria-invalid={!!error}
          className={cn(FORM_INPUT_CLASS, error && "border-destructive focus:border-destructive")}
          disabled={busy}
          autoFocus
          onKeyDown={(e) => { if (e.key === "Enter") handleFind(); if (e.key === "Escape") onClose(); }}
        />
        {error && <FormError>{error}</FormError>}

        {found && found.productLines.length > 0 && (
          <>
            <p className="text-[11px] text-muted-foreground">Pick the product line to open.</p>
            <ul className="flex flex-col gap-1">
              {found.productLines.map((line) => (
                <li key={line.id}>
                  <button
                    onClick={() => handlePick(line)}
                    disabled={busy}
                    className="cursor-pointer flex w-full flex-col gap-0.5 rounded-md border border-border-default px-2.5 py-2 text-left transition-colors hover:bg-surface-hover hover:border-border-strong active:bg-surface-active focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <span className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-foreground">
                      {line.name}
                      <span className={cn("text-[9px] px-1.5 py-0.5 rounded border", PRODUCT_LINE_STATUS_META[line.status]?.color)}>
                        {PRODUCT_LINE_STATUS_META[line.status]?.label}
                      </span>
                      {openingId === line.id && <Loader2 size={12} className="animate-spin" />}
                    </span>
                    {line.description && <span className="text-[11px] text-muted-foreground">{line.description}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        {found && found.productLines.length === 0 && (
          <p role="status" className="text-[11px] text-muted-foreground">No product lines found in this repo.</p>
        )}
        {found?.damagedFiles.map((file) => (
          <FormError key={file}>Couldn&apos;t read {file}.</FormError>
        ))}
        {message && <p role="status" className="text-[11px] text-muted-foreground">{message}</p>}

        <div className="flex flex-wrap gap-2">
          <button onClick={handleFind} disabled={!repoUrl.trim() || busy} className={FORM_PRIMARY_BUTTON_CLASS}>
            {looking ? <Loader2 size={10} className="animate-spin" /> : <Search size={10} />}
            {looking ? "Looking in the repo" : "Find product lines"}
          </button>
          <button onClick={onClose} disabled={openingId !== null} className={FORM_GHOST_BUTTON_CLASS}>
            <X size={10} /> Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
