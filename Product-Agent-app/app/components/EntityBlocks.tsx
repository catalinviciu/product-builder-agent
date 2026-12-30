"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import { useClickOutside } from "@/app/lib/hooks/useClickOutside";
import { Pencil, Trash2, Plus, X, Check, Copy, Quote } from "lucide-react";
import { cn, buildBlockAnchor, getSectionPreview } from "@/app/lib/utils";
import type { Entity, Block, AccordionBlock, PillsBlock, QuoteBlock } from "@/app/lib/schemas";
import { starterHint } from "@/app/lib/schemas";
import { sectionTabOf } from "@/app/lib/solution-tabs";
import { useKeepDraft } from "@/app/lib/hooks/useKeepDraft";
import { useAppStore } from "@/app/lib/store";
import { useProductLine } from "@/app/lib/hooks/useProductLine";
import { TooltipProvider, Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import { MarkdownBlock, MarkdownToolbar } from "./MarkdownToolbar";
import { AccordionSection } from "./AccordionSection";
import { Pills } from "./Pills";
import { EditableText } from "./EditableText";

// ── Block toolbar ─────────────────────────────────────────────────────────

export function BlockToolbar({ onEdit, onDelete, onCopyAnchor, canDelete = true }: { onEdit: () => void; onDelete: () => void; onCopyAnchor?: () => void; canDelete?: boolean }) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    onCopyAnchor?.();
    setCopied(true);
    setTimeout(() => setCopied(false), 3000);
  };

  return (
    <TooltipProvider delayDuration={300}>
    <div className={cn("absolute top-1 right-1 transition-opacity flex items-center gap-1 z-10", copied ? "opacity-100" : "opacity-0 group-hover/block:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100")}>
      {copied && (
        <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap bg-surface-1 border border-emerald-500/30 rounded-md px-2 py-0.5">
          Copied. Paste it into your coding agent
        </span>
      )}
      {onCopyAnchor && (
        <Tooltip>
          <TooltipTrigger asChild>
            <button onClick={handleCopy} aria-label="Copy a reference to this block" className="cursor-pointer p-1.5 rounded-md bg-surface-hover hover:bg-surface-3 text-muted-foreground hover:text-foreground transition-colors">
              {copied ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
            </button>
          </TooltipTrigger>
          <TooltipContent side="bottom">{copied ? "Copied!" : "Copy a reference to this block"}</TooltipContent>
        </Tooltip>
      )}
      <Tooltip>
        <TooltipTrigger asChild>
          <button onClick={onEdit} aria-label="Edit block" className="cursor-pointer p-1.5 rounded-md bg-surface-hover hover:bg-surface-3 text-muted-foreground hover:text-foreground transition-colors">
            <Pencil size={12} />
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom">Edit block</TooltipContent>
      </Tooltip>
      {canDelete && (
        confirmDelete ? (
          <div className="flex gap-1">
            <button onClick={onDelete} className="cursor-pointer p-1.5 rounded-md bg-destructive-surface hover:bg-destructive-surface-hover text-destructive transition-colors text-[10px] font-medium px-2">
              Delete
            </button>
            <button onClick={() => setConfirmDelete(false)} className="cursor-pointer p-1.5 rounded-md bg-surface-hover hover:bg-surface-3 text-muted-foreground transition-colors text-[10px] px-2">
              Cancel
            </button>
          </div>
        ) : (
          <button onClick={() => setConfirmDelete(true)} aria-label="Delete block" title="Delete block" className="cursor-pointer p-1.5 rounded-md bg-surface-hover hover:bg-surface-3 text-muted-foreground hover:text-destructive transition-colors">
            <Trash2 size={12} />
          </button>
        )
      )}
    </div>
    </TooltipProvider>
  );
}

const NEW_SECTION = "New section";

// ── Block editors ─────────────────────────────────────────────────────────

export function AccordionBlockEditor({ block, onSave, onCancel, labelMaxLength, contentMaxLength }: { block: AccordionBlock; onSave: (b: Partial<AccordionBlock>) => void; onCancel: () => void; labelMaxLength?: number; contentMaxLength?: number }) {
  const [label, setLabel] = useState(block.label);
  const hint = starterHint(block.content);
  const [content, setContent] = useState(hint ? "" : block.content);
  const [showPreview, setShowPreview] = useState(false);
  const contentRef = useRef<HTMLTextAreaElement>(null);
  const updates = { label, content: hint && !content.trim() ? block.content : content };
  const settleDraft = useKeepDraft(updates.label !== block.label || updates.content !== block.content, () => onSave(updates));

  // Auto-resize textarea
  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = el.scrollHeight + "px";
  }, [content]);

  return (
    <div className="rounded-xl border border-border-strong p-4 flex flex-col gap-3 bg-surface-1">
      <div className="flex flex-col gap-0.5">
        <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Section title" autoFocus={block.label === NEW_SECTION} onFocus={(e) => { if (e.target.value === NEW_SECTION) e.target.select(); }}
          {...(labelMaxLength ? { maxLength: labelMaxLength } : {})}
          className="bg-surface-hover border border-border-strong rounded-lg px-3 py-2 text-sm text-foreground focus:outline-none focus:border-border-focus font-semibold" />
        {labelMaxLength && (
          <div className={cn("text-right text-[10px]",
            label.length >= labelMaxLength        ? "text-destructive" :
            label.length >= labelMaxLength * 0.85 ? "text-warning" :
            "text-muted-foreground"
          )}>
            {label.length}/{labelMaxLength}
          </div>
        )}
      </div>
      <div className="flex flex-col gap-0.5">
        <MarkdownToolbar textareaRef={contentRef} draft={content} setDraft={setContent} showPreview={showPreview} setShowPreview={setShowPreview} />
        {showPreview ? (
          <div className="bg-surface-hover border border-border-strong rounded-lg px-3 py-2 min-h-[8rem] max-h-[24rem] overflow-y-auto">
            {content ? <MarkdownBlock content={content} /> : <span className="text-muted-foreground italic text-sm">Nothing to preview</span>}
          </div>
        ) : (
          <textarea ref={contentRef} value={content} onChange={(e) => setContent(e.target.value)} placeholder={hint ?? "Content (markdown)"} autoFocus={!!hint}
            {...(contentMaxLength ? { maxLength: contentMaxLength } : {})}
            className="w-full bg-surface-hover border border-border-strong rounded-lg px-3 py-2 text-sm text-foreground focus:outline-none focus:border-border-focus font-mono min-h-[8rem] max-h-[24rem] overflow-y-auto resize-none" />
        )}
        {contentMaxLength && (
          <div className={cn("text-right text-[10px]",
            content.length >= contentMaxLength        ? "text-destructive" :
            content.length >= contentMaxLength * 0.85 ? "text-warning" :
            "text-muted-foreground"
          )}>
            {content.length}/{contentMaxLength}
          </div>
        )}
      </div>
      <div className="flex gap-2">
        <button onClick={() => { settleDraft(); onSave(updates); }} className="cursor-pointer text-xs px-2.5 py-1 rounded-md bg-surface-3 hover:bg-surface-active text-foreground transition-colors flex items-center gap-1"><Check size={12} /> Save</button>
        <button onClick={() => { settleDraft(); onCancel(); }} className="cursor-pointer text-xs px-2.5 py-1 rounded-md hover:bg-surface-hover text-muted-foreground transition-colors flex items-center gap-1"><X size={12} /> Cancel</button>
      </div>
    </div>
  );
}

export function PillsBlockEditor({ block, onSave, onCancel }: { block: PillsBlock; onSave: (b: Partial<PillsBlock>) => void; onCancel: () => void }) {
  const [items, setItems] = useState(block.items.map((i) => ({ ...i })));
  const settleDraft = useKeepDraft(JSON.stringify(items) !== JSON.stringify(block.items), () => onSave({ items }));
  const updateItem = (idx: number, field: "label" | "value", val: string) => {
    const next = [...items];
    next[idx] = { ...next[idx], [field]: val };
    setItems(next);
  };
  return (
    <div className="rounded-xl border border-border-strong p-4 flex flex-col gap-3 bg-surface-1">
      {items.map((item, i) => (
        <div key={i} className="flex gap-2 items-center">
          <input value={item.label} onChange={(e) => updateItem(i, "label", e.target.value)} placeholder="Label"
            className="bg-surface-hover border border-border-strong rounded-lg px-2 py-1.5 text-xs text-foreground focus:outline-none w-28" />
          <input value={item.value} onChange={(e) => updateItem(i, "value", e.target.value)} placeholder="Value"
            className="bg-surface-hover border border-border-strong rounded-lg px-2 py-1.5 text-xs text-foreground focus:outline-none flex-1" />
          <button onClick={() => setItems(items.filter((_, j) => j !== i))} aria-label="Remove this row" title="Remove this row" className="cursor-pointer p-1 text-muted-foreground hover:text-destructive"><X size={14} /></button>
        </div>
      ))}
      <button onClick={() => setItems([...items, { label: "", value: "" }])} className="cursor-pointer text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"><Plus size={12} /> Add item</button>
      <div className="flex gap-2">
        <button onClick={() => { settleDraft(); onSave({ items }); }} className="cursor-pointer text-xs px-2.5 py-1 rounded-md bg-surface-3 hover:bg-surface-active text-foreground transition-colors flex items-center gap-1"><Check size={12} /> Save</button>
        <button onClick={() => { settleDraft(); onCancel(); }} className="cursor-pointer text-xs px-2.5 py-1 rounded-md hover:bg-surface-hover text-muted-foreground transition-colors flex items-center gap-1"><X size={12} /> Cancel</button>
      </div>
    </div>
  );
}

export function QuoteBlockEditor({ block, onSave, onCancel }: { block: QuoteBlock; onSave: (b: Partial<QuoteBlock>) => void; onCancel: () => void }) {
  const [content, setContent] = useState(block.content);
  const [attribution, setAttribution] = useState(block.attribution || "");
  const settleDraft = useKeepDraft(content !== block.content || attribution !== (block.attribution || ""), () => onSave({ content, attribution: attribution || undefined }));
  return (
    <div className="rounded-xl border border-border-strong p-4 flex flex-col gap-3 bg-surface-1">
      <textarea value={content} onChange={(e) => setContent(e.target.value)} rows={3} placeholder="Quote text"
        className="bg-surface-hover border border-border-strong rounded-lg px-3 py-2 text-sm text-foreground focus:outline-none focus:border-border-focus italic" />
      <input value={attribution} onChange={(e) => setAttribution(e.target.value)} placeholder="Attribution (optional)"
        className="bg-surface-hover border border-border-strong rounded-lg px-3 py-2 text-xs text-foreground focus:outline-none focus:border-border-focus" />
      <div className="flex gap-2">
        <button onClick={() => { settleDraft(); onSave({ content, attribution: attribution || undefined }); }} className="cursor-pointer text-xs px-2.5 py-1 rounded-md bg-surface-3 hover:bg-surface-active text-foreground transition-colors flex items-center gap-1"><Check size={12} /> Save</button>
        <button onClick={() => { settleDraft(); onCancel(); }} className="cursor-pointer text-xs px-2.5 py-1 rounded-md hover:bg-surface-hover text-muted-foreground transition-colors flex items-center gap-1"><X size={12} /> Cancel</button>
      </div>
    </div>
  );
}

// ── Field dropdown (StatusPicker pattern) ────────────────────────────────

// ── Block renderer ────────────────────────────────────────────────────────

export function BlockRenderer({ block, onUpdateBlock, onRemoveBlock, onCopyAnchor, canDeleteBlock = true, startEditing = false, onStarted }: {
  block: Block;
  startEditing?: boolean;
  /** Called once a new block has opened, so it doesn't open again when the builder comes back to this item. */
  onStarted?: () => void;
  onUpdateBlock: (blockId: string, updates: Partial<Block>) => void;
  onRemoveBlock: (blockId: string) => void;
  onCopyAnchor?: () => void;
  canDeleteBlock?: boolean;
}) {
  const [editing, setEditing] = useState(startEditing);

  const [isNew, setIsNew] = useState(startEditing);

  useEffect(() => {
    if (startEditing) onStarted?.();
  }, [startEditing, onStarted]);

  const handleSave = (updates: Partial<Block>) => {
    onUpdateBlock(block.id, updates);
    setIsNew(false);
    setEditing(false);
  };
  // Cancelling a block that was just added takes it away again
  const handleCancel = () => (isNew ? onRemoveBlock(block.id) : setEditing(false));
  const handleDelete = () => onRemoveBlock(block.id);

  if (editing) {
    switch (block.type) {
      case "accordion": return <AccordionBlockEditor block={block} onSave={handleSave} onCancel={handleCancel} labelMaxLength={150} contentMaxLength={5000} />;
      case "pills": return <PillsBlockEditor block={block} onSave={handleSave} onCancel={handleCancel} />;
      case "quote": return <QuoteBlockEditor block={block} onSave={handleSave} onCancel={handleCancel} />;
    }
  }

  return (
    <div className="relative group/block">
      <BlockToolbar onEdit={() => setEditing(true)} onDelete={handleDelete} onCopyAnchor={onCopyAnchor} canDelete={canDeleteBlock} />
      {block.type === "accordion" && (
        <AccordionSection label={block.label} preview={getSectionPreview(block.content)} defaultOpen={block.defaultOpen}>
          <MarkdownBlock content={block.content} />
        </AccordionSection>
      )}
      {/* On touch the buttons always show, so labels and quotes leave room for them */}
      {block.type === "pills" && <div className="pointer-coarse:pr-24"><Pills items={block.items} /></div>}
      {block.type === "quote" && (
        <blockquote className="quote-block text-sm text-foreground/80 italic">
          <div className="flex gap-2 pointer-coarse:pt-6">
            <Quote size={14} className="text-muted-foreground/40 shrink-0 mt-0.5" />
            <div>
              <p>{block.content}</p>
              {block.attribution && <cite className="text-xs text-muted-foreground not-italic block mt-1.5 font-medium">&mdash; {block.attribution}</cite>}
            </div>
          </div>
        </blockquote>
      )}
    </div>
  );
}

// ── Add Block dropdown ────────────────────────────────────────────────────

export function AddBlockButton({ idPrefix, onAddBlock }: { idPrefix: string; onAddBlock: (block: Block) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const handleClickOutside = useCallback(() => setOpen(false), []);
  useClickOutside(ref, handleClickOutside, open);

  const blockTypes: { type: Block["type"]; label: string; description: string }[] = [
    { type: "accordion", label: "Section", description: "A title with text that folds open and closed" },
    { type: "pills", label: "Labels", description: "Short facts side by side, such as Effort: 2 weeks" },
    { type: "quote", label: "Quote", description: "What someone said, and who said it" },
  ];

  const handleAdd = (type: Block["type"]) => {
    const id = `${idPrefix}-b${Date.now()}`;
    let block: Block;
    switch (type) {
      case "accordion": block = { id, type, label: NEW_SECTION, content: "" }; break;
      case "pills": block = { id, type, items: [{ label: "", value: "" }] }; break;
      case "quote": block = { id, type, content: "" }; break;
      default: return;
    }
    onAddBlock(block);
    setOpen(false);
  };

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(!open)}
        className="cursor-pointer flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground px-3 py-2 rounded-lg border border-dashed border-border-default hover:border-border-strong transition-colors w-full justify-center"
      >
        <Plus size={14} /> Add block
      </button>
      {open && (
        <div className="absolute left-0 right-0 bottom-full mb-1 z-20 rounded-lg border border-border-default bg-popover shadow-xl overflow-hidden">
          {blockTypes.map((bt) => (
            <button
              key={bt.type}
              onClick={() => handleAdd(bt.type)}
              className="cursor-pointer flex items-center gap-2 w-full px-3 py-2.5 text-left text-xs text-foreground hover:bg-surface-hover transition-colors"
            >
              <span className="font-medium shrink-0 w-14">{bt.label}</span>
              <span className="text-muted-foreground">{bt.description}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Block list ────────────────────────────────────────────────────────────

export function BlockList({ entity }: { entity: Entity }) {
  const { updateEntity, updateBlock, removeBlock, addBlock } = useAppStore();
  const productLine = useProductLine();
  const currentProductLineId = useAppStore((s) => s.currentProductLineId);
  const [justAddedId, setJustAddedId] = useState<string | null>(null);

  const handleCopyAnchor = (blockId: string) => {
    const text = buildBlockAnchor(productLine.entities, currentProductLineId, productLine.name, entity.id, blockId);
    navigator.clipboard.writeText(text);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="text-[length:var(--text-body)] text-foreground/80 leading-[var(--text-body-leading)]">
        <EditableText
          key={entity.id}
          value={entity.description}
          onSave={(v) => updateEntity(entity.id, { description: v })}
          as="textarea"
          placeholder="Add a description..."
          maxLength={3000}
        />
      </div>
      {/* Some sections of a solution have a tab of their own */}
      {entity.blocks.filter((block) => !sectionTabOf(entity, block)).map((block) => (
        <BlockRenderer
          key={block.id}
          block={block}
          onUpdateBlock={(bid, upd) => updateBlock(entity.id, bid, upd)}
          onRemoveBlock={(bid) => removeBlock(entity.id, bid)}
          onCopyAnchor={() => handleCopyAnchor(block.id)}
          startEditing={block.id === justAddedId}
          onStarted={() => setJustAddedId(null)}
        />
      ))}
      <AddBlockButton idPrefix={entity.id} onAddBlock={(block) => { setJustAddedId(block.id); addBlock(entity.id, block); }} />
    </div>
  );
}

// ── Product Line block list ────────────────────────────────────────────────

export function ProductLineBlockList({ plId, description, onDescriptionSave, blocks }: {
  plId: string;
  description: string;
  onDescriptionSave: (v: string) => void;
  blocks: Block[];
}) {
  const { updateProductLineBlock, removeProductLineBlock, addProductLineBlock } = useAppStore();
  const [justAddedId, setJustAddedId] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-4">
      <div className="text-[length:var(--text-body)] text-foreground/80 leading-[var(--text-body-leading)]">
        <EditableText
          key={plId}
          value={description}
          onSave={onDescriptionSave}
          as="textarea"
          placeholder="Add a description..."
          maxLength={3000}
        />
      </div>
      {blocks.map((block) => (
        <BlockRenderer
          key={block.id}
          block={block}
          onUpdateBlock={(bid, upd) => updateProductLineBlock(plId, bid, upd)}
          onRemoveBlock={(bid) => removeProductLineBlock(plId, bid)}
          startEditing={block.id === justAddedId}
          onStarted={() => setJustAddedId(null)}
        />
      ))}
      <AddBlockButton idPrefix={plId} onAddBlock={(block) => { setJustAddedId(block.id); addProductLineBlock(plId, block); }} />
    </div>
  );
}
