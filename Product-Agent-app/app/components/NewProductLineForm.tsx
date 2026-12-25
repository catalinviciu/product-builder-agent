"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check, Loader2, X } from "lucide-react";
import { DEFAULT_PRODUCT_LINE_SETTINGS, type ProductLine } from "@/app/lib/schemas";
import { useAppStore } from "@/app/lib/store";
import { checkRepo, createInRepo } from "@/app/lib/sharing/client";
import type { CheckReply } from "@/app/lib/sharing/types";
import { cn } from "@/app/lib/utils";
import { PublicRepoBox } from "./PublicRepoBox";

export const FORM_INPUT_CLASS =
  "bg-surface-hover border border-border-strong rounded-md px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:border-border-focus disabled:opacity-50 disabled:cursor-not-allowed";
const FORM_BUTTON_CLASS =
  "cursor-pointer text-[10px] px-2 py-1 rounded-md transition-colors flex items-center gap-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus disabled:opacity-40 disabled:cursor-not-allowed";
export const FORM_PRIMARY_BUTTON_CLASS = cn(FORM_BUTTON_CLASS, "bg-surface-3 hover:bg-surface-active active:bg-surface-active text-foreground");
export const FORM_GHOST_BUTTON_CLASS = cn(FORM_BUTTON_CLASS, "hover:bg-surface-hover active:bg-surface-active text-muted-foreground");

export function FormError({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="rounded-md border border-destructive-border bg-destructive-surface px-2.5 py-1.5 text-[11px] text-destructive break-words">
      {children}
    </p>
  );
}

export function NewProductLineForm({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [repoUrl, setRepoUrl] = useState("");
  const [busy, setBusy] = useState<"checking" | "creating" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<CheckReply | null>(null);
  const addProductLine = useAppStore((s) => s.addProductLine);
  const linkInput = useRef<HTMLInputElement>(null);
  const running = useRef(false);
  // Aborted on Cancel and when the form goes away, so that check never creates.
  const check = useRef<AbortController | null>(null);

  useEffect(() => () => check.current?.abort(), []);

  const buildProductLine = (linked: boolean): ProductLine => {
    let slug = name.trim().toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "");
    // A linked product line's id is also its file name in the repo, which can't start with a hyphen.
    if (linked) slug = slug.replace(/^-+/, "");
    return {
      id: slug + "-" + Date.now(),
      name: name.trim(),
      description: description.trim(),
      status: "active",
      personas: [],
      settings: DEFAULT_PRODUCT_LINE_SETTINGS,
      tree: { title: `Product Line: ${name.trim()}`, description: description.trim(), rootChildren: [] },
      entities: {},
      metrics: [],
    };
  };

  const handleSubmit = async () => {
    // With the warning on screen, only its own button is a yes
    if (!name.trim() || warning || running.current) return;
    const link = repoUrl.trim();
    if (!link) {
      addProductLine(buildProductLine(false));
      onClose();
      return;
    }

    running.current = true;
    setError(null);
    setBusy("checking");
    const controller = new AbortController();
    check.current = controller;

    const checked = await checkRepo(link, controller.signal);
    if (controller.signal.aborted) return;
    running.current = false;
    setBusy(null);
    if (!checked.ok) setError(checked.error);
    else if (checked.data.access === "private") void handleCreateLinked();
    else setWarning(checked.data);
  };

  const handleCreateLinked = async () => {
    if (running.current) return;
    running.current = true;
    setWarning(null);
    setBusy("creating");
    const created = await createInRepo(repoUrl.trim(), buildProductLine(true));
    if (created.ok) {
      addProductLine(created.data.productLine, created.data.sharing);
      onClose();
      return;
    }
    running.current = false;
    setBusy(null);
    setError(created.error);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") handleSubmit();
    if (e.key === "Escape") onClose();
  };

  return (
    <div className="px-2 mb-3">
      <div className="rounded-lg border border-border-strong p-3 flex flex-col gap-2 bg-surface-1">
        <span className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
          New Product Line
        </span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Name (required)"
          aria-label="Name"
          className={FORM_INPUT_CLASS}
          disabled={!!busy}
          autoFocus
          onKeyDown={onKeyDown}
        />
        <input
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Description (optional)"
          aria-label="Description"
          className={FORM_INPUT_CLASS}
          disabled={!!busy}
          onKeyDown={onKeyDown}
        />
        <input
          ref={linkInput}
          value={repoUrl}
          onChange={(e) => { setRepoUrl(e.target.value); setWarning(null); setError(null); }}
          placeholder="Repo link to share it (optional)"
          aria-label="Repo link"
          aria-describedby={repoUrl.trim() ? "new-product-line-repo-help" : undefined}
          aria-invalid={!!error}
          className={cn(FORM_INPUT_CLASS, error && "border-destructive focus:border-destructive")}
          disabled={!!busy}
          onKeyDown={onKeyDown}
        />
        {repoUrl.trim() && (
          <p id="new-product-line-repo-help" className="text-[11px] text-muted-foreground">
            Everyone who can open the repo can read this product line.
          </p>
        )}
        {error && <FormError>{error}</FormError>}
        {warning && (
          <PublicRepoBox
            found={warning}
            confirmLabel="Create anyway"
            canConfirm={!!name.trim()}
            onConfirm={handleCreateLinked}
            onUseAnother={() => { setWarning(null); linkInput.current?.select(); }}
          />
        )}
        <div className="flex flex-wrap gap-2">
          {!warning && (
            <button onClick={handleSubmit} disabled={!name.trim() || !!busy} className={FORM_PRIMARY_BUTTON_CLASS}>
              {busy ? <Loader2 size={10} className="animate-spin" /> : <Check size={10} />}
              {busy === "checking" ? "Checking the repo" : busy === "creating" ? "Creating" : "Create"}
            </button>
          )}
          <button onClick={onClose} disabled={busy === "creating"} className={FORM_GHOST_BUTTON_CLASS}>
            <X size={10} /> Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
