import { useState } from "react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { formatMoney, type DailySnapshot, type Point, type SummaryKey } from "@/lib/finance-store";

type TimeRange = "7d" | "30d" | "90d" | "1y" | "all";

interface TrendChartProps {
  snapshots: DailySnapshot[];
  seriesFor: (key: SummaryKey, range: TimeRange) => Point[];
}

const KEY_OPTIONS: { key: SummaryKey; label: string; tone: string }[] = [
  { key: "net", label: "净资产", tone: "var(--cat-net)" },
  { key: "cash", label: "现金", tone: "var(--cat-cash)" },
  { key: "investment", label: "投资", tone: "var(--cat-investment)" },
  { key: "frozen", label: "冻结", tone: "var(--cat-frozen)" },
  { key: "liability", label: "负债", tone: "var(--cat-liability)" },
  { key: "usable", label: "可动用", tone: "var(--cat-investment)" },
  { key: "broad", label: "广义", tone: "var(--cat-frozen)" },
];

const RANGE_OPTIONS: { value: TimeRange; label: string }[] = [
  { value: "7d", label: "7 天" },
  { value: "30d", label: "30 天" },
  { value: "90d", label: "90 天" },
  { value: "1y", label: "1 年" },
  { value: "all", label: "全部" },
];

export function TrendChart({ snapshots, seriesFor }: TrendChartProps) {
  const [key, setKey] = useState<SummaryKey>("net");
  const [range, setRange] = useState<TimeRange>("30d");

  const keyMeta = KEY_OPTIONS.find((k) => k.key === key)!;

  if (snapshots.length < 2) {
    return (
      <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
        数据至少需要 2 天才能绘制趋势，明天再来吧
      </div>
    );
  }

  const data = seriesFor(key, range);

  return (
    <div className="rounded-xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <select
          value={key}
          onChange={(e) => setKey(e.target.value as SummaryKey)}
          className="h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground"
        >
          {KEY_OPTIONS.map((o) => (
            <option key={o.key} value={o.key}>
              {o.label}
            </option>
          ))}
        </select>
        <div className="flex gap-1">
          {RANGE_OPTIONS.map((r) => (
            <button
              key={r.value}
              onClick={() => setRange(r.value)}
              className={`h-9 rounded-md px-3 text-sm border transition ${
                range === r.value
                  ? "border-primary bg-primary/10 text-foreground"
                  : "border-border text-muted-foreground hover:bg-accent/40"
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>
      <div className="h-72">
        {data.length < 2 ? (
          <div className="h-full flex items-center justify-center text-sm text-muted-foreground">
            当前时间范围内无足够数据
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
              <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} />
              <YAxis tickFormatter={(v) => formatMoney(v)} tick={{ fontSize: 11 }} width={80} />
              <Tooltip
                formatter={(v: number) => formatMoney(v)}
                labelFormatter={(l) => `日期：${l}`}
              />
              <Line
                type="monotone"
                dataKey="value"
                stroke={keyMeta.tone}
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4 }}
              />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
