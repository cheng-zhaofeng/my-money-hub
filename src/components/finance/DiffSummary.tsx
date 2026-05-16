import { formatMoney, type SummaryKey } from "@/lib/finance-store";

interface DiffSummaryProps {
  summaryDelta: Record<SummaryKey, number>;
}

const LABELS: { key: SummaryKey; label: string }[] = [
  { key: "net", label: "净资产" },
  { key: "cash", label: "现金" },
  { key: "investment", label: "投资" },
  { key: "frozen", label: "冻结" },
  { key: "liability", label: "负债" },
  { key: "usable", label: "可动用" },
  { key: "broad", label: "广义" },
];

function signed(n: number): string {
  const sign = n > 0 ? "+" : n < 0 ? "−" : "";
  return sign + formatMoney(Math.abs(n));
}

export function DiffSummary({ summaryDelta }: DiffSummaryProps) {
  return (
    <div className="flex flex-wrap gap-2">
      {LABELS.map(({ key, label }) => {
        const v = summaryDelta[key];
        const tone =
          v > 0 ? "var(--cat-cash)" : v < 0 ? "var(--cat-liability)" : "var(--muted-foreground)";
        return (
          <div
            key={key}
            className="rounded-lg px-3 py-2 text-sm border border-border"
            style={{
              background: `color-mix(in oklab, ${tone} 10%, transparent)`,
              color: tone,
            }}
          >
            <span className="opacity-70 mr-1">{label}</span>
            <span className="font-semibold tabular-nums">{signed(v)}</span>
          </div>
        );
      })}
    </div>
  );
}
