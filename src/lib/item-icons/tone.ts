// oklch color tokens for item icons.
// No JS-level sRGB fallback — rely on browser CSS cascade (see design §11 / R8.3).

// Category tones — aligned with styles.css :root --cat-* vars.
// Kept as literal oklch() strings (not var() refs) so they can be used in
// `color-mix(in oklab, <tone> 14%, transparent)` directly without requiring
// the element to be inside a themed subtree.
export const TONE_CASH = "oklch(0.65 0.16 160)";
export const TONE_INVESTMENT = "oklch(0.62 0.18 260)";
export const TONE_FROZEN = "oklch(0.70 0.15 70)";
export const TONE_LIABILITY = "oklch(0.62 0.20 25)";

// Banks — 5 family tones assigned by visual proximity to each bank's brand color.
export const TONE_BANK_RED = "oklch(0.58 0.18 25)";
export const TONE_BANK_BLUE = "oklch(0.52 0.14 245)";
export const TONE_BANK_GREEN = "oklch(0.55 0.12 155)";
export const TONE_BANK_ORANGE = "oklch(0.68 0.15 55)";
export const TONE_BANK_PURPLE = "oklch(0.55 0.15 300)";

// Payments
export const TONE_WECHAT = "oklch(0.70 0.18 150)";
export const TONE_ALIPAY = "oklch(0.60 0.17 230)";
export const TONE_UNIONPAY = "oklch(0.55 0.15 25)";
export const TONE_PAYPAL = "oklch(0.50 0.15 240)";

// Crypto
export const TONE_BTC = "oklch(0.70 0.17 60)";
export const TONE_ETH = "oklch(0.45 0.12 270)";
export const TONE_USDT = "oklch(0.60 0.14 165)";
export const TONE_USDC = "oklch(0.58 0.14 240)";
export const TONE_BNB = "oklch(0.78 0.17 80)";
export const TONE_SOL = "oklch(0.65 0.20 310)";

// US stocks
export const TONE_APPLE = "oklch(0.50 0.02 260)";
export const TONE_MICROSOFT = "oklch(0.65 0.14 180)";
export const TONE_GOOGLE = "oklch(0.62 0.17 245)";
export const TONE_AMAZON = "oklch(0.68 0.15 50)";
export const TONE_META = "oklch(0.55 0.17 265)";
export const TONE_TESLA = "oklch(0.58 0.20 20)";
export const TONE_NVIDIA = "oklch(0.65 0.17 150)";
export const TONE_BRK = "oklch(0.55 0.12 250)";
