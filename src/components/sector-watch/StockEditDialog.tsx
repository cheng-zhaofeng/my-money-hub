import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Plus, Trash2 } from "lucide-react";

import type { Heat, Sector, Stock, StockFormValues } from "@/lib/sector-watch-store";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";

export interface StockEditDialogProps {
  open: boolean;
  mode: "create" | "edit";
  stock?: Stock;
  presetSectorId?: string;
  sectors: Sector[];
  /** Uppercase tickers from the global pool, used for INV-1 uniqueness check. */
  existingTickers: string[];
  onSubmit: (payload: StockFormValues) => void;
  onRemove?: (stockId: string) => void;
  /** Returns the freshly created sector's id so the form can adopt it. */
  onCreateSector: (name: string) => string;
  onClose: () => void;
}

/**
 * Sentinel value for the "+ 新建赛道" item in the sector <Select>. Radix Select
 * requires a non-empty string value, and using a sentinel keeps the inline-
 * create UX off the form's `sectorId` field — it is consumed locally and never
 * submitted.
 */
const SECTOR_CREATE_SENTINEL = "__create__";

const HEAT_LABEL: Record<Heat, string> = {
  hot: "Hot",
  high: "High",
  mid: "Mid",
  base: "Base",
};

const HEAT_ORDER: Heat[] = ["hot", "high", "mid", "base"];

interface FormShape {
  ticker: string;
  name?: string;
  sectorId: string;
  heat: Heat;
}

/**
 * Stock add / edit / remove dialog. All validation lives in the zod schema
 * (req §6.4) — the form does not call the store on validation failure, does
 * not auto-close, and does not toast (req §11.3).
 *
 * Notes:
 *   - The schema is rebuilt with `useMemo` because uniqueness depends on
 *     `existingTickers`, `mode`, and the stock under edit. Recreating per
 *     prop change avoids stale closure bugs in the refine.
 *   - `ticker` is normalized via `.transform(s => s.trim().toUpperCase())`
 *     at submit time, so the input field can show the user's raw text and
 *     avoid caret jumps from live uppercasing.
 *   - The sector `<Select>` lists sectors plus a "+ 新建赛道" sentinel item;
 *     selecting the sentinel reveals an inline name input + confirm button
 *     instead of writing the sentinel into the form.
 */
export function StockEditDialog({
  open,
  mode,
  stock,
  presetSectorId,
  sectors,
  existingTickers,
  onSubmit,
  onRemove,
  onCreateSector,
  onClose,
}: StockEditDialogProps) {
  // Build initial form values from props. mode=edit prefers the stock entry;
  // mode=create prefers the preset sector or falls back to the first sector.
  const defaultValues = useMemo<FormShape>(() => {
    if (mode === "edit" && stock) {
      return {
        ticker: stock.ticker,
        name: stock.name ?? "",
        sectorId: stock.sectorId,
        heat: stock.heat,
      };
    }
    return {
      ticker: "",
      name: "",
      sectorId: presetSectorId ?? sectors[0]?.id ?? "",
      heat: "base",
    };
  }, [mode, stock, presetSectorId, sectors]);

  const schema = useMemo(() => {
    return z.object({
      ticker: z
        .string()
        .min(1, "ticker 不能为空")
        .max(10, "ticker 过长")
        .transform((s) => s.trim().toUpperCase())
        .refine((t) => !existingTickers.includes(t) || (mode === "edit" && stock?.ticker === t), {
          message: "ticker 已存在",
        }),
      name: z.string().max(64).optional(),
      sectorId: z
        .string()
        .refine((id) => sectors.some((s) => s.id === id), { message: "请选择有效赛道" }),
      heat: z.enum(["hot", "high", "mid", "base"]),
    });
  }, [existingTickers, mode, stock, sectors]);

  const form = useForm<FormShape>({
    resolver: zodResolver(schema),
    defaultValues,
    mode: "onSubmit",
  });

  // Re-seed the form whenever the dialog reopens or the target entity changes.
  // Without this, switching between two different stocks (or between create and
  // edit) would reuse the stale values from the previous session.
  useEffect(() => {
    if (open) {
      form.reset(defaultValues);
      setCreatingSector(false);
      setNewSectorName("");
      setNewSectorError(null);
      setRemoveOpen(false);
    }
  }, [open, defaultValues, form]);

  // Inline "+ 新建赛道" state. `creatingSector` is local UI only — the form's
  // sectorId field never holds the sentinel.
  const [creatingSector, setCreatingSector] = useState(false);
  const [newSectorName, setNewSectorName] = useState("");
  const [newSectorError, setNewSectorError] = useState<string | null>(null);

  // AlertDialog for the destructive "删除股票" path (mode=edit only).
  const [removeOpen, setRemoveOpen] = useState(false);

  const handleSubmit = form.handleSubmit((values) => {
    onSubmit(values satisfies StockFormValues);
    onClose();
  });

  const handleConfirmCreateSector = () => {
    const trimmed = newSectorName.trim();
    if (trimmed.length === 0) {
      setNewSectorError("赛道名不能为空");
      return;
    }
    try {
      const newId = onCreateSector(trimmed);
      form.setValue("sectorId", newId, { shouldValidate: true, shouldDirty: true });
      setCreatingSector(false);
      setNewSectorName("");
      setNewSectorError(null);
    } catch (err) {
      setNewSectorError(err instanceof Error ? err.message : "新建赛道失败");
    }
  };

  // Aggregate the first form error into a single top-of-dialog alert (req §6.5
  // / §11.3). We surface the first error to keep the alert focused; per-field
  // <FormMessage> still renders inline.
  const errors = form.formState.errors;
  const topError =
    errors.ticker?.message ??
    errors.sectorId?.message ??
    errors.name?.message ??
    errors.heat?.message ??
    null;

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(o) => {
          if (!o) onClose();
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{mode === "edit" ? "编辑股票" : "新增股票"}</DialogTitle>
          </DialogHeader>

          {topError ? (
            <Alert variant="destructive">
              <AlertDescription>{topError}</AlertDescription>
            </Alert>
          ) : null}

          <Form {...form}>
            <form onSubmit={handleSubmit} className="space-y-4">
              <FormField
                control={form.control}
                name="ticker"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Ticker</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        placeholder="例如 NVDA"
                        autoComplete="off"
                        // Intentionally not uppercased on change; the zod
                        // transform handles normalization at submit time so
                        // the caret does not jump while typing.
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>公司名(可选)</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        value={field.value ?? ""}
                        placeholder="例如 NVIDIA"
                        autoComplete="off"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="sectorId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>赛道</FormLabel>
                    <Select
                      value={field.value}
                      onValueChange={(value) => {
                        if (value === SECTOR_CREATE_SENTINEL) {
                          setCreatingSector(true);
                          setNewSectorName("");
                          setNewSectorError(null);
                          return;
                        }
                        field.onChange(value);
                      }}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="选择赛道" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {[...sectors]
                          .sort((a, b) => a.order - b.order)
                          .map((sector) => (
                            <SelectItem key={sector.id} value={sector.id}>
                              {sector.name}
                            </SelectItem>
                          ))}
                        <SelectItem value={SECTOR_CREATE_SENTINEL}>+ 新建赛道</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                    {creatingSector ? (
                      <div className="space-y-1 pt-2">
                        <div className="flex items-center gap-2">
                          <Input
                            value={newSectorName}
                            onChange={(e) => {
                              setNewSectorName(e.target.value);
                              if (newSectorError) setNewSectorError(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                handleConfirmCreateSector();
                              }
                            }}
                            placeholder="新赛道名"
                            autoFocus
                          />
                          <Button type="button" size="sm" onClick={handleConfirmCreateSector}>
                            <Plus />
                            确认
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setCreatingSector(false);
                              setNewSectorName("");
                              setNewSectorError(null);
                            }}
                          >
                            取消
                          </Button>
                        </div>
                        {newSectorError ? (
                          <p className="text-[0.8rem] font-medium text-destructive">
                            {newSectorError}
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="heat"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>热度</FormLabel>
                    <FormControl>
                      <div className="sw-heat-picker" role="radiogroup">
                        {HEAT_ORDER.map((heat) => {
                          const selected = field.value === heat;
                          return (
                            <button
                              key={heat}
                              type="button"
                              role="radio"
                              aria-checked={selected}
                              aria-pressed={selected}
                              onClick={() => field.onChange(heat)}
                              className={selected ? `sel ${heat}` : ""}
                            >
                              {HEAT_LABEL[heat]}
                            </button>
                          );
                        })}
                      </div>
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <DialogFooter className="gap-2 sm:justify-between">
                {mode === "edit" && onRemove && stock ? (
                  <Button type="button" variant="destructive" onClick={() => setRemoveOpen(true)}>
                    <Trash2 />
                    删除股票
                  </Button>
                ) : (
                  <span />
                )}
                <div className="flex gap-2">
                  <Button type="button" variant="outline" onClick={onClose}>
                    取消
                  </Button>
                  <Button type="submit">{mode === "edit" ? "保存" : "新增"}</Button>
                </div>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {mode === "edit" && stock && onRemove ? (
        <AlertDialog open={removeOpen} onOpenChange={setRemoveOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>删除股票 {stock.ticker}?</AlertDialogTitle>
              <AlertDialogDescription>
                删除后该股票将从所有分组中同步移除,此操作不可撤销。
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>取消</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={() => {
                  onRemove(stock.id);
                  setRemoveOpen(false);
                  onClose();
                }}
              >
                确认删除
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}
    </>
  );
}
