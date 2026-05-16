import { createFileRoute, Link } from "@tanstack/react-router";
import { useFinance, useSnapshots } from "@/lib/finance-store";
import { TrendChart } from "@/components/finance/TrendChart";
import { ComparisonPanel } from "@/components/finance/ComparisonPanel";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";

export const Route = createFileRoute("/history")({
  component: HistoryPage,
  head: () => ({
    meta: [
      { title: "历史趋势 · 资金看板" },
      { name: "description", content: "查看净资产趋势、快照对比" },
    ],
  }),
});

function HistoryPage() {
  const { items, rates, ready } = useFinance();
  const snaps = useSnapshots(items, rates, ready);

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
              <h1 className="text-2xl md:text-3xl font-semibold tracking-tight text-foreground">
                历史趋势
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                查看净资产走势 · 对比任意两天变化
              </p>
            </div>
          </div>
        </header>

        {!ready ? null : snaps.snapshots.length === 0 ? (
          <div className="rounded-xl border border-border bg-card p-10 text-center text-sm text-muted-foreground">
            还没有历史数据，明天打开就会看到第一条快照
          </div>
        ) : (
          <div className="space-y-6">
            <TrendChart snapshots={snaps.snapshots} seriesFor={snaps.seriesFor} />
            <ComparisonPanel snapshots={snaps.snapshots} diff={snaps.diff} />
          </div>
        )}
      </div>
    </div>
  );
}
