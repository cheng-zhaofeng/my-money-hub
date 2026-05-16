import { siWechat, siAlipay, siPaypal } from "simple-icons";
import type { IconEntry } from "../types";
import { fromSimpleIcon } from "../simple-icon-entry";
import { TONE_UNIONPAY } from "../tone";

/**
 * UnionPay / 云闪付: not in simple-icons; use a stylized text badge.
 */
const UNIONPAY_ENTRY: IconEntry = {
  id: "unionpay",
  displayName: "云闪付",
  aliases: ["云闪付", "银联", "中国银联", "unionpay", "union pay", "cup"],
  tone: TONE_UNIONPAY,
  category: "payment",
  render: ({ size }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect x="1" y="4" width="22" height="16" rx="2" fill="currentColor" />
      <text
        x="12"
        y="15.5"
        textAnchor="middle"
        fontSize="8"
        fontWeight="700"
        fill="white"
        fontFamily="ui-sans-serif, system-ui, sans-serif"
        letterSpacing="-0.4"
      >
        银联
      </text>
    </svg>
  ),
};

export const PAYMENT_ICONS: IconEntry[] = [
  fromSimpleIcon(siWechat, {
    id: "wechat",
    displayName: "微信",
    aliases: ["微信", "微信支付", "wechat", "wechat pay", "wxpay", "weixin"],
    category: "payment",
  }),
  fromSimpleIcon(siAlipay, {
    id: "alipay",
    displayName: "支付宝",
    aliases: ["支付宝", "alipay", "ali pay", "蚂蚁支付"],
    category: "payment",
  }),
  UNIONPAY_ENTRY,
  fromSimpleIcon(siPaypal, {
    id: "paypal",
    displayName: "PayPal",
    aliases: ["paypal", "贝宝", "pay pal"],
    category: "payment",
  }),
];
