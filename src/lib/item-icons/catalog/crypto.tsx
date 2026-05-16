import { siBitcoin, siEthereum, siTether, siBnbchain, siSolana } from "simple-icons";
import type { IconEntry } from "../types";
import { fromSimpleIcon } from "../simple-icon-entry";
import { TONE_USDC } from "../tone";

/**
 * USDC: not in simple-icons; keep a hand-drawn mark (circle + $).
 * The fill uses currentColor so it inherits the tinted container tone.
 */
const USDC_ENTRY: IconEntry = {
  id: "usdc",
  displayName: "USD Coin",
  aliases: ["usdc", "usd coin", "美元币"],
  tone: TONE_USDC,
  category: "crypto",
  render: ({ size }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="12" fill="currentColor" />
      <text
        x="12"
        y="16.5"
        textAnchor="middle"
        fontSize="14"
        fontWeight="700"
        fill="white"
        fontFamily="ui-sans-serif, system-ui, sans-serif"
      >
        $
      </text>
    </svg>
  ),
};

export const CRYPTO_ICONS: IconEntry[] = [
  fromSimpleIcon(siBitcoin, {
    id: "btc",
    displayName: "Bitcoin",
    aliases: ["比特币", "bitcoin", "btc", "₿"],
    category: "crypto",
  }),
  fromSimpleIcon(siEthereum, {
    id: "eth",
    displayName: "Ethereum",
    aliases: ["以太坊", "以太币", "ethereum", "eth", "ether"],
    category: "crypto",
  }),
  fromSimpleIcon(siTether, {
    id: "usdt",
    displayName: "Tether",
    aliases: ["泰达币", "tether", "usdt"],
    category: "crypto",
  }),
  USDC_ENTRY,
  fromSimpleIcon(siBnbchain, {
    id: "bnb",
    displayName: "BNB",
    aliases: ["bnb", "binance coin", "币安币", "币安", "binance"],
    category: "crypto",
  }),
  fromSimpleIcon(siSolana, {
    id: "sol",
    displayName: "Solana",
    aliases: ["solana", "sol"],
    category: "crypto",
  }),
];
