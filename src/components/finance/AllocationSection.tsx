import { ReactNode, useEffect, useMemo, useState } from "react";
import {
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  Treemap,
} from "recharts";
import { AlertTriangle } from "lucide-react";
import {
  buildTree,
  calcItemTotal,
  CATEGORY_META,
  ExchangeRates,
  formatMoney,
  Item,
  summarize,
} from "@/lib/finance-store";
import { AllocationTarget, useAllocationTarget } from "@/lib/allocation-target";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Slider } from "@/components/ui/slider";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface Props {
  items: Item[];
  rates: ExchangeRates;
}

// Roots of the asset tree used by the Treemap view (liability excluded).
// Kept as a dedicated shape so subviews don't need to re-run buildTree.
interface AssetRoot {
  id: string;
  name: string;
  category: Item["category"];
  cny: number; // calcItemTotal(root, rates) — includes children
}

// AllocationSection — Roadmap P0-B card with three tabs:
//   category · treemap · target
// Derives data once from useFinance outputs and forwards through props.
export function AllocationSection({ items, rates }: Props) {
  const derived = useMemo(() => {
    const s = summarize(items, rates);
    const roots = buildTree(items);
    const assetRoots: AssetRoot[] = roots
      .filter((r) => r.category !== "liability")
      .map((r) => ({
        id: r.id,
        name: r.name,
        category: r.category,
        cny: calcItemTotal(r, rates),
      }));
    return {
      catTotals: { cash: s.cash, investment: s.investment, frozen: s.frozen },
      liability: s.liability,
      assetBase: s.broad,
      assetRoots,
    };
  }, [items, rates]);

  const { catTotals, liability, assetBase, assetRoots } = derived;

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
            <div className="font-semibold text-foreground">资产配置分析</div>
            <div className="text-xs text-muted-foreground">看清资金集中在哪里 · 对齐目标配比</div>
          </div>
        </div>
      </div>

      <div className="p-5">
        <Tabs defaultValue="category">
          <TabsList>
            <TabsTrigger value="category">分类占比</TabsTrigger>
            <TabsTrigger value="treemap">项目 Treemap</TabsTrigger>
            <TabsTrigger value="target">目标 vs 实际</TabsTrigger>
          </TabsList>

          <TabsContent value="category">
            <CategoryShareView catTotals={catTotals} liability={liability} assetBase={assetBase} />
          </TabsContent>

          <TabsContent value="treemap">
            <ItemTreemapView assetRoots={assetRoots} assetBase={assetBase} />
          </TabsContent>

          <TabsContent value="target">
            <TargetCompareView catTotals={catTotals} assetBase={assetBase} />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

// ---------- Shared helpers ----------

function EmptyState({ children }: { children: ReactNode }) {
  return <div className="py-12 text-center text-sm text-muted-foreground">{children}</div>;
}

// 1-decimal percent. Always non-negative output — sign is applied explicitly
// by callers that need to distinguish over/under allocation.
function formatPercent(n: number): string {
  const safe = Number.isFinite(n) ? Math.abs(n) : 0;
  return `${safe.toFixed(1)}%`;
}

// ---------- Subviews (filled in by later tasks) ----------

interface CategoryShareViewProps {
  catTotals: { cash: number; investment: number; frozen: number };
  liability: number;
  assetBase: number;
}

interface ShareDatum {
  key: "cash" | "investment" | "frozen";
  label: string;
  value: number;
  tone: string;
}

function CategoryShareView({ catTotals, liability, assetBase }: CategoryShareViewProps) {
  const data: ShareDatum[] = [
    {
      key: "cash",
      label: CATEGORY_META.cash.label,
      value: catTotals.cash,
      tone: CATEGORY_META.cash.tone,
    },
    {
      key: "investment",
      label: CATEGORY_META.investment.label,
      value: catTotals.investment,
      tone: CATEGORY_META.investment.tone,
    },
    {
      key: "frozen",
      label: CATEGORY_META.frozen.label,
      value: catTotals.frozen,
      tone: CATEGORY_META.frozen.tone,
    },
  ];

  if (assetBase <= 0 && liability <= 0) {
    return <EmptyState>暂无资产数据，先去添加几项吧</EmptyState>;
  }

  if (assetBase <= 0) {
    return (
      <div className="space-y-4">
        <EmptyState>当前仅有负债，暂无资产占比可展示</EmptyState>
        <LiabilityLine liability={liability} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5 md:flex-row md:items-center">
      <div className="h-[280px] w-full md:w-1/2">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="label"
              innerRadius="55%"
              outerRadius="80%"
              paddingAngle={2}
              labelLine={false}
              stroke="var(--background)"
            >
              {data.map((d) => (
                <Cell key={d.key} fill={d.tone} />
              ))}
            </Pie>
            <RechartsTooltip
              content={({ active, payload }) => {
                if (!active || !payload || payload.length === 0) return null;
                const row = payload[0].payload as ShareDatum;
                const pct = assetBase > 0 ? (row.value / assetBase) * 100 : 0;
                return (
                  <div className="rounded-md border border-border bg-popover px-3 py-2 text-xs shadow-md">
                    <div className="font-medium text-foreground">{row.label}</div>
                    <div className="tabular-nums text-muted-foreground">
                      {formatMoney(row.value)} · {formatPercent(pct)}
                    </div>
                  </div>
                );
              }}
            />
          </PieChart>
        </ResponsiveContainer>
      </div>

      <div className="flex-1 space-y-2">
        {data.map((d) => {
          const pct = assetBase > 0 ? (d.value / assetBase) * 100 : 0;
          return (
            <div key={d.key} className="flex items-center gap-3 text-sm">
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: d.tone }} />
              <span className="text-foreground w-12">{d.label}</span>
              <span className="text-muted-foreground tabular-nums flex-1">
                {formatMoney(d.value)}
              </span>
              <span className="tabular-nums font-medium" style={{ color: d.tone }}>
                {formatPercent(pct)}
              </span>
            </div>
          );
        })}

        <LiabilityLine liability={liability} />
      </div>
    </div>
  );
}

function LiabilityLine({ liability }: { liability: number }) {
  return (
    <div className="pt-2 mt-2 border-t border-border text-xs text-muted-foreground">
      总负债：
      <span className="tabular-nums font-medium" style={{ color: CATEGORY_META.liability.tone }}>
        {formatMoney(liability)}
      </span>
      <span className="ml-2">· 占比基数不含负债</span>
    </div>
  );
}

interface ItemTreemapViewProps {
  assetRoots: AssetRoot[];
  assetBase: number;
}

const CONCENTRATION_THRESHOLD = 0.2;

interface TreemapDatum {
  name: string;
  size: number;
  category: Item["category"];
  tone: string;
  percent: number;
}

function ItemTreemapView({ assetRoots, assetBase }: ItemTreemapViewProps) {
  const data = useMemo<TreemapDatum[]>(() => {
    if (assetBase <= 0) return [];
    return assetRoots
      .filter((r) => r.cny > 0)
      .map((r) => ({
        name: r.name,
        size: r.cny,
        category: r.category,
        tone: CATEGORY_META[r.category].tone,
        percent: r.cny / assetBase,
      }));
  }, [assetRoots, assetBase]);

  const hot = data.filter((d) => d.percent > CONCENTRATION_THRESHOLD);

  if (assetBase <= 0 || data.length === 0) {
    return <EmptyState>暂无资产数据，先去添加几项吧</EmptyState>;
  }

  return (
    <div className="space-y-3">
      {hot.length > 0 && (
        <div
          className="flex items-start gap-2 rounded-md border px-3 py-2 text-xs"
          style={{
            borderColor: "color-mix(in oklab, var(--destructive) 40%, transparent)",
            background: "color-mix(in oklab, var(--destructive) 8%, transparent)",
            color: "var(--destructive)",
          }}
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="leading-relaxed">
            以下项目占比超过 20%：
            <span className="font-medium">{hot.map((h) => h.name).join("、")}</span>
            ，资产集中度较高
          </div>
        </div>
      )}

      <div className="h-[320px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <Treemap
            data={data}
            dataKey="size"
            aspectRatio={4 / 3}
            stroke="var(--background)"
            isAnimationActive={false}
            content={<TreemapCell />}
          >
            <RechartsTooltip
              content={({ active, payload }) => {
                if (!active || !payload || payload.length === 0) return null;
                const row = payload[0].payload as TreemapDatum;
                return (
                  <div className="rounded-md border border-border bg-popover px-3 py-2 text-xs shadow-md">
                    <div className="font-medium text-foreground">{row.name}</div>
                    <div className="text-muted-foreground">
                      {CATEGORY_META[row.category].label} · {formatMoney(row.size)} ·{" "}
                      {formatPercent(row.percent * 100)}
                    </div>
                  </div>
                );
              }}
            />
          </Treemap>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

// Custom renderer for recharts Treemap cells.
// recharts passes x / y / width / height / payload (the datum) at render time.
interface TreemapCellProps {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  name?: string;
  payload?: TreemapDatum;
  // recharts may spread the datum fields onto props directly; keep them optional.
  tone?: string;
  percent?: number;
}

function TreemapCell(props: TreemapCellProps) {
  const { x = 0, y = 0, width = 0, height = 0, name } = props;
  // recharts passes flattened datum fields as own props; fall back to payload when shape differs.
  const tone = props.tone ?? props.payload?.tone ?? CATEGORY_META.cash.tone;
  const percent = props.percent ?? props.payload?.percent ?? 0;
  const isHot = percent > CONCENTRATION_THRESHOLD;
  const showText = width > 60 && height > 28;

  return (
    <g>
      <rect
        x={x}
        y={y}
        width={width}
        height={height}
        fill={tone}
        stroke={isHot ? "var(--destructive)" : "var(--background)"}
        strokeWidth={isHot ? 2 : 1}
      />
      {showText && (
        <>
          <text x={x + 8} y={y + 18} fill="var(--background)" fontSize={12} fontWeight={600}>
            {name}
          </text>
          <text x={x + 8} y={y + 34} fill="var(--background)" fontSize={11} opacity={0.85}>
            {formatPercent(percent * 100)}
          </text>
        </>
      )}
    </g>
  );
}

interface TargetCompareViewProps {
  catTotals: { cash: number; investment: number; frozen: number };
  assetBase: number;
}

type TargetKey = keyof AllocationTarget;
const TARGET_ORDER: TargetKey[] = ["investment", "cash", "frozen"];

function TargetCompareView({ catTotals, assetBase }: TargetCompareViewProps) {
  const [target, setTarget] = useAllocationTarget();
  const [editOpen, setEditOpen] = useState(false);

  const rows = TARGET_ORDER.map((cat) => {
    const actualPct = assetBase > 0 ? (catTotals[cat] / assetBase) * 100 : 0;
    const targetPct = target[cat];
    return {
      cat,
      label: CATEGORY_META[cat].label,
      tone: CATEGORY_META[cat].tone,
      targetPct,
      actualPct,
      deviation: actualPct - targetPct,
    };
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-xs text-muted-foreground">
          目标 = 你希望的配比，实际 = 当前持仓占资产基数的比例
        </p>
        <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
          编辑目标
        </Button>
      </div>

      <div className="space-y-3">
        {rows.map((row) => {
          const deviationColor =
            row.deviation > 0.05
              ? CATEGORY_META.investment.tone
              : row.deviation < -0.05
                ? CATEGORY_META.liability.tone
                : "var(--muted-foreground)";
          const sign = row.deviation >= 0 ? "+" : "−";
          return (
            <div key={row.cat} className="flex items-center gap-3 text-sm">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ background: row.tone }}
              />
              <span className="text-foreground w-12 shrink-0">{row.label}</span>
              <span className="text-muted-foreground tabular-nums w-16 shrink-0">
                目标 {row.targetPct}%
              </span>
              <Progress
                value={Math.max(0, Math.min(100, row.actualPct))}
                className="flex-1"
                style={{ "--progress-color": row.tone } as React.CSSProperties}
              />
              <span className="tabular-nums w-20 text-right shrink-0 text-foreground">
                实际 {formatPercent(row.actualPct)}
              </span>
              <span
                className="tabular-nums w-20 text-right shrink-0 font-medium"
                style={{ color: deviationColor }}
              >
                {sign}
                {formatPercent(row.deviation)}
              </span>
            </div>
          );
        })}
      </div>

      <p className="text-xs text-muted-foreground pt-2 border-t border-border">
        负债不参与目标配置
      </p>

      <TargetEditDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        target={target}
        onSave={setTarget}
      />
    </div>
  );
}

interface TargetEditDialogProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  target: AllocationTarget;
  onSave: (t: AllocationTarget) => void;
}

function TargetEditDialog({ open, onOpenChange, target, onSave }: TargetEditDialogProps) {
  const [draft, setDraft] = useState<AllocationTarget>(target);

  // Re-seed draft every time the dialog reopens so "取消" cleanly discards edits.
  useEffect(() => {
    if (open) setDraft(target);
  }, [open, target]);

  const sum = draft.investment + draft.cash + draft.frozen;
  const valid = sum === 100;

  const updateField = (key: TargetKey, value: number) => {
    const clamped = Math.max(0, Math.min(100, Math.trunc(Number.isFinite(value) ? value : 0)));
    setDraft((prev) => ({ ...prev, [key]: clamped }));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>编辑目标配置</DialogTitle>
        </DialogHeader>

        <div className="space-y-5 py-2">
          {TARGET_ORDER.map((key) => (
            <div key={key} className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="flex items-center gap-2">
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ background: CATEGORY_META[key].tone }}
                  />
                  {CATEGORY_META[key].label}
                </Label>
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    value={draft[key]}
                    onChange={(e) => updateField(key, Number(e.target.value))}
                    className="w-20 text-right tabular-nums"
                  />
                  <span className="text-sm text-muted-foreground">%</span>
                </div>
              </div>
              <Slider
                min={0}
                max={100}
                step={1}
                value={[draft[key]]}
                onValueChange={([v]) => updateField(key, v)}
              />
            </div>
          ))}

          <div className="flex items-center justify-between pt-2 border-t border-border">
            <span className="text-sm text-muted-foreground">合计</span>
            <span
              className="tabular-nums font-semibold"
              style={{ color: valid ? "var(--foreground)" : "var(--destructive)" }}
            >
              {sum}%
            </span>
          </div>
          {!valid && (
            <p className="text-xs" style={{ color: "var(--destructive)" }}>
              三项之和必须为 100%
            </p>
          )}
          <p className="text-xs text-muted-foreground">负债不参与目标配置</p>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button
            disabled={!valid}
            onClick={() => {
              onSave(draft);
              onOpenChange(false);
            }}
          >
            保存
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// Only AllocationSection is part of the public API. Helpers stay file-local.
