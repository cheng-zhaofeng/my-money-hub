import { useState } from "react";
import {
  CATEGORY_META,
  Category,
  Currency,
  Item,
  ExchangeRates,
  formatMoney,
  calcItemTotal,
  sortByAmount,
  buildTree,
  CURRENCY_SYMBOLS,
} from "@/lib/finance-store";
import { collectExistingGroups, CATEGORY_GROUP_SUGGESTIONS } from "@/lib/item-groups";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Plus, Pencil, Trash2, Check, X, ChevronRight, ChevronDown } from "lucide-react";
import { ItemIcon } from "./ItemIcon";
import { IconPicker } from "./IconPicker";
import { GroupPieChart } from "./GroupPieChart";

interface Props {
  category: Category;
  items: Item[]; // flat items for this category
  rates: ExchangeRates;
  onAdd: (
    category: Category,
    name: string,
    amount: number,
    currency?: Currency,
    parentId?: string,
  ) => void;
  onUpdate: (id: string, patch: Partial<Item>) => void;
  onRemove: (id: string) => void;
}

export function CategorySection({ category, items, rates, onAdd, onUpdate, onRemove }: Props) {
  const meta = CATEGORY_META[category];
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState<Currency>("CNY");

  // Build tree and sort
  const tree = buildTree(items);
  const sorted = sortByAmount(tree, rates);
  const total = sorted.reduce((sum, item) => sum + calcItemTotal(item, rates), 0);

  const submit = () => {
    if (!name.trim()) return;
    onAdd(category, name.trim(), Number(amount) || 0, currency);
    setName("");
    setAmount("");
    setCurrency("CNY");
    setAdding(false);
  };

  return (
    <div
      className="rounded-xl bg-card border border-border overflow-hidden"
      style={{ boxShadow: "var(--shadow-soft)" }}
    >
      <div
        className="px-5 py-4 flex items-center justify-between border-b border-border"
        style={{ background: `color-mix(in oklab, ${meta.tone} 6%, transparent)` }}
      >
        <div className="flex items-center gap-3">
          <span className="w-2.5 h-2.5 rounded-full" style={{ background: meta.tone }} />
          <div>
            <div className="font-semibold text-foreground">{meta.label}</div>
            <div className="text-xs text-muted-foreground">{meta.description}</div>
          </div>
        </div>
        <div className="text-right">
          <div className="text-[11px] text-muted-foreground">小计 (CNY)</div>
          <div className="font-semibold tabular-nums" style={{ color: meta.tone }}>
            {formatMoney(total)}
          </div>
        </div>
      </div>

      <div className="divide-y divide-border">
        {sorted.length === 0 && !adding && (
          <div className="px-5 py-8 text-center text-sm text-muted-foreground">
            暂无项目，点击下方添加
          </div>
        )}
        {sorted.map((item) => (
          <TreeRow
            key={item.id}
            item={item}
            depth={0}
            category={category}
            rates={rates}
            allItems={items}
            onAdd={onAdd}
            onUpdate={onUpdate}
            onRemove={onRemove}
          />
        ))}
        {adding && (
          <AddRow
            category={category}
            name={name}
            amount={amount}
            currency={currency}
            onNameChange={setName}
            onAmountChange={setAmount}
            onCurrencyChange={setCurrency}
            onSubmit={submit}
            onCancel={() => setAdding(false)}
          />
        )}
      </div>

      <GroupPieChart category={category} items={sorted} rates={rates} />

      {!adding && (
        <button
          onClick={() => setAdding(true)}
          className="w-full px-5 py-3 text-sm text-muted-foreground hover:text-foreground hover:bg-accent/40 transition flex items-center justify-center gap-1.5 border-t border-border"
        >
          <Plus className="w-4 h-4" /> 添加项目
        </button>
      )}
    </div>
  );
}

// --- Tree Row (recursive) ---

function TreeRow({
  item,
  depth,
  category,
  rates,
  allItems,
  onAdd,
  onUpdate,
  onRemove,
}: {
  item: Item;
  depth: number;
  category: Category;
  rates: ExchangeRates;
  allItems: Item[];
  onAdd: (
    category: Category,
    name: string,
    amount: number,
    currency?: Currency,
    parentId?: string,
  ) => void;
  onUpdate: (id: string, patch: Partial<Item>) => void;
  onRemove: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState(true);
  const [editing, setEditing] = useState(false);
  const [addingChild, setAddingChild] = useState(false);
  const [childName, setChildName] = useState("");
  const [childAmount, setChildAmount] = useState("");
  const [childCurrency, setChildCurrency] = useState<Currency>("CNY");

  const hasChildren = (item.children ?? []).length > 0;
  const totalCNY = calcItemTotal(item, rates);

  const submitChild = () => {
    if (!childName.trim()) return;
    onAdd(category, childName.trim(), Number(childAmount) || 0, childCurrency, item.id);
    setChildName("");
    setChildAmount("");
    setChildCurrency("CNY");
    setAddingChild(false);
  };

  if (editing) {
    return (
      <EditRow
        item={item}
        depth={depth}
        allItems={allItems}
        onUpdate={onUpdate}
        onCancel={() => setEditing(false)}
      />
    );
  }

  return (
    <>
      <div
        className="group flex items-center justify-between hover:bg-accent/30 transition"
        style={{
          paddingLeft: `${20 + depth * 24}px`,
          paddingRight: 20,
          paddingTop: 10,
          paddingBottom: 10,
        }}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {hasChildren ? (
            <button
              onClick={() => setExpanded(!expanded)}
              className="w-5 h-5 flex items-center justify-center text-muted-foreground hover:text-foreground rounded transition"
            >
              {expanded ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
            </button>
          ) : (
            <span className="w-5" />
          )}
          <ItemIcon
            name={item.name}
            category={item.category}
            icon={item.icon}
            size={depth === 0 ? 24 : 20}
          />
          <div className="min-w-0">
            <div className="font-medium text-foreground truncate">{item.name}</div>
            <div className="text-[11px] text-muted-foreground flex items-center gap-2">
              <span>更新于 {new Date(item.updatedAt).toLocaleDateString("zh-CN")}</span>
              {hasChildren && (
                <span className="text-muted-foreground/70">
                  · 含 {item.children!.length} 个子项
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-right">
            <span className="font-semibold tabular-nums text-foreground">
              {formatMoney(item.amount, item.currency)}
            </span>
            {(item.currency !== "CNY" || hasChildren) && (
              <div className="text-[11px] text-muted-foreground tabular-nums">
                ≈ {formatMoney(totalCNY)}
              </div>
            )}
          </div>
          <div className="flex opacity-0 group-hover:opacity-100 transition">
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7"
              title="添加子项目"
              onClick={() => setAddingChild(true)}
            >
              <Plus className="w-3.5 h-3.5" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7"
              onClick={() => setEditing(true)}
            >
              <Pencil className="w-3.5 h-3.5" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7 text-destructive hover:text-destructive"
              onClick={() => onRemove(item.id)}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>
      </div>

      {/* Add child row */}
      {addingChild && (
        <div style={{ paddingLeft: `${20 + (depth + 1) * 24}px` }}>
          <AddRow
            category={category}
            name={childName}
            amount={childAmount}
            currency={childCurrency}
            onNameChange={setChildName}
            onAmountChange={setChildAmount}
            onCurrencyChange={setChildCurrency}
            onSubmit={submitChild}
            onCancel={() => setAddingChild(false)}
            compact
          />
        </div>
      )}

      {/* Children */}
      {expanded &&
        hasChildren &&
        item.children!.map((child) => (
          <TreeRow
            key={child.id}
            item={child}
            depth={depth + 1}
            category={category}
            rates={rates}
            allItems={allItems}
            onAdd={onAdd}
            onUpdate={onUpdate}
            onRemove={onRemove}
          />
        ))}
    </>
  );
}

// --- Edit Row ---

function EditRow({
  item,
  depth,
  allItems,
  onUpdate,
  onCancel,
}: {
  item: Item;
  depth: number;
  allItems: Item[];
  onUpdate: (id: string, patch: Partial<Item>) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(item.name);
  const [amount, setAmount] = useState(String(item.amount));
  const [currency, setCurrency] = useState<Currency>(item.currency);
  const [iconDraft, setIconDraft] = useState<string | undefined>(item.icon);
  const [groupDraft, setGroupDraft] = useState<string>(item.group ?? "");

  const groupSuggestions = Array.from(
    new Set([...collectExistingGroups(allItems), ...CATEGORY_GROUP_SUGGESTIONS[item.category]]),
  );
  const groupListId = `group-suggest-${item.id}`;

  const save = () => {
    const trimmedGroup = groupDraft.trim();
    onUpdate(item.id, {
      name: name.trim() || item.name,
      amount: Number(amount) || 0,
      currency,
      icon: iconDraft,
      group: trimmedGroup.length === 0 ? undefined : trimmedGroup,
    });
    onCancel();
  };

  return (
    <div
      className="flex flex-wrap items-center gap-2 bg-accent/30 py-3 pr-5"
      style={{ paddingLeft: `${20 + depth * 24}px` }}
    >
      <IconPicker value={iconDraft} name={name} category={item.category} onChange={setIconDraft} />
      <Input
        value={name}
        onChange={(e) => setName(e.target.value)}
        className="flex-1 min-w-[120px]"
      />
      <Input
        type="number"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        className="w-28"
        onKeyDown={(e) => e.key === "Enter" && save()}
      />
      <CurrencySelect value={currency} onChange={setCurrency} />
      <Input
        list={groupListId}
        value={groupDraft}
        onChange={(e) => setGroupDraft(e.target.value)}
        placeholder="分组"
        className="w-24"
        onKeyDown={(e) => e.key === "Enter" && save()}
        maxLength={32}
      />
      <datalist id={groupListId}>
        {groupSuggestions.map((g) => (
          <option key={g} value={g} />
        ))}
      </datalist>
      <Button size="sm" onClick={save}>
        <Check className="w-4 h-4" />
      </Button>
      <Button size="sm" variant="ghost" onClick={onCancel}>
        <X className="w-4 h-4" />
      </Button>
    </div>
  );
}

// --- Add Row ---

function AddRow({
  category,
  name,
  amount,
  currency,
  onNameChange,
  onAmountChange,
  onCurrencyChange,
  onSubmit,
  onCancel,
  compact,
}: {
  category: Category;
  name: string;
  amount: string;
  currency: Currency;
  onNameChange: (v: string) => void;
  onAmountChange: (v: string) => void;
  onCurrencyChange: (v: Currency) => void;
  onSubmit: () => void;
  onCancel: () => void;
  compact?: boolean;
}) {
  return (
    <div
      className={`flex flex-wrap items-center gap-2 bg-accent/30 ${compact ? "py-2 pr-4" : "px-5 py-3"}`}
    >
      <ItemIcon name={name} category={category} icon={undefined} size={compact ? 20 : 24} />
      <Input
        autoFocus
        placeholder="项目名称"
        value={name}
        onChange={(e) => onNameChange(e.target.value)}
        className={compact ? "flex-1 min-w-[100px] h-8 text-sm" : "flex-1 min-w-[140px]"}
      />
      <Input
        type="number"
        placeholder="金额"
        value={amount}
        onChange={(e) => onAmountChange(e.target.value)}
        className={compact ? "w-24 h-8 text-sm" : "w-28"}
        onKeyDown={(e) => e.key === "Enter" && onSubmit()}
      />
      <CurrencySelect value={currency} onChange={onCurrencyChange} compact={compact} />
      <Button size="sm" onClick={onSubmit} className={compact ? "h-8" : ""}>
        <Check className="w-4 h-4" />
      </Button>
      <Button size="sm" variant="ghost" onClick={onCancel} className={compact ? "h-8" : ""}>
        <X className="w-4 h-4" />
      </Button>
    </div>
  );
}

// --- Currency Select ---

function CurrencySelect({
  value,
  onChange,
  compact,
}: {
  value: Currency;
  onChange: (v: Currency) => void;
  compact?: boolean;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value as Currency)}
      className={`rounded-md border border-input bg-background text-foreground ${compact ? "h-8 px-2 text-xs" : "h-9 px-3 text-sm"}`}
    >
      {(Object.keys(CURRENCY_SYMBOLS) as Currency[]).map((c) => (
        <option key={c} value={c}>
          {CURRENCY_SYMBOLS[c]} {c}
        </option>
      ))}
    </select>
  );
}
