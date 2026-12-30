"use client";

import { useState, useRef, useEffect } from "react";
import { MarkdownBlock } from "./MarkdownToolbar";
import { motion, AnimatePresence } from "framer-motion";
import {
  ChevronRight, Pencil, Trash2, Plus, Copy, FileBarChart, MessageSquarePlus,
  Target, Activity, LayoutGrid, ListChecks, CircleHelp, BookOpen, type LucideIcon,
} from "lucide-react";
import type { Entity, EntityStatus, EntityStore } from "@/app/lib/schemas";
import { LEVEL_META, CHILD_LEVEL, PERSONA_LEVELS, MULTI_PERSONA_LEVELS, ASSUMPTION_TYPE_META, TEST_TYPE_META, getIceScoreColor } from "@/app/lib/schemas";
import { LEVEL_ICON_MAP } from "@/app/lib/icons";
import { useAppStore } from "@/app/lib/store";
import { isAbove } from "@/app/lib/hooks/usePageScroll";
import { getEntity, getRootEntities, getEntityPreview, cn, buildRootAnchor, buildBlockAnchor, buildWipBriefingPrompt, buildNewProductLineSetupPrompt } from "@/app/lib/utils";
import { useProductLine } from "@/app/lib/hooks/useProductLine";
import { EntityBreadcrumb } from "./EntityBreadcrumb";

// Extracted components
import { AIActionsMenu, RootAIActionsButton, type AIAction } from "./AIActionsMenu";
import { StatusPicker, PersonaPicker, SecondaryPersonaPicker, AssumptionTypePicker, TestTypePicker } from "./EntityPickers";
import { ConfirmDialog } from "./ConfirmDialog";
import { EditableText } from "./EditableText";
import { BlockRenderer, AddBlockButton, BlockList, ProductLineBlockList } from "./EntityBlocks";
import { MetricCard } from "./MetricCard";
import { IceScorePanel } from "./IceScorePanel";
import { AddChildForm, AddRootEntityForm } from "./EntityForms";
import { EntityGridView, type CardDisplayProps } from "./EntityGridView";
import { CoworkerIntroCard, CoworkerEmptyButton } from "./CoworkerIntroCard";
import { SignalsTab } from "./SignalsTab";
import { getMetric, getChildMetrics, metricPreview } from "@/app/lib/metrics";
import { StoriesTab } from "./StoriesTab";
import { SectionTabContent } from "./SectionTabContent";
import { SECTION_TABS, countEntries, sectionsOfTab, type SectionTab } from "@/app/lib/solution-tabs";

// ── Children grid (now delegates to EntityGridView) ───────────────────────

function ChildrenGrid({ entity }: { entity: Entity }) {
  const productLine = useProductLine();
  const { entities } = productLine;
  const { updateEntity, setEntityStatus } = useAppStore();
  const personas = productLine.personas ?? [];
  const [showAddForm, setShowAddForm] = useState(false);
  const childLevel = CHILD_LEVEL[entity.level];

  const children = entity.children
    .map((id) => getEntity(entities, id))
    .filter((e): e is Entity => e !== undefined);

  const levelMeta = LEVEL_META[entity.level];
  const hasContent = children.length > 0 || childLevel !== null;

  if (!hasContent) return null;

  function getChildCardProps(child: Entity): CardDisplayProps {
    let preview = getEntityPreview(child);
    let badge = "";
    let iceScoreTotal: number | undefined;
    let iceScoreColorObj: { text: string; bg: string; border: string } | undefined;
    if (child.level === "product_outcome") {
      const childCount = child.children?.length ?? 0;
      const metric = child.metricId ? getMetric(productLine, child.metricId) : undefined;
      if (metric) preview = metricPreview(metric) || preview;
      badge = `${childCount} opportunit${childCount !== 1 ? "ies" : "y"}`;
    }
    if (child.level === "opportunity" && child.iceScore) {
      iceScoreTotal = child.iceScore.i * child.iceScore.c * child.iceScore.e;
      iceScoreColorObj = getIceScoreColor(iceScoreTotal);
    }

    const getPersonaName = () => {
      if (!PERSONA_LEVELS.has(child.level) || !child.personaId) return undefined;
      return personas.find((p) => p.id === child.personaId)?.name;
    };
    const getPersonaDescription = () => {
      if (!PERSONA_LEVELS.has(child.level) || !child.personaId) return undefined;
      return personas.find((p) => p.id === child.personaId)?.description;
    };
    const getSecondaryPersonaCount = () => {
      if (!MULTI_PERSONA_LEVELS.has(child.level)) return 0;
      return (child.secondaryPersonaIds ?? []).length;
    };
    const getAssumptionTypeInfo = () => {
      if (child.level !== "assumption" || !child.assumptionType) return undefined;
      return ASSUMPTION_TYPE_META[child.assumptionType];
    };
    const getTestTypeInfo = () => {
      if (child.level !== "test" || !child.testType) return undefined;
      return TEST_TYPE_META[child.testType];
    };

    return {
      preview,
      badge,
      iceScore: iceScoreTotal,
      iceScoreColor: iceScoreColorObj,
      personaName: getPersonaName(),
      personaDescription: getPersonaDescription(),
      secondaryPersonaCount: getSecondaryPersonaCount(),
      assumptionTypeLabel: getAssumptionTypeInfo()?.label,
      assumptionTypeColor: getAssumptionTypeInfo()?.color,
      assumptionTypeDescription: getAssumptionTypeInfo()?.description,
      assumptionTypeDotColor: getAssumptionTypeInfo()?.dotColor,
      testTypeLabel: getTestTypeInfo()?.label,
      testTypeColor: getTestTypeInfo()?.color,
      testTypeDescription: getTestTypeInfo()?.description,
      testTypeDotColor: getTestTypeInfo()?.dotColor,
    };
  }

  const addButton = childLevel ? (
    <>
      {!showAddForm ? (
        <button
          onClick={() => setShowAddForm(true)}
          className="cursor-pointer flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground px-3 py-2 rounded-lg border border-dashed border-border-default hover:border-border-strong transition-colors justify-center"
        >
          <Plus size={14} /> Add {LEVEL_META[childLevel].label}
        </button>
      ) : (
        <AddChildForm parentId={entity.id} childLevel={childLevel} onClose={() => setShowAddForm(false)} />
      )}
    </>
  ) : undefined;

  // When a PO has been reparented under another PO via the Metric Tree, it appears
  // as a child here. Separate those from the expected Opportunity children.
  const poChildren = entity.level === "product_outcome"
    ? children.filter((c) => c.level === "product_outcome")
    : [];
  const primaryChildren = entity.level === "product_outcome"
    ? children.filter((c) => c.level !== "product_outcome")
    : children;

  return (
    <>
      {poChildren.length > 0 && (
        <EntityGridView
          items={poChildren}
          orderedIds={entity.children.filter((id) => poChildren.some((c) => c.id === id))}
          onReorder={() => {}} // reorder via metric tree only
          onStatusChange={(id, status) => setEntityStatus(id, status)}
          headerLabel="Product Outcomes"
          headerDescription={LEVEL_META.product_outcome.description}
          getCardProps={getChildCardProps}
          storageKey={`pa-view-mode-po-${entity.id}`}
        />
      )}
      <EntityGridView
        items={primaryChildren}
        orderedIds={entity.children.filter((id) => primaryChildren.some((c) => c.id === id))}
        onReorder={(newIds) => {
          // Merge reordered primary IDs back with any PO child IDs (keep them at start)
          const poIds = entity.children.filter((id) => poChildren.some((c) => c.id === id));
          updateEntity(entity.id, { children: [...poIds, ...newIds] });
        }}
        onStatusChange={(id, status) => setEntityStatus(id, status)}
        headerLabel={levelMeta.childrenLabel}
        headerDescription={childLevel ? LEVEL_META[childLevel].description : undefined}
        getCardProps={getChildCardProps}
        addButton={addButton}
        storageKey="pa-view-mode"
      />
    </>
  );
}

// ── Root view ─────────────────────────────────────────────────────────────

function RootView() {
  const productLine = useProductLine();
  const { tree, entities, id: plId, blocks: plBlocks } = productLine;
  const { updateTree, updateEntity, setEntityStatus } = useAppStore();
  const roots = getRootEntities(entities, tree);
  const [showAddForm, setShowAddForm] = useState(false);
  const [cardDismissed, setCardDismissed] = useState(false);
  const boMeta = LEVEL_META.business_outcome;

  function getRootCardProps(entity: Entity): CardDisplayProps {
    const childCount = entity.children?.length ?? 0;
    let preview = "";
    let badge = "";
    if (entity.level === "business_outcome") {
      const metric = entity.metricId ? getMetric(productLine, entity.metricId) : undefined;
      if (metric) preview = metricPreview(metric);
      badge = `${childCount} product outcome${childCount !== 1 ? "s" : ""}`;
    }
    return { preview: preview || getEntityPreview(entity), badge };
  }

  const setupAction: AIAction = {
    id: "setup-coworker",
    label: "Define your product with Builder co-worker",
    description: "They interview you and set up a Business Outcome, a Product Outcome and your first Opportunities",
    icon: MessageSquarePlus,
    getText: () => buildNewProductLineSetupPrompt(productLine),
  };
  const briefingAction: AIAction = {
    id: "wip-briefing",
    label: "Get a progress briefing",
    description: "Metric health, what moved and what needs attention, per Product Outcome",
    icon: FileBarChart,
    getText: () => buildWipBriefingPrompt(productLine.name),
  };
  const rootActions: AIAction[] = [
    // An empty product line starts with the setup, a filled one is past it
    ...(roots.length === 0 ? [setupAction, briefingAction] : [briefingAction, setupAction]),
    {
      id: "copy-anchor",
      label: "Copy a reference",
      description: "Points your AI tool at this product line, for a question of your own",
      icon: Copy,
      getText: () => buildRootAnchor(productLine.name, productLine.id),
    },
  ];

  const header = (
    <div className="flex items-center gap-2">
      <h1 className="text-lg font-semibold text-foreground">
        <EditableText
          key={plId}
          value={tree.title}
          onSave={(v) => updateTree(plId, { title: v })}
          maxLength={80}
        />
      </h1>
      <RootAIActionsButton actions={rootActions} />
    </div>
  );

  // Empty state — no business outcomes yet
  if (roots.length === 0) {
    return (
      <div className="px-4 md:px-8 pt-16 md:pt-8 pb-28 flex flex-col gap-6">
        {header}
        <ProductLineBlockList
          plId={plId}
          description={tree.description}
          onDescriptionSave={(v) => updateTree(plId, { description: v })}
          blocks={plBlocks ?? []}
        />
        {!cardDismissed ? (
          <CoworkerIntroCard onDismiss={() => setCardDismissed(true)} />
        ) : (
          <EntityGridView
            items={[]}
            orderedIds={[]}
            onReorder={() => {}}
            onStatusChange={() => {}}
            headerLabel="Business Outcomes"
            headerDescription={boMeta.description}
            getCardProps={getRootCardProps}
            addButton={
              <div className="flex flex-col gap-2">
                <CoworkerEmptyButton />
                {!showAddForm ? (
                  <button
                    onClick={() => setShowAddForm(true)}
                    className="cursor-pointer flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground px-3 py-2 rounded-lg border border-dashed border-border-default hover:border-border-strong transition-colors justify-center"
                  >
                    <Plus size={14} /> Add Business Outcome
                  </button>
                ) : (
                  <AddRootEntityForm onClose={() => setShowAddForm(false)} />
                )}
              </div>
            }
            storageKey="pa-view-mode"
          />
        )}
      </div>
    );
  }

  return (
    <div className="px-4 md:px-8 pt-16 md:pt-8 pb-28 flex flex-col gap-6">
      {header}
      <ProductLineBlockList
        plId={plId}
        description={tree.description}
        onDescriptionSave={(v) => updateTree(plId, { description: v })}
        blocks={plBlocks ?? []}
      />
      <EntityGridView
        items={roots}
        orderedIds={tree.rootChildren}
        onReorder={(newIds) => updateTree(plId, { rootChildren: newIds })}
        onStatusChange={(id, status) => setEntityStatus(id, status)}
        headerLabel="Business Outcomes"
        headerDescription={boMeta.description}
        getCardProps={getRootCardProps}
        addButton={
          <div className="flex flex-col gap-2">
            {!showAddForm ? (
              <button
                onClick={() => setShowAddForm(true)}
                className="cursor-pointer flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground px-3 py-2 rounded-lg border border-dashed border-border-default hover:border-border-strong transition-colors justify-center"
              >
                <Plus size={14} /> Add Business Outcome
              </button>
            ) : (
              <AddRootEntityForm onClose={() => setShowAddForm(false)} />
            )}
          </div>
        }
        storageKey="pa-view-mode"
      />
    </div>
  );
}

function countBelow(entities: EntityStore, entity: Entity): number {
  return entity.children.reduce((sum, id) => {
    const child = getEntity(entities, id);
    return child ? sum + 1 + countBelow(entities, child) : sum;
  }, 0);
}

const SECTION_TAB_ICON: Record<SectionTab, LucideIcon> = {
  decisions: ListChecks,
  questions: CircleHelp,
  "first-slice": BookOpen,
};

// ── Main component ───────────────────────────────────────────────────────

export function EntityView() {
  const { currentEntityId, updateEntity, deleteEntity, dropEntityCascade, setEntityStatus, updateBlock, removeBlock, addBlock } = useAppStore();
  const entityTab = useAppStore((s) => s.entityTab);
  const setEntityTab = useAppStore((s) => s.setEntityTab);
  const productLine = useProductLine();
  const { entities } = productLine;
  const [expanded, setExpanded] = useState(true);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [confirmDeleteEntity, setConfirmDeleteEntity] = useState(false);
  const [confirmDrop, setConfirmDrop] = useState(false);
  const [justAddedId, setJustAddedId] = useState<string | null>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editingTitle && titleInputRef.current) titleInputRef.current.focus();
  }, [editingTitle]);

  // Reset confirmations when entity changes. The open tab is forgotten too, except while something below that item is open.
  useEffect(() => {
    setConfirmDeleteEntity(false);
    setConfirmDrop(false);
    const { entityTab: open, clearEntityTab } = useAppStore.getState();
    if (open && open.entityId !== currentEntityId && !isAbove(open.entityId, currentEntityId)) clearEntityTab();
  }, [currentEntityId]);

  if (!currentEntityId) return <RootView key={productLine.id} />;

  const entity = getEntity(entities, currentEntityId);
  if (!entity) return <RootView key={productLine.id} />;

  const levelMeta = LEVEL_META[entity.level];
  const IconComponent = LEVEL_ICON_MAP[levelMeta.icon];
  const hasBlocks = entity.blocks.length > 0;
  const tier = levelMeta.tier;
  const sectionTabs = SECTION_TABS
    .map((tab) => ({ ...tab, sections: sectionsOfTab(entity, tab.key) }))
    .filter((tab) => tab.sections.length > 0);
  // A section that was deleted, emptied or renamed takes its tab with it
  const openTab = entityTab?.entityId === entity.id ? entityTab.tab : "discovery";
  const openSectionTab = sectionTabs.find((tab) => tab.key === openTab);
  const activeTab = openSectionTab || !SECTION_TABS.some((tab) => tab.key === openTab) ? openTab : "discovery";

  // Outcomes extend a metric; the signals tab lists that metric's direct children.
  const isOutcome = entity.level === "business_outcome" || entity.level === "product_outcome";
  const outcomeMetric = entity.metricId ? getMetric(productLine, entity.metricId) : undefined;
  const signalMetrics = entity.metricId ? getChildMetrics(productLine, entity.metricId) : [];

  const tierIconClasses = tier === "strategic"
    ? "w-9 h-9 rounded-xl"
    : tier === "tactical"
    ? "w-8 h-8 rounded-xl"
    : "w-7 h-7 rounded-lg";
  const tierIconSize = tier === "strategic" ? 20 : tier === "tactical" ? 17 : 16;
  const tierTitleClasses = tier === "strategic"
    ? "text-[length:var(--text-title-strategic)] lg:text-[length:var(--text-title-strategic-lg)] font-bold"
    : tier === "tactical"
    ? "text-[length:var(--text-title-tactical)] lg:text-[length:var(--text-title-tactical-lg)] font-semibold"
    : "text-[length:var(--text-title-leaf)] lg:text-[length:var(--text-title-leaf-lg)] font-semibold";

  // The parts below that hold a form get a key, so an open form never moves on to the next item
  return (
    <div className="px-[var(--spacing-page-px)] py-[var(--spacing-page-py)] pb-28 flex flex-col gap-[var(--spacing-page-gap)]">
      <EntityBreadcrumb />

      {/* File-shaped entity detail — collapsible */}
      <div>
        {/* Tab */}
        <div className={cn(
          "inline-flex items-center gap-2 px-3 py-1.5 border border-b-0 rounded-t-lg",
          levelMeta.bgTint, levelMeta.borderTint
        )}>
          <span className={cn("text-[10px] font-semibold uppercase tracking-widest", levelMeta.accentColor)}>
            {levelMeta.label}
          </span>
          <StatusPicker status={entity.status} onChange={(s) => {
            if (s === 'dropped' && entity.children.length > 0) {
              setConfirmDrop(true);
            } else {
              setEntityStatus(entity.id, s);
            }
          }} />
          <AIActionsMenu entity={entity} entities={entities} productLine={productLine} />
          <button
            onClick={() => setConfirmDeleteEntity(true)}
            disabled={entity.children.length > 0}
            title={entity.children.length > 0
              ? `To delete this ${levelMeta.label}, first delete what's below it. To put it aside, set its status to Archived or Dropped.`
              : `Delete this ${levelMeta.label}`}
            aria-label={`Delete this ${levelMeta.label}`}
            className="cursor-pointer p-1 rounded text-muted-foreground hover:text-destructive transition-colors disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:text-muted-foreground"
          >
            <Trash2 size={14} />
          </button>
        </div>

        <ConfirmDialog
          open={confirmDeleteEntity}
          title={`Delete this ${levelMeta.label}?`}
          message={`"${entity.title}" will be removed for good.${outcomeMetric ? " Its metric and the recorded values stay in the Metric Tree." : ""}`}
          confirmLabel="Delete"
          destructive
          onConfirm={() => { setConfirmDeleteEntity(false); deleteEntity(entity.id); }}
          onCancel={() => setConfirmDeleteEntity(false)}
        />
        <ConfirmDialog
          open={confirmDrop}
          title={`Drop this ${levelMeta.label}?`}
          message={`Everything below it is dropped too: ${countBelow(entities, entity)} ${countBelow(entities, entity) === 1 ? "item" : "items"}. You can change each status back later.`}
          confirmLabel="Drop all"
          destructive
          onConfirm={() => { setConfirmDrop(false); dropEntityCascade(entity.id); }}
          onCancel={() => setConfirmDrop(false)}
        />

        {/* Body */}
        <div className="rounded-xl rounded-tl-none border border-border-default bg-background flex flex-col">
          {/* Always-visible: toggle header + title + description preview */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => setExpanded(!expanded)}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setExpanded(!expanded); } }}
            className="cursor-pointer text-left w-full px-[var(--spacing-entity-px)] py-[var(--spacing-entity-py)] flex flex-col gap-[var(--spacing-entity-gap)] group/collapse"
          >
            <div className="flex items-start gap-2.5">
              {/* Collapse/expand chevron — left side, before icon */}
              <motion.div
                animate={{ rotate: expanded ? 90 : 0 }}
                transition={{ duration: 0.2, ease: "easeOut" }}
                className="shrink-0 w-5 h-5 rounded flex items-center justify-center bg-surface-2 border border-border-subtle group-hover/collapse:bg-surface-3 group-hover/collapse:border-border-default transition-all mt-1"
              >
                <ChevronRight size={12} className="text-muted-foreground/50 group-hover/collapse:text-muted-foreground transition-colors" />
              </motion.div>
              {IconComponent && (
                <div className={cn("flex items-center justify-center shrink-0 mt-0.5", tierIconClasses, levelMeta.iconBg)}>
                  <IconComponent size={tierIconSize} className={levelMeta.accentColor} />
                </div>
              )}
              <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                {editingTitle ? (
                  <div className="flex flex-col gap-0.5" onClick={(e) => e.stopPropagation()}>
                    <input
                      ref={titleInputRef}
                      value={titleDraft}
                      maxLength={120}
                      onChange={(e) => setTitleDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") { if (titleDraft.trim()) updateEntity(entity.id, { title: titleDraft.trim() }); setEditingTitle(false); }
                        if (e.key === "Escape") setEditingTitle(false);
                        if (e.key === " ") e.stopPropagation();
                      }}
                      onBlur={() => { if (titleDraft.trim()) updateEntity(entity.id, { title: titleDraft.trim() }); setEditingTitle(false); }}
                      className={cn(tierTitleClasses, "text-foreground bg-surface-hover border border-border-strong rounded-lg px-2 py-1 w-full focus:outline-none focus:border-border-focus")}
                    />
                    <div className={cn("text-right text-[10px] px-1",
                      titleDraft.length >= 120 ? "text-destructive" :
                      titleDraft.length >= 102 ? "text-warning" :
                      "text-muted-foreground"
                    )}>
                      {titleDraft.length}/120
                    </div>
                  </div>
                ) : (
                  <h1 className={cn(tierTitleClasses, "wrap-anywhere text-foreground")}>
                    {entity.title}
                    <button
                      onClick={(e) => { e.stopPropagation(); setTitleDraft(entity.title); setEditingTitle(true); }}
                      className="cursor-pointer text-muted-foreground opacity-0 group-hover/collapse:opacity-100 focus-visible:opacity-100 hover:text-foreground transition-all shrink-0 inline-flex align-middle ml-2"
                      title="Edit title"
                    >
                      <Pencil size={13} />
                    </button>
                  </h1>
                )}
                <p className="text-xs text-muted-foreground">{levelMeta.description}</p>
                {(PERSONA_LEVELS.has(entity.level) || entity.level === "assumption" || entity.level === "test") && (
                  <div className="flex items-center gap-2 flex-wrap">
                    {PERSONA_LEVELS.has(entity.level) && (
                      <>
                        <PersonaPicker entityId={entity.id} personaId={entity.personaId} secondaryPersonaIds={entity.secondaryPersonaIds} />
                        {MULTI_PERSONA_LEVELS.has(entity.level) && entity.personaId && (
                          <SecondaryPersonaPicker
                            entityId={entity.id}
                            secondaryPersonaIds={entity.secondaryPersonaIds ?? []}
                            excludePersonaId={entity.personaId}
                          />
                        )}
                      </>
                    )}
                    {entity.level === "assumption" && (
                      <AssumptionTypePicker entityId={entity.id} assumptionType={entity.assumptionType} />
                    )}
                    {entity.level === "test" && (
                      <TestTypePicker entityId={entity.id} testType={entity.testType} />
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Collapsed description preview */}
            {!expanded && entity.description && (
              <div className="relative">
                <div className="text-[length:var(--text-body)] text-foreground/80 leading-[var(--text-body-leading)] line-clamp-3">
                  <MarkdownBlock content={entity.description} />
                </div>
                <div className="absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-background to-transparent pointer-events-none" />
              </div>
            )}

            {/* Collapsed metric card for BO/PO */}
            {!expanded && isOutcome && outcomeMetric && (
              <div onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                <MetricCard key={outcomeMetric.id} metric={outcomeMetric} entityLevel={entity.level} entityId={entity.id} />
              </div>
            )}

            {/* Collapsed hint: block count */}
            {!expanded && hasBlocks && (
              <span className="text-[11px] text-muted-foreground">
                {entity.blocks.length} content block{entity.blocks.length !== 1 ? "s" : ""}
              </span>
            )}
          </div>

          {/* View tabs — PO and Solution */}
          {expanded && (isOutcome || entity.level === "solution") && (
            <div className="flex gap-0 mx-[var(--spacing-entity-px)] border-b border-border-subtle overflow-x-auto">
              {isOutcome ? (
                ([
                  {
                    key: "discovery" as const,
                    icon: Target,
                    label: "Details",
                  },
                  { key: "signals" as const, icon: Activity, label: "Signals" },
                ] as const).map(({ key, icon: Icon, label }) => {
                  const signalCount = signalMetrics.length;
                  const isActive = activeTab === key;
                  return (
                    <button
                      key={key}
                      onClick={(e) => { e.stopPropagation(); setEntityTab(entity.id, key); }}
                      className={cn(
                        "cursor-pointer text-[13px] font-medium py-2.5 px-5 flex items-center gap-1.5 relative border-b-2 -mb-px transition-colors whitespace-nowrap shrink-0",
                        isActive
                          ? "text-foreground font-semibold border-foreground"
                          : "text-muted-foreground border-transparent hover:text-foreground",
                      )}
                    >
                      <Icon size={14} />
                      {label}
                      {key === "signals" && signalCount > 0 && (
                        <span className="text-[10px] font-semibold bg-surface-3 text-muted-foreground px-1.5 py-px rounded-full">
                          {signalCount}
                        </span>
                      )}
                    </button>
                  );
                })
              ) : (
                ([
                  { key: "discovery" as const, icon: Target, label: "Details", count: 0 },
                  { key: "stories" as const, icon: LayoutGrid, label: "Stories", count: (entity.stories ?? []).length },
                  ...sectionTabs.map(({ key, label, sections }) => ({ key, icon: SECTION_TAB_ICON[key], label, count: countEntries(sections) })),
                ]).map(({ key, icon: Icon, label, count }) => {
                  const isActive = activeTab === key;
                  return (
                    <button
                      key={key}
                      onClick={(e) => { e.stopPropagation(); setEntityTab(entity.id, key); }}
                      className={cn(
                        "cursor-pointer text-[13px] font-medium py-2.5 px-5 flex items-center gap-1.5 relative border-b-2 -mb-px transition-colors whitespace-nowrap shrink-0",
                        isActive
                          ? "text-foreground font-semibold border-foreground"
                          : "text-muted-foreground border-transparent hover:text-foreground",
                      )}
                    >
                      <Icon size={14} />
                      {label}
                      {count > 0 && (
                        <span className="text-[10px] font-semibold bg-surface-3 text-muted-foreground px-1.5 py-px rounded-full">
                          {count}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          )}

          {/* Expandable content */}
          <AnimatePresence initial={false}>
            {expanded && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.25, ease: [0.25, 0.1, 0.25, 1] }}
                className="overflow-clip"
              >
                {isOutcome && activeTab === "signals" ? (
                  <div className="px-[var(--spacing-content-px)] pb-[var(--spacing-content-py)] pt-[var(--spacing-content-py)]">
                    <SignalsTab key={entity.id} entity={entity} />
                  </div>
                ) : entity.level === "solution" && activeTab === "stories" ? (
                  <div className="px-[var(--spacing-content-px)] pb-[var(--spacing-content-py)] pt-[var(--spacing-content-py)]">
                    <StoriesTab key={entity.id} entity={entity} />
                  </div>
                ) : openSectionTab ? (
                  <div className="px-[var(--spacing-content-px)] pb-[var(--spacing-content-py)] pt-[var(--spacing-content-py)]">
                    <SectionTabContent key={`${entity.id}-${openSectionTab.key}`} entity={entity} tab={openSectionTab.key} />
                  </div>
                ) : (
                  <div className={cn(
                    "px-[var(--spacing-content-px)] pb-[var(--spacing-content-py)] flex flex-col gap-[var(--spacing-content-gap)] pt-[var(--spacing-content-py)]",
                    entity.level !== "product_outcome" && "border-t border-border-subtle",
                  )}>
                    {entity.level === "opportunity" ? (
                      <>
                        {/* Description + ICE side-by-side */}
                        <div className="flex flex-col lg:flex-row lg:items-start gap-4">
                          <div className="lg:w-[60%] min-w-0 text-[length:var(--text-body)] text-foreground/80 leading-[var(--text-body-leading)]">
                            <EditableText
                              key={entity.id}
                              value={entity.description}
                              onSave={(v) => updateEntity(entity.id, { description: v })}
                              as="textarea"
                              placeholder="Add a description..."
                              maxLength={800}
                            />
                          </div>
                          <IceScorePanel entityId={entity.id} iceScore={entity.iceScore} />
                        </div>
                        {/* Blocks (without description, already shown above) */}
                        {entity.blocks.map((block) => (
                          <BlockRenderer
                            key={block.id}
                            block={block}
                            onUpdateBlock={(bid, upd) => updateBlock(entity.id, bid, upd)}
                            onRemoveBlock={(bid) => removeBlock(entity.id, bid)}
                            startEditing={block.id === justAddedId}
                            onStarted={() => setJustAddedId(null)}
                            onCopyAnchor={() => {
                              const text = buildBlockAnchor(productLine.entities, productLine.id, productLine.name, entity.id, block.id);
                              navigator.clipboard.writeText(text);
                            }}
                          />
                        ))}
                        <AddBlockButton idPrefix={entity.id} onAddBlock={(block) => { setJustAddedId(block.id); addBlock(entity.id, block); }} />
                      </>
                    ) : (
                      <>
                        {isOutcome && outcomeMetric && (
                          <MetricCard key={outcomeMetric.id} metric={outcomeMetric} entityLevel={entity.level} entityId={entity.id} />
                        )}
                        <BlockList entity={entity} />
                      </>
                    )}
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Children grid */}
      <ChildrenGrid key={entity.id} entity={entity} />
    </div>
  );
}
