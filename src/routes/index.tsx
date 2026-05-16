import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useFinance, useSnapshots, summarize, CATEGORY_META, Category } from "@/lib/finance-store";
import { SummaryCards } from "@/components/finance/SummaryCards";
import { CategorySection } from "@/components/finance/CategorySection";
import { AllItemsSection } from "@/components/finance/AllItemsSection";
import { AllocationSection } from "@/components/finance/AllocationSection";
import { ExportMenu } from "@/components/finance/ExportMenu";
import { ExchangeRateSettings } from "@/components/finance/ExchangeRateSettings";
import { SectorWatchView } from "@/components/sector-watch/SectorWatchView";
import { Toaster } from "@/components/ui/sonner";
import { useTheme } from "@/hooks/use-theme";
import { History, FlaskConical } from "lucide-react";

export const Route = createFileRoute("/")({
  component: Index,
  head: () => ({
    meta: [
      { title: "WATCH·BOARD · 美股关注列表" },
      { name: "description", content: "统一管理现金、投资、冻结资金与负债，一键查看净资产" },
    ],
  }),
});

type Tab = "finance" | "sectors";

function Index() {
  const { items, rates, ready, add, update, remove, replaceAll, updateRates } = useFinance();
  const snaps = useSnapshots(items, rates, ready);
  const s = summarize(items, rates);
  const order: Category[] = ["cash", "investment", "frozen", "liability"];
  const { theme, toggle } = useTheme();
  const [activeTab, setActiveTab] = useState<Tab>("sectors");

  return (
    <div className="sw-app min-h-screen bg-background">
      {/* Topbar */}
      <header className="sw-topbar">
        <div className="sw-brand">
          <span className="sw-brand-dot" />
          <span>WATCH·BOARD</span>
          <span className="sw-brand-sub">美股关注列表</span>
        </div>

        <div className="flex-1" />

        <nav className="sw-tabs">
          <button
            type="button"
            className={`sw-tab${activeTab === "finance" ? " active" : ""}`}
            onClick={() => setActiveTab("finance")}
          >
            资金看板
          </button>
          <button
            type="button"
            className={`sw-tab${activeTab === "sectors" ? " active" : ""}`}
            onClick={() => setActiveTab("sectors")}
          >
            赛道地图
          </button>
        </nav>

        <button
          type="button"
          className="sw-icon-btn"
          onClick={toggle}
          aria-label={theme === "dark" ? "切换到亮色模式" : "切换到暗色模式"}
        >
          {theme === "dark" ? (
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="5" />
              <line x1="12" y1="1" x2="12" y2="3" />
              <line x1="12" y1="21" x2="12" y2="23" />
              <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
              <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
              <line x1="1" y1="12" x2="3" y2="12" />
              <line x1="21" y1="12" x2="23" y2="12" />
              <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
              <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
            </svg>
          ) : (
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
            </svg>
          )}
        </button>

        {ready && (
          <div className="flex items-center gap-1">
            <ExchangeRateSettings rates={rates} onUpdate={updateRates} />
            <ExportMenu items={items} rates={rates} onImport={replaceAll} />
            <Link to="/history">
              <button type="button" className="sw-icon-btn" aria-label="历史">
                <History size={16} />
              </button>
            </Link>
            <Link to="/preview">
              <button type="button" className="sw-icon-btn" aria-label="预览">
                <FlaskConical size={16} />
              </button>
            </Link>
          </div>
        )}
      </header>

      {/* Tab content */}
      {activeTab === "finance" && ready && (
        <div className="mx-auto max-w-6xl px-4 md:px-8 py-8 md:py-12">
          <SummaryCards
            cash={s.cash}
            usable={s.usable}
            broad={s.broad}
            liability={s.liability}
            net={s.net}
            netSparkline={snaps.sparklineFor("net")}
            cashSparkline={snaps.sparklineFor("cash")}
            usableSparkline={snaps.sparklineFor("usable")}
            broadSparkline={snaps.sparklineFor("broad")}
            liabilitySparkline={snaps.sparklineFor("liability")}
            monthDelta={snaps.deltaSince("month")}
            yearDelta={snaps.deltaSince("year")}
            snapshotCount={snaps.snapshots.length}
          />

          <div className="mt-8 grid gap-5 lg:grid-cols-2">
            {order.map((cat) => (
              <CategorySection
                key={cat}
                category={cat}
                items={items.filter((i) => i.category === cat)}
                rates={rates}
                onAdd={add}
                onUpdate={update}
                onRemove={remove}
              />
            ))}
          </div>

          <div className="mt-8">
            <AllocationSection items={items} rates={rates} />
          </div>

          <div className="mt-8">
            <AllItemsSection items={items} rates={rates} />
          </div>

          <footer className="mt-10 text-center text-xs text-muted-foreground">
            共 {items.length} 个项目 ·{" "}
            {Object.values(CATEGORY_META)
              .map((m) => m.label)
              .join(" / ")}
            {" · "}汇率 1 USD = {rates.USD_CNY} CNY · 1 HKD = {rates.HKD_CNY} CNY
          </footer>
        </div>
      )}

      {activeTab === "sectors" && <SectorWatchView />}

      <Toaster />
    </div>
  );
}
