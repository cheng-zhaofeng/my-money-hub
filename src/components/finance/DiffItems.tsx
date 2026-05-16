import { formatMoney, type ItemChange } from "@/lib/finance-store";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useState } from "react";
import { ItemIcon } from "./ItemIcon";

interface DiffItemsProps {
  itemChanges: ItemChange[];
}

function signed(n: number): string {
  const sign = n > 0 ? "+" : n < 0 ? "−" : "";
  return sign + formatMoney(Math.abs(n));
}

function sortByAbsDeltaDesc(a: ItemChange, b: ItemChange) {
  return Math.abs(b.delta) - Math.abs(a.delta);
}

function ChangeRow({ c }: { c: ItemChange }) {
  const tone =
    c.delta > 0
      ? "var(--cat-cash)"
      : c.delta < 0
        ? "var(--cat-liability)"
        : "var(--muted-foreground)";
  return (
    <div className="flex items-center justify-between px-2 py-2 border-b border-border/60 last:border-b-0">
      <div className="flex items-center gap-2 min-w-0">
        <ItemIcon name={c.name} category={c.category} icon={undefined} size={20} />
        <span className="truncate text-foreground">{c.name}</span>
      </div>
      <div className="flex items-center gap-3 text-sm tabular-nums">
        <span className="text-muted-foreground">
          {formatMoney(c.before)} → {formatMoney(c.after)}
        </span>
        <span className="font-semibold" style={{ color: tone }}>
          {signed(c.delta)}
        </span>
      </div>
    </div>
  );
}

function Group({
  title,
  rows,
  defaultOpen,
}: {
  title: string;
  rows: ItemChange[];
  defaultOpen: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger className="flex w-full items-center gap-2 px-2 py-2 text-sm font-medium text-foreground hover:bg-accent/40 rounded">
        {open ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
        <span>
          {title} ({rows.length})
        </span>
      </CollapsibleTrigger>
      <CollapsibleContent>
        {rows.length === 0 ? (
          <div className="px-2 py-3 text-sm text-muted-foreground">此次对比没有已删除项</div>
        ) : (
          <div className="rounded-lg border border-border bg-card/60">
            {rows.map((c) => (
              <ChangeRow key={c.id} c={c} />
            ))}
          </div>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}

export function DiffItems({ itemChanges }: DiffItemsProps) {
  const added = itemChanges.filter((c) => c.kind === "added").sort(sortByAbsDeltaDesc);
  const changed = itemChanges.filter((c) => c.kind === "changed").sort(sortByAbsDeltaDesc);
  const removed = itemChanges.filter((c) => c.kind === "removed").sort(sortByAbsDeltaDesc);

  return (
    <div className="space-y-3">
      <Group title="新增" rows={added} defaultOpen />
      <Group title="变化" rows={changed} defaultOpen />
      {/* removed group is ALWAYS rendered and defaults to collapsed (decision 4) */}
      <Group title="已删除" rows={removed} defaultOpen={false} />
    </div>
  );
}
