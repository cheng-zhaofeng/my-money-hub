import type { ReactNode } from "react";

// One of the 5 taxonomy buckets surfaced by IconPicker.
// "generic" covers category-fallback icons; all others are brand icons.
export type IconCategory = "generic" | "bank" | "payment" | "crypto" | "stock";

export interface IconEntry {
  /**
   * Stable id persisted to Item.icon.
   * Convention: lowercase, hyphenated, semantic (e.g. "cmb", "btc", "apple",
   * "generic-cash"). Must be globally unique across the catalog.
   */
  id: string;
  /** Chinese display name, used for aria-label and IconPicker labels. */
  displayName: string;
  /**
   * Match aliases for `matchIcon`. Each string is normalized with
   * `normalizeName()` before comparison — do NOT pre-normalize here.
   */
  aliases: string[];
  /**
   * CSS color string (oklch recommended, or a CSS variable reference like
   * `var(--cat-cash)`). Used both as the icon color and as the 14%-mixed
   * container background.
   */
  tone: string;
  /** Taxonomy bucket surfaced by IconPicker. */
  category: IconCategory;
  /** Renders the icon glyph at the requested pixel size. */
  render: (props: { size: number }) => ReactNode;
}

export interface IconGroup {
  id: IconCategory;
  label: string;
  entries: IconEntry[];
}
