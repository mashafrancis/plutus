import type { Html } from "effect/ui/html";
import { Bank } from "./drawings/bank";
import { Budget } from "./drawings/budget";
import { CashFlow } from "./drawings/cashFlow";
import { Checkout } from "./drawings/checkout";
import { FraudAlert } from "./drawings/fraudAlert";
import { Invoice } from "./drawings/invoice";
import { MobileBanking } from "./drawings/mobileBanking";
import { PiggyBank } from "./drawings/piggyBank";
import { Receipt } from "./drawings/receipt";
import { Rewards } from "./drawings/rewards";
import { Stocks } from "./drawings/stocks";
import { Subscriptions } from "./drawings/subscriptions";
import { Vault } from "./drawings/vault";
import type { Animated, IsoProps } from "./iso-figure";

const drawings = {
  bank: Bank,
  receipt: Receipt,
  budget: Budget,
  "piggy-bank": PiggyBank,
  stocks: Stocks,
  subscriptions: Subscriptions,
  checkout: Checkout,
  rewards: Rewards,
  "cash-flow": CashFlow,
  invoice: Invoice,
  "fraud-alert": FraudAlert,
  vault: Vault,
  "mobile-banking": MobileBanking,
} as const;

export type DrawingName = keyof typeof drawings;

export const Drawing = <M>(
  html: Html.H<M>,
  options: {
    readonly name: DrawingName;
    readonly animated?: Animated;
    readonly title?: string;
    readonly className?: string;
  },
) => {
  const props: IsoProps = {
    animated: options.animated,
    title: options.title,
    className: options.className,
  };
  return drawings[options.name](html, props).key(options.name);
};
