import { useMemo, useState, useEffect } from "react";
import type { DailySnapshot, SnapshotDiff } from "@/lib/finance-store";
import { DiffSummary } from "@/components/finance/DiffSummary";
import { DiffItems } from "@/components/finance/DiffItems";

interface ComparisonPanelProps {
  snapshots: DailySnapshot[];
  diff: (dateA: string, dateB: string) => SnapshotDiff | null;
}

// Pick a sensible default for dateA: "month-start or closest after it".
// Falls back to snapshots[0].date when no such candidate exists.
function pickDefaultDateA(snapshots: DailySnapshot[]): string {
  if (snapshots.length === 0) return "";
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const monthStart = `${y}-${m}-01`;
  const found = snapshots.find((s) => s.date >= monthStart);
  return (found ?? snapshots[0]).date;
}

export function ComparisonPanel({ snapshots, diff }: ComparisonPanelProps) {
  const sortedDates = useMemo(
    () =>
      snapshots
        .map((s) => s.date)
        .slice()
        .reverse(), // descending for the dropdown UX
    [snapshots],
  );
  const latestDate = snapshots.length > 0 ? snapshots[snapshots.length - 1].date : "";
  const defaultA = useMemo(() => pickDefaultDateA(snapshots), [snapshots]);

  const [dateA, setDateA] = useState<string>(defaultA);
  const [dateB, setDateB] = useState<string>(latestDate);

  // Re-sync defaults when snapshots change (e.g. first hydration, or user adds snapshot).
  useEffect(() => {
    if (!dateA && defaultA) setDateA(defaultA);
    if (!dateB && latestDate) setDateB(latestDate);
  }, [defaultA, latestDate, dateA, dateB]);

  const result = dateA && dateB ? diff(dateA, dateB) : null;
  const sameDate = dateA && dateB && dateA === dateB;

  return (
    <div className="rounded-xl border border-border bg-card p-5 space-y-4">
      <h2 className="font-semibold text-foreground">快照对比</h2>

      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2">
          <span className="text-muted-foreground">日期 A</span>
          <select
            value={dateA}
            onChange={(e) => setDateA(e.target.value)}
            className="h-9 rounded-md border border-input bg-background px-3 text-foreground"
          >
            {sortedDates.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
        <span className="text-muted-foreground">→</span>
        <label className="flex items-center gap-2">
          <span className="text-muted-foreground">日期 B</span>
          <select
            value={dateB}
            onChange={(e) => setDateB(e.target.value)}
            className="h-9 rounded-md border border-input bg-background px-3 text-foreground"
          >
            {sortedDates.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
      </div>

      {sameDate ? (
        <div className="text-sm text-muted-foreground">请选择两个不同的日期</div>
      ) : !result ? (
        <div className="text-sm text-muted-foreground">请选择两个有效日期</div>
      ) : (
        <>
          <div>
            <div className="text-xs text-muted-foreground mb-2">聚合变化</div>
            <DiffSummary summaryDelta={result.summaryDelta} />
          </div>
          <div>
            <div className="text-xs text-muted-foreground mb-2">项目变化</div>
            <DiffItems itemChanges={result.itemChanges} />
          </div>
        </>
      )}
    </div>
  );
}
