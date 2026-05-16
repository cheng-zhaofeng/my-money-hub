import { createFileRoute, Link } from "@tanstack/react-router";
import {
  summarize,
  calcDelta,
  extractSeries,
  diffSnapshots,
  type Category,
  type DailySnapshot,
  type Item,
  type SnapshotItem,
  type SummaryKey,
} from "@/lib/finance-store";
import { SummaryCards } from "@/components/finance/SummaryCards";
import { TrendChart } from "@/components/finance/TrendChart";
import { ComparisonPanel } from "@/components/finance/ComparisonPanel";
import { Button } from "@/components/ui/button";
import { ArrowLeft, FlaskConical } from "lucide-react";

export const Route = createFileRoute("/preview")({
  component: PreviewPage,
  head: () => ({
    meta: [
      { title: "预览 · 历史趋势（模拟数据）" },
      { name: "description", content: "使用 mock 数据预览 historical-snapshots 的完整效果" },
    ],
  }),
});

// ---- Mock data generator ----

// Template "accounts" across the 4 fixed categories.
// Each template item has a base CNY value and a random-walk volatility.
// Some items have birth/death days to demo added/removed behavior in diff.
interface Template {
  id: string;
  name: string;
  category: Category;
  base: number; // starting CNY value at day 0
  drift: number; // per-day drift (positive = growing)
  vol: number; // per-day volatility (std dev)
  bornOn?: number; // day index (0 = oldest)
  diedOn?: number; // day index at which item disappears
}

const DAYS = 60;
const TEMPLATES: Template[] = [
  { id: "wx", name: "微信", category: "cash", base: 4800, drift: -5, vol: 80 },
  { id: "alipay", name: "支付宝", category: "cash", base: 12500, drift: -10, vol: 150 },
  { id: "boc", name: "中国银行", category: "cash", base: 68000, drift: 120, vol: 300 },
  {
    id: "us-broker",
    name: "美股券商",
    category: "investment",
    base: 430000,
    drift: 450,
    vol: 3500,
  },
  { id: "crypto", name: "加密货币", category: "investment", base: 85000, drift: 100, vol: 2200 },
  { id: "ashare", name: "A 股", category: "investment", base: 0, drift: 80, vol: 600, bornOn: 30 },
  { id: "gjj", name: "公积金", category: "frozen", base: 62000, drift: 45, vol: 0 },
  {
    id: "rent-deposit",
    name: "房屋押金",
    category: "frozen",
    base: 12000,
    drift: 0,
    vol: 0,
    diedOn: 45,
  },
  { id: "cc", name: "信用卡", category: "liability", base: 8600, drift: 20, vol: 400 },
];

function seededRand(seed: number) {
  // Mulberry32 — tiny deterministic PRNG so every visit shows the same chart.
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = t;
    r = Math.imul(r ^ (r >>> 15), r | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function dateOffset(now: Date, offsetDays: number): string {
  const d = new Date(now);
  d.setDate(d.getDate() - offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function buildMockSnapshots(): DailySnapshot[] {
  const now = new Date();
  const rand = seededRand(20250510);
  const snapshots: DailySnapshot[] = [];

  // Precompute each template's daily values via random walk.
  const walks: Record<string, number[]> = {};
  for (const t of TEMPLATES) {
    const vals: number[] = [];
    let v = t.base;
    for (let i = 0; i < DAYS; i++) {
      const born = t.bornOn !== undefined && i < t.bornOn;
      const dead = t.diedOn !== undefined && i >= t.diedOn;
      if (born || dead) {
        vals.push(NaN);
        continue;
      }
      // Gaussian-ish noise via two-uniform trick
      const noise = (rand() - 0.5 + rand() - 0.5) * t.vol;
      v = Math.max(0, v + t.drift + noise);
      vals.push(Math.round(v));
    }
    walks[t.id] = vals;
  }

  for (let i = 0; i < DAYS; i++) {
    const dayIdx = DAYS - 1 - i; // oldest first
    const date = dateOffset(now, dayIdx);
    const items: SnapshotItem[] = [];
    for (const t of TEMPLATES) {
      const v = walks[t.id][DAYS - 1 - dayIdx];
      if (Number.isNaN(v)) continue;
      items.push({
        id: t.id,
        name: t.name,
        category: t.category,
        cnyAmount: v,
        parentId: undefined,
      });
    }
    // Compute summary directly from the mock CNY amounts
    // (skip the useFinance path; mimic what summarize() would do).
    const sumByCat = (cat: Category) =>
      items.filter((x) => x.category === cat).reduce((s, x) => s + x.cnyAmount, 0);
    const cash = sumByCat("cash");
    const investment = sumByCat("investment");
    const frozen = sumByCat("frozen");
    const liability = sumByCat("liability");
    const usable = cash + investment;
    const broad = cash + investment + frozen;
    const net = broad - liability;

    snapshots.push({
      date,
      capturedAt: Date.now() - dayIdx * 86_400_000,
      summary: { cash, investment, frozen, liability, usable, broad, net },
      items,
    });
  }

  return snapshots;
}

// Convert the latest mock snapshot back to "live items" shape so SummaryCards
// can compute current summary identically to production.
function snapshotToLiveItems(snap: DailySnapshot): Item[] {
  return snap.items.map((si) => ({
    id: si.id,
    category: si.category,
    name: si.name,
    amount: si.cnyAmount,
    currency: "CNY" as const,
    updatedAt: snap.capturedAt,
    parentId: si.parentId,
  }));
}

// ---- Page ----

function PreviewPage() {
  const snapshots = buildMockSnapshots();
  const latest = snapshots[snapshots.length - 1];
  const liveItems = snapshotToLiveItems(latest);
  const s = summarize(liveItems, { USD_CNY: 7.2, HKD_CNY: 0.92 });

  const sparklineFor = (key: SummaryKey): number[] =>
    extractSeries(snapshots, key, "30d").map((p) => p.value);
  const deltaSince = (cutoff: "month" | "year") => calcDelta(snapshots, "net", cutoff);
  const seriesFor = (key: SummaryKey, range: "7d" | "30d" | "90d" | "1y" | "all") =>
    extractSeries(snapshots, key, range);
  const diff = (dateA: string, dateB: string) => {
    if (dateA === dateB) return null;
    const a = snapshots.find((x) => x.date === dateA);
    const b = snapshots.find((x) => x.date === dateB);
    if (!a || !b) return null;
    return diffSnapshots(a, b);
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-6xl px-4 md:px-8 py-8 md:py-12">
        <header className="mb-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link to="/">
              <Button variant="ghost" size="sm">
                <ArrowLeft className="w-4 h-4" /> 返回
              </Button>
            </Link>
            <div>
              <h1 className="text-2xl md:text-3xl font-semibold tracking-tight text-foreground flex items-center gap-2">
                <FlaskConical className="w-6 h-6 text-muted-foreground" />
                历史趋势预览
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                使用 60 天模拟数据展示效果 · 不影响你的真实数据
              </p>
            </div>
          </div>
        </header>

        <div
          className="mb-6 rounded-xl border border-dashed border-border bg-card/40 p-4 text-xs text-muted-foreground"
          role="note"
        >
          <div className="font-medium text-foreground mb-1">ℹ️ 模拟数据说明</div>
          <ul className="list-disc pl-5 space-y-0.5">
            <li>生成了最近 60 天的快照，每日随机游走产生真实波动</li>
            <li>
              中途新增了「A 股」（第 30 天）、删除了「房屋押金」（第 45
              天），用于演示对比视图里的「新增 / 已删除」分组
            </li>
            <li>数据仅存在于当前页面内存中，刷新后重新生成，不会写入 localStorage</li>
          </ul>
        </div>

        <SummaryCards
          cash={s.cash}
          usable={s.usable}
          broad={s.broad}
          liability={s.liability}
          net={s.net}
          netSparkline={sparklineFor("net")}
          cashSparkline={sparklineFor("cash")}
          usableSparkline={sparklineFor("usable")}
          broadSparkline={sparklineFor("broad")}
          liabilitySparkline={sparklineFor("liability")}
          monthDelta={deltaSince("month")}
          yearDelta={deltaSince("year")}
          snapshotCount={snapshots.length}
        />

        <div className="mt-8 space-y-6">
          <TrendChart snapshots={snapshots} seriesFor={seriesFor} />
          <ComparisonPanel snapshots={snapshots} diff={diff} />
        </div>
      </div>
    </div>
  );
}
