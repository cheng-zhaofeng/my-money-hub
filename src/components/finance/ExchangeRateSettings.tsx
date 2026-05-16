import { useState } from "react";
import { ExchangeRates, fetchLiveRates } from "@/lib/finance-store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Settings2, Check, RefreshCw } from "lucide-react";
import { toast } from "sonner";

interface Props {
  rates: ExchangeRates;
  onUpdate: (rates: Partial<ExchangeRates>) => void;
}

export function ExchangeRateSettings({ rates, onUpdate }: Props) {
  const [usd, setUsd] = useState(String(rates.USD_CNY));
  const [hkd, setHkd] = useState(String(rates.HKD_CNY));
  const [open, setOpen] = useState(false);
  const [fetching, setFetching] = useState(false);

  const save = () => {
    const usdVal = Number(usd);
    const hkdVal = Number(hkd);
    if (usdVal <= 0 || hkdVal <= 0) {
      toast.error("汇率必须大于 0");
      return;
    }
    onUpdate({ USD_CNY: usdVal, HKD_CNY: hkdVal });
    toast.success("汇率已更新");
    setOpen(false);
  };

  const fetchRates = async () => {
    setFetching(true);
    const live = await fetchLiveRates();
    setFetching(false);
    if (live) {
      setUsd(String(live.USD_CNY));
      setHkd(String(live.HKD_CNY));
      onUpdate(live);
      toast.success(`汇率已更新：1 USD = ${live.USD_CNY} CNY，1 HKD = ${live.HKD_CNY} CNY`);
    } else {
      toast.error("获取实时汇率失败，请稍后重试或手动输入");
    }
  };

  return (
    <Popover
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (v) {
          setUsd(String(rates.USD_CNY));
          setHkd(String(rates.HKD_CNY));
        }
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="gap-1.5">
          <Settings2 className="w-4 h-4" />
          汇率
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80" align="end">
        <div className="space-y-4">
          <div>
            <h4 className="font-medium text-sm text-foreground mb-1">全局汇率设置</h4>
            <p className="text-xs text-muted-foreground">所有外币金额将按此汇率折算为人民币</p>
          </div>
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <label className="text-sm text-muted-foreground w-20 shrink-0">1 USD =</label>
              <Input
                type="number"
                step="0.0001"
                value={usd}
                onChange={(e) => setUsd(e.target.value)}
                className="flex-1"
                onKeyDown={(e) => e.key === "Enter" && save()}
              />
              <span className="text-sm text-muted-foreground">CNY</span>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-sm text-muted-foreground w-20 shrink-0">1 HKD =</label>
              <Input
                type="number"
                step="0.0001"
                value={hkd}
                onChange={(e) => setHkd(e.target.value)}
                className="flex-1"
                onKeyDown={(e) => e.key === "Enter" && save()}
              />
              <span className="text-sm text-muted-foreground">CNY</span>
            </div>
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              className="flex-1 gap-1.5"
              onClick={fetchRates}
              disabled={fetching}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${fetching ? "animate-spin" : ""}`} />
              {fetching ? "获取中…" : "获取实时汇率"}
            </Button>
            <Button size="sm" className="flex-1 gap-1.5" onClick={save}>
              <Check className="w-3.5 h-3.5" />
              保存
            </Button>
          </div>
          <p className="text-[11px] text-muted-foreground text-center">
            数据来源：currency-api（每日更新，免费无限制）
          </p>
        </div>
      </PopoverContent>
    </Popover>
  );
}
