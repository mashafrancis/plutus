/**
 * Vendor Phosphor paths from Iconify into kit/icon-paths.ts.
 *   bun apps/web/scripts/fetch-phosphor-icons.ts
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const ICONS = [
  "wallet",
  "chart-line-up",
  "receipt",
  "credit-card",
  "trend-up",
  "target",
  "gear",
  "list",
  "sign-out",
  "x",
  "house",
  "bell",
  "lightning",
  "dots-three",
  "plus",
  "archive",
  "bank",
  "arrow-counter-clockwise",
  "magnifying-glass",
  "pencil-simple",
  "trash",
  "arrow-up-right",
  "arrow-down-right",
  "arrows-clockwise",
  "currency-dollar",
  "caret-up",
  "caret-down",
  "caret-right",
  "calendar",
  "pause",
  "play",
  "check",
  "chart-pie-slice",
  "sun",
  "moon",
  "monitor",
  "check-circle",
  "piggy-bank",
  "info",
  "tag",
  "spinner",
  "repeat",
  "download",
  "note-pencil",
  "squares-four",
  "fork-knife",
  "shopping-cart",
  "train",
  "car",
  "t-shirt",
  "first-aid",
  "pill",
  "dog",
  "sneaker",
  "gift",
  "game-controller",
  "film-strip",
  "airplane",
  "books",
  "coffee",
  "beer-stein",
  "scissors",
  "device-mobile",
  "barbell",
  "baby",
  "money",
  "coins",
  "briefcase",
  "hand-coins",
  "graduation-cap",
  "wrench",
  "drop",
  "pizza",
  "users",
  "hand-heart",
  "moped",
  "arrows-left-right",
] as const;

type Path = { d: string; opacity?: number };

const pathsOf = (svg: string): Path[] => {
  const paths: Path[] = [];
  for (const match of svg.matchAll(/<path\b([^>]*)\/?>/g)) {
    const attrs = match[1] ?? "";
    const d = attrs.match(/\bd="([^"]+)"/)?.[1];
    if (!d) continue;
    const opacity = attrs.match(/\bopacity="([^"]+)"/)?.[1];
    paths.push(opacity ? { d, opacity: Number(opacity) } : { d });
  }
  if (paths.length === 0) throw new Error(`no paths in svg: ${svg.slice(0, 80)}`);
  return paths;
};

const iconId = (name: string, weight: "regular" | "bold" | "fill") =>
  weight === "regular" ? name : `${name}-${weight}`;

const collection = async (): Promise<Record<string, { body: string }>> => {
  const ids = ICONS.flatMap((name) => [
    iconId(name, "regular"),
    iconId(name, "bold"),
    iconId(name, "fill"),
  ]);
  const icons: Record<string, { body: string }> = {};
  for (let at = 0; at < ids.length; at += 40) {
    const batch = ids.slice(at, at + 40);
    const response = await fetch(`https://api.iconify.design/ph.json?icons=${batch.join(",")}`);
    if (!response.ok) throw new Error(`ph.json ${response.status}`);
    const payload = (await response.json()) as {
      icons: Record<string, { body: string }>;
      not_found?: string[];
    };
    if (payload.not_found?.length) throw new Error(`missing ${payload.not_found.join(", ")}`);
    Object.assign(icons, payload.icons);
  }
  return icons;
};

const lines: string[] = [
  "// Phosphor icon path data, vendored from Iconify (https://api.iconify.design/ph).",
  "// Each key is the Phosphor name; iconifyNames records the Iconify id.",
  "export const iconPaths = {",
];

const names: string[] = ["export const iconifyNames = {"];

const icons = await collection();

for (const name of ICONS) {
  const regular = pathsOf(icons[iconId(name, "regular")]?.body ?? "");
  const bold = pathsOf(icons[iconId(name, "bold")]?.body ?? "");
  const fill = pathsOf(icons[iconId(name, "fill")]?.body ?? "");
  lines.push(`\t${JSON.stringify(name)}: {`);
  for (const [weight, paths] of [
    ["regular", regular],
    ["bold", bold],
    ["fill", fill],
  ] as const) {
    lines.push(`\t\t${JSON.stringify(weight)}: ${JSON.stringify(paths)},`);
  }
  lines.push("\t},");
  names.push(`\t${JSON.stringify(name)}: ${JSON.stringify(`ph:${name}`)},`);
  console.log(name);
}

lines.push("} as const");
lines.push("");
lines.push("export type IconName = keyof typeof iconPaths");
lines.push("");
names.push("} as const satisfies Record<IconName, `ph:${string}`>");
names.push("");

writeFileSync(
  join(import.meta.dirname, "../src/kit/icon-paths.ts"),
  `${lines.join("\n")}\n${names.join("\n")}`,
);
