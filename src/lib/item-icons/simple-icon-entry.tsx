import type { ReactNode } from "react";
import type { IconCategory, IconEntry } from "./types";

export interface SimpleIconShape {
  title: string;
  slug: string;
  path: string;
  hex: string;
}

interface Opts {
  id: string;
  displayName: string;
  aliases: string[];
  category: IconCategory;
  /** Optional override — defaults to the brand hex from simple-icons. */
  tone?: string;
  /**
   * When a brand's native fill is white-on-colored (e.g. USDT's Ƭ is usually
   * colored white on a green circle), callers can provide a backdrop that
   * gets drawn behind the path in the catalog's `tone` color.
   */
  backdrop?: "circle" | "none";
}

/**
 * Adapt a simple-icons record into our IconEntry shape so it plugs into the
 * existing renderer/picker unchanged.
 *
 * The outer <ItemIcon> container sets `color: tone`, so `fill="currentColor"`
 * picks up the brand hex automatically. We don't emit an inner <title> to
 * avoid conflicting with the ARIA label on the outer span.
 */
export function fromSimpleIcon(icon: SimpleIconShape, opts: Opts): IconEntry {
  const tone = opts.tone ?? `#${icon.hex}`;
  const render = ({ size }: { size: number }): ReactNode => {
    if (opts.backdrop === "circle") {
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="12" fill="currentColor" />
          <path d={icon.path} fill="white" />
        </svg>
      );
    }
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d={icon.path} />
      </svg>
    );
  };

  return {
    id: opts.id,
    displayName: opts.displayName,
    aliases: opts.aliases,
    tone,
    category: opts.category,
    render,
  };
}
