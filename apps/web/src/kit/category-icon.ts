import type { Html } from "effect/ui/html";
import { Icon, type IconName } from "./Icon";
import { iconPaths } from "./icon-paths";

/** Picker glyphs. Stored category.icon is one of these names. */
export const CATEGORY_ICONS: ReadonlyArray<IconName> = [
  "fork-knife",
  "pizza",
  "coffee",
  "beer-stein",
  "shopping-cart",
  "train",
  "car",
  "airplane",
  "house",
  "lightning",
  "drop",
  "wrench",
  "repeat",
  "t-shirt",
  "sneaker",
  "scissors",
  "first-aid",
  "pill",
  "barbell",
  "dog",
  "baby",
  "users",
  "gift",
  "game-controller",
  "film-strip",
  "books",
  "graduation-cap",
  "device-mobile",
  "receipt",
  "money",
  "coins",
  "hand-coins",
  "briefcase",
  "chart-line-up",
  "bank",
  "piggy-bank",
  "tag",
];

/** Rows written before the Phosphor picker still store an emoji. */
const LEGACY: Readonly<Record<string, IconName>> = {
  "🍔": "fork-knife",
  "🛒": "shopping-cart",
  "🚆": "train",
  "🚗": "car",
  "🏠": "house",
  "💡": "lightning",
  "🔄": "repeat",
  "👔": "t-shirt",
  "🚑": "first-aid",
  "💊": "pill",
  "🐕": "dog",
  "👟": "sneaker",
  "🎁": "gift",
  "🎮": "game-controller",
  "🎬": "film-strip",
  "✈️": "airplane",
  "📚": "books",
  "☕": "coffee",
  "🍺": "beer-stein",
  "💇": "scissors",
  "📱": "device-mobile",
  "🧾": "receipt",
  "🏋️": "barbell",
  "👶": "baby",
  "💰": "money",
  "🤑": "hand-coins",
  "💼": "briefcase",
  "💹": "chart-line-up",
  "🧧": "gift",
  "🪙": "coins",
  "🏦": "bank",
  "📈": "trend-up",
  "🎓": "graduation-cap",
  "🛠️": "wrench",
  "🧴": "drop",
  "🍕": "pizza",
  "👨‍👩‍👦": "users",
  "🏷️": "tag",
  "📄": "receipt",
  "🛍️": "shopping-cart",
  "🏧": "money",
  "🙏": "hand-heart",
  "👕": "t-shirt",
  "🛵": "moped",
  "🏛️": "bank",
  "💳": "credit-card",
  "💈": "scissors",
  "🐷": "piggy-bank",
  "🔁": "repeat",
  "↔️": "arrows-left-right",
};

export const categoryIconName = (stored: string): IconName => {
  if (Object.hasOwn(iconPaths, stored)) return stored as IconName;
  return Object.hasOwn(LEGACY, stored) ? (LEGACY[stored] ?? "tag") : "tag";
};

/** Keep an unknown stored glyph. Map a known emoji or Phosphor name. */
export const categoryIconToStore = (stored: string): string => {
  const raw = stored.trim();
  if (!raw) return "tag";
  if (Object.hasOwn(iconPaths, raw) || Object.hasOwn(LEGACY, raw)) return categoryIconName(raw);
  return raw;
};

export const CategoryGlyph = <M>(h: Html.H<M>, stored: string, className = "size-4") =>
  Icon(h, { name: categoryIconName(stored), className });
