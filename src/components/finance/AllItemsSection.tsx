import {
  CATEGORY_META,
  Category,
  Item,
  ExchangeRates,
  formatMoney,
  calcItemTotal,
  sortByAmount,
  buildTree,
} from "@/lib/finance-store";
import { useState } from "react";
import { ChevronRight, ChevronDown } from "lucide-react";
import { ItemIcon } from "./ItemIcon";

interface Props {
  items: Item[];
  rates: ExchangeRates;
}

export function AllItemsSection({ items, rates }: Props) {
  const tree = buildTree(items);
  const sorted = sortByAmount(tree, rates);
  const total = sorted.reduce((sum, item) => sum + calcItemTotal(item, rates), 0);

  return (
    <div
      className="rounded-xl bg-card border border-border overflow-hidden"
      style={{ boxShadow: "var(--shadow-soft)" }}
    >
      <div
        className="px-5 py-4 flex items-center justify-between border-b border-border"
        style={{ background: "color-mix(in oklab, var(--cat-net) 6%, transparent)" }}
      >
        <div className="flex items-center gap-3">
          <span className="w-2.5 h-2.5 rounded-full" style={{ background: "var(--cat-net)" }} />
          <div>
            <div className="font-semibold text-foreground">全部项目</div>
            <div className="text-xs text-muted-foreground">所有分类汇总一览</div>
          </div>
        </div>
        <div className="text-right">
          <div className="text-[11px] text-muted-foreground">总计 (CNY)</div>
          <div className="font-semibold tabular-nums" style={{ color: "var(--cat-net)" }}>
            {formatMoney(total)}
          </div>
        </div>
      </div>

      <div className="divide-y divide-border">
        {sorted.length === 0 && (
          <div className="px-5 py-8 text-center text-sm text-muted-foreground">暂无项目</div>
        )}
        {sorted.map((item) => (
          <AllTreeRow key={item.id} item={item} depth={0} rates={rates} />
        ))}
      </div>
    </div>
  );
}

function AllTreeRow({ item, depth, rates }: { item: Item; depth: number; rates: ExchangeRates }) {
  const [expanded, setExpanded] = useState(depth < 1);
  const hasChildren = (item.children ?? []).length > 0;
  const totalCNY = calcItemTotal(item, rates);
  const meta = CATEGORY_META[item.category];

  return (
    <>
      <div
        className="flex items-center justify-between hover:bg-accent/30 transition"
        style={{
          paddingLeft: `${20 + depth * 24}px`,
          paddingRight: 20,
          paddingTop: 8,
          paddingBottom: 8,
        }}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {hasChildren ? (
            <button
              onClick={() => setExpanded(!expanded)}
              className="w-5 h-5 flex items-center justify-center text-muted-foreground hover:text-foreground rounded transition"
            >
              {expanded ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
            </button>
          ) : (
            <span className="w-5" />
          )}
          <ItemIcon
            name={item.name}
            category={item.category}
            icon={item.icon}
            size={depth === 0 ? 24 : 20}
          />
          <div className="min-w-0 flex items-center gap-2">
            <span className="font-medium text-foreground truncate text-sm">{item.name}</span>
            <span
              className="text-[10px] px-1.5 py-0.5 rounded-full"
              style={{
                background: `color-mix(in oklab, ${meta.tone} 12%, transparent)`,
                color: meta.tone,
              }}
            >
              {meta.label}
            </span>
          </div>
        </div>
        <div className="text-right shrink-0">
          <span className="font-semibold tabular-nums text-foreground text-sm">
            {formatMoney(item.amount, item.currency)}
          </span>
          {(item.currency !== "CNY" || hasChildren) && (
            <div className="text-[11px] text-muted-foreground tabular-nums">
              ≈ {formatMoney(totalCNY)}
            </div>
          )}
        </div>
      </div>

      {expanded &&
        hasChildren &&
        item.children!.map((child) => (
          <AllTreeRow key={child.id} item={child} depth={depth + 1} rates={rates} />
        ))}
    </>
  );
}
