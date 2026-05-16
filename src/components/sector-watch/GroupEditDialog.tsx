// GroupEditDialog: create / edit / delete a custom group (filter view).
//
// Mounted by SectorWatchView and driven entirely through props + callbacks
// (no store access here). The builtin "全部" group (group.builtin === true)
// renders all controls disabled and hides the destructive button as a
// defense-in-depth fallback for INV-7 — the UI path in GroupBar should never
// open this dialog for that group.
//
// References:
//   - design.md §Components and Interfaces / Component 7 (props shape)
//   - requirements.md §Req 8.5~8.10 (group CRUD + builtin handling)
//   - requirements.md §Req 11.3 (form validation surfaced via FormMessage)

import { useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";

import {
  HEAT_RANK,
  type Group,
  type GroupFormValues,
  type Sector,
  type Stock,
} from "@/lib/sector-watch-store";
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
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ChevronDown } from "lucide-react";
import { StockChip } from "./StockChip";

const NAME_MAX_LENGTH = 64;

export interface GroupEditDialogProps {
  open: boolean;
  mode: "create" | "edit";
  /** Required when mode === "edit". When `group.builtin === true`, all
   *  controls are disabled and the destructive button is hidden (INV-7). */
  group?: Group;
  sectors: Sector[];
  stocks: Stock[];
  /** Existing group names to check uniqueness against. The caller is
   *  responsible for filtering out the builtin "全部" group and, in edit
   *  mode, the group being edited (so resubmitting the same name is a pass).
   *  Names may be untrimmed; the schema trims before comparison. */
  existingGroupNames: string[];
  onSubmit: (payload: GroupFormValues) => void;
  /** Only invoked from edit mode on a non-builtin group. */
  onRemove?: (groupId: string) => void;
  onClose: () => void;
}

/**
 * Build the zod schema once. The uniqueness refine reads `existingGroupNames`
 * through a ref so the schema identity stays stable across renders (RHF's
 * resolver is captured on first useForm call); the ref keeps the comparison
 * set fresh whenever the prop changes.
 */
function useGroupFormSchema(existingGroupNames: string[]) {
  const namesRef = useRef<string[]>(existingGroupNames);
  useEffect(() => {
    namesRef.current = existingGroupNames;
  }, [existingGroupNames]);

  return useMemo(
    () =>
      z.object({
        name: z
          .string()
          .min(1, "分组名不能为空")
          .max(NAME_MAX_LENGTH, `分组名长度不能超过 ${NAME_MAX_LENGTH} 个字符`)
          .refine(
            (raw) => {
              const trimmed = raw.trim();
              if (trimmed.length === 0) return true; // min(1) handles this case
              return !namesRef.current.some((existing) => existing.trim() === trimmed);
            },
            { message: "分组名已存在" },
          ),
        tickerIds: z.array(z.string()),
      }),
    [],
  );
}

export function GroupEditDialog({
  open,
  mode,
  group,
  sectors,
  stocks,
  existingGroupNames,
  onSubmit,
  onRemove,
  onClose,
}: GroupEditDialogProps) {
  const isBuiltin = group?.builtin === true;
  const isEditMode = mode === "edit";

  const schema = useGroupFormSchema(existingGroupNames);

  const form = useForm<GroupFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: group?.name ?? "",
      tickerIds: group?.tickerIds ?? [],
    },
  });

  // Reset form whenever the dialog opens or the target group changes, so a
  // re-open after edits starts from the persisted (or empty) values rather
  // than the previous form draft.
  useEffect(() => {
    if (open) {
      form.reset({
        name: group?.name ?? "",
        tickerIds: group?.tickerIds ?? [],
      });
    }
  }, [open, group?.id, group?.name, group?.tickerIds, form]);

  // --- Stocks bucketed by sector -----------------------------------------
  // Render only sectors that actually have stocks (an empty bucket would be
  // visual noise in the picker). Within each bucket, sort by heat desc then
  // ticker asc to match the main view convention. Iterate over sectors first
  // so the UI order tracks sector.order rather than stock insertion order.

  const sectionsBySector = useMemo(() => {
    const stockBySectorId = new Map<string, Stock[]>();
    for (const s of stocks) {
      const bucket = stockBySectorId.get(s.sectorId);
      if (bucket) bucket.push(s);
      else stockBySectorId.set(s.sectorId, [s]);
    }
    for (const bucket of stockBySectorId.values()) {
      bucket.sort(
        (a, b) =>
          HEAT_RANK[b.heat] - HEAT_RANK[a.heat] ||
          a.ticker.localeCompare(b.ticker, undefined, { sensitivity: "variant" }),
      );
    }
    return [...sectors]
      .sort((a, b) => a.order - b.order)
      .map((sector) => ({
        sector,
        stocks: stockBySectorId.get(sector.id) ?? [],
      }))
      .filter((entry) => entry.stocks.length > 0);
  }, [sectors, stocks]);

  // --- Submission ---------------------------------------------------------

  const handleValid = (values: GroupFormValues) => {
    onSubmit({
      name: values.name.trim(),
      tickerIds: values.tickerIds,
    });
    onClose();
  };

  const handleConfirmRemove = () => {
    if (!group || !onRemove) return;
    onRemove(group.id);
    onClose();
  };

  const dialogTitle = isEditMode ? "编辑分组" : "新建分组";
  const dialogDescription = isBuiltin
    ? "「全部」是内置分组,无法修改或删除。"
    : "勾选要包含的股票,组成一个过滤视图。";

  // --- Render -------------------------------------------------------------

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{dialogTitle}</DialogTitle>
          <DialogDescription>{dialogDescription}</DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(handleValid)} className="space-y-4">
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>分组名</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      disabled={isBuiltin}
                      maxLength={NAME_MAX_LENGTH}
                      placeholder="例如:老师持仓"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="tickerIds"
              render={({ field }) => {
                const selectedSet = new Set(field.value);
                const toggleStock = (stockId: string, checked: boolean) => {
                  if (checked) {
                    if (selectedSet.has(stockId)) return;
                    field.onChange([...field.value, stockId]);
                  } else {
                    field.onChange(field.value.filter((id) => id !== stockId));
                  }
                };

                return (
                  <FormItem>
                    <FormLabel>包含的股票</FormLabel>
                    <FormControl>
                      <div className="max-h-[50vh] space-y-2 overflow-y-auto rounded-md border p-2">
                        {sectionsBySector.length === 0 ? (
                          <p className="px-2 py-4 text-sm text-muted-foreground">
                            暂无股票可供选择。先到主视图添加股票,再回来勾选。
                          </p>
                        ) : (
                          sectionsBySector.map(({ sector, stocks: sectorStocks }) => {
                            const selectedCount = sectorStocks.filter((s) =>
                              selectedSet.has(s.id),
                            ).length;
                            return (
                              <SectorBucket
                                key={sector.id}
                                sector={sector}
                                stocks={sectorStocks}
                                selectedSet={selectedSet}
                                selectedCount={selectedCount}
                                disabled={isBuiltin}
                                onToggle={toggleStock}
                              />
                            );
                          })
                        )}
                      </div>
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                );
              }}
            />

            <DialogFooter className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              {/*
               * Layout note: the destructive button sits on the left while
               * cancel / submit stay on the right. Hidden entirely for the
               * builtin group (INV-7) and for create mode.
               */}
              <div className="sm:order-first">
                {isEditMode && !isBuiltin && group && onRemove ? (
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button type="button" variant="destructive">
                        删除分组
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>删除分组「{group.name}」?</AlertDialogTitle>
                        <AlertDialogDescription>
                          删除后无法恢复。该操作不会影响其中的股票本身,只会移除这个过滤视图。
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>取消</AlertDialogCancel>
                        <AlertDialogAction onClick={handleConfirmRemove}>
                          确认删除
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                ) : null}
              </div>

              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" onClick={onClose}>
                  取消
                </Button>
                <Button type="submit" disabled={isBuiltin}>
                  {isEditMode ? "保存" : "创建"}
                </Button>
              </div>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------

interface SectorBucketProps {
  sector: Sector;
  stocks: Stock[];
  selectedSet: Set<string>;
  selectedCount: number;
  disabled: boolean;
  onToggle: (stockId: string, checked: boolean) => void;
}

/**
 * One collapsible row per sector. Defaults to open so the user can scan and
 * tick checkboxes immediately; collapsing stays available for dense lists.
 *
 * Each stock row pairs a Checkbox with a non-interactive <StockChip> preview
 * (onClick is a no-op — the chip is purely a visual cue here, but its hover
 * popover still surfaces the company name, which helps disambiguate tickers).
 */
function SectorBucket({
  sector,
  stocks,
  selectedSet,
  selectedCount,
  disabled,
  onToggle,
}: SectorBucketProps) {
  return (
    <Collapsible defaultOpen className="rounded-md border">
      <CollapsibleTrigger
        type="button"
        className="flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-sm font-medium hover:bg-accent hover:text-accent-foreground [&[data-state=open]>svg]:rotate-180"
      >
        <span className="truncate">{sector.name}</span>
        <span className="flex items-center gap-2 text-xs text-muted-foreground">
          <span>
            {selectedCount} / {stocks.length}
          </span>
          <ChevronDown className="h-4 w-4 transition-transform" aria-hidden="true" />
        </span>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="space-y-1.5 px-3 pb-3 pt-1">
          {stocks.map((stock) => {
            const checkboxId = `group-edit-stock-${stock.id}`;
            const checked = selectedSet.has(stock.id);
            return (
              <div key={stock.id} className="flex items-center gap-2">
                <Checkbox
                  id={checkboxId}
                  checked={checked}
                  disabled={disabled}
                  onCheckedChange={(value) => onToggle(stock.id, value === true)}
                />
                <Label htmlFor={checkboxId} className="flex flex-1 items-center gap-2">
                  <StockChip stock={stock} onClick={() => {}} />
                  {stock.name ? (
                    <span className="truncate text-xs text-muted-foreground">{stock.name}</span>
                  ) : null}
                </Label>
              </div>
            );
          })}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
