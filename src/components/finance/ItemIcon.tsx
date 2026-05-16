import { Component, type ReactNode } from "react";
import { HelpCircle } from "lucide-react";
import { CATEGORY_META, type Category } from "@/lib/finance-store";
import { getIconById, matchIcon, type IconEntry } from "@/lib/item-icons";
import {
  customIconToEntry,
  isCustomIconId,
  readCustomIconById,
} from "@/lib/item-icons/custom-icons";
import { cn } from "@/lib/utils";

export interface ItemIconProps {
  name: string;
  category: Category;
  /** Item.icon field; when undefined the icon is auto-resolved via matchIcon. */
  icon?: string;
  /** Outer container pixel size. 24 for root rows, 20 for sub-rows. Default 24. */
  size?: number;
  className?: string;
}

// Decide which IconEntry to render:
//   - explicit icon id that exists → that entry (catalog or custom)
//   - otherwise → matcher result (matchIcon guarantees a valid id)
function resolveEntry(name: string, category: Category, icon: string | undefined): IconEntry {
  if (icon) {
    if (isCustomIconId(icon)) {
      const custom = readCustomIconById(icon);
      if (custom) return customIconToEntry(custom);
      // Fall through — stale id, treat as auto.
    } else {
      const hit = getIconById(icon);
      if (hit) return hit;
    }
  }
  const id = matchIcon(name, category);
  // matchIcon always returns an id present in the catalog; `!` is safe.
  return getIconById(id)!;
}

// Warn once per broken entry id to keep devtools output tidy.
const warnedIds = new Set<string>();

class IconErrorBoundary extends Component<
  { entryId: string; fallback: ReactNode; children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    if (!warnedIds.has(this.props.entryId)) {
      warnedIds.add(this.props.entryId);
      console.warn("[item-icons] render failed:", this.props.entryId, error);
    }
  }

  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

function InitialAvatar({
  name,
  category,
  size,
}: {
  name: string;
  category: Category;
  size: number;
}) {
  const trimmed = name.trim();
  if (trimmed.length === 0) {
    return <HelpCircle size={Math.round(size * 0.66)} aria-hidden="true" />;
  }
  // Use Array.from so we correctly handle surrogate-pair emoji / CJK.
  const first = Array.from(trimmed)[0] ?? "?";
  const letter = /[a-zA-Z]/.test(first) ? first.toUpperCase() : first;
  const tone = CATEGORY_META[category].tone;
  return (
    <span
      aria-hidden="true"
      className="font-semibold"
      style={{ color: tone, fontSize: Math.round(size * 0.55) }}
    >
      {letter}
    </span>
  );
}

/**
 * Renders a single item icon with a tinted rounded-lg container.
 *
 * Decision order:
 *   1. If `icon` is a known Icon_ID → render that entry.
 *   2. Else → render `matchIcon(name, category)`.
 *   3. If the entry's `render()` throws → downgrade to InitialAvatar
 *      and warn once per entry id.
 *
 * Brand entries use their own tone; generic entries inherit the category tone.
 */
export function ItemIcon({ name, category, icon, size = 24, className }: ItemIconProps) {
  const entry = resolveEntry(name, category, icon);
  const isBrand = entry.category !== "generic";
  const tone = isBrand ? entry.tone : CATEGORY_META[category].tone;

  return (
    <span
      role="img"
      aria-label={entry.displayName}
      className={cn("inline-flex items-center justify-center rounded-lg shrink-0", className)}
      style={{
        width: size,
        height: size,
        background: `color-mix(in oklab, ${tone} 14%, transparent)`,
        color: tone,
      }}
    >
      <IconErrorBoundary
        entryId={entry.id}
        fallback={<InitialAvatar name={name} category={category} size={size} />}
      >
        {entry.render({ size: Math.round(size * 0.66) })}
      </IconErrorBoundary>
    </span>
  );
}
