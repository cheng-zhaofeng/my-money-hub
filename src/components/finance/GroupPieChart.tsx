import { useMemo, useState } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip as RechartsTooltip } from "recharts";
import {
  CATEGORY_META,
  formatMoney,
  type Category,
  type ExchangeRates,
  type Item,
} from "@/lib/finance-store";
import {
  rollupGroupLeaves,
  rollupGroups,
  type GroupLeaf,
  type GroupSlice,
} from "@/lib/item-groups";
import { ItemIcon } from "./ItemIcon";

interface Props {
  category: Category;
  items: Item[]; // ROOT items for this category
  rates: ExchangeRates;
}

/**
 * 饼图面板 — 双层视图。
 *
 * 顶层：该分类下各「分组」的占比（与 GroupBreakdown 的数据一致）。
 * 点击某个分组 → 饼图聚焦展示组内聚合后的项目占比：
 *   - 同一品牌（如 Bitcoin）在多个账户中持有 → 合并为一块饼
 *   - 命中 Icon 的按品牌合并；未命中的按 trim + lowercase 后的项目名合并
 *
 * 单分组或空分组时不渲染，避免噪音。
 */
export function GroupPieChart({ category, items, rates }: Props) {
  const groupSlices = useMemo(() => rollupGroups(items, rates), [items, rates]);
  const [focus, setFocus] = useState<string | null>(null);

  const meta = CATEGORY_META[category];
  const total = groupSlices.reduce((s, g) => s + g.totalCNY, 0);

  // Auto-reset the focused group if it disappeared (e.g. after deletion).
  const activeSlice = focus ? groupSlices.find((s) => s.group === focus) : null;

  const leaves = useMemo<GroupLeaf[]>(() => {
    if (!activeSlice) return [];
    return rollupGroupLeaves(activeSlice.items, rates);
  }, [activeSlice, rates]);

  if (groupSlices.length === 0 || total <= 0) return null;

  const showLeaves = activeSlice && leaves.length > 0;
  const chartData = showLeaves
    ? leaves.map((l, idx) => ({ ...l, fill: shadeFrom(meta.tone, idx, leaves.length) }))
    : groupSlices.map((g, idx) => ({
        ...g,
        fill: shadeFrom(meta.tone, idx, groupSlices.length),
      }));
  const chartTotal = showLeaves ? activeSlice.totalCNY : total;

  return (
    <div
      className="border-t border-border px-5 py-4"
      style={{ background: `color-mix(in oklab, ${meta.tone} 3%, transparent)` }}
    >
      <div className="flex items-center justify-between mb-3">
        <div className="text-xs font-medium text-muted-foreground">
          {showLeaves ? (
            <button
              type="button"
              onClick={() => setFocus(null)}
              className="hover:text-foreground transition"
            >
              ← 返回分组
            </button>
          ) : (
            "分组占比"
          )}
        </div>
        <div className="text-[11px] text-muted-foreground tabular-nums">
          {showLeaves ? `${activeSlice.group} · ` : ""}
          {formatMoney(chartTotal)}
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center gap-4">
        <div className="h-[180px] w-full sm:w-[180px] shrink-0">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={chartData}
                dataKey="totalCNY"
                nameKey={showLeaves ? "label" : "group"}
                innerRadius={46}
                outerRadius={78}
                paddingAngle={2}
                labelLine={false}
                stroke="var(--card)"
                strokeWidth={2}
                onClick={(entry) => {
                  if (showLeaves) return;
                  const slice = entry as unknown as GroupSlice;
                  setFocus(slice.group);
                }}
              >
                {chartData.map((d, idx) => (
                  <Cell key={idx} fill={d.fill} cursor={showLeaves ? "default" : "pointer"} />
                ))}
              </Pie>
              <RechartsTooltip
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const datum = payload[0].payload as
                    | (GroupSlice & { fill: string })
                    | (GroupLeaf & { fill: string });
                  const name = "group" in datum ? datum.group : datum.label;
                  const pct = chartTotal > 0 ? (datum.totalCNY / chartTotal) * 100 : 0;
                  return (
                    <div className="rounded-md border border-border bg-popover px-3 py-2 text-xs shadow-md">
                      <div className="font-medium text-foreground">{name}</div>
                      <div className="tabular-nums text-muted-foreground">
                        {formatMoney(datum.totalCNY)} · {pct.toFixed(1)}%
                      </div>
                    </div>
                  );
                }}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>

        <div className="flex-1 min-w-0 space-y-1">
          {showLeaves ? (
            <LeafLegend
              leaves={leaves}
              total={chartTotal}
              category={category}
              baseTone={meta.tone}
            />
          ) : (
            <GroupLegend
              slices={groupSlices}
              total={total}
              baseTone={meta.tone}
              onPick={(g) => setFocus(g)}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function GroupLegend({
  slices,
  total,
  baseTone,
  onPick,
}: {
  slices: GroupSlice[];
  total: number;
  baseTone: string;
  onPick: (group: string) => void;
}) {
  return (
    <>
      {slices.map((s, idx) => {
        const pct = total > 0 ? (s.totalCNY / total) * 100 : 0;
        const color = shadeFrom(baseTone, idx, slices.length);
        return (
          <button
            key={s.group}
            type="button"
            onClick={() => onPick(s.group)}
            className="w-full flex items-center gap-2 px-1 py-0.5 rounded hover:bg-accent/60 transition text-left"
            title="点击查看组内明细"
          >
            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: color }} />
            <span className="text-foreground truncate min-w-0 flex-1 text-sm">{s.group}</span>
            <span className="tabular-nums text-muted-foreground text-xs w-12 text-right shrink-0">
              {pct.toFixed(1)}%
            </span>
            <span className="tabular-nums text-foreground text-xs w-20 text-right shrink-0">
              {formatMoney(s.totalCNY)}
            </span>
          </button>
        );
      })}
    </>
  );
}

function LeafLegend({
  leaves,
  total,
  category,
  baseTone,
}: {
  leaves: GroupLeaf[];
  total: number;
  category: Category;
  baseTone: string;
}) {
  return (
    <>
      {leaves.map((l, idx) => {
        const pct = total > 0 ? (l.totalCNY / total) * 100 : 0;
        const color = shadeFrom(baseTone, idx, leaves.length);
        return (
          <div
            key={l.key}
            className="flex items-center gap-2 px-1 py-0.5 text-sm"
            title={
              l.items.length > 1
                ? `${l.items.length} 个账户合并：${l.items.map((i) => i.name).join("、")}`
                : undefined
            }
          >
            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: color }} />
            <ItemIcon name={l.label} category={category} icon={l.iconId} size={18} />
            <span className="text-foreground truncate min-w-0 flex-1">
              {l.label}
              {l.items.length > 1 && (
                <span className="ml-1 text-[10px] text-muted-foreground">
                  · {l.items.length} 账户
                </span>
              )}
            </span>
            <span className="tabular-nums text-muted-foreground text-xs w-12 text-right shrink-0">
              {pct.toFixed(1)}%
            </span>
            <span className="tabular-nums text-foreground text-xs w-20 text-right shrink-0">
              {formatMoney(l.totalCNY)}
            </span>
          </div>
        );
      })}
    </>
  );
}

/**
 * Produce a color by blending the category's base tone toward either
 * neutral grey (for early slices) or near-white (for later slices).
 * Keeps the pie within the category's palette so visual identity stays intact.
 */
function shadeFrom(baseTone: string, index: number, count: number): string {
  if (count <= 1) return baseTone;
  // Ratio ranges 0.30 (bold) → 0.80 (muted). First slice gets the strongest color.
  const ratio = 0.3 + (index / Math.max(1, count - 1)) * 0.5;
  const mixPct = Math.round((1 - ratio) * 100);
  return `color-mix(in oklab, ${baseTone} ${mixPct}%, var(--card))`;
}
