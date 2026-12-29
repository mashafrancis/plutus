export interface AmountPreferences {
  showCents?: boolean;
  showSign?: boolean;
  privacyMode?: boolean;
}

let activePreferences: AmountPreferences = {};

/** Sets the display preferences used by amount formatting everywhere amounts appear. */
export const setAmountPreferences = (preferences: AmountPreferences): void => {
  activePreferences = {
    showCents: preferences.showCents,
    showSign: preferences.showSign,
    privacyMode: preferences.privacyMode,
  };
};

export const getAmountPreferences = (): AmountPreferences => activePreferences;

/** Direction marker for transaction amounts, omitted when the user hides signs. */
export const signPrefix = (sign: "+" | "-" | "−"): string =>
  activePreferences.showSign === false ? "" : sign;

const maskDigits = (value: string): string =>
  activePreferences.privacyMode ? value.replace(/\d/g, "•") : value;

export const formatCurrency = (
  amount: number,
  currency = "KES",
  options?: Intl.NumberFormatOptions,
): string => {
  const hideCents = activePreferences.showCents === false && options?.notation !== "compact";
  const maximumFractionDigits = hideCents ? 0 : (options?.maximumFractionDigits ?? 2);
  const formatOptions: Intl.NumberFormatOptions = {
    style: "currency",
    currency,
    minimumFractionDigits: hideCents ? 0 : Math.min(options?.minimumFractionDigits ?? 2, maximumFractionDigits),
    maximumFractionDigits,
    ...options,
    ...(hideCents ? { minimumFractionDigits: 0, maximumFractionDigits: 0 } : {}),
  };
  try {
    return maskDigits(new Intl.NumberFormat("en-US", formatOptions).format(amount));
  } catch {
    return maskDigits(new Intl.NumberFormat("en-US", { ...formatOptions, currency: "KES" }).format(amount));
  }
};

export const formatDate = (value: string | number | Date): string => {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
};

export const formatRelativeDate = (value: string | number | Date): string => {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  const diff = Date.now() - date.getTime();
  const minutes = Math.floor(diff / 60_000);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  if (days > 7) return formatDate(date);
  if (days > 0) return `${days}d ago`;
  if (hours > 0) return `${hours}h ago`;
  if (minutes > 0) return `${minutes}m ago`;
  return "just now";
};

export const formatPercent = (value: number, decimals = 1): string => `${value.toFixed(decimals)}%`;

export const formatCompact = (value: number): string =>
  maskDigits(new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value));

export const todayInput = (): string => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
};

/**
 * Formats an amount with the user's display preferences: cents, the +/- sign
 * and privacy mode, which replaces digits with dots.
 */
export const formatAmount = (
  amount: number,
  currency = "KES",
  preferences: AmountPreferences = activePreferences,
  options: { signed?: boolean } = {},
): string => {
  const showCents = preferences.showCents ?? true;
  const absolute = formatCurrency(Math.abs(amount), currency, {
    minimumFractionDigits: showCents ? 2 : 0,
    maximumFractionDigits: showCents ? 2 : 0,
  });
  const showSign = options.signed && (preferences.showSign ?? true);
  if (!showSign) return amount < 0 && !options.signed ? `-${absolute}` : absolute;
  if (amount > 0) return `+${absolute}`;
  if (amount < 0) return `-${absolute}`;
  return absolute;
};

const FIGURE_TOKEN =
  /[+−-]?[•\d]+(?:\.[•\d]+)?%|[+−-]?(?:[A-Z]{2,3}\s|[A-Za-z]{0,2}[$€£¥₹])[•\d,]+(?:\.[•\d]+)?[KMB]?/g;

/** Split a mixed sentence so only currency amounts and percents can take figure classes. */
export const splitFigures = (
  text: string,
): ReadonlyArray<{ readonly text: string; readonly figure: boolean }> => {
  const parts: Array<{ text: string; figure: boolean }> = [];
  let last = 0;
  for (const match of text.matchAll(FIGURE_TOKEN)) {
    const index = match.index ?? 0;
    if (index > last) parts.push({ text: text.slice(last, index), figure: false });
    parts.push({ text: match[0], figure: true });
    last = index + match[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), figure: false });
  return parts.length > 0 ? parts : [{ text, figure: false }];
};

export const initialsOf = (name: string | null | undefined, email?: string | null): string => {
  const source = name?.trim() || email?.trim() || "";
  if (!source) return "?";
  return source
    .split(/\s+/)
    .map((part) => part[0] ?? "")
    .join("")
    .toUpperCase()
    .slice(0, 2);
};
