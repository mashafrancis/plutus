export const formatCurrency = (
  amount: number,
  currency = "KES",
  options?: Intl.NumberFormatOptions,
): string => {
  const maximumFractionDigits = options?.maximumFractionDigits ?? 2;
  const formatOptions: Intl.NumberFormatOptions = {
    style: "currency",
    currency,
    minimumFractionDigits: Math.min(options?.minimumFractionDigits ?? 2, maximumFractionDigits),
    maximumFractionDigits,
    ...options,
  };
  try {
    return new Intl.NumberFormat("en-US", formatOptions).format(amount);
  } catch {
    return new Intl.NumberFormat("en-US", { ...formatOptions, currency: "KES" }).format(amount);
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
  new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value);

export const todayInput = (): string => new Date().toISOString().slice(0, 10);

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
