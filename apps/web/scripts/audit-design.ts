import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

type TokenCount = {
  readonly totalHits: number;
  readonly uniqueTokens: number;
  readonly tokens: Readonly<Record<string, number>>;
};

type AuditScan = {
  readonly padding: TokenCount & { readonly arbitraryValues: number };
  readonly margin: TokenCount;
  readonly gap: TokenCount;
  readonly negativeSpacing: TokenCount;
  readonly borders: {
    readonly borderLike: TokenCount;
    readonly ringAsBorder: TokenCount;
  };
  readonly radius: TokenCount & { readonly arbitraryValues: number };
  readonly typography: {
    readonly fontFaceDeclarations: number;
    readonly fontSans: string;
    readonly fontMono: string;
    readonly textSizes: TokenCount;
    readonly fontWeights: TokenCount;
    readonly leading: TokenCount;
    readonly tracking: TokenCount;
    readonly tabularNumsHits: number;
    readonly moneyAmountSites: number;
    readonly amountSitesMissingFigures: number;
    readonly formatCurrencyCalls: number;
    readonly fmtCalls: number;
  };
  readonly icons: {
    readonly totalPaths: number;
    readonly unusedPaths: readonly string[];
    readonly unusedPathCount: number;
    readonly callsByWeight: {
      readonly regular: number;
      readonly bold: number;
      readonly fill: number;
    };
    readonly callsBySize: Readonly<Record<string, number>>;
  };
  readonly rawPalette: Readonly<Record<string, number>>;
  readonly hoverOnlyOpacityRows: number;
  readonly tokens: {
    readonly spacePage: string;
    readonly spacePageLg: string;
    readonly spaceCard: string;
    readonly controlH: string;
    readonly iconSm: string;
    readonly iconMd: string;
    readonly iconLg: string;
    readonly edgeSurface: string;
    readonly tabInset: string;
    readonly textCaption: string;
    readonly textBody: string;
    readonly textTitle: string;
    readonly textPage: string;
    readonly textKpi: string;
    readonly leadingBody: string;
    readonly leadingHeading: string;
    readonly fontWeightRegular: string;
    readonly fontWeightEmphasis: string;
  };
};

type BundleSizes = {
  readonly cssBytes: number;
  readonly jsBytes: number;
  readonly jsGzipBytes: number;
  readonly fontBytes: number;
};

type Baseline = {
  readonly scan: AuditScan;
  readonly bundle: BundleSizes;
};

const WEB_ROOT = join(import.meta.dirname, "..");
const SRC_ROOT = join(WEB_ROOT, "src");
const INDEX_HTML = join(WEB_ROOT, "index.html");
const INDEX_CSS = join(SRC_ROOT, "styles/index.css");
const ICON_PATHS = join(SRC_ROOT, "kit/icon-paths.ts");
const DIST_ROOT = join(WEB_ROOT, "dist");
const BASELINE_PATH = join(import.meta.dirname, "audit-design.baseline.json");

const token = (...parts: string[]): string => parts.join("-");
const SPACE_VALUE =
  /^(?:auto|px|full|screen|svw|lvw|dvw|svh|lvh|dvh|min|max|fit|\d+(?:\.\d+)?|\d+\/\d+|\[.+\])$/;
const PAD = /^(p|px|py|pt|pr|pb|pl|ps|pe)-(.+)$/;
const MAR = /^(m|mx|my|mt|mr|mb|ml|ms|me)-(.+)$/;
const GAP = /^(gap-x|gap-y|gap)-(.+)$/;
const NEG =
  /^-(?:inset-x|inset-y|gap-x|gap-y|mx|my|mt|mr|mb|ml|ms|me|px|py|pt|pr|pb|pl|ps|pe|inset|gap|top|right|bottom|left|start|end|m|p)-(.+)$/;
const TEXT_SIZE = new RegExp(
  `^${"text"}-(?:xs|sm|base|lg|xl|[2-9]xl|caption|body|title|page|kpi|\\[[^\\]]*(?:px|rem|em|%)\\])$`,
);
const LEADING = new RegExp(`^${"leading"}-.+$`);
const TRACKING = new RegExp(`^-?${"tracking"}-.+$`);
const ALLOWED_TEXT_SIZES = new Set([
  token("text", "xs"),
  token("text", "sm"),
  token("text", "lg"),
  token("text", "caption"),
  token("text", "body"),
  token("text", "title"),
  token("text", "page"),
  token("text", "kpi"),
]);
const ALLOWED_WEIGHTS = new Set([token("font", "medium")]);
const ALLOWED_LEADING = new Set([token("leading", "normal"), token("leading", "tight")]);
const WEIGHT = new RegExp(
  `^${"font"}-(?:thin|extralight|light|normal|medium|semibold|bold|extrabold|black|\\[[^\\]]+\\])$`,
);
const BORDER_CSS_PROPS = new Set([
  token("border", "collapse"),
  token("border", "color"),
  token("border", "bottom"),
  token("border", "top"),
  token("border", "left"),
  token("border", "right"),
  token("border", "style"),
  token("border", "width"),
  token("border", "radius"),
]);
const PALETTE = [
  token("text", "green", "500"),
  token("text", "red", "500"),
  token("text", "blue", "500"),
  token("text", "red", "600"),
] as const;
const RING_AS_BORDER = new Set([
  token("ring", "1"),
  `${token("ring", "foreground")}/10`,
  token("ring", "primary"),
  token("ring", "foreground"),
]);
const SCAN_EXT = /\.(ts|css|html)$/;
const TABULAR = token("tabular", "nums");
const OPACITY_HIDDEN = token("opacity", "0");
const OPACITY_SHOWN = token("opacity", "100");
const HOVER_REVEAL = `group-${"hover"}:${OPACITY_SHOWN}`;
const HOVER_REVEAL_BARE = `${"hover"}:${OPACITY_SHOWN}`;
const FOCUS_VISIBLE = `${"focus"}-${"visible"}:`;
const DEFAULT_ICON_SIZE = token("size", "4");
const ROUNDED = `${"round"}${"ed"}`;
const REQUIRED_TOKENS = [
  ["spacePage", "--space-page"],
  ["spacePageLg", "--space-page-lg"],
  ["spaceCard", "--space-card"],
  ["controlH", "--control-h"],
  ["iconSm", "--icon-sm"],
  ["iconMd", "--icon-md"],
  ["iconLg", "--icon-lg"],
  ["edgeSurface", "--edge-surface"],
  ["tabInset", "--tab-inset"],
  ["textCaption", "--text-caption"],
  ["textBody", "--text-body"],
  ["textTitle", "--text-title"],
  ["textPage", "--text-page"],
  ["textKpi", "--text-kpi"],
  ["leadingBody", "--leading-body"],
  ["leadingHeading", "--leading-heading"],
  ["fontWeightRegular", "--font-weight-regular"],
  ["fontWeightEmphasis", "--font-weight-emphasis"],
] as const;

const cssVar = (css: string, name: string): string =>
  css.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1]?.trim() ?? "";

const walk = (dir: string, files: string[]): void => {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, files);
    else if (SCAN_EXT.test(name)) files.push(path);
  }
};

const scanFiles = (): string[] => {
  const files: string[] = [];
  walk(SRC_ROOT, files);
  files.push(INDEX_HTML);
  return files;
};

const stripVariants = (token: string): string => {
  let depth = 0;
  let lastColon = -1;
  for (let i = 0; i < token.length; i++) {
    const ch = token[i];
    if (ch === "[") depth++;
    else if (ch === "]") depth = Math.max(0, depth - 1);
    else if (ch === ":" && depth === 0) lastColon = i;
  }
  return lastColon === -1 ? token : token.slice(lastColon + 1);
};

const cleanToken = (raw: string): string =>
  raw.replace(/^[^a-zA-Z0-9_[-]+/, "").replace(/[^a-zA-Z0-9_\]./%-]+$/, "");

const bump = (map: Map<string, number>, token: string): void => {
  map.set(token, (map.get(token) ?? 0) + 1);
};

const freezeCounts = (map: Map<string, number>): TokenCount => {
  const tokens: Record<string, number> = {};
  let totalHits = 0;
  for (const key of [...map.keys()].sort()) {
    const count = map.get(key) ?? 0;
    tokens[key] = count;
    totalHits += count;
  }
  return { totalHits, uniqueTokens: map.size, tokens };
};

const isBorderLike = (token: string): boolean => {
  if (BORDER_CSS_PROPS.has(token)) return false;
  if (token === "border") return true;
  return token.startsWith(`${"border"}-`);
};

const isRingAsBorder = (utility: string, original: string): boolean => {
  if (original.includes(FOCUS_VISIBLE) || original.includes(`${"focus"}:`)) return false;
  if (RING_AS_BORDER.has(utility)) return true;
  return utility === token("ring", "2");
};

const iconCallBodies = (text: string): string[] => {
  const bodies: string[] = [];
  const start = /Icon\(\s*h\s*,\s*\{/g;
  for (const match of text.matchAll(start)) {
    const from = (match.index ?? 0) + match[0].length;
    let depth = 1;
    let i = from;
    while (i < text.length && depth > 0) {
      const ch = text[i];
      if (ch === "{") depth++;
      else if (ch === "}") depth--;
      i++;
    }
    if (depth === 0) bodies.push(text.slice(from, i - 1));
  }
  return bodies;
};

const iconSize = (className: string): string => {
  const size = className.match(new RegExp(`\\b${"size"}-[\\w./[\\]]+`))?.[0];
  if (size) return size;
  const height = className.match(/\bh-[\w./[\]]+/)?.[0];
  const width = className.match(/\bw-[\w./[\]]+/)?.[0];
  if (height && width) return `${height} ${width}`;
  return DEFAULT_ICON_SIZE;
};

const amountSitesMissingFigureLines: string[] = [];
const ICON_SCALE = new Set(["size-3", "size-4", "size-5", "size-8"]);
const HEADER_BOLD = new Set(["list", "x", "house", "moon", "sun", "bell", "lightning"]);
const iconScaleMisses: string[] = [];
const iconWeightMisses: string[] = [];
const typeRampMisses: string[] = [];
const deslopMisses: string[] = [];
const BORDER_L_WIDTH = /^border-l(?:-(?:0|2|4|8))?$/;
const BORDER_L_ACCENT = /^border-l-/;
const NEUTRAL_BORDER =
  /^border-(?:border|input|transparent|current|muted|foreground|background|sidebar-border)$/;
const COLORED_BORDER = /^border-(?!l-|r-|t-|b-|x-|y-|border|input|transparent|current|muted|foreground|background|sidebar)/;
const SPARKLE = /sparkle/i;
const EMOJI = /\p{Extended_Pictographic}/u;
const hasUiJoin = (line: string): boolean => {
  if (line.includes(" · ")) return true;
  for (const match of line.matchAll(/(["'`])((?:\\.|(?!\1).)*)\1/g)) {
    if ((match[2] ?? "").includes(" | ")) return true;
  }
  return false;
};

const nestedDialogLines = (text: string): number[] => {
  const lines: number[] = [];
  const opens: number[] = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '"' || ch === "'" || ch === "`") {
      const quote = ch;
      i++;
      while (i < text.length && text[i] !== quote) {
        if (text[i] === "\\") i++;
        i++;
      }
      i++;
      continue;
    }
    if (text.startsWith("DialogView(", i)) {
      if (opens.length > 0) lines.push(text.slice(0, i).split("\n").length);
      opens.push(1);
      i += "DialogView(".length;
      continue;
    }
    if (opens.length > 0 && ch === "(") opens[opens.length - 1]!++;
    if (opens.length > 0 && ch === ")") {
      opens[opens.length - 1]!--;
      if (opens[opens.length - 1] === 0) opens.pop();
    }
    i++;
  }
  return lines;
};

const scan = (): AuditScan => {
  amountSitesMissingFigureLines.length = 0;
  const files = scanFiles();
  const padding = new Map<string, number>();
  const margin = new Map<string, number>();
  const gap = new Map<string, number>();
  const negative = new Map<string, number>();
  const borderLike = new Map<string, number>();
  const ringAsBorder = new Map<string, number>();
  const radius = new Map<string, number>();
  const textSizes = new Map<string, number>();
  const fontWeights = new Map<string, number>();
  const leading = new Map<string, number>();
  const tracking = new Map<string, number>();
  const rawPalette = new Map<string, number>();
  for (const token of PALETTE) rawPalette.set(token, 0);

  let tabularNumsHits = 0;
  let formatCurrencyCalls = 0;
  let fmtCalls = 0;
  let amountSitesMissingFigures = 0;
  let hoverOnlyOpacityRows = 0;
  const callsByWeight = { regular: 0, bold: 0, fill: 0 };
  const callsBySize = new Map<string, number>();
  iconScaleMisses.length = 0;
  iconWeightMisses.length = 0;
  typeRampMisses.length = 0;
  deslopMisses.length = 0;

  const iconSrc = readFileSync(ICON_PATHS, "utf8");
  const iconNames = [...iconSrc.matchAll(/^\t"([a-z0-9-]+)":/gm)].map((match) => match[1] ?? "");
  const usedIcons = new Set<string>();
  const totalPaths = [...iconSrc.matchAll(/"d":/g)].length;

  for (const file of files) {
    const text = readFileSync(file, "utf8");
    if (!file.endsWith(".test.ts")) {
      formatCurrencyCalls += [...text.matchAll(/formatCurrency\(/g)].length;
      fmtCalls += [...text.matchAll(/\bfmt\(/g)].length;
      if (!file.endsWith("format.ts")) {
        const lines = text.split("\n");
        const listRowOwnsFigures = /listRow[\s\S]*(?:font-mono tabular-nums|text-kpi)/.test(text);
        for (let index = 0; index < lines.length; index++) {
          const line = lines[index] ?? "";
          if (!/formatCurrency\(|\bfmt\(|formatAmount\(|formatPercent\(/.test(line)) continue;
          if (/const fmt|const price|formatValue|referenceLine|centerValue/.test(line)) continue;
          if (/^\s*formatAmount\(/.test(line) && !/children|class|value:|caption/.test(line))
            continue;
          const window = lines.slice(Math.max(0, index - 14), index + 6).join("\n");
          const covered =
            (window.includes("font-mono") && window.includes("tabular-nums")) ||
            window.includes("text-kpi") ||
            window.includes("figureContent(") ||
            /\bvalue:/.test(line) ||
            /\bvalue:/.test(lines[index - 1] ?? "") ||
            /\bcaption:/.test(line) ||
            /\bcaption:/.test(lines[index - 1] ?? "") ||
            (/description:/.test(line) && text.includes("CheckboxView")) ||
            (listRowOwnsFigures &&
              /listRow\(/.test(lines.slice(Math.max(0, index - 12), index + 1).join("\n")));
          if (!covered) {
            amountSitesMissingFigures++;
            amountSitesMissingFigureLines.push(`${file}:${index + 1}`);
          }
        }
      }
    }

    if (file !== ICON_PATHS) {
      for (const name of iconNames) {
        if (text.includes(`"${name}"`) || text.includes(`'${name}'`)) usedIcons.add(name);
      }
    }

    for (const body of iconCallBodies(text)) {
      const weightExpr = body.match(/weight:\s*([^,}]+)/)?.[1] ?? "";
      const weightLiterals = [...weightExpr.matchAll(/"(regular|bold|fill)"/g)].map(
        (match) => match[1] ?? "",
      );
      if (weightExpr && weightLiterals.length === 0) {
        iconWeightMisses.push(`${file} weight ${weightExpr.trim()}`);
      }
      const weight = weightLiterals.includes("fill")
        ? "fill"
        : weightLiterals.includes("bold")
          ? "bold"
          : "regular";
      callsByWeight[weight]++;
      const className =
        body.match(/className:\s*"([^"]*)"/)?.[1] ??
        body.match(/className:\s*'([^']*)'/)?.[1] ??
        body.match(/className:\s*cn\(([\s\S]*)/)?.[1] ??
        "";
      const size = iconSize(className);
      bump(callsBySize, size);
      if (!ICON_SCALE.has(size)) iconScaleMisses.push(`${file} ${size}`);
      const nameExpr = body.match(/name:\s*([^,}]+)/)?.[1] ?? "";
      const iconNamesInCall = [...nameExpr.matchAll(/"([a-z0-9-]+)"/g)].map(
        (match) => match[1] ?? "",
      );
      const iconName = body.match(/name:\s*"([^"]+)"/)?.[1] ?? "";
      if (weightLiterals.includes("fill") && iconName !== "check-circle") {
        iconWeightMisses.push(`${file} fill ${iconName || "dynamic"}`);
      }
      const boldAllowed =
        file.endsWith(join("root", "App.ts")) &&
        (HEADER_BOLD.has(iconName) ||
          (iconName === "" &&
            iconNamesInCall.length > 0 &&
            iconNamesInCall.every((name) => HEADER_BOLD.has(name))));
      if (weightLiterals.includes("bold") && !boldAllowed) {
        iconWeightMisses.push(`${file} bold ${iconName || iconNamesInCall.join("/") || "dynamic"}`);
      }
    }

    if (!file.endsWith(".test.ts")) {
      for (const match of text.matchAll(/svg[^\n]*?:\s*(size-[\w./[\]-]+)/g)) {
        const size = match[1] ?? "";
        if (size && !ICON_SCALE.has(size)) iconScaleMisses.push(`${file} selector ${size}`);
      }
      const lines = text.split("\n");
      for (const lineNumber of nestedDialogLines(text)) {
        deslopMisses.push(`${file}:${lineNumber} nested Dialog`);
      }
      for (let index = 0; index < lines.length; index++) {
        const line = lines[index] ?? "";
        if (SPARKLE.test(line) && /Icon\(|name:/.test(line)) {
          deslopMisses.push(`${file}:${index + 1} sparkle icon`);
        }
        if (hasUiJoin(line) && !line.includes("Head.title")) {
          deslopMisses.push(`${file}:${index + 1} separator join`);
        }
        if (
          EMOJI.test(line.replaceAll("©", "")) &&
          !line.includes("emoji") &&
          !file.endsWith("category-icon.ts")
        ) {
          deslopMisses.push(`${file}:${index + 1} emoji`);
        }
        for (const match of line.matchAll(/(["'`])([^"'`]*)\1/g)) {
          const classes = match[2] ?? "";
          const tokens = classes.split(/\s+/);
          const hasLeftBorder = tokens.some((token) => BORDER_L_WIDTH.test(stripVariants(token)) || token === "border-l");
          const hasColor = tokens.some((token) => {
            const utility = stripVariants(token);
            return COLORED_BORDER.test(utility) && !NEUTRAL_BORDER.test(utility);
          });
          if (hasLeftBorder && hasColor) {
            deslopMisses.push(`${file}:${index + 1} colored left border`);
          }
        }
      }
    }

    const opacityStrings =
      text.match(new RegExp(`["'\`][^"'\`]*${OPACITY_HIDDEN}[^"'\`]*["'\`]`, "g")) ?? [];
    for (const value of opacityStrings) {
      if (value.includes(HOVER_REVEAL) || value.includes(HOVER_REVEAL_BARE)) {
        hoverOnlyOpacityRows++;
      }
    }

    const classText = file.endsWith(".test.ts") ? "" : text.replace(/@utility\s+[^\s{]+/g, "");
    for (const raw of classText.split(/[\s"'`]+/)) {
      if (raw.replace(/[;,]+$/, "").endsWith(":")) continue;
      const original = cleanToken(raw);
      if (!original) continue;
      const utility = stripVariants(original);
      if (!utility) continue;

      if (utility === TABULAR) tabularNumsHits++;

      const pad = utility.match(PAD);
      if (pad?.[2] && (SPACE_VALUE.test(pad[2]) || /^[a-z][a-z0-9-]*$/.test(pad[2])))
        bump(padding, utility);

      const mar = utility.match(MAR);
      if (mar?.[2] && SPACE_VALUE.test(mar[2])) bump(margin, utility);

      const gapMatch = utility.match(GAP);
      if (gapMatch?.[2] && SPACE_VALUE.test(gapMatch[2])) bump(gap, utility);

      const neg = utility.match(NEG);
      if (neg?.[1] && SPACE_VALUE.test(neg[1])) bump(negative, utility);

      if (isBorderLike(utility)) bump(borderLike, utility);
      if (isRingAsBorder(utility, original)) bump(ringAsBorder, utility);
      if (utility === ROUNDED || utility.startsWith(`${ROUNDED}-`)) bump(radius, utility);
      const sizeUtility = utility.replace(/\/[^/]+$/, "");
      if (
        TEXT_SIZE.test(sizeUtility) ||
        /^text-\[(?:length:|calc\(|min\(|max\(|clamp\()/.test(sizeUtility)
      ) {
        bump(textSizes, sizeUtility);
        if (!ALLOWED_TEXT_SIZES.has(sizeUtility) || sizeUtility.includes("[")) {
          typeRampMisses.push(`${file} size ${utility}`);
        }
      }
      if (WEIGHT.test(utility)) {
        bump(fontWeights, utility);
        if (!ALLOWED_WEIGHTS.has(utility)) typeRampMisses.push(`${file} weight ${utility}`);
      }
      if (LEADING.test(utility)) {
        bump(leading, utility);
        if (!ALLOWED_LEADING.has(utility)) typeRampMisses.push(`${file} leading ${utility}`);
      }
      if (TRACKING.test(utility)) {
        bump(tracking, utility);
        typeRampMisses.push(`${file} tracking ${utility}`);
      }
      if (
        utility === "uppercase" ||
        utility === "eyebrow" ||
        (BORDER_L_ACCENT.test(utility) && !BORDER_L_WIDTH.test(utility))
      ) {
        deslopMisses.push(`${file} ${utility}`);
      }
      if (rawPalette.has(utility)) bump(rawPalette, utility);
    }
  }

  const css = readFileSync(INDEX_CSS, "utf8");
  const unusedPaths = iconNames.filter((name) => !usedIcons.has(name)).sort();
  const paddingCounts = freezeCounts(padding);
  const radiusCounts = freezeCounts(radius);

  return {
    padding: {
      ...paddingCounts,
      arbitraryValues: [...padding.keys()]
        .filter((token) => token.includes("["))
        .reduce((sum, token) => sum + (padding.get(token) ?? 0), 0),
    },
    margin: freezeCounts(margin),
    gap: freezeCounts(gap),
    negativeSpacing: freezeCounts(negative),
    borders: {
      borderLike: freezeCounts(borderLike),
      ringAsBorder: freezeCounts(ringAsBorder),
    },
    radius: {
      ...radiusCounts,
      arbitraryValues: [...radius.keys()]
        .filter((token) => token.includes("["))
        .reduce((sum, token) => sum + (radius.get(token) ?? 0), 0),
    },
    typography: {
      fontFaceDeclarations: [...css.matchAll(/@font-face/g)].length,
      fontSans: css.match(new RegExp(`--${token("font", "sans")}:\\s*([^;]+);`))?.[1]?.trim() ?? "",
      fontMono: css.match(new RegExp(`--${token("font", "mono")}:\\s*([^;]+);`))?.[1]?.trim() ?? "",
      textSizes: freezeCounts(textSizes),
      fontWeights: freezeCounts(fontWeights),
      leading: freezeCounts(leading),
      tracking: freezeCounts(tracking),
      tabularNumsHits,
      moneyAmountSites: formatCurrencyCalls + fmtCalls,
      amountSitesMissingFigures,
      formatCurrencyCalls,
      fmtCalls,
    },
    icons: {
      totalPaths,
      unusedPaths,
      unusedPathCount: unusedPaths.length,
      callsByWeight,
      callsBySize: freezeCounts(callsBySize).tokens,
    },
    rawPalette: freezeCounts(rawPalette).tokens,
    hoverOnlyOpacityRows,
    tokens: {
      spacePage: cssVar(css, "--space-page"),
      spacePageLg: cssVar(css, "--space-page-lg"),
      spaceCard: cssVar(css, "--space-card"),
      controlH: cssVar(css, "--control-h"),
      iconSm: cssVar(css, "--icon-sm"),
      iconMd: cssVar(css, "--icon-md"),
      iconLg: cssVar(css, "--icon-lg"),
      edgeSurface: cssVar(css, "--edge-surface"),
      tabInset: cssVar(css, "--tab-inset"),
      textCaption: cssVar(css, "--text-caption"),
      textBody: cssVar(css, "--text-body"),
      textTitle: cssVar(css, "--text-title"),
      textPage: cssVar(css, "--text-page"),
      textKpi: cssVar(css, "--text-kpi"),
      leadingBody: cssVar(css, "--leading-body"),
      leadingHeading: cssVar(css, "--leading-heading"),
      fontWeightRegular: cssVar(css, "--font-weight-regular"),
      fontWeightEmphasis: cssVar(css, "--font-weight-emphasis"),
    },
  };
};

const walkFiles = (dir: string, files: string[]): void => {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walkFiles(path, files);
    else files.push(path);
  }
};

const measureBundle = (): BundleSizes => {
  if (!existsSync(DIST_ROOT)) {
    throw new Error("apps/web/dist is missing. Run bun run --cwd apps/web build first.");
  }
  const files: string[] = [];
  walkFiles(DIST_ROOT, files);
  let cssBytes = 0;
  let jsBytes = 0;
  let jsGzipBytes = 0;
  let fontBytes = 0;
  for (const file of files) {
    const bytes = readFileSync(file);
    if (file.endsWith(".css")) cssBytes += bytes.length;
    else if (file.endsWith(".js") || file.endsWith(".mjs")) {
      jsBytes += bytes.length;
      jsGzipBytes += gzipSync(bytes).length;
    } else if (/\.(woff2|woff|ttf|otf)$/.test(file)) fontBytes += bytes.length;
  }
  return { cssBytes, jsBytes, jsGzipBytes, fontBytes };
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

// Prefix snapshot keys so Tailwind does not treat them as class candidates.
const FILE_KEY_PREFIX = "#";
const TOKEN_MAP_KEYS = new Set(["tokens", "callsBySize", "rawPalette"]);

const mapTokenKeys = (value: unknown, mapKey: (key: string) => string, parentKey = ""): unknown => {
  if (Array.isArray(value)) return value.map((item) => mapTokenKeys(item, mapKey, parentKey));
  if (!isRecord(value)) return value;
  const next: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value)) {
    const mappedKey = TOKEN_MAP_KEYS.has(parentKey) ? mapKey(key) : key;
    next[mappedKey] = mapTokenKeys(child, mapKey, key);
  }
  return next;
};

const encodeBaseline = (baseline: Baseline): string =>
  `${JSON.stringify(
    mapTokenKeys(baseline, (key) => `${FILE_KEY_PREFIX}${key}`),
    null,
    2,
  )}\n`;

const readBaseline = (): Baseline | null => {
  if (!existsSync(BASELINE_PATH)) return null;
  const parsed: unknown = JSON.parse(readFileSync(BASELINE_PATH, "utf8"));
  if (!isRecord(parsed) || !isRecord(parsed.scan) || !isRecord(parsed.bundle)) {
    throw new Error("audit-design.baseline.json is not a baseline snapshot");
  }
  const decoded = mapTokenKeys(parsed, (key) =>
    key.startsWith(FILE_KEY_PREFIX) ? key.slice(FILE_KEY_PREFIX.length) : key,
  );
  if (!isRecord(decoded) || !isRecord(decoded.scan) || !isRecord(decoded.bundle)) {
    throw new Error("audit-design.baseline.json is not a baseline snapshot");
  }
  return decoded as Baseline;
};

const stable = (value: unknown): string => JSON.stringify(value);

const diffPaths = (left: unknown, right: unknown, path: string, out: string[]): void => {
  if (stable(left) === stable(right)) return;
  if (Array.isArray(left) && Array.isArray(right)) {
    const len = Math.max(left.length, right.length);
    for (let i = 0; i < len; i++) diffPaths(left[i], right[i], `${path}[${i}]`, out);
    return;
  }
  if (isRecord(left) && isRecord(right)) {
    const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
    for (const key of [...keys].sort())
      diffPaths(left[key], right[key], path ? `${path}.${key}` : key, out);
    return;
  }
  out.push(`${path}: ${stable(left)} -> ${stable(right)}`);
};

const printHuman = (
  scanResult: AuditScan,
  bundle: BundleSizes | null,
  matched: boolean | null,
): void => {
  const line = (label: string, value: string) => {
    console.log(`${label}: ${value}`);
  };
  console.log("Design audit");
  line(
    "padding",
    `${scanResult.padding.totalHits} hits, ${scanResult.padding.uniqueTokens} unique, ${scanResult.padding.arbitraryValues} arbitrary`,
  );
  line("margin", `${scanResult.margin.totalHits} hits, ${scanResult.margin.uniqueTokens} unique`);
  line("gap", `${scanResult.gap.totalHits} hits, ${scanResult.gap.uniqueTokens} unique`);
  line(
    "negative spacing",
    `${scanResult.negativeSpacing.totalHits} hits, ${scanResult.negativeSpacing.uniqueTokens} unique`,
  );
  line(
    "border-like",
    `${scanResult.borders.borderLike.totalHits} hits, ${scanResult.borders.borderLike.uniqueTokens} unique`,
  );
  line(
    "ring-as-border",
    `${scanResult.borders.ringAsBorder.totalHits} hits, ${scanResult.borders.ringAsBorder.uniqueTokens} unique`,
  );
  line(
    "radius",
    `${scanResult.radius.totalHits} hits, ${scanResult.radius.uniqueTokens} unique, ${scanResult.radius.arbitraryValues} arbitrary`,
  );
  line("font-face", String(scanResult.typography.fontFaceDeclarations));
  line(token("font", "sans"), scanResult.typography.fontSans);
  line(token("font", "mono"), scanResult.typography.fontMono);
  line(
    "text sizes",
    `${scanResult.typography.textSizes.totalHits} hits, ${scanResult.typography.textSizes.uniqueTokens} unique`,
  );
  line(
    "font weights",
    `${scanResult.typography.fontWeights.totalHits} hits, ${scanResult.typography.fontWeights.uniqueTokens} unique`,
  );
  line(
    "leading",
    `${scanResult.typography.leading.totalHits} hits, ${scanResult.typography.leading.uniqueTokens} unique`,
  );
  line(
    "tracking",
    `${scanResult.typography.tracking.totalHits} hits, ${scanResult.typography.tracking.uniqueTokens} unique`,
  );
  line("type ramp violations", String(typeRampMisses.length));
  for (const site of typeRampMisses) console.error(site);
  line(
    TABULAR,
    `${scanResult.typography.tabularNumsHits} hits vs ${scanResult.typography.moneyAmountSites} money/amount sites`,
  );
  line("amount sites missing figures", String(scanResult.typography.amountSitesMissingFigures));
  if (scanResult.typography.amountSitesMissingFigures > 0) {
    for (const site of amountSitesMissingFigureLines) console.error(site);
  }
  line("icon paths", String(scanResult.icons.totalPaths));
  line(
    "unused icons",
    scanResult.icons.unusedPathCount === 0
      ? "0"
      : `${scanResult.icons.unusedPathCount} (${scanResult.icons.unusedPaths.join(", ")})`,
  );
  line(
    "icon calls by weight",
    `regular ${scanResult.icons.callsByWeight.regular}, bold ${scanResult.icons.callsByWeight.bold}, fill ${scanResult.icons.callsByWeight.fill}`,
  );
  line(
    "icon calls by size",
    Object.entries(scanResult.icons.callsBySize)
      .map(([size, count]) => `${size} ${count}`)
      .join(", "),
  );
  line("icon sizes outside 12/16/20/32", String(iconScaleMisses.length));
  line("icon weight violations", String(iconWeightMisses.length));
  for (const site of iconScaleMisses) console.error(site);
  for (const site of iconWeightMisses) console.error(site);
  line(
    "raw palette",
    PALETTE.map((token) => `${token} ${scanResult.rawPalette[token] ?? 0}`).join(", "),
  );
  line("hover-only opacity rows", String(scanResult.hoverOnlyOpacityRows));
  line("deslop violations", String(deslopMisses.length));
  for (const site of deslopMisses) console.error(site);
  line(
    "tokens",
    REQUIRED_TOKENS.map(([key, name]) => `${name} ${scanResult.tokens[key] || "missing"}`).join(
      ", ",
    ),
  );
  if (bundle) {
    line(
      "bundle",
      `css ${bundle.cssBytes} B, js ${bundle.jsBytes} B, js gzip ${bundle.jsGzipBytes} B, fonts ${bundle.fontBytes} B`,
    );
  }
  if (matched === true) line("baseline", "match");
  if (matched === false) line("baseline", "mismatch");
};

const args = new Set(process.argv.slice(2));
const scanResult = scan();
const missingTokens = REQUIRED_TOKENS.filter(([key]) => scanResult.tokens[key] === "");
if (missingTokens.length > 0) {
  for (const [, name] of missingTokens) console.error(`missing token ${name}`);
  process.exit(1);
}

const assertIconCatalog = () => {
  if (scanResult.icons.unusedPathCount > 0) {
    console.error(`unused icons: ${scanResult.icons.unusedPaths.join(", ")}`);
    process.exit(1);
  }
  const iconSrc = readFileSync(ICON_PATHS, "utf8");
  const mapped = [...iconSrc.matchAll(/"([a-z0-9-]+)": "ph:\1"/g)].map((match) => match[1] ?? "");
  const pathNames = [...iconSrc.matchAll(/^\t"([a-z0-9-]+)": \{/gm)].map((match) => match[1] ?? "");
  if (mapped.length !== pathNames.length || pathNames.some((name) => !mapped.includes(name))) {
    console.error("every icon needs an Iconify name in iconifyNames");
    process.exit(1);
  }
};

if (args.has("--write-baseline")) {
  const baseline: Baseline = { scan: scanResult, bundle: measureBundle() };
  writeFileSync(BASELINE_PATH, encodeBaseline(baseline));
  printHuman(scanResult, baseline.bundle, true);
  assertIconCatalog();
  if (scanResult.typography.amountSitesMissingFigures > 0) process.exit(1);
  if (iconScaleMisses.length > 0 || iconWeightMisses.length > 0) process.exit(1);
  if (typeRampMisses.length > 0) process.exit(1);
  if (deslopMisses.length > 0) process.exit(1);
  if (scanResult.borders.ringAsBorder.totalHits > 0) process.exit(1);
  if (/mono/i.test(scanResult.typography.fontSans)) process.exit(1);
  process.exit(0);
}

const baseline = readBaseline();
const bundle = args.has("--measure-bundle") ? measureBundle() : (baseline?.bundle ?? null);
const snapshot: Baseline | { scan: AuditScan; bundle: BundleSizes | null } = {
  scan: scanResult,
  bundle,
};

if (args.has("--json")) {
  console.log(JSON.stringify(snapshot, null, "\t"));
} else {
  const matched = baseline ? stable(scanResult) === stable(baseline.scan) : null;
  printHuman(scanResult, bundle, matched);
  if (matched === false && baseline) {
    const diffs: string[] = [];
    diffPaths(baseline.scan, scanResult, "", diffs);
    for (const diff of diffs) console.error(diff);
  }
}

assertIconCatalog();
if (scanResult.typography.amountSitesMissingFigures > 0) process.exit(1);
if (iconScaleMisses.length > 0 || iconWeightMisses.length > 0) process.exit(1);
if (typeRampMisses.length > 0) process.exit(1);
if (deslopMisses.length > 0) {
  console.error(`deslop violations: ${deslopMisses.length}`);
  process.exit(1);
}
if (scanResult.borders.ringAsBorder.totalHits > 0) {
  console.error("ring-as-border must stay 0");
  process.exit(1);
}
if (/mono/i.test(scanResult.typography.fontSans)) {
  console.error("--font-sans must not contain Mono");
  process.exit(1);
}
if (!scanResult.typography.fontMono.includes("Geist Mono")) {
  console.error("--font-mono must use Geist Mono");
  process.exit(1);
}
if (/OpenMono/i.test(scanResult.typography.fontMono) || /OpenMono/i.test(readFileSync(INDEX_CSS, "utf8"))) {
  console.error("OpenMono must not remain in the stylesheet");
  process.exit(1);
}
if (!readFileSync(INDEX_HTML, "utf8").includes("GeistMono-Variable.woff2")) {
  console.error("index.html must preload Geist Mono");
  process.exit(1);
}
if (!existsSync(join(SRC_ROOT, "assets/fonts/GeistMono-Variable.woff2"))) {
  console.error("GeistMono-Variable.woff2 is missing");
  process.exit(1);
}
for (const name of readdirSync(join(SRC_ROOT, "assets/fonts"))) {
  if (/openmono/i.test(name)) {
    console.error(`OpenMono file must be removed: ${name}`);
    process.exit(1);
  }
}
const dialogSource = readFileSync(join(SRC_ROOT, "kit/primitives/Dialog.ts"), "utf8");
if (!dialogSource.includes('data-slot": "dialog-handle"') || !dialogSource.includes("overflow-x-hidden")) {
  console.error("DialogView must keep a mobile handle and clip horizontal overflow");
  process.exit(1);
}
if (dialogSource.includes("overflow-y-auto") && dialogSource.includes("max-h-[90svh]")) {
  console.error("DialogView must not scroll the whole popup");
  process.exit(1);
}
if (baseline) {
  const allowed = new Set(
    Object.keys(baseline.scan.padding.tokens).map((key) => key.replace(/^#/, "")),
  );
  const unknown = Object.keys(scanResult.padding.tokens).filter(
    (key) => !allowed.has(key.replace(/^#/, "")),
  );
  if (unknown.length > 0) {
    for (const key of unknown) console.error(`unknown padding token ${key}`);
    process.exit(1);
  }
}
if (baseline && stable(scanResult) !== stable(baseline.scan)) process.exit(1);
