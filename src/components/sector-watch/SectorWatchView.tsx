// SectorWatchView: container component for the 赛道地图 module.
//
// Lovable workspace layout: sidebar (groups) + main (toolbar + tracks grid).

import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  pointerWithin,
  type DragStartEvent,
  type DragEndEvent,
  type DragOverEvent,
} from "@dnd-kit/core";
import { SortableContext, rectSortingStrategy, arrayMove } from "@dnd-kit/sortable";

import {
  ALL_GROUP_ID,
  HEAT_RANK,
  useSectorWatch,
  type GroupFormValues,
  type Heat,
  type RemoveSectorPlan,
  type Sector,
  type Stock,
  type StockFormValues,
} from "@/lib/sector-watch-store";
import { GroupBar } from "./GroupBar";
import { SectorBlock } from "./SectorBlock";
import { StockEditDialog } from "./StockEditDialog";
import { SectorEditDialog } from "./SectorEditDialog";
import { GroupEditDialog } from "./GroupEditDialog";

type GroupDialogState = { mode: "create" } | { mode: "edit"; groupId: string } | null;

export function SectorWatchView() {
  const sw = useSectorWatch();
  const { state, ready } = sw;

  // --- Local UI state (dialogs) ---
  const [editingStockId, setEditingStockId] = useState<string | null>(null);
  const [creatingForSector, setCreatingForSector] = useState<string | null>(null);
  const [sectorDialogOpen, setSectorDialogOpen] = useState(false);
  const [groupDialogState, setGroupDialogState] = useState<GroupDialogState>(null);

  // --- Search & heat filter ---
  const [search, setSearch] = useState("");
  const [heatFilter, setHeatFilter] = useState<Heat | "all">("all");

  // --- DnD state ---
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [overSectorId, setOverSectorId] = useState<string | null>(null);

  // DnD sensors: PointerSensor with distance threshold to distinguish click from drag
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor),
  );

  // --- Derived data ---
  const groupedBySector = useMemo(() => {
    if (!ready) return new Map<string, Stock[]>();

    const stockById = new Map(state.stocks.map((s) => [s.id, s] as const));

    let visible: string[];
    if (state.activeGroupId === ALL_GROUP_ID) {
      visible = state.stocks.map((s) => s.id);
    } else {
      const active = state.groups.find((g) => g.id === state.activeGroupId);
      visible = active ? active.tickerIds.filter((id) => stockById.has(id)) : [];
    }

    const visibleSet = new Set(visible);
    const searchLower = search.trim().toLowerCase();

    const grouped = new Map<string, Stock[]>();
    for (const stock of state.stocks) {
      if (!visibleSet.has(stock.id)) continue;
      // Apply search filter
      if (searchLower) {
        const matchesTicker = stock.ticker.toLowerCase().includes(searchLower);
        const matchesName = stock.name?.toLowerCase().includes(searchLower) ?? false;
        if (!matchesTicker && !matchesName) continue;
      }
      // Apply heat filter
      if (heatFilter !== "all" && stock.heat !== heatFilter) continue;

      const bucket = grouped.get(stock.sectorId);
      if (bucket) bucket.push(stock);
      else grouped.set(stock.sectorId, [stock]);
    }
    for (const bucket of grouped.values()) {
      // Check if any stock in the bucket has sortOrder defined (manual reorder)
      const hasManualOrder = bucket.some((s) => s.sortOrder !== undefined);
      if (hasManualOrder) {
        bucket.sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999));
      } else {
        bucket.sort(
          (a, b) =>
            HEAT_RANK[b.heat] - HEAT_RANK[a.heat] ||
            a.ticker.localeCompare(b.ticker, undefined, { sensitivity: "variant" }),
        );
      }
    }
    return grouped;
  }, [ready, state.activeGroupId, state.stocks, state.groups, search, heatFilter]);

  if (!ready) return null;

  // --- Render-time helpers ---
  const sortedSectors = [...state.sectors].sort((a, b) => a.order - b.order);

  // Feature 3: Hide empty sectors when a custom group is active
  const visibleSectors =
    state.activeGroupId === ALL_GROUP_ID
      ? sortedSectors
      : sortedSectors.filter((sector) => {
          const stocks = groupedBySector.get(sector.id);
          return stocks !== undefined && stocks.length > 0;
        });

  const existingTickers = state.stocks.map((s) => s.ticker.toUpperCase());

  const editingStock = editingStockId
    ? state.stocks.find((s) => s.id === editingStockId)
    : undefined;

  const editingGroup =
    groupDialogState?.mode === "edit"
      ? state.groups.find((g) => g.id === groupDialogState.groupId)
      : undefined;
  const existingGroupNames = state.groups
    .filter(
      (g) =>
        g.builtin !== true &&
        (groupDialogState?.mode !== "edit" || g.id !== groupDialogState.groupId),
    )
    .map((g) => g.name);

  const stockDialogOpen = editingStockId !== null || creatingForSector !== null;
  const stockDialogMode: "edit" | "create" = editingStockId !== null ? "edit" : "create";

  // Sortable IDs for SortableContext (sector reordering)
  const sortableIds = visibleSectors.map((s) => `sector-${s.id}`);

  // --- DnD Handlers ---
  const handleDragStart = (event: DragStartEvent) => {
    setActiveDragId(event.active.id as string);
  };

  const handleDragOver = (event: DragOverEvent) => {
    const { active, over } = event;
    if (!over) {
      setOverSectorId(null);
      return;
    }

    const activeData = active.data.current as { type: string } | undefined;
    if (activeData?.type === "stock") {
      // Extract sector id from droppable id (format: "droppable-{sectorId}")
      const overId = over.id as string;
      if (overId.startsWith("droppable-")) {
        setOverSectorId(overId.replace("droppable-", ""));
      } else if (overId.startsWith("sector-")) {
        setOverSectorId(overId.replace("sector-", ""));
      } else {
        setOverSectorId(null);
      }
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveDragId(null);
    setOverSectorId(null);

    if (!over) return;

    const activeData = active.data.current as
      | { type: "stock"; stockId: string; sectorId: string }
      | { type: "sector"; sectorId: string }
      | undefined;

    if (!activeData) return;

    if (activeData.type === "stock") {
      const overId = over.id as string;
      const overData = over.data.current as
        | { type: "stock"; stockId: string; sectorId: string }
        | { type: "sector"; sectorId: string }
        | undefined;

      // Case 1: Stock dropped on another stock in the SAME sector → within-sector reorder
      if (
        overData?.type === "stock" &&
        overData.sectorId === activeData.sectorId &&
        activeData.stockId !== overData.stockId
      ) {
        const sectorId = activeData.sectorId;
        const currentStocks = groupedBySector.get(sectorId) ?? [];
        const currentIds = currentStocks.map((s) => s.id);
        const oldIndex = currentIds.indexOf(activeData.stockId);
        const newIndex = currentIds.indexOf(overData.stockId);

        if (oldIndex !== -1 && newIndex !== -1) {
          const reorderedIds = arrayMove(currentIds, oldIndex, newIndex);
          sw.reorderStocks(sectorId, reorderedIds);
        }
        return;
      }

      // Case 2: Stock dropped on a sector (cross-sector move)
      let targetSectorId: string | null = null;

      if (overId.startsWith("droppable-")) {
        targetSectorId = overId.replace("droppable-", "");
      } else if (overId.startsWith("sector-")) {
        targetSectorId = overId.replace("sector-", "");
      }

      if (targetSectorId && targetSectorId !== activeData.sectorId) {
        sw.updateStock(activeData.stockId, { sectorId: targetSectorId });
      }
    } else if (activeData.type === "sector") {
      // Sector reordering
      const activeId = active.id as string;
      const overId = over.id as string;

      if (activeId === overId) return;

      const oldIndex = sortableIds.indexOf(activeId);
      const newIndex = sortableIds.indexOf(overId);

      if (oldIndex === -1 || newIndex === -1) return;

      // Compute new order using arrayMove and batch-persist via reorderSectors
      const reordered = arrayMove(visibleSectors, oldIndex, newIndex);
      sw.reorderSectors(reordered.map((s) => s.id));
    }
  };

  const handleDragCancel = () => {
    setActiveDragId(null);
    setOverSectorId(null);
  };

  // --- Find the dragged item for DragOverlay ---
  const draggedStock: Stock | undefined = activeDragId?.startsWith("stock-")
    ? state.stocks.find((s) => s.id === activeDragId.replace("stock-", ""))
    : undefined;

  const draggedSector: Sector | undefined = activeDragId?.startsWith("sector-")
    ? state.sectors.find((s) => s.id === activeDragId.replace("sector-", ""))
    : undefined;

  // --- Handlers ---
  const handleStockDialogClose = () => {
    setEditingStockId(null);
    setCreatingForSector(null);
  };

  const handleStockDialogSubmit = (payload: StockFormValues) => {
    if (stockDialogMode === "edit" && editingStockId) {
      const result = sw.updateStock(editingStockId, payload);
      if (!result.ok) {
        console.warn("[sector-watch] updateStock failed:", result.error);
      }
    } else {
      const result = sw.addStock(payload);
      if (!result.ok) {
        console.warn("[sector-watch] addStock failed:", result.error);
      }
    }
  };

  const handleCreateSector = (name: string): string => sw.addSector(name).id;

  const handleSectorDialogRemove = (sectorId: string, plan: RemoveSectorPlan) => {
    const result = sw.removeSector(sectorId, plan);
    if (!result.ok) {
      console.warn("[sector-watch] removeSector failed:", result.error);
    }
  };

  const handleGroupDialogClose = () => setGroupDialogState(null);

  const handleGroupDialogSubmit = (payload: GroupFormValues) => {
    if (groupDialogState?.mode === "edit") {
      sw.updateGroup(groupDialogState.groupId, payload);
    } else {
      sw.addGroup(payload);
    }
  };

  const handleGroupDialogRemove = (groupId: string) => {
    sw.removeGroup(groupId);
  };

  const heatOptions: Array<{ value: Heat | "all"; label: string }> = [
    { value: "all", label: "ALL" },
    { value: "hot", label: "HOT" },
    { value: "high", label: "HIGH" },
    { value: "mid", label: "MID" },
    { value: "base", label: "BASE" },
  ];

  return (
    <div className="sw-app">
      <div className="sw-workspace">
        {/* Sidebar */}
        <aside className="sw-sidebar">
          <div className="sw-side-label">
            <span>分组</span>
            <button type="button" onClick={() => setSectorDialogOpen(true)} aria-label="赛道管理">
              ⚙
            </button>
          </div>
          <GroupBar
            groups={state.groups}
            activeGroupId={state.activeGroupId}
            onSelectGroup={sw.setActiveGroup}
            onCreateGroup={() => setGroupDialogState({ mode: "create" })}
            onEditGroup={(groupId) => setGroupDialogState({ mode: "edit", groupId })}
          />
        </aside>

        {/* Main */}
        <main className="sw-main">
          {/* Toolbar */}
          <div className="sw-toolbar">
            <div className="sw-search">
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                type="text"
                placeholder="搜索 ticker 或公司名..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <div className="sw-heat-filter">
              {heatOptions.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={heatFilter === opt.value ? "on" : ""}
                  onClick={() => setHeatFilter(opt.value)}
                >
                  {opt.value !== "all" && <span className={`sw-dot ${opt.value}`} />}
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex-1" />

            <button
              type="button"
              className="sw-btn primary"
              onClick={() => setCreatingForSector(state.sectors[0]?.id ?? "")}
            >
              <Plus size={14} />
              新增股票
            </button>

            {state.activeGroupId !== ALL_GROUP_ID && (
              <button
                type="button"
                className="sw-btn"
                onClick={() => setGroupDialogState({ mode: "edit", groupId: state.activeGroupId })}
              >
                添加成员
              </button>
            )}
          </div>

          {/* Tracks grid with DnD */}
          <DndContext
            sensors={sensors}
            collisionDetection={pointerWithin}
            onDragStart={handleDragStart}
            onDragOver={handleDragOver}
            onDragEnd={handleDragEnd}
            onDragCancel={handleDragCancel}
          >
            <SortableContext items={sortableIds} strategy={rectSortingStrategy}>
              <div className="sw-tracks">
                {visibleSectors.map((sector, idx) => (
                  <SectorBlock
                    key={sector.id}
                    sector={sector}
                    stocks={groupedBySector.get(sector.id) ?? []}
                    index={idx + 1}
                    isDropTarget={overSectorId === sector.id}
                    onAddStock={(sectorId) => setCreatingForSector(sectorId)}
                    onEditStock={(stockId) => setEditingStockId(stockId)}
                    onMoveSector={sw.moveSector}
                  />
                ))}
              </div>
            </SortableContext>

            {/* Drag overlay for stock chips */}
            <DragOverlay>
              {draggedStock ? (
                <div className={`sw-stock h-${draggedStock.heat}`} style={{ opacity: 0.85 }}>
                  <span className="sw-stock-signal" />
                  <span className="sw-stock-ticker">{draggedStock.ticker}</span>
                  <span className="sw-stock-name">{draggedStock.name ?? ""}</span>
                  <span className="sw-heat-tag">{draggedStock.heat}</span>
                </div>
              ) : draggedSector ? (
                <SectorOverlayGhost
                  sector={draggedSector}
                  stocks={groupedBySector.get(draggedSector.id) ?? []}
                  index={visibleSectors.findIndex((s) => s.id === draggedSector.id) + 1}
                />
              ) : null}
            </DragOverlay>
          </DndContext>
        </main>
      </div>

      {/* Dialogs */}
      <StockEditDialog
        open={stockDialogOpen}
        mode={stockDialogMode}
        stock={editingStock}
        presetSectorId={creatingForSector ?? undefined}
        sectors={state.sectors}
        existingTickers={existingTickers}
        onSubmit={handleStockDialogSubmit}
        onRemove={(id) => sw.removeStock(id)}
        onCreateSector={handleCreateSector}
        onClose={handleStockDialogClose}
      />

      <SectorEditDialog
        open={sectorDialogOpen}
        sectors={state.sectors}
        stocks={state.stocks}
        onRename={(id, name) => sw.updateSector(id, { name })}
        onMove={sw.moveSector}
        onCreate={(name) => {
          sw.addSector(name);
        }}
        onRemove={handleSectorDialogRemove}
        onClose={() => setSectorDialogOpen(false)}
      />

      <GroupEditDialog
        open={groupDialogState !== null}
        mode={groupDialogState?.mode ?? "create"}
        group={editingGroup}
        sectors={state.sectors}
        stocks={state.stocks}
        existingGroupNames={existingGroupNames}
        onSubmit={handleGroupDialogSubmit}
        onRemove={handleGroupDialogRemove}
        onClose={handleGroupDialogClose}
      />
    </div>
  );
}

// --- Sector drag overlay ghost ---

const HEAT_LEVELS: Heat[] = ["hot", "high", "mid", "base"];

function SectorOverlayGhost({
  sector,
  stocks,
  index,
}: {
  sector: Sector;
  stocks: Stock[];
  index: number;
}) {
  const presentHeats = new Set(stocks.map((s) => s.heat));

  return (
    <div className="sw-track" style={{ opacity: 0.85, boxShadow: "0 8px 24px rgba(0,0,0,0.18)" }}>
      <div className="sw-track-head">
        <span className="sw-track-num">{String(index).padStart(2, "0")}</span>
        <span className="sw-track-name">{sector.name}</span>
        <div className="sw-track-meta">
          <div className="sw-heat-bar">
            {HEAT_LEVELS.map((h) => (
              <span key={h} className={presentHeats.has(h) ? h : ""} />
            ))}
          </div>
          <span className="sw-track-count">{stocks.length}</span>
        </div>
      </div>
      <div className="sw-stocks">
        {stocks.slice(0, 3).map((stock) => (
          <div key={stock.id} className={`sw-stock h-${stock.heat}`}>
            <span className="sw-stock-signal" />
            <span className="sw-stock-ticker">{stock.ticker}</span>
            <span className="sw-stock-name">{stock.name ?? ""}</span>
            <span className="sw-heat-tag">{stock.heat}</span>
          </div>
        ))}
        {stocks.length > 3 && (
          <div className="sw-stock-empty" style={{ textAlign: "center", fontSize: "11px" }}>
            +{stocks.length - 3} more
          </div>
        )}
      </div>
    </div>
  );
}
