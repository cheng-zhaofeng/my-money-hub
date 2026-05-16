import type { IconEntry } from "../types";
import {
  TONE_BANK_RED,
  TONE_BANK_BLUE,
  TONE_BANK_GREEN,
  TONE_BANK_ORANGE,
  TONE_BANK_PURPLE,
} from "../tone";

/**
 * Shared bank glyph: pediment-on-pillars silhouette + centered Chinese character.
 * Uses `currentColor` so the parent container's `color` drives stroke & text fill.
 * Intentionally geometric + typographic to avoid trademarked logo reproduction.
 */
function BankGlyph({ char, size }: { char: string; size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {/* Roof pediment */}
      <path d="M3 8 L12 3 L21 8" />
      {/* Lintel */}
      <path d="M4 9 H20" />
      {/* Base */}
      <path d="M3 21 H21" />
      {/* Character centered inside the columns */}
      <text
        x="12"
        y="17"
        textAnchor="middle"
        fontSize="8"
        fontWeight="700"
        fill="currentColor"
        stroke="none"
        fontFamily="ui-sans-serif, system-ui, -apple-system, 'PingFang SC', 'Microsoft YaHei', sans-serif"
      >
        {char}
      </text>
    </svg>
  );
}

interface BankSpec {
  id: string;
  displayName: string;
  aliases: string[];
  tone: string;
  char: string;
}

const BANKS: BankSpec[] = [
  {
    id: "icbc",
    displayName: "工商银行",
    aliases: ["工商银行", "工行", "中国工商银行", "icbc"],
    tone: TONE_BANK_RED,
    char: "工",
  },
  {
    id: "ccb",
    displayName: "建设银行",
    aliases: ["建设银行", "建行", "中国建设银行", "ccb"],
    tone: TONE_BANK_BLUE,
    char: "建",
  },
  {
    id: "abc",
    displayName: "农业银行",
    aliases: ["农业银行", "农行", "中国农业银行", "abc"],
    tone: TONE_BANK_GREEN,
    char: "农",
  },
  {
    id: "boc",
    displayName: "中国银行",
    aliases: ["中国银行", "中行", "boc"],
    tone: TONE_BANK_RED,
    char: "中",
  },
  {
    id: "bocom",
    displayName: "交通银行",
    aliases: ["交通银行", "交行", "bocom", "bcm"],
    tone: TONE_BANK_BLUE,
    char: "交",
  },
  {
    id: "cmb",
    displayName: "招商银行",
    aliases: ["招商银行", "招行", "cmb", "china merchants"],
    tone: TONE_BANK_RED,
    char: "招",
  },
  {
    id: "spdb",
    displayName: "浦发银行",
    aliases: ["浦发银行", "浦发", "上海浦东发展银行", "spdb"],
    tone: TONE_BANK_RED,
    char: "浦",
  },
  {
    id: "pingan",
    displayName: "平安银行",
    aliases: ["平安银行", "平安", "pingan", "ping an"],
    tone: TONE_BANK_ORANGE,
    char: "平",
  },
  {
    id: "cmbc",
    displayName: "民生银行",
    aliases: ["民生银行", "民生", "中国民生银行", "cmbc"],
    tone: TONE_BANK_BLUE,
    char: "民",
  },
  {
    id: "ceb",
    displayName: "光大银行",
    aliases: ["光大银行", "光大", "中国光大银行", "ceb"],
    tone: TONE_BANK_PURPLE,
    char: "光",
  },
  {
    id: "cib",
    displayName: "兴业银行",
    aliases: ["兴业银行", "兴业", "cib"],
    tone: TONE_BANK_BLUE,
    char: "兴",
  },
  {
    id: "citic",
    displayName: "中信银行",
    aliases: ["中信银行", "中信", "citic"],
    tone: TONE_BANK_BLUE,
    char: "信",
  },
  {
    id: "hxb",
    displayName: "华夏银行",
    aliases: ["华夏银行", "华夏", "hxb"],
    tone: TONE_BANK_RED,
    char: "华",
  },
  {
    id: "gdb",
    displayName: "广发银行",
    aliases: ["广发银行", "广发", "gdb", "cgb"],
    tone: TONE_BANK_ORANGE,
    char: "广",
  },
  {
    id: "psbc",
    displayName: "邮储银行",
    aliases: ["邮储银行", "邮储", "邮政储蓄", "中国邮政储蓄银行", "psbc"],
    tone: TONE_BANK_GREEN,
    char: "邮",
  },
  {
    id: "bob",
    displayName: "北京银行",
    aliases: ["北京银行", "北京", "bob"],
    tone: TONE_BANK_BLUE,
    char: "京",
  },
  {
    id: "nbcb",
    displayName: "宁波银行",
    aliases: ["宁波银行", "宁波", "nbcb"],
    tone: TONE_BANK_BLUE,
    char: "宁",
  },
];

export const BANK_ICONS: IconEntry[] = BANKS.map((b) => ({
  id: b.id,
  displayName: b.displayName,
  aliases: b.aliases,
  tone: b.tone,
  category: "bank",
  render: ({ size }) => <BankGlyph char={b.char} size={size} />,
}));
