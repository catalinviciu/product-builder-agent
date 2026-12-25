"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { Loader2 } from "lucide-react";
import { useAppStore } from "@/app/lib/store";
import { checkRepo } from "@/app/lib/sharing/client";
import type { CheckReply } from "@/app/lib/sharing/types";
import { cn } from "@/app/lib/utils";
import { DIALOG_BUTTON_CLASS, DIALOG_GHOST_BUTTON_CLASS, DialogShell } from "./DialogShell";
import { FORM_INPUT_CLASS, FormError } from "./NewProductLineForm";
import { PublicRepoBox } from "./PublicRepoBox";

interface ShareProductLineDialogProps {
  open: boolean;
  id: string;
  name: string;
  onClose: () => void;
}

/** Links a product line that is already in the app to a repo, and starts its first push. */
export function ShareProductLineDialog({ open, id, name, onClose }: ShareProductLineDialogProps) {
  // Linking can't be stopped halfway, so the dialog stays until it's done
  const [linking, setLinking] = useState(false);
  // Aborted as soon as the dialog closes, so that check never links
  const checkRef = useRef<AbortController | null>(null);
  const close = () => {
    checkRef.current?.abort();
    onClose();
  };
  return (
    <DialogShell open={open} title={`Share ${name}`} onClose={() => { if (!linking) close(); }}>
      <ShareForm id={id} linking={linking} setLinking={setLinking} checkRef={checkRef} onClose={close} />
    </DialogShell>
  );
}

interface ShareFormProps {
  id: string;
  linking: boolean;
  setLinking: (linking: boolean) => void;
  checkRef: RefObject<AbortController | null>;
  onClose: () => void;
}

function ShareForm({ id, linking, setLinking, checkRef, onClose }: ShareFormProps) {
  const [repoUrl, setRepoUrl] = useState("");
  const [checking, setChecking] = useState(false);
  const [warning, setWarning] = useState<CheckReply | null>(null);
  const [error, setError] = useState<string | null>(null);
  const shareProductLine = useAppStore((s) => s.shareProductLine);
  const input = useRef<HTMLInputElement>(null);
  const running = useRef(false);

  useEffect(() => () => checkRef.current?.abort(), [checkRef]);

  const busy = checking || linking;
  const link = repoUrl.trim();

  const handleCheck = async () => {
    // With the warning on screen, only its own button is a yes
    if (!link || warning || running.current) return;
    running.current = true;
    setError(null);
    setChecking(true);
    const controller = new AbortController();
    checkRef.current = controller;
    const checked = await checkRepo(link, controller.signal);
    if (controller.signal.aborted) return;
    running.current = false;
    setChecking(false);
    if (!checked.ok) setError(checked.error);
    else if (checked.data.access === "private") void handleLink();
    else setWarning(checked.data);
  };

  const handleLink = async () => {
    if (running.current) return;
    running.current = true;
    setWarning(null);
    setLinking(true);
    const failure = await shareProductLine(id, link);
    running.current = false;
    setLinking(false);
    if (failure === null) onClose();
    else setError(failure);
  };

  return (
    <div className="mt-4 flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="share-repo-link" className="text-[11px] text-muted-foreground">GitLab or GitHub repo link</label>
        <input
          ref={input}
          id="share-repo-link"
          value={repoUrl}
          onChange={(e) => { setRepoUrl(e.target.value); setWarning(null); setError(null); }}
          placeholder="Paste the link"
          aria-describedby="share-repo-help"
          aria-invalid={!!error}
          className={cn(FORM_INPUT_CLASS, error && "border-destructive focus:border-destructive")}
          disabled={busy}
          autoFocus
          onKeyDown={(e) => { if (e.key === "Enter") void handleCheck(); }}
        />
      </div>
      {error && <FormError>{error}</FormError>}
      {warning ? (
        <PublicRepoBox
          found={warning}
          confirmLabel="Link and push anyway"
          onConfirm={handleLink}
          onUseAnother={() => { setWarning(null); input.current?.select(); }}
        />
      ) : (
        <>
          {!error && (
            <p id="share-repo-help" className="text-xs text-muted-foreground">
              Everyone who can open the repo can read this product line.
            </p>
          )}
          <div className="flex items-center justify-end gap-2">
            <button onClick={onClose} disabled={linking} className={DIALOG_GHOST_BUTTON_CLASS}>Cancel</button>
            <button onClick={handleCheck} disabled={!link || busy} className={DIALOG_BUTTON_CLASS}>
              {busy && <Loader2 size={12} className="animate-spin" />}
              {checking ? "Checking the repo" : linking ? "Linking" : "Link and push"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
