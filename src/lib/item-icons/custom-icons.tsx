import { useCallback, useEffect, useState } from "react";
import type { IconEntry } from "./types";

const STORAGE_KEY = "finance-dashboard-custom-icons-v1";

/** Persisted shape on disk — only the minimum needed to re-hydrate an IconEntry. */
export interface CustomIcon {
  id: string; // e.g. "custom-7f3…"
  displayName: string;
  dataUrl: string; // "data:image/png;base64,..."
  createdAt: number;
}

/** Hard upper bound per icon after compression. Keeps localStorage tidy. */
export const MAX_ICON_BYTES = 48 * 1024; // 48KB
/** Hard upper bound on total custom-icon storage. */
export const MAX_TOTAL_BYTES = 2 * 1024 * 1024; // 2MB
/** Rendered size — every upload is down-sampled to this canvas. */
export const COMPRESS_SIZE = 96;

const CUSTOM_PREFIX = "custom-";

export function isCustomIconId(id: string): boolean {
  return id.startsWith(CUSTOM_PREFIX);
}

function safeLoad(): CustomIcon[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (e): e is CustomIcon =>
        !!e &&
        typeof e === "object" &&
        typeof e.id === "string" &&
        typeof e.displayName === "string" &&
        typeof e.dataUrl === "string" &&
        typeof e.createdAt === "number",
    );
  } catch {
    return [];
  }
}

function safeSave(list: CustomIcon[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch (err) {
    // Quota exceeded or storage blocked — degrade quietly.
    console.warn("[item-icons] failed to persist custom icons:", err);
  }
}

// Module-level cache hydrated once per page load so ItemIcon's per-render
// lookups don't hit localStorage each time.
let cache: Map<string, CustomIcon> | null = null;

function ensureCache(): Map<string, CustomIcon> {
  if (cache) return cache;
  cache = new Map(safeLoad().map((i) => [i.id, i]));
  return cache;
}

function updateCache(list: CustomIcon[]): void {
  cache = new Map(list.map((i) => [i.id, i]));
}

/**
 * Shrink an image File to a square data URL suitable for an icon slot.
 * Returns a PNG data URL unless the source is already a compact SVG/WebP.
 *
 * Size discipline:
 *   - SVG is returned as-is (text/svg+xml is already small and scalable).
 *   - Raster sources are drawn onto a COMPRESS_SIZE×COMPRESS_SIZE canvas.
 *   - If the PNG is >MAX_ICON_BYTES, we retry as WebP-75, then JPEG-75.
 */
export async function fileToIconDataUrl(file: File): Promise<string> {
  if (file.type === "image/svg+xml" && file.size <= MAX_ICON_BYTES) {
    return await readAsDataUrl(file);
  }

  const bitmap = await fileToBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = COMPRESS_SIZE;
  canvas.height = COMPRESS_SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable");

  // Letterbox the source into the square without distortion.
  const scale = Math.min(COMPRESS_SIZE / bitmap.width, COMPRESS_SIZE / bitmap.height);
  const drawW = bitmap.width * scale;
  const drawH = bitmap.height * scale;
  const dx = (COMPRESS_SIZE - drawW) / 2;
  const dy = (COMPRESS_SIZE - drawH) / 2;
  ctx.clearRect(0, 0, COMPRESS_SIZE, COMPRESS_SIZE);
  ctx.drawImage(bitmap, dx, dy, drawW, drawH);

  const candidates: { type: string; quality: number }[] = [
    { type: "image/png", quality: 1 },
    { type: "image/webp", quality: 0.82 },
    { type: "image/jpeg", quality: 0.82 },
  ];
  for (const c of candidates) {
    const dataUrl = canvas.toDataURL(c.type, c.quality);
    if (dataUrlByteLength(dataUrl) <= MAX_ICON_BYTES) return dataUrl;
  }
  throw new Error("图标压缩后仍超过 48KB，请换一张更简单的图");
}

async function fileToBitmap(file: File): Promise<HTMLImageElement | ImageBitmap> {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file);
    } catch {
      // Fall through to <img> loader.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("read failed"));
    reader.readAsDataURL(file);
  });
}

function dataUrlByteLength(url: string): number {
  const comma = url.indexOf(",");
  if (comma < 0) return url.length;
  const payload = url.slice(comma + 1);
  // Base64 expands ~4/3; approximate to avoid decoding.
  return Math.floor((payload.length * 3) / 4);
}

function totalBytes(icons: CustomIcon[]): number {
  return icons.reduce((sum, i) => sum + dataUrlByteLength(i.dataUrl), 0);
}

function generateId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `${CUSTOM_PREFIX}${crypto.randomUUID()}`;
  }
  return `${CUSTOM_PREFIX}${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Render helper for a CustomIcon — returns an <img> that fills its parent. */
export function customIconToEntry(icon: CustomIcon): IconEntry {
  return {
    id: icon.id,
    displayName: icon.displayName,
    aliases: [icon.displayName],
    // Keep container background neutral; the image itself carries the color.
    tone: "oklch(0.6 0 0)",
    category: "generic",
    render: ({ size }) => (
      <img
        src={icon.dataUrl}
        width={size}
        height={size}
        alt=""
        aria-hidden="true"
        style={{ display: "block", objectFit: "contain" }}
      />
    ),
  };
}

export interface UseCustomIconsReturn {
  icons: CustomIcon[];
  totalBytes: number;
  add: (name: string, file: File) => Promise<CustomIcon>;
  rename: (id: string, name: string) => void;
  remove: (id: string) => void;
}

/**
 * React hook for managing the custom icon library.
 *
 * localStorage is the single source of truth; this hook keeps an in-memory
 * mirror so the IconPicker doesn't have to read on every render.
 */
export function useCustomIcons(): UseCustomIconsReturn {
  const [icons, setIcons] = useState<CustomIcon[]>([]);

  useEffect(() => {
    setIcons(safeLoad());
  }, []);

  const persist = useCallback((next: CustomIcon[]) => {
    setIcons(next);
    updateCache(next);
    safeSave(next);
  }, []);

  const add = useCallback(
    async (name: string, file: File): Promise<CustomIcon> => {
      const dataUrl = await fileToIconDataUrl(file);
      const existing = safeLoad();
      const projected = totalBytes(existing) + dataUrlByteLength(dataUrl);
      if (projected > MAX_TOTAL_BYTES) {
        throw new Error("自定义图标总大小超过 2MB，请先删除部分图标");
      }
      const trimmed = name.trim() || file.name.replace(/\.[^.]+$/, "") || "自定义图标";
      const icon: CustomIcon = {
        id: generateId(),
        displayName: trimmed,
        dataUrl,
        createdAt: Date.now(),
      };
      persist([...existing, icon]);
      return icon;
    },
    [persist],
  );

  const rename = useCallback(
    (id: string, name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const next = safeLoad().map((i) => (i.id === id ? { ...i, displayName: trimmed } : i));
      persist(next);
    },
    [persist],
  );

  const remove = useCallback(
    (id: string) => {
      persist(safeLoad().filter((i) => i.id !== id));
    },
    [persist],
  );

  return { icons, totalBytes: totalBytes(icons), add, rename, remove };
}

/**
 * Non-hook read used by ItemIcon.tsx during render. Hits the in-memory cache
 * first (lazily hydrated from localStorage) so resolveEntry stays cheap.
 */
export function readCustomIconById(id: string): CustomIcon | undefined {
  if (!isCustomIconId(id)) return undefined;
  return ensureCache().get(id);
}
