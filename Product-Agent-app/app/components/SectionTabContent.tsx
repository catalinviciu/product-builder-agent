"use client";

import { useState } from "react";
import { useAppStore } from "@/app/lib/store";
import { useProductLine } from "@/app/lib/hooks/useProductLine";
import { buildBlockAnchor } from "@/app/lib/utils";
import { sectionsOfTab, type SectionTab } from "@/app/lib/solution-tabs";
import type { AccordionBlock, Entity } from "@/app/lib/schemas";
import { AccordionBlockEditor, BlockToolbar } from "./EntityBlocks";
import { MarkdownBlock } from "./MarkdownToolbar";

/** Each decision or question starts with a small heading, so those stand out more than in a folded section. */
const TEXT_CLASS = `max-w-[80ch] [&_h2]:text-foreground [&_h2]:font-semibold [&_h2]:mt-6 [&_h3]:text-foreground [&_h3]:font-semibold
  [&_h3]:mt-5 [&>:first-child]:mt-0`;

/** A solution tab that shows a saved section, such as the story map's decisions, open and at full length. */
export function SectionTabContent({ entity, tab }: { entity: Entity; tab: SectionTab }) {
  return (
    <div className="flex flex-col gap-6">
      {sectionsOfTab(entity, tab).map((block) => <SectionText key={block.id} entity={entity} block={block} />)}
    </div>
  );
}

function SectionText({ entity, block }: { entity: Entity; block: AccordionBlock }) {
  const updateBlock = useAppStore((s) => s.updateBlock);
  const removeBlock = useAppStore((s) => s.removeBlock);
  const productLine = useProductLine();
  const [editing, setEditing] = useState(false);

  if (editing) {
    return (
      <AccordionBlockEditor
        block={block}
        onSave={(updates) => { updateBlock(entity.id, block.id, updates); setEditing(false); }}
        onCancel={() => setEditing(false)}
        labelMaxLength={150}
        contentMaxLength={5000}
      />
    );
  }
  return (
    <div className="relative group/block pr-24">
      <BlockToolbar
        onEdit={() => setEditing(true)}
        onDelete={() => removeBlock(entity.id, block.id)}
        onCopyAnchor={() => {
          navigator.clipboard.writeText(buildBlockAnchor(productLine.entities, productLine.id, productLine.name, entity.id, block.id));
        }}
      />
      <MarkdownBlock content={block.content} className={TEXT_CLASS} />
    </div>
  );
}
