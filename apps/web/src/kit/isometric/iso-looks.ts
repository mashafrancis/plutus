export type Look = "soft" | "line" | "tint";
export type Material = "accent" | "body" | "deep" | "ghost" | "plinth";

type Roles = Record<`--iso-${string}`, string>;

const FOREGROUND = "var(--foreground)";
const CARD = "var(--card)";
const ACCENT = "var(--iso-accent)";

const mix = (color: string, percent: number, into = "transparent") =>
  `color-mix(in oklab, ${color} ${percent}%, ${into})`;

/** One color a mode: the drawing's class moves --iso-dark from 0% to 100%. */
const mode = (light: string, dark: string) =>
  `color-mix(in oklab, ${dark} var(--iso-dark), ${light})`;

/** A solid's top, its side in the light, its side in the shade, rim and outline. */
const material = (
  name: Material,
  [top, lit, dim, edge, line = "var(--iso-line)"]: [string, string, string, string, string?],
): Roles => ({
  [`--iso-${name}-top`]: top,
  [`--iso-${name}-lit`]: lit,
  [`--iso-${name}-dim`]: dim,
  [`--iso-${name}-edge`]: edge,
  [`--iso-${name}-line`]: line,
});

const ink = (percent: number, into?: string) => mix(FOREGROUND, percent, into);
const tint = (percent: number, into?: string) => mix(ACCENT, percent, into);
const white = (percent: number) => mix("white", percent);
const black = (percent: number, into?: string) => mix("black", percent, into);

/** Soft enough for the one solid part to lead, and still 3 to 1 on the card. */
const LINE = ink(48, CARD);

/** What is printed on the accent, and what is only pressed into it. */
const ON_ACCENT: Roles = {
  "--iso-accent-ink": mix("var(--iso-on-accent)", 78),
  "--iso-accent-inset": mix("var(--iso-on-accent)", 44),
};

const ACCENT_ROLES: Roles = {
  ...ON_ACCENT,
  ...material("accent", [
    tint(84, "white"),
    mode(ACCENT, tint(86, "black")),
    tint(70, "black"),
    white(42),
    tint(70, "black"),
  ]),
  // A thing that is only light.
  ...material("ghost", [
    tint(6, CARD),
    tint(12, CARD),
    tint(24, CARD),
    tint(66, CARD),
    tint(66, CARD),
  ]),
};

/** What each look paints with: the app's tokens, white for light, black for shade. */
export const LOOKS: Record<Look, Roles> = {
  soft: {
    ...ACCENT_ROLES,
    // Lines are opaque, so two that meet never add up to a darker one.
    "--iso-line": mode(ink(30, CARD), ink(40, CARD)),
    "--iso-line-strong": ink(56, CARD),
    "--iso-inset": ink(10),
    "--iso-slot": ink(40),
    "--iso-ink": mode(ink(17), ink(26)),
    "--iso-ink-strong": ink(32),
    "--iso-groove": mode(ink(13, CARD), black(40, CARD)),
    // A screen and an opening stay dark in dark mode; a gray solid does not.
    "--iso-well": mode(ink(16, CARD), black(26, CARD)),
    "--iso-hole": mode(ink(32, CARD), black(56, CARD)),
    "--iso-shadow": mode(ink(8), black(34)),
    "--iso-ground": mode(ink(5), black(26)),
    ...material("plinth", [
      mode(ink(2, CARD), ink(7, CARD)),
      mode(ink(6, CARD), ink(4, CARD)),
      mode(ink(12, CARD), black(16, CARD)),
      mode("white", white(16)),
    ]),
    ...material("body", [
      mode(CARD, ink(23, CARD)),
      mode(ink(5, CARD), ink(15, CARD)),
      mode(ink(14, CARD), ink(6, CARD)),
      mode("white", white(26)),
    ]),
    ...material("deep", [
      mode(ink(16, CARD), ink(36, CARD)),
      mode(ink(22, CARD), ink(28, CARD)),
      mode(ink(32, CARD), ink(18, CARD)),
      mode(white(60), white(30)),
    ]),
  },
  line: {
    ...ON_ACCENT,
    ...material("accent", [ACCENT, ACCENT, ACCENT, mix(CARD, 70), ACCENT]),
    ...material("ghost", [CARD, CARD, CARD, tint(66, CARD), tint(66, CARD)]),
    "--iso-line": LINE,
    "--iso-line-strong": ink(66, CARD),
    "--iso-inset": ink(17),
    "--iso-slot": ink(40),
    "--iso-ink": ink(32),
    "--iso-ink-strong": ink(42),
    "--iso-groove": ink(14, CARD),
    "--iso-well": ink(6, CARD),
    "--iso-hole": ink(20, CARD),
    "--iso-shadow": "transparent",
    "--iso-ground": "transparent",
    ...material("plinth", [CARD, CARD, CARD, LINE]),
    ...material("body", [CARD, CARD, CARD, LINE]),
    ...material("deep", [ink(6, CARD), ink(12, CARD), ink(20, CARD), LINE]),
  },
  tint: {
    ...ACCENT_ROLES,
    "--iso-line": tint(62, CARD),
    "--iso-line-strong": tint(78, CARD),
    "--iso-inset": tint(24),
    "--iso-slot": tint(60),
    "--iso-ink": tint(42),
    "--iso-ink-strong": tint(58),
    "--iso-groove": mode(tint(34, CARD), tint(50, CARD)),
    "--iso-well": mode(tint(34, CARD), tint(10, CARD)),
    "--iso-hole": mode(tint(56, CARD), tint(4, CARD)),
    "--iso-shadow": mode(tint(15), black(34)),
    "--iso-ground": mode(tint(9), black(26)),
    ...material("plinth", [
      mode(tint(7, CARD), tint(14, CARD)),
      tint(14, CARD),
      mode(tint(24, CARD), tint(7, CARD)),
      mode("white", tint(40)),
    ]),
    ...material("body", [
      mode(tint(5, CARD), tint(38, CARD)),
      mode(tint(17, CARD), tint(25, CARD)),
      mode(tint(33, CARD), tint(13, CARD)),
      mode("white", tint(60)),
    ]),
    ...material("deep", [
      mode(tint(34, CARD), tint(53, CARD)),
      mode(tint(44, CARD), tint(41, CARD)),
      mode(tint(56, CARD), tint(27, CARD)),
      mode(white(30), tint(78)),
    ]),
  },
};
