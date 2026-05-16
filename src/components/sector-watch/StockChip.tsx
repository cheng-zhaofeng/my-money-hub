import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

import type { Stock } from "@/lib/sector-watch-store";

export interface StockChipProps {
  stock: Stock;
  onClick: () => void;
}

/**
 * Stock row matching the Lovable `.sw-stock` design.
 * Grid layout: signal bar | ticker | name | heat tag.
 * Sortable via @dnd-kit/sortable for within-sector reordering and cross-sector movement.
 */
export function StockChip({ stock, onClick }: StockChipProps) {
  const ariaLabel = stock.name ? `${stock.ticker} - ${stock.name}` : stock.ticker;

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: `stock-${stock.id}`,
    data: { type: "stock", stockId: stock.id, sectorId: stock.sectorId },
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : undefined,
  };

  return (
    <button
      ref={setNodeRef}
      type="button"
      className={`sw-stock h-${stock.heat}${isDragging ? " dragging" : ""}`}
      onClick={onClick}
      aria-label={ariaLabel}
      style={style}
      {...listeners}
      {...attributes}
    >
      <span className="sw-stock-signal" />
      <span className="sw-stock-ticker">{stock.ticker}</span>
      <span className="sw-stock-name">{stock.name ?? ""}</span>
      <span className="sw-heat-tag">{stock.heat}</span>
    </button>
  );
}
