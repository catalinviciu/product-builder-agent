import { User } from "lucide-react";

/** Who does an activity, a step or a story on the story map. */
export function PersonaLabel({ name }: { name: string }) {
  return (
    <span className="inline-flex max-w-full items-center gap-1 text-[10px] font-medium px-1.5 py-px rounded-md bg-surface-1 border border-border-default text-foreground">
      <User size={10} className="shrink-0 text-muted-foreground" aria-hidden />
      <span className="truncate" title={name}>{name}</span>
    </span>
  );
}
