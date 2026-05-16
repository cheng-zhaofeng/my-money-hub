import { siApple, siGoogle, siMeta, siTesla, siNvidia } from "simple-icons";
import type { IconEntry } from "../types";
import { fromSimpleIcon } from "../simple-icon-entry";
import { TONE_MICROSOFT, TONE_AMAZON, TONE_BRK } from "../tone";

/**
 * Monogram fallback used for brands that simple-icons does NOT ship
 * (Microsoft, Amazon, Berkshire — all withdrawn by simple-icons due to
 * brand-guideline disputes). Filled circle + white uppercase letter keeps
 * visual parity with the real brand icons.
 */
function Monogram({ letter, size }: { letter: string; size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="12" fill="currentColor" />
      <text
        x="12"
        y="16.5"
        textAnchor="middle"
        fontSize="13"
        fontWeight="700"
        fill="white"
        fontFamily="ui-sans-serif, system-ui, sans-serif"
      >
        {letter}
      </text>
    </svg>
  );
}

export const STOCK_ICONS: IconEntry[] = [
  fromSimpleIcon(siApple, {
    id: "apple",
    displayName: "Apple",
    aliases: ["apple", "苹果", "aapl", "苹果公司"],
    category: "stock",
  }),
  {
    id: "microsoft",
    displayName: "Microsoft",
    aliases: ["microsoft", "微软", "msft"],
    tone: TONE_MICROSOFT,
    category: "stock",
    render: ({ size }) => <Monogram letter="M" size={size} />,
  },
  fromSimpleIcon(siGoogle, {
    id: "google",
    displayName: "Alphabet",
    aliases: ["google", "谷歌", "alphabet", "googl", "goog", "字母表"],
    category: "stock",
  }),
  {
    id: "amazon",
    displayName: "Amazon",
    aliases: ["amazon", "亚马逊", "amzn"],
    tone: TONE_AMAZON,
    category: "stock",
    render: ({ size }) => <Monogram letter="A" size={size} />,
  },
  fromSimpleIcon(siMeta, {
    id: "meta",
    displayName: "Meta",
    aliases: ["meta", "facebook", "脸书", "meta platforms", "fb"],
    category: "stock",
  }),
  fromSimpleIcon(siTesla, {
    id: "tesla",
    displayName: "Tesla",
    aliases: ["tesla", "特斯拉", "tsla"],
    category: "stock",
  }),
  fromSimpleIcon(siNvidia, {
    id: "nvidia",
    displayName: "NVIDIA",
    aliases: ["nvidia", "英伟达", "nvda"],
    category: "stock",
  }),
  {
    id: "brk",
    displayName: "Berkshire Hathaway",
    aliases: [
      "berkshire",
      "berkshire hathaway",
      "伯克希尔",
      "伯克希尔哈撒韦",
      "brk",
      "brka",
      "brkb",
    ],
    tone: TONE_BRK,
    category: "stock",
    render: ({ size }) => <Monogram letter="B" size={size} />,
  },
];
