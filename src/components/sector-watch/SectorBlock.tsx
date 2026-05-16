import { useDroppable } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

import type { Heat, Sector, Stock } from "@/lib/sector-watch-store";
import { StockChip } from "./StockChip";

export interface SectorBlockProps {
  sector: Sector;
  stocks: Stock[];
  index: number;
  isDropTarget?: boolean;
  onAddStock: (sectorId: string) => void;
  onEditStock: (stockId: string) => void;
  onMoveSector: (sectorId: string, dir: "up" | "down") => void;
}

const HEAT_LEVELS: Heat[] = ["hot", "high", "mid", "base"];

/**
 * Track card matching the Lovable `.sw-track` design.
 * Shows a header with zero-padded index, sector name, heat bar, and count,
 * followed by stock rows and an "add stock" button.
 *
 * Sortable via @dnd-kit/sortable for sector reordering.
 * Also a drop target for stock chips via @dnd-kit/core useDroppable.
 * Stocks within are wrapped in SortableContext for within-sector reordering.
 */
export function SectorBlock({
  sector,
  stocks,
  index,
  isDropTarget,
  onAddStock,
  onEditStock,
}: SectorBlockProps) {
  const isEmpty = stocks.length === 0;

  // Sortable for sector reordering
  const {
    attributes,
    listeners,
    setNodeRef: setSortableRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: `sector-${sector.id}`,
    data: { type: "sector", sectorId: sector.id },
  });

  // Droppable for accepting stock drops
  const { setNodeRef: setDroppableRef } = useDroppable({
    id: `droppable-${sector.id}`,
    data: { type: "sector", sectorId: sector.id },
  });

  // Determine which heat levels are present in this sector
  const presentHeats = new Set(stocks.map((s) => s.heat));

  // Sortable IDs for stocks within this sector
  const stockSortableIds = stocks.map((s) => `stock-${s.id}`);

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0 : undefined,
  };

  // Combine refs: sortable + droppable on the same element
  const setRefs = (node: HTMLElement | null) => {
    setSortableRef(node);
    setDroppableRef(node);
  };

  const classNames = [
    "sw-track",
    isEmpty ? "empty" : "",
    isDropTarget ? "drop-target" : "",
    isDragging ? "dragging" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div ref={setRefs} className={classNames} style={style}>
      {/* Header — drag handle for sector reordering */}
      <div className="sw-track-head" {...attributes} {...listeners}>
        <span className="sw-track-num">{String(index).padStart(2, "0")}</span>
        <span className="sw-track-name">{sector.name}</span>
        <div className="sw-track-meta">
          <div className="sw-heat-bar">
            {HEAT_LEVELS.map((h) => (
              <span key={h} className={presentHeats.has(h) ? h : ""} />
            ))}
          </div>
          <span className="sw-track-count">{stocks.length}</span>
          <button
            type="button"
            className="sw-track-add"
            onClick={(e) => {
              e.stopPropagation();
              onAddStock(sector.id);
            }}
            aria-label="添加股票"
          >
            +
          </button>
        </div>
      </div>

      {/* Body — stocks wrapped in SortableContext for within-sector reordering */}
      <div className="sw-stocks">
        {isEmpty ? (
          <div
            className="sw-stock-empty-clickable"
            onClick={() => onAddStock(sector.id)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") onAddStock(sector.id);
            }}
          >
            暂无股票
          </div>
        ) : (
          <SortableContext items={stockSortableIds} strategy={verticalListSortingStrategy}>
            {stocks.map((stock) => (
              <StockChip key={stock.id} stock={stock} onClick={() => onEditStock(stock.id)} />
            ))}
          </SortableContext>
        )}
      </div>
    </div>
  );
}
