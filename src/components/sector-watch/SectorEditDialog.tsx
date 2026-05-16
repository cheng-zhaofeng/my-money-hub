// SectorEditDialog: manage all sectors (rename / reorder / create / delete with
// cascade strategy). Mounted by SectorWatchView and driven entirely through
// props + callbacks; no store access here.
//
// References:
//   - design.md §Components and Interfaces / Component 6 (props shape)
//   - design.md §Sequence Diagrams / 删除赛道流程 (delete flow)
//   - requirements.md §Req 7 (sector CRUD + cascade strategy)

import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { ChevronDown, ChevronUp, Plus, Trash2 } from "lucide-react";

import type { RemoveSectorPlan, Sector, Stock } from "@/lib/sector-watch-store";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const NAME_MAX_LENGTH = 64;

type RemoveStrategyChoice = "move" | "cascade" | null;

export interface SectorEditDialogProps {
  open: boolean;
  sectors: Sector[];
  stocks: Stock[];
  onRename: (sectorId: string, name: string) => void;
  onMove: (sectorId: string, dir: "up" | "down") => void;
  onCreate: (name: string) => void;
  onRemove: (sectorId: string, plan: RemoveSectorPlan) => void;
  onClose: () => void;
}

/** Local-only validation for sector names: trimmed-non-empty and ≤ 64 chars. */
function validateSectorName(
  raw: string,
): { ok: true; value: string } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return { ok: false, error: "名称不能为空" };
  if (trimmed.length > NAME_MAX_LENGTH) {
    return { ok: false, error: `名称过长(最多 ${NAME_MAX_LENGTH} 字符)` };
  }
  return { ok: true, value: trimmed };
}

export function SectorEditDialog({
  open,
  sectors,
  stocks,
  onRename,
  onMove,
  onCreate,
  onRemove,
  onClose,
}: SectorEditDialogProps) {
  // Display order: by sector.order ascending. Memoized so first/last index
  // checks remain stable while rendering rows.
  const sortedSectors = useMemo(() => [...sectors].sort((a, b) => a.order - b.order), [sectors]);

  // Per-row local state. Keyed by sector.id.
  // - editedNames: controlled input value for inline rename. Falls back to the
  //   sector's persisted name if the row hasn't been touched yet.
  // - renameErrors: inline validation error message (per row).
  const [editedNames, setEditedNames] = useState<Record<string, string>>({});
  const [renameErrors, setRenameErrors] = useState<Record<string, string>>({});

  // Expanded delete-mode state for non-empty sectors. At most one row at a time.
  const [removingSectorId, setRemovingSectorId] = useState<string | null>(null);
  const [removeStrategy, setRemoveStrategy] = useState<RemoveStrategyChoice>(null);
  const [removeTargetSectorId, setRemoveTargetSectorId] = useState<string | null>(null);

  // Bottom "new sector" inline input state.
  const [newSectorName, setNewSectorName] = useState("");
  const [newSectorError, setNewSectorError] = useState<string | null>(null);

  // Reset all transient UI state when the dialog closes so a re-open is clean.
  useEffect(() => {
    if (!open) {
      setEditedNames({});
      setRenameErrors({});
      setRemovingSectorId(null);
      setRemoveStrategy(null);
      setRemoveTargetSectorId(null);
      setNewSectorName("");
      setNewSectorError(null);
    }
  }, [open]);

  // If the row currently in delete-mode disappears (e.g. parent removed it),
  // collapse back to default state.
  useEffect(() => {
    if (removingSectorId && !sectors.some((s) => s.id === removingSectorId)) {
      setRemovingSectorId(null);
      setRemoveStrategy(null);
      setRemoveTargetSectorId(null);
    }
  }, [sectors, removingSectorId]);

  // Pre-bucket stocks by sectorId once per render to avoid O(n*m) lookups
  // inside the row map.
  const stockCountBySector = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of stocks) counts.set(s.sectorId, (counts.get(s.sectorId) ?? 0) + 1);
    return counts;
  }, [stocks]);

  // --- Rename helpers ---------------------------------------------------

  const getDisplayName = (sector: Sector): string =>
    editedNames[sector.id] !== undefined ? editedNames[sector.id] : sector.name;

  /**
   * Commit a rename for a sector. Validates locally; only calls onRename when
   * the trimmed value differs from the current name to avoid double-firing
   * between blur and Enter.
   */
  const commitRename = (sector: Sector) => {
    const draft = editedNames[sector.id];
    if (draft === undefined) return; // never edited
    const result = validateSectorName(draft);
    if (!result.ok) {
      setRenameErrors((prev) => ({ ...prev, [sector.id]: result.error }));
      return;
    }
    setRenameErrors((prev) => {
      const next = { ...prev };
      delete next[sector.id];
      return next;
    });
    if (result.value === sector.name) return;
    onRename(sector.id, result.value);
  };

  // --- Delete helpers ---------------------------------------------------

  const enterDeleteMode = (sectorId: string) => {
    setRemovingSectorId(sectorId);
    setRemoveStrategy(null);
    setRemoveTargetSectorId(null);
  };

  const exitDeleteMode = () => {
    setRemovingSectorId(null);
    setRemoveStrategy(null);
    setRemoveTargetSectorId(null);
  };

  /** Build the RemoveSectorPlan from the current strategy panel selection. */
  const buildPlan = (): RemoveSectorPlan | null => {
    if (removeStrategy === "cascade") return { strategy: "cascade" };
    if (removeStrategy === "move" && removeTargetSectorId) {
      return { strategy: "move", targetSectorId: removeTargetSectorId };
    }
    return null;
  };

  const isConfirmEnabled = buildPlan() !== null;

  const confirmRemoveNonEmpty = (sectorId: string) => {
    const plan = buildPlan();
    if (!plan) return;
    onRemove(sectorId, plan);
    exitDeleteMode();
  };

  const confirmRemoveEmpty = (sectorId: string) => {
    onRemove(sectorId, { strategy: "delete-empty" });
  };

  // --- Create helpers ---------------------------------------------------

  const submitNewSector = () => {
    const result = validateSectorName(newSectorName);
    if (!result.ok) {
      setNewSectorError(result.error);
      return;
    }
    setNewSectorError(null);
    onCreate(result.value);
    setNewSectorName("");
  };

  const handleNewSectorKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      submitNewSector();
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>管理赛道</DialogTitle>
          <DialogDescription>修改名称、调整顺序、新建或删除赛道。</DialogDescription>
        </DialogHeader>

        <div className="max-h-[60vh] space-y-2 overflow-y-auto pr-1">
          {sortedSectors.map((sector, index) => {
            const isFirst = index === 0;
            const isLast = index === sortedSectors.length - 1;
            const stockCount = stockCountBySector.get(sector.id) ?? 0;
            const renameError = renameErrors[sector.id];
            const isRemoving = removingSectorId === sector.id;
            const isEmpty = stockCount === 0;
            const moveTargets = sortedSectors.filter((s) => s.id !== sector.id);

            return (
              <div key={sector.id} className="rounded-md border p-2">
                <div className="flex items-center gap-2">
                  <div className="flex-1 min-w-0">
                    <Input
                      value={getDisplayName(sector)}
                      onChange={(event) =>
                        setEditedNames((prev) => ({
                          ...prev,
                          [sector.id]: event.target.value,
                        }))
                      }
                      onBlur={() => commitRename(sector)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          (event.currentTarget as HTMLInputElement).blur();
                          commitRename(sector);
                        }
                      }}
                      aria-label={`重命名赛道 ${sector.name}`}
                      aria-invalid={renameError ? true : undefined}
                    />
                  </div>

                  {sector.builtin ? (
                    <Badge variant="secondary" className="shrink-0">
                      内置
                    </Badge>
                  ) : null}

                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="上移"
                    disabled={isFirst}
                    onClick={() => onMove(sector.id, "up")}
                  >
                    <ChevronUp />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="下移"
                    disabled={isLast}
                    onClick={() => onMove(sector.id, "down")}
                  >
                    <ChevronDown />
                  </Button>

                  {isEmpty ? (
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`删除赛道 ${sector.name}`}
                        >
                          <Trash2 />
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>删除赛道「{sector.name}」?</AlertDialogTitle>
                          <AlertDialogDescription>
                            该赛道下没有股票,删除后无法恢复。
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>取消</AlertDialogCancel>
                          <AlertDialogAction onClick={() => confirmRemoveEmpty(sector.id)}>
                            确认删除
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  ) : (
                    <Button
                      type="button"
                      variant={isRemoving ? "secondary" : "ghost"}
                      size="icon"
                      aria-label={`删除赛道 ${sector.name}`}
                      onClick={() => (isRemoving ? exitDeleteMode() : enterDeleteMode(sector.id))}
                    >
                      <Trash2 />
                    </Button>
                  )}
                </div>

                {renameError ? (
                  <p className="mt-1 text-xs text-destructive" role="alert">
                    {renameError}
                  </p>
                ) : null}

                {isRemoving && !isEmpty ? (
                  <div className="mt-3 space-y-3 rounded-md border border-dashed p-3">
                    <p className="text-sm text-muted-foreground">
                      该赛道下有 {stockCount} 只股票,请选择删除策略:
                    </p>
                    <RadioGroup
                      value={removeStrategy ?? ""}
                      onValueChange={(value) => {
                        if (value === "move" || value === "cascade") {
                          setRemoveStrategy(value);
                          if (value === "cascade") setRemoveTargetSectorId(null);
                        }
                      }}
                    >
                      <div className="flex flex-col gap-2">
                        <div className="flex items-start gap-2">
                          <RadioGroupItem
                            value="move"
                            id={`remove-move-${sector.id}`}
                            className="mt-1"
                          />
                          <div className="flex-1 space-y-2">
                            <Label htmlFor={`remove-move-${sector.id}`}>移到目标赛道</Label>
                            <Select
                              value={removeTargetSectorId ?? ""}
                              onValueChange={(value) => {
                                setRemoveStrategy("move");
                                setRemoveTargetSectorId(value);
                              }}
                              disabled={removeStrategy !== "move" || moveTargets.length === 0}
                            >
                              <SelectTrigger className="w-full">
                                <SelectValue placeholder="选择目标赛道" />
                              </SelectTrigger>
                              <SelectContent>
                                {moveTargets.map((target) => (
                                  <SelectItem key={target.id} value={target.id}>
                                    {target.name}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        </div>
                        <div className="flex items-start gap-2">
                          <RadioGroupItem
                            value="cascade"
                            id={`remove-cascade-${sector.id}`}
                            className="mt-1"
                          />
                          <Label htmlFor={`remove-cascade-${sector.id}`} className="leading-snug">
                            连同股票一起删除({stockCount} 只)
                          </Label>
                        </div>
                      </div>
                    </RadioGroup>

                    <div className="flex items-center justify-end gap-2">
                      <Button type="button" variant="outline" size="sm" onClick={exitDeleteMode}>
                        取消
                      </Button>
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button
                            type="button"
                            variant="destructive"
                            size="sm"
                            disabled={!isConfirmEnabled}
                          >
                            确认删除
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>删除赛道「{sector.name}」?</AlertDialogTitle>
                            <AlertDialogDescription>
                              {removeStrategy === "move"
                                ? `将把 ${stockCount} 只股票移动到目标赛道,然后删除当前赛道。`
                                : `将连同 ${stockCount} 只股票一起删除,无法恢复。`}
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>取消</AlertDialogCancel>
                            <AlertDialogAction onClick={() => confirmRemoveNonEmpty(sector.id)}>
                              确认删除
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>

        <div className="border-t pt-3">
          <div className="flex items-center gap-2">
            <Input
              value={newSectorName}
              onChange={(event) => {
                setNewSectorName(event.target.value);
                if (newSectorError) setNewSectorError(null);
              }}
              onKeyDown={handleNewSectorKeyDown}
              placeholder="新赛道名"
              aria-label="新赛道名"
              aria-invalid={newSectorError ? true : undefined}
            />
            <Button
              type="button"
              size="icon"
              aria-label="新建赛道"
              onClick={submitNewSector}
              disabled={newSectorName.trim().length === 0}
            >
              <Plus />
            </Button>
          </div>
          {newSectorError ? (
            <p className="mt-1 text-xs text-destructive" role="alert">
              {newSectorError}
            </p>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
