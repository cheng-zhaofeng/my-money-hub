import { useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent } from "react";
import { ChevronDown, Sparkles, Upload, Trash2, Pencil } from "lucide-react";
import type { Category } from "@/lib/finance-store";
import { ICON_GROUPS, type IconEntry } from "@/lib/item-icons";
import { normalizeName } from "@/lib/item-icons/normalize";
import {
  customIconToEntry,
  MAX_TOTAL_BYTES,
  useCustomIcons,
  type CustomIcon,
} from "@/lib/item-icons/custom-icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { ItemIcon } from "./ItemIcon";

export interface IconPickerProps {
  value: string | undefined;
  name: string;
  category: Category;
  onChange: (value: string | undefined) => void;
}

export function IconPicker({ value, name, category, onChange }: IconPickerProps) {
  const [open, setOpen] = useState(false);
  const [rawQuery, setRawQuery] = useState("");
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  const { icons: customIcons, totalBytes, add, rename, remove } = useCustomIcons();

  const query = normalizeName(rawQuery);

  // Build the list of visible catalog entries per group, after filtering.
  const visibleByGroup = useMemo(() => {
    return ICON_GROUPS.map((group) => {
      if (query.length === 0) return group.entries;
      return group.entries.filter(
        (e) =>
          normalizeName(e.displayName).includes(query) ||
          e.aliases.some((a) => normalizeName(a).includes(query)),
      );
    });
  }, [query]);

  const visibleCustom = useMemo(() => {
    if (query.length === 0) return customIcons;
    return customIcons.filter((i) => normalizeName(i.displayName).includes(query));
  }, [customIcons, query]);

  const totalVisible = useMemo(
    () => visibleCustom.length + visibleByGroup.reduce((sum, g) => sum + g.length, 0),
    [visibleCustom, visibleByGroup],
  );

  const selectEntry = (id: string) => {
    onChange(id);
    setOpen(false);
  };

  const selectAuto = () => {
    onChange(undefined);
    setOpen(false);
  };

  const focusIndex = (index: number) => {
    const el = gridRef.current?.querySelector<HTMLButtonElement>(`[data-picker-index="${index}"]`);
    el?.focus();
  };

  const getColumns = (): number => {
    const root = gridRef.current;
    if (!root) return 6;
    const buttons = root.querySelectorAll<HTMLButtonElement>("[data-picker-index]");
    if (buttons.length <= 1) return buttons.length || 1;
    const firstTop = buttons[0].offsetTop;
    let cols = 0;
    for (const btn of buttons) {
      if (btn.offsetTop === firstTop) cols += 1;
      else break;
    }
    return Math.max(1, cols);
  };

  const onGridKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    const raw = target.getAttribute("data-picker-index");
    if (raw === null) return;
    const current = Number(raw);
    if (!Number.isFinite(current)) return;

    const cols = getColumns();
    let next = current;
    switch (e.key) {
      case "ArrowRight":
        next = Math.min(totalVisible - 1, current + 1);
        break;
      case "ArrowLeft":
        next = Math.max(0, current - 1);
        break;
      case "ArrowDown":
        next = Math.min(totalVisible - 1, current + cols);
        break;
      case "ArrowUp":
        next = Math.max(0, current - cols);
        break;
      default:
        return;
    }
    e.preventDefault();
    focusIndex(next);
  };

  const onSearchKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" && totalVisible > 0) {
      e.preventDefault();
      focusIndex(0);
    }
  };

  const onUploadClick = () => {
    setUploadError(null);
    fileInputRef.current?.click();
  };

  const onFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (e.target) e.target.value = "";
    if (!file) return;
    setUploadError(null);
    try {
      const defaultName = name.trim() || file.name.replace(/\.[^.]+$/, "") || "自定义图标";
      const icon = await add(defaultName, file);
      // Auto-select the newly uploaded icon so the user sees immediate effect.
      onChange(icon.id);
      setOpen(false);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "上传失败");
    }
  };

  const startRename = (icon: CustomIcon) => {
    setRenamingId(icon.id);
    setRenameDraft(icon.displayName);
  };

  const commitRename = () => {
    if (!renamingId) return;
    if (renameDraft.trim()) rename(renamingId, renameDraft);
    setRenamingId(null);
    setRenameDraft("");
  };

  const onRemove = (icon: CustomIcon) => {
    if (value === icon.id) onChange(undefined);
    remove(icon.id);
  };

  let flatCursor = 0;

  // Humanize the custom-storage budget for the footer.
  const quotaPct = Math.min(100, Math.round((totalBytes / MAX_TOTAL_BYTES) * 100));

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-9 px-2 gap-1.5"
          title="选择图标"
        >
          <ItemIcon name={name} category={category} icon={value} size={20} />
          <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[min(460px,calc(100vw-24px))] max-h-[min(70vh,560px)] overflow-y-auto p-3"
      >
        <Input
          autoFocus
          placeholder="搜索图标……"
          value={rawQuery}
          onChange={(e) => setRawQuery(e.target.value)}
          onKeyDown={onSearchKeyDown}
          className="h-8 text-sm mb-2"
        />

        <button
          type="button"
          onClick={selectAuto}
          className={cn(
            "w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-sm text-left transition",
            "hover:bg-accent",
            value === undefined && "ring-2 ring-primary",
          )}
        >
          <ItemIcon name={name} category={category} icon={undefined} size={20} />
          <span className="flex items-center gap-1 font-medium">
            <Sparkles className="w-3 h-3 text-muted-foreground" />
            自动匹配
          </span>
          <span className="text-xs text-muted-foreground ml-auto truncate">根据名称自动识别</span>
        </button>

        <div ref={gridRef} onKeyDown={onGridKeyDown} className="mt-2">
          {totalVisible === 0 && customIcons.length === 0 && (
            <div className="py-6 text-center text-xs text-muted-foreground">
              没有匹配的图标，点「上传图标」添加自己的
            </div>
          )}

          {/* Custom icons section — always first when there are any */}
          {(visibleCustom.length > 0 || customIcons.length === 0) && (
            <section className="mt-1">
              <div className="flex items-center justify-between px-1 mb-1">
                <h4 className="text-[11px] uppercase tracking-wide text-muted-foreground">
                  我的图标
                </h4>
                <button
                  type="button"
                  onClick={onUploadClick}
                  className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                >
                  <Upload className="w-3 h-3" /> 上传
                </button>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif"
                onChange={onFileChange}
                className="hidden"
              />
              {uploadError && (
                <div className="text-[11px] text-destructive px-1 mb-1">{uploadError}</div>
              )}
              {visibleCustom.length === 0 && customIcons.length === 0 && (
                <div className="text-[11px] text-muted-foreground px-1">
                  上传本地图片，所有项目都能选用
                </div>
              )}
              {visibleCustom.length > 0 && (
                <div className="grid grid-cols-5 sm:grid-cols-6 gap-1.5">
                  {visibleCustom.map((icon) => {
                    const idx = flatCursor;
                    flatCursor += 1;
                    const selected = value === icon.id;
                    const entry = customIconToEntry(icon);
                    return (
                      <div key={icon.id} className="group relative">
                        <button
                          type="button"
                          data-picker-index={idx}
                          onClick={() => selectEntry(icon.id)}
                          title={icon.displayName}
                          className={cn(
                            "h-12 w-full flex items-center justify-center rounded-md transition bg-muted/40",
                            "hover:bg-accent focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                            selected && "ring-2 ring-primary",
                          )}
                        >
                          {entry.render({ size: 28 })}
                        </button>
                        <div className="absolute -top-1 -right-1 flex gap-0.5 opacity-0 group-hover:opacity-100 transition">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              startRename(icon);
                            }}
                            className="h-5 w-5 rounded-full bg-background border border-border flex items-center justify-center text-muted-foreground hover:text-foreground"
                            title="重命名"
                          >
                            <Pencil className="w-2.5 h-2.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onRemove(icon);
                            }}
                            className="h-5 w-5 rounded-full bg-background border border-border flex items-center justify-center text-destructive hover:bg-destructive hover:text-destructive-foreground"
                            title="删除"
                          >
                            <Trash2 className="w-2.5 h-2.5" />
                          </button>
                        </div>
                        <div className="mt-0.5 text-[10px] text-center text-muted-foreground truncate px-0.5">
                          {renamingId === icon.id ? (
                            <Input
                              autoFocus
                              value={renameDraft}
                              onChange={(e) => setRenameDraft(e.target.value)}
                              onBlur={commitRename}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") commitRename();
                                if (e.key === "Escape") {
                                  setRenamingId(null);
                                  setRenameDraft("");
                                }
                              }}
                              className="h-5 text-[10px] px-1"
                            />
                          ) : (
                            icon.displayName
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              {customIcons.length > 0 && (
                <div className="mt-2 h-1 w-full bg-muted rounded overflow-hidden">
                  <div
                    className="h-full bg-primary/60"
                    style={{ width: `${quotaPct}%` }}
                    title={`已使用约 ${quotaPct}% / 2MB`}
                  />
                </div>
              )}
            </section>
          )}

          {ICON_GROUPS.map((group, gi) => {
            const visible = visibleByGroup[gi];
            if (visible.length === 0) return null;
            return (
              <section key={group.id} className="mt-2">
                <h4 className="text-[11px] uppercase tracking-wide text-muted-foreground mb-1 px-1">
                  {group.label}
                </h4>
                <div className="grid grid-cols-6 sm:grid-cols-7 gap-1.5">
                  {visible.map((entry: IconEntry) => {
                    const idx = flatCursor;
                    flatCursor += 1;
                    const selected = value === entry.id;
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        data-picker-index={idx}
                        onClick={() => selectEntry(entry.id)}
                        title={entry.displayName}
                        className={cn(
                          "h-10 w-10 flex items-center justify-center rounded-md transition",
                          "hover:bg-accent focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                          selected && "ring-2 ring-primary",
                        )}
                      >
                        <ItemIcon
                          name={entry.displayName}
                          category={category}
                          icon={entry.id}
                          size={22}
                        />
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
