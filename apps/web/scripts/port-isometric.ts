/**
 * Turns the licensed ReUI isometric TSX into effect/ui modules.
 * Source stays outside git. Run:
 *   bun apps/web/scripts/port-isometric.ts /tmp/reui-iso/finance/components
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const DRAWINGS = [
  "bank",
  "receipt",
  "budget",
  "piggy-bank",
  "stocks",
  "subscriptions",
  "checkout",
  "rewards",
  "cash-flow",
  "invoice",
  "fraud-alert",
  "vault",
  "mobile-banking",
] as const;

const SVG = new Set([
  "g",
  "path",
  "circle",
  "rect",
  "ellipse",
  "clipPath",
  "linearGradient",
  "radialGradient",
  "stop",
  "defs",
  "svg",
]);

const ATTR: Record<string, string> = {
  clipPath: "clip-path",
  strokeWidth: "stroke-width",
  strokeLinecap: "stroke-linecap",
  strokeLinejoin: "stroke-linejoin",
  strokeDasharray: "stroke-dasharray",
  fillOpacity: "fill-opacity",
  fillRule: "fill-rule",
  stopColor: "stop-color",
  stopOpacity: "stop-opacity",
  vectorEffect: "vector-effect",
  className: "class",
};

const sourceDir = process.argv[2];
if (!sourceDir) {
  console.error("usage: bun apps/web/scripts/port-isometric.ts <components-dir>");
  process.exit(1);
}

const outDir = join(import.meta.dirname, "../src/kit/isometric/drawings");
mkdirSync(outDir, { recursive: true });

const skipSpace = (src: string, i: number): number => {
  while (i < src.length && /\s/.test(src[i] ?? "")) i += 1;
  return i;
};

const readString = (src: string, i: number): number => {
  const quote = src[i];
  i += 1;
  while (i < src.length) {
    if (src[i] === "\\") {
      i += 2;
      continue;
    }
    if (src[i] === quote) return i + 1;
    if (quote === "`" && src[i] === "$" && src[i + 1] === "{") {
      i = readExpr(src, i + 1);
      continue;
    }
    i += 1;
  }
  return i;
};

const readExpr = (src: string, i: number): number => {
  let depth = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === '"' || ch === "'" || ch === "`") {
      i = readString(src, i);
      continue;
    }
    if (ch === "/" && src[i + 1] === "/") {
      i = src.indexOf("\n", i);
      if (i < 0) return src.length;
      continue;
    }
    if (ch === "/" && src[i + 1] === "*") {
      i = src.indexOf("*/", i + 2);
      if (i < 0) return src.length;
      i += 2;
      continue;
    }
    if (ch === "{") depth += 1;
    if (ch === "}") {
      depth -= 1;
      i += 1;
      if (depth === 0) return i;
      continue;
    }
    i += 1;
  }
  return i;
};

interface Attr {
  readonly name: string;
  readonly value: string | null;
  readonly spread?: string;
}

interface Node {
  readonly tag: string;
  readonly attrs: ReadonlyArray<Attr>;
  readonly children: ReadonlyArray<Node | string>;
  readonly key?: string;
}

const parseAttrs = (src: string, i: number): { attrs: Attr[]; end: number; self: boolean } => {
  const attrs: Attr[] = [];
  while (i < src.length) {
    i = skipSpace(src, i);
    if (src.startsWith("/>", i)) return { attrs, end: i + 2, self: true };
    if (src[i] === ">") return { attrs, end: i + 1, self: false };
    if (src[i] === "{") {
      const end = readExpr(src, i);
      const inner = src.slice(i + 1, end - 1).trim();
      if (!inner.startsWith("...")) throw new Error(`unexpected attr expression ${inner}`);
      attrs.push({ name: "", value: null, spread: inner.slice(3).trim() });
      i = end;
      continue;
    }
    const start = i;
    while (i < src.length && /[A-Za-z0-9_:-]/.test(src[i] ?? "")) i += 1;
    if (i === start) throw new Error(`unexpected token in tag at ${start}`);
    const name = src.slice(start, i);
    i = skipSpace(src, i);
    if (src[i] !== "=") {
      attrs.push({ name, value: "true" });
      continue;
    }
    i = skipSpace(src, i + 1);
    if (src[i] === '"' || src[i] === "'") {
      const end = readString(src, i);
      attrs.push({ name, value: src.slice(i, end) });
      i = end;
      continue;
    }
    if (src[i] === "{") {
      const end = readExpr(src, i);
      attrs.push({ name, value: src.slice(i + 1, end - 1).trim() });
      i = end;
      continue;
    }
    throw new Error(`bad attr value for ${name}`);
  }
  throw new Error("unterminated tag");
};

const parseChildren = (
  src: string,
  i: number,
  tag: string,
): { children: Array<Node | string>; end: number } => {
  const children: Array<Node | string> = [];
  while (i < src.length) {
    if (src.startsWith("</", i)) {
      const close = tag === "" ? "</>" : `</${tag}>`;
      if (!src.startsWith(close, i))
        throw new Error(`expected ${close} at ${i}: ${src.slice(i, i + 20)}`);
      return { children, end: i + close.length };
    }
    if (src[i] === "<") {
      const parsed = parseNode(src, i);
      children.push(parsed.node);
      i = parsed.end;
      continue;
    }
    if (src[i] === "{") {
      const end = readExpr(src, i);
      const inner = src.slice(i + 1, end - 1).trim();
      if (!inner.startsWith("/*")) children.push(convertExpr(inner));
      i = end;
      continue;
    }
    const start = i;
    while (i < src.length && src[i] !== "<" && src[i] !== "{") i += 1;
    const text = src.slice(start, i).trim();
    if (text) children.push(JSON.stringify(text));
  }
  throw new Error(`unclosed ${tag || "fragment"}`);
};

const parseNode = (src: string, i: number): { node: Node; end: number } => {
  if (src[i] !== "<") throw new Error("expected tag");
  i += 1;
  if (src[i] === ">") {
    const kids = parseChildren(src, i + 1, "");
    return { node: { tag: "", attrs: [], children: kids.children }, end: kids.end };
  }
  const start = i;
  while (i < src.length && /[A-Za-z0-9]/.test(src[i] ?? "")) i += 1;
  const tag = src.slice(start, i);
  const parsed = parseAttrs(src, i);
  if (parsed.self) return { node: { tag, attrs: parsed.attrs, children: [] }, end: parsed.end };
  const kids = parseChildren(src, parsed.end, tag);
  return { node: { tag, attrs: parsed.attrs, children: kids.children }, end: kids.end };
};

const looksLikeJsx = (src: string, i: number): boolean => {
  if (src[i] !== "<") return false;
  const next = src[i + 1];
  return next === ">" || (next !== undefined && /[A-Za-z]/.test(next));
};

const convertExpr = (expr: string): string => convertJsx(expr);

const convertJsx = (src: string): string => {
  let out = "";
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === '"' || ch === "'" || ch === "`") {
      const end = readString(src, i);
      out += src.slice(i, end);
      i = end;
      continue;
    }
    if (ch === "/" && src[i + 1] === "/") {
      const end = src.indexOf("\n", i);
      const stop = end < 0 ? src.length : end;
      out += src.slice(i, stop);
      i = stop;
      continue;
    }
    if (ch === "/" && src[i + 1] === "*") {
      const end = src.indexOf("*/", i + 2);
      const stop = end < 0 ? src.length : end + 2;
      out += src.slice(i, stop);
      i = stop;
      continue;
    }
    if (looksLikeJsx(src, i)) {
      const parsed = parseNode(src, i);
      out += emit(parsed.node);
      i = parsed.end;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
};

const emitAttrs = (attrs: ReadonlyArray<Attr>, svg: boolean): string => {
  const parts: string[] = [];
  for (const attr of attrs) {
    if (attr.spread) {
      const literal = attr.spread.match(/^\{([^{}]+)\}$/);
      if (literal) {
        for (const part of literal[1].split(",")) {
          const name = part.trim();
          if (name) parts.push(`${JSON.stringify(name)}: ${name}`);
        }
      } else {
        parts.push(`...${attr.spread}`);
      }
      continue;
    }
    if (attr.name === "key" || attr.name === "style") continue;
    const name = svg ? (ATTR[attr.name] ?? attr.name) : attr.name;
    const raw = attr.value ?? "true";
    parts.push(`${JSON.stringify(name)}: ${raw}`);
  }
  const style = attrs.find((attr) => attr.name === "style");
  if (style?.value) {
    const vector = style.value.match(/vectorEffect:\s*"([^"]+)"/);
    if (vector) parts.push(`"vector-effect": ${JSON.stringify(vector[1])}`);
  }
  return parts.length ? `{ ${parts.join(", ")} }` : "";
};

const emitChildren = (children: ReadonlyArray<Node | string>): string =>
  children.map((child) => (typeof child === "string" ? child : emit(child))).join(", ");

const emit = (node: Node): string => {
  if (node.tag === "") return `[${emitChildren(node.children)}]`;
  const key = node.attrs.find((attr) => attr.name === "key");
  const attrs = emitAttrs(node.attrs, SVG.has(node.tag));
  const kids = node.children.length ? emitChildren(node.children) : "";
  if (SVG.has(node.tag)) {
    let call = `html.${node.tag}`;
    if (key?.value) call += `.key(String(${key.value}))`;
    if (attrs) call += `.attrs(svgAttrs(${attrs}))`;
    if (kids) call += `.children(...isoKids(${kids}))`;
    return call;
  }
  const args = [`html`, attrs || "{}"];
  if (kids) args.push(`isoKids(${kids})`);
  let call = `${node.tag}(${args.join(", ")})`;
  if (key?.value) call = `/* ${key.value} */ ${call}`;
  return call;
};

const rewrite = (name: string, src: string): string => {
  let text = src
    .replace(/^import \{ useId \} from "react"\n\n?/m, "")
    .replace(/^import \{[\s\S]*?\} from "\.\/iso-figure"\n\n?/m, "")
    .replaceAll('from "./iso-kit"', 'from "../iso-kit"')
    .replaceAll('from "./iso-looks"', 'from "../iso-looks"');
  text = text.replace(/const id = useId\(\)/g, `const id = nextId(${JSON.stringify(name)})`);
  text = convertJsx(text);
  text = text.replace(/^function ([A-Z][A-Za-z0-9]*)\(/gm, "function $1<M>(html: Html.H<M>, ");
  text = text.replace(
    /^export function ([A-Z][A-Za-z0-9]*)\(props: IsoProps\)/gm,
    "export function $1<M>(html: Html.H<M>, props: IsoProps)",
  );
  const used = new Set<string>();
  for (const symbol of [
    "Act",
    "Box",
    "Disc",
    "IsoFigure",
    "On",
    "Shadow",
    "Solid",
    "Person",
    "nextId",
    "isoKids",
    "svgAttrs",
  ]) {
    if (text.includes(symbol)) used.add(symbol);
  }
  const figure = [...used].sort().join(", ");
  return `import type { Html } from "effect/ui/html"\nimport { ${figure}, type IsoProps } from "../iso-figure"\n${text.trimStart()}\n`;
};

for (const name of DRAWINGS) {
  const src = readFileSync(join(sourceDir, `${name}.tsx`), "utf8");
  const file = name.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
  writeFileSync(join(outDir, `${file}.ts`), rewrite(name, src));
  console.log(file);
}
