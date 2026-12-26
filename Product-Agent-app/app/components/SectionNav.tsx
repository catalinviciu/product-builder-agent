"use client";

import React, { useState, useRef, useCallback } from "react";
import { useClickOutside } from "@/app/lib/hooks/useClickOutside";
import {
  ChevronDown, Check, Plus, FolderDown,
} from "lucide-react";
import type { Entity } from "@/app/lib/schemas";
import { LEVEL_META, PRODUCT_LINE_STATUS_META, ENTITY_STATUS_META } from "@/app/lib/schemas";
import { LEVEL_ICON_MAP } from "@/app/lib/icons";
import { cn } from "@/app/lib/utils";
import { useAppStore } from "@/app/lib/store";
import { useProductLine } from "@/app/lib/hooks/useProductLine";
import { PersonaManager } from "./PersonaManager";
import { NewProductLineForm } from "./NewProductLineForm";
import { OpenSharedProductLineForm } from "./OpenSharedProductLineForm";
import { RepoPanel } from "./RepoPanel";

function ProductLineSelector() {
  const { currentProductLineId, switchProductLine } = useAppStore();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<"new" | "open" | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  const handleClickOutside = useCallback(() => {
    setOpen(false);
  }, []);
  useClickOutside(ref, handleClickOutside, open);

  const productLines = useAppStore((s) => s.productLines);
  const allLines = Object.values(productLines);
  const current = productLines[currentProductLineId];

  if (form === "new") return <NewProductLineForm onClose={() => setForm(null)} />;
  if (form === "open") return <OpenSharedProductLineForm onClose={() => setForm(null)} />;

  return (
    <>
    <div ref={ref} className="relative px-2 mb-3">
      <button
        onClick={() => setOpen(!open)}
        className={cn(
          "cursor-pointer flex items-center justify-between w-full px-2.5 py-2 rounded-lg text-left transition-colors",
          "hover:bg-surface-hover border border-border-default",
          open && "bg-surface-hover border-border-strong"
        )}
      >
        <div className="flex flex-col gap-0.5 min-w-0">
          <span className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground flex items-center gap-1.5">
            Product Line
            {current?.status && (
              <span className={cn("w-1.5 h-1.5 rounded-full", PRODUCT_LINE_STATUS_META[current.status].dotColor)} />
            )}
          </span>
          <span className="text-xs font-medium text-foreground truncate">
            {current?.name}
          </span>
        </div>
        <ChevronDown
          size={14}
          className={cn(
            "shrink-0 text-muted-foreground/40 transition-transform duration-200",
            open && "rotate-180"
          )}
        />
      </button>

      {open && (
        <div className="absolute left-2 right-2 top-full mt-1 z-20 rounded-lg border border-border-default bg-popover shadow-xl overflow-hidden">
          {allLines.map((pl) => {
            const isActive = pl.id === currentProductLineId;
            return (
              <div
                key={pl.id}
                className={cn(
                  "flex items-center gap-2 w-full px-3 py-2.5 transition-colors group/pl",
                  "hover:bg-surface-hover",
                  isActive && "bg-surface-3"
                )}
              >
                <button
                  onClick={() => { switchProductLine(pl.id); setOpen(false); }}
                  className="cursor-pointer flex flex-col gap-0.5 min-w-0 flex-1 text-left"
                >
                  <span className="text-xs font-medium text-foreground flex items-center gap-1.5">
                    {pl.name}
                    <span className={cn("text-[9px] px-1.5 py-0.5 rounded border", PRODUCT_LINE_STATUS_META[pl.status].color)}>
                      {PRODUCT_LINE_STATUS_META[pl.status].label}
                    </span>
                  </span>
                  <span className="text-[11px] text-muted-foreground">{pl.description}</span>
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  {isActive && <Check size={14} className="text-emerald-600 dark:text-emerald-400" />}
                </div>
              </div>
            );
          })}
          <button
            onClick={() => { setForm("new"); setOpen(false); }}
            className="cursor-pointer flex items-center gap-2 w-full px-3 py-2.5 text-left text-xs text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors border-t border-border-subtle"
          >
            <Plus size={13} /> New product line
          </button>
          <button
            onClick={() => { setForm("open"); setOpen(false); }}
            className="cursor-pointer flex items-center gap-2 w-full px-3 py-2.5 text-left text-xs text-muted-foreground hover:text-foreground hover:bg-surface-hover active:bg-surface-active focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-border-focus transition-colors"
          >
            <FolderDown size={13} /> Open shared product line
          </button>
        </div>
      )}
    </div>
    <RepoPanel />
    </>
  );
}

const FINISHED_STATUSES = new Set(["done", "archived", "dropped"]);
const STATUS_SORT_ORDER: Record<string, number> = { commit: 0, explore: 1, draft: 2 };

export function SectionNav() {
  const { currentEntityId, navigateTo, viewMode, setViewMode } = useAppStore();
  const { tree, entities } = useProductLine();

  const expandedIds = React.useMemo(() => {
    const ids = new Set<string>();
    if (!currentEntityId) return ids;
    ids.add(currentEntityId);
    let current = entities[currentEntityId];
    while (current && current.parentId) {
      ids.add(current.parentId);
      current = entities[current.parentId];
    }
    return ids;
  }, [currentEntityId, entities]);

  /** Finished items stay out of the sidebar, except the open one and the items above it, so you see where you are. */
  function isShown(entity: Entity | undefined): entity is Entity {
    return !!entity && (!FINISHED_STATUSES.has(entity.status) || expandedIds.has(entity.id));
  }

  function renderEntity(entity: Entity, depth: number): React.ReactNode {
    const isActive = currentEntityId === entity.id;
    const isExpanded = expandedIds.has(entity.id);
    const levelMeta = LEVEL_META[entity.level];
    const IconComponent = LEVEL_ICON_MAP[levelMeta.icon];
    const hasChildren = entity.children && entity.children.length > 0;

    return (
      <div key={entity.id}>
        <button
          onClick={() => navigateTo(entity.id)}
          aria-current={isActive ? "page" : undefined}
          title={`${levelMeta.label}, ${ENTITY_STATUS_META[entity.status].label}`}
          className={cn(
            "cursor-pointer flex items-start gap-2 w-full px-2 py-1.5 rounded-lg text-left transition-colors duration-150",
            "hover:bg-surface-hover",
            isActive && "bg-surface-active text-foreground",
            !isActive && "text-muted-foreground"
          )}
          style={{ paddingLeft: `${8 + depth * 14}px` }}
        >
          {IconComponent && (
            <IconComponent
              size={13}
              className={cn(
                "shrink-0 mt-0.5 transition-colors",
                isExpanded ? levelMeta.accentColor : "text-muted-foreground"
              )}
            />
          )}
          <span
            className={cn(
              "flex-1 min-w-0 wrap-anywhere text-xs font-medium leading-snug",
              isActive && "text-foreground"
            )}
          >
            {entity.title}
          </span>
          <span
            role="img"
            aria-label={ENTITY_STATUS_META[entity.status].label}
            className={cn("w-1.5 h-1.5 rounded-full shrink-0 mt-[5px]", ENTITY_STATUS_META[entity.status].dotColor)}
          />
        </button>

        {hasChildren && isExpanded && entity.children
          .map((childId) => entities[childId])
          .filter(isShown)
          .sort((a, b) => (STATUS_SORT_ORDER[a.status] ?? 99) - (STATUS_SORT_ORDER[b.status] ?? 99))
          .map((child) => renderEntity(child, depth + 1))}
      </div>
    );
  }

  return (
    <nav className="flex flex-col gap-0.5 py-4 px-3">
      <ProductLineSelector />
      <PersonaManager />

      {/* View mode toggle */}
      <div className="flex gap-0.5 p-0.5 bg-surface-2 rounded-lg mb-1">
        <button
          onClick={() => { setViewMode("discovery"); navigateTo(null); }}
          className={cn(
            "cursor-pointer flex-1 text-xs py-1.5 rounded-md font-medium transition-colors",
            viewMode === "discovery"
              ? "bg-surface-3 text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground hover:bg-surface-hover"
          )}
        >
          Discovery
        </button>
        <button
          onClick={() => setViewMode("metric-tree")}
          className={cn(
            "cursor-pointer flex-1 text-xs py-1.5 rounded-md font-medium transition-colors",
            viewMode === "metric-tree"
              ? "bg-surface-3 text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground hover:bg-surface-hover"
          )}
        >
          Metric Tree
        </button>
      </div>

      {/* Entity tree — only shown in discovery mode */}
      {viewMode === "discovery" && tree.rootChildren
        .map((id) => entities[id])
        .filter(isShown)
        .sort((a, b) => (STATUS_SORT_ORDER[a.status] ?? 99) - (STATUS_SORT_ORDER[b.status] ?? 99))
        .map((entity) => renderEntity(entity, 0))}

    </nav>
  );
}
