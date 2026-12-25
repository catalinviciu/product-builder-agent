"use client";

import { useState } from "react";
import { ChevronDown, Pencil, Trash2, Plus, Users } from "lucide-react";
import { cn } from "@/app/lib/utils";
import { useAppStore } from "@/app/lib/store";
import { useProductLine } from "@/app/lib/hooks/useProductLine";
import { TooltipProvider, Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import { ConfirmDialog } from "./ConfirmDialog";
import { MarkdownBlock } from "./MarkdownToolbar";

export function PersonaManager() {
  const [expanded, setExpanded] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const { deletePersona, openPersonaPanel } = useAppStore();
  const productLine = useProductLine();
  const personas = productLine.personas ?? [];
  const toDelete = personas.find((p) => p.id === confirmDeleteId);
  const usedBy = toDelete
    ? Object.values(productLine.entities).filter((e) => e.personaId === toDelete.id || e.secondaryPersonaIds?.includes(toDelete.id)).length
    : 0;

  return (
    <div className="px-2 mb-1">
      <ConfirmDialog
        open={!!toDelete}
        title="Delete this persona?"
        message={`"${toDelete?.name}" will be removed for good.${usedBy > 0 ? ` ${usedBy} ${usedBy === 1 ? "item uses" : "items use"} it and will be left without it.` : ""}`}
        confirmLabel="Delete"
        destructive
        onConfirm={() => { deletePersona(toDelete!.id); setConfirmDeleteId(null); }}
        onCancel={() => setConfirmDeleteId(null)}
      />
      {/* Section toggle */}
      <button
        onClick={() => setExpanded(!expanded)}
        className={cn(
          "cursor-pointer flex items-center justify-between w-full px-2.5 py-2 rounded-lg text-left transition-colors",
          "hover:bg-surface-hover",
          expanded && "bg-surface-hover"
        )}
      >
        <span className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground flex items-center gap-1.5">
          <Users size={11} className="text-muted-foreground/40" />
          Personas
          <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-surface-2 border border-border-subtle text-muted-foreground font-medium">
            {personas.length}
          </span>
        </span>
        <ChevronDown
          size={14}
          className={cn(
            "shrink-0 text-muted-foreground/40 transition-transform duration-200",
            expanded && "rotate-180"
          )}
        />
      </button>

      {/* Expanded content */}
      {expanded && (
        <TooltipProvider delayDuration={300}>
        <div className="flex flex-col gap-1 mt-1 px-1">
          {personas.map((persona) => (
            <div
              key={persona.id}
              className="group/persona flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-surface-hover transition-colors"
            >
              {persona.description ? (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button onClick={() => openPersonaPanel(persona.id)} className="cursor-pointer text-left text-xs text-foreground/80 hover:text-foreground truncate flex-1 transition-colors">
                      {persona.name}
                    </button>
                  </TooltipTrigger>
                  <TooltipContent><MarkdownBlock content={persona.description} /></TooltipContent>
                </Tooltip>
              ) : (
                <button onClick={() => openPersonaPanel(persona.id)} className="cursor-pointer text-left text-xs text-foreground/80 hover:text-foreground truncate flex-1 transition-colors">
                  {persona.name}
                </button>
              )}
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  onClick={() => openPersonaPanel(persona.id)}
                  aria-label={`Edit ${persona.name}`}
                  title="Edit persona"
                  className="cursor-pointer p-1 rounded text-muted-foreground hover:text-foreground opacity-0 group-hover/persona:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100 transition-opacity"
                >
                  <Pencil size={11} />
                </button>
                <button
                  onClick={() => setConfirmDeleteId(persona.id)}
                  aria-label={`Delete ${persona.name}`}
                  title="Delete persona"
                  className="cursor-pointer p-1 rounded text-muted-foreground hover:text-destructive opacity-0 group-hover/persona:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100 transition-opacity"
                >
                  <Trash2 size={11} />
                </button>
              </div>
            </div>
          ))}

          <button
            onClick={() => openPersonaPanel()}
            className="cursor-pointer flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors"
          >
            <Plus size={12} /> Add persona
          </button>
        </div>
        </TooltipProvider>
      )}
    </div>
  );
}
