import {
  Item,
  CATEGORY_META,
  ExchangeRates,
  summarize,
  formatMoney,
  CURRENCY_SYMBOLS,
} from "@/lib/finance-store";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Download, FileJson, FileSpreadsheet, Upload } from "lucide-react";
import { toast } from "sonner";

interface Props {
  items: Item[];
  rates: ExchangeRates;
  onImport: (items: Item[]) => void;
}

function download(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function toCSV(items: Item[], rates: ExchangeRates) {
  const s = summarize(items, rates);
  const esc = (v: string | number) => {
    const str = String(v);
    return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };
  const lines = ["分类,项目,金额,币种,父项目ID,更新时间,备注"];
  for (const i of items) {
    lines.push(
      [
        CATEGORY_META[i.category].label,
        esc(i.name),
        i.amount,
        i.currency || "CNY",
        i.parentId || "",
        new Date(i.updatedAt).toLocaleString("zh-CN"),
        esc(i.note ?? ""),
      ].join(","),
    );
  }
  lines.push("");
  lines.push("汇总,,,,,");
  lines.push(`现金总额,,${s.cash},,,,`);
  lines.push(`投资,,${s.investment},,,,`);
  lines.push(`冻结,,${s.frozen},,,,`);
  lines.push(`负债,,${s.liability},,,,`);
  lines.push(`可动用资产,,${s.usable},,,,`);
  lines.push(`广义资产,,${s.broad},,,,`);
  lines.push(`净资产,,${s.net},,,,`);
  return "\uFEFF" + lines.join("\n");
}

export function ExportMenu({ items, rates, onImport }: Props) {
  const stamp = new Date().toISOString().slice(0, 10);

  const exportCSV = () => {
    download(`资金看板-${stamp}.csv`, toCSV(items, rates), "text/csv;charset=utf-8");
    toast.success("已导出 CSV");
  };

  const exportJSON = () => {
    const payload = { exportedAt: new Date().toISOString(), rates, items };
    download(`资金看板-${stamp}.json`, JSON.stringify(payload, null, 2), "application/json");
    toast.success("已导出 JSON");
  };

  const importJSON = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/json,.json";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const data = JSON.parse(text);
        const arr: Item[] = Array.isArray(data) ? data : data.items;
        if (!Array.isArray(arr)) throw new Error("格式不正确");
        onImport(arr);
        toast.success(`已导入 ${arr.length} 个项目`);
      } catch (e) {
        toast.error("导入失败：文件格式不正确");
      }
    };
    input.click();
  };

  const printPage = () => window.print();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm">
          <Download className="w-4 h-4" />
          导出
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={exportCSV}>
          <FileSpreadsheet className="w-4 h-4" />
          导出 CSV（Excel）
        </DropdownMenuItem>
        <DropdownMenuItem onClick={exportJSON}>
          <FileJson className="w-4 h-4" />
          导出 JSON（完整备份）
        </DropdownMenuItem>
        <DropdownMenuItem onClick={printPage}>
          <Download className="w-4 h-4" />
          打印 / 另存为 PDF
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={importJSON}>
          <Upload className="w-4 h-4" />从 JSON 导入
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
