import { formatMoney, type Delta } from "@/lib/finance-store";
import { Sparkline } from "@/components/finance/Sparkline";
import { Wallet, TrendingUp, Snowflake, CreditCard, Sparkles } from "lucide-react";

interface Props {
  cash: number;
  usable: number;
  broad: number;
  liability: number;
  net: number;
  netSparkline?: number[];
  cashSparkline?: number[];
  usableSparkline?: number[];
  broadSparkline?: number[];
  liabilitySparkline?: number[];
  monthDelta?: Delta | null;
  yearDelta?: Delta | null;
  snapshotCount?: number;
}

// Format a Delta as "±¥X (±X.X%)" using the existing formatMoney helper.
function formatDelta(d: Delta): string {
  const pctSign = d.percent >= 0 ? "+" : "−";
  const pct = Math.abs(d.percent * 100).toFixed(1);
  const money = formatMoney(Math.abs(d.absolute));
  const sign = d.absolute >= 0 ? "+" : "−";
  return `${sign}${money} (${pctSign}${pct}%)`;
}

export function SummaryCards({
  cash,
  usable,
  broad,
  liability,
  net,
  netSparkline,
  cashSparkline,
  usableSparkline,
  broadSparkline,
  liabilitySparkline,
  monthDelta,
  yearDelta,
  snapshotCount,
}: Props) {
  const hasNetSpark = (netSparkline?.length ?? 0) >= 2;
  const bothDeltas = monthDelta && yearDelta;
  // "积累中" banner only when we have fewer than 2 snapshots AND deltas are null.
  const showAccumulating = !bothDeltas && typeof snapshotCount === "number" && snapshotCount < 2;
  const accumulatingN = showAccumulating ? Math.max(1, 2 - (snapshotCount ?? 0)) : 0;

  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
      <div
        className="lg:col-span-5 rounded-2xl p-6 relative overflow-hidden border border-white/40"
        style={{
          background: "var(--gradient-net)",
          boxShadow: "var(--shadow-soft)",
          color: "oklch(0.22 0.06 240)",
        }}
      >
        <div className="flex items-center gap-2 text-sm opacity-70">
          <Sparkles className="w-4 h-4" />
          净资产
        </div>
        <div className="mt-2 text-4xl md:text-5xl font-semibold tracking-tight">
          {formatMoney(net)}
        </div>

        {bothDeltas && (
          <div className="mt-2 text-sm opacity-80">
            <span
              style={{
                color: monthDelta!.absolute >= 0 ? "var(--cat-cash)" : "var(--cat-liability)",
              }}
            >
              本月 {formatDelta(monthDelta!)}
            </span>
            <span className="opacity-60"> · </span>
            <span
              style={{
                color: yearDelta!.absolute >= 0 ? "var(--cat-cash)" : "var(--cat-liability)",
              }}
            >
              今年 {formatDelta(yearDelta!)}
            </span>
          </div>
        )}
        {showAccumulating && (
          <div className="mt-2 text-sm opacity-60">积累 {accumulatingN} 天后可见</div>
        )}

        <div className="mt-3 text-sm opacity-65">
          广义资产 {formatMoney(broad)} − 负债 {formatMoney(liability)}
        </div>

        {hasNetSpark && (
          <div className="absolute top-4 right-4 opacity-50 pointer-events-none">
            <Sparkline data={netSparkline!} width={128} height={64} color="currentColor" />
          </div>
        )}
        <div className="absolute -right-12 -top-12 w-48 h-48 rounded-full bg-white/40 blur-2xl" />
      </div>

      <Stat
        icon={Wallet}
        label="现金总额"
        value={cash}
        tone="var(--cat-cash)"
        sparkline={cashSparkline}
      />
      <Stat
        icon={TrendingUp}
        label="可动用资产"
        value={usable}
        tone="var(--cat-investment)"
        hint="现金 + 投资"
        sparkline={usableSparkline}
      />
      <Stat
        icon={Snowflake}
        label="广义资产"
        value={broad}
        tone="var(--cat-frozen)"
        hint="含冻结"
        sparkline={broadSparkline}
      />
      <Stat
        icon={CreditCard}
        label="负债"
        value={liability}
        tone="var(--cat-liability)"
        sparkline={liabilitySparkline}
      />
      <Stat
        icon={Sparkles}
        label="净资产"
        value={net}
        tone="var(--cat-net)"
        sparkline={netSparkline}
      />
    </div>
  );
}

function Stat({
  icon: Icon,
  label,
  value,
  tone,
  hint,
  sparkline,
}: {
  icon: typeof Wallet;
  label: string;
  value: number;
  tone: string;
  hint?: string;
  sparkline?: number[];
}) {
  const hasSpark = (sparkline?.length ?? 0) >= 2;
  return (
    <div
      className="rounded-xl p-4 bg-card border border-border relative overflow-hidden"
      style={{ boxShadow: "var(--shadow-soft)", background: "var(--gradient-card)" }}
    >
      <div className="flex items-center justify-between">
        <span className="text-xs text-muted-foreground">{label}</span>
        <span
          className="w-7 h-7 rounded-lg flex items-center justify-center"
          style={{ background: `color-mix(in oklab, ${tone} 14%, transparent)`, color: tone }}
        >
          <Icon className="w-4 h-4" />
        </span>
      </div>
      <div className="mt-3 text-xl font-semibold tracking-tight text-foreground">
        {formatMoney(value)}
      </div>
      {hint && <div className="mt-1 text-[11px] text-muted-foreground">{hint}</div>}
      {hasSpark && (
        <div
          className="absolute bottom-3 right-3 opacity-60 pointer-events-none"
          style={{ color: tone }}
        >
          <Sparkline data={sparkline!} width={64} height={32} color="currentColor" />
        </div>
      )}
    </div>
  );
}
