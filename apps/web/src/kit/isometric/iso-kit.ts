/**
 * The set's geometry: one camera over a plinth of 100 by 100. Round shapes are
 * true curves, sharp at any size. No React, so a server can run it.
 */
export type Point2 = [number, number];
export type Point3 = [number, number, number];
export type Face = "top" | "left" | "right";

/** A box on the ground with corners of radius `r`; a cylinder is all corner. */
export interface Plan {
  x: number;
  y: number;
  w: number;
  d: number;
  r: number;
}

/** A part that settles, and a part that crosses the scene. */
export type Ease =
  | readonly [number, number, number, number]
  | "linear"
  | "easeIn"
  | "easeOut"
  | "easeInOut";
export const EASE_OUT = [0.23, 1, 0.32, 1] as const;
export const EASE_IN_OUT = [0.77, 0, 0.175, 1] as const;

/** One unit of the scene on the drawing: sideways, down the ground, and up. */
const ACROSS = 0.9;
const DOWN = 0.45;
export const UP = 1.1;
/** Half the width of a circle or ball of radius 1; lying, it is half as high. */
export const WIDE = ACROSS * Math.SQRT2;
/** On a front face, a step back shows as one to the right and this much up. */
export const RISE = ACROSS / UP;

/** One degree, for Math.sin and Math.cos. */
export const DEG = Math.PI / 180;
/** Browsers differ in the last digits, so nothing longer reaches the markup. */
export const round = (value: number) => Number(value.toFixed(2));

/** Where a point lands on the drawing: x runs right, y runs left, z runs up. */
export const iso = ([x, y, z]: Point3): Point2 => [
  round(100 + (x - y) * ACROSS),
  round(98 + (x + y) * DOWN - z * UP),
];

/** How far an offset in the scene moves a part on the drawing. */
export const shift = ([dx, dy, dz]: Point3): Point2 => [
  (dx - dy) * ACROSS,
  (dx + dy) * DOWN - dz * UP,
];

/** Above zero when a direction points at the viewer. */
export const facing = ([x, y, z]: Point3) => (x + y) * UP + z * ACROSS;

/** Straight lines from point to point. */
export const pathOf = (points: Point2[], closed = false) =>
  `M${points.map((point) => point.join(" ")).join("L")}${closed ? "Z" : ""}`;

/** One smooth line along the points of a curve. */
export const curveOf = (points: Point2[]) =>
  points.reduce((line, [x, y], at) => {
    if (!at) return `M${x} ${y}`;
    const next = points[at + 1];
    if (!next) return `${line}L${x} ${y}`;
    return `${line}Q${x} ${y} ${round((x + next[0]) / 2)} ${round((y + next[1]) / 2)}`;
  }, "");

/** How a face lays out its own right and down on the drawing. */
const AXES: Record<Face, number[]> = {
  top: [ACROSS, DOWN, -ACROSS, DOWN],
  left: [ACROSS, DOWN, 0, UP],
  right: [ACROSS, -DOWN, 0, UP],
};

/** Lays flat shapes on a face, from the corner `at`. */
export const onFace = (face: Face, at: Point3) =>
  `matrix(${[...AXES[face], ...iso(at)].join(" ")})`;

/** Where a front face's corner turns from its side: the light's own normal. */
const LEAN = Math.hypot(1, RISE);

/**
 * What an upright plate shows beside its left face: its top and its right side.
 * Draw it first, then the face. Radii: upper left, upper right, lower right.
 */
export function plateOf(w: number, h: number, thick: number, a: number, b = a, c = a) {
  const up = round(thick * RISE);
  const [x, y] = [RISE / LEAN, 1 / LEAN];
  return `M${round(a - a * x)} ${round(a - a * y)}l${thick} ${-up}A${a} ${a} 0 0 1 ${round(a + thick)} ${-up}H${round(w - b + thick)}a${b} ${b} 0 0 1 ${b} ${b}V${round(h - c - up)}a${c} ${c} 0 0 1 ${round(c * x - c)} ${round(c * y)}l${-thick} ${up}Z`;
}

/** What a coin or a rod shows beside its round face: draw it first. */
export function rodOf(r: number, long: number, face: "left" | "right" = "left") {
  const way = face === "left" ? 1 : -1;
  const [x, y] = [round((way * r * RISE) / LEAN), round(r / LEAN)];
  const [u, v] = [way * long, round(-long * RISE)];
  const turn = way > 0 ? 1 : 0;
  return `M${-x} ${-y}L${round(u - x)} ${round(v - y)}A${r} ${r} 0 0 ${turn} ${round(u + x)} ${round(v + y)}L${x} ${y}Z`;
}

export const plan = (x: number, y: number, w: number, d: number, r: number): Plan => ({
  x,
  y,
  w,
  d,
  r,
});

export const circle = (x: number, y: number, r: number) => plan(x - r, y - r, r * 2, r * 2, r);

/**
 * The line around a plan at one height, from one heading to another. In degrees
 * 0 faces right and 90 faces left, so the viewer sees -45 to 135.
 */
export function around({ x, y, w, d, r }: Plan, z: number, from: number, to: number) {
  const on = to > from;
  const wide = round(r * WIDE);
  let line = "";
  let last = "";
  for (let at = from; at !== to;) {
    const corner = on ? Math.floor(at / 90) : Math.ceil(at / 90) - 1;
    const end = on ? Math.min(to, corner * 90 + 90) : Math.max(to, corner * 90);
    const middle = (corner * 90 + 45) * DEG;
    const cx = Math.cos(middle) > 0 ? x + w - r : x + r;
    const cy = Math.sin(middle) > 0 ? y + d - r : y + r;
    const [start, stop] = [at, end].map((heading) =>
      iso([cx + r * Math.cos(heading * DEG), cy + r * Math.sin(heading * DEG), z]).join(" "),
    );
    if (start !== last) line += `L${start}`;
    line += `A${wide} ${round(wide / 2)} 0 0 ${on ? 1 : 0} ${stop}`;
    last = stop;
    at = end;
  }
  return line;
}

/** Joins lines into one path. */
export const open = (...lines: string[]) => `M${lines.join("").slice(1)}`;
export const close = (...lines: string[]) => `${open(...lines)}Z`;

export const ringOf = (of: Plan, z: number) => close(around(of, z, -45, 315));

/** The side of a solid between two heights, and between two headings. */
export const band = (of: Plan, low: number, high: number, from = -45, to = 135) =>
  close(around(of, high, from, to), around(of, low, to, from));

export interface Prism {
  outline: string;
  top: string;
  /** The near edge of the top. */
  rim: string;
  /** The side that turns from the light, darkest strip first. */
  sides: string[];
}

/** Raises a plan from `z` by `height`. */
export function prism(of: Plan, z: number, height: number): Prism {
  const high = z + height;
  // The right side is in the shade, and a wide corner turns in more steps.
  const cuts = of.r > 8 ? [-45, 18, 36, 54, 72] : [-45, 30, 60];
  return {
    outline: close(around(of, high, 135, 315), around(of, z, -45, 135)),
    top: ringOf(of, high),
    rim: open(around(of, high, -45, 135)),
    sides: cuts.slice(1).map((cut, at) => band(of, z, high, cuts[at], cut)),
  };
}

/** Points along a corner that is cut round, from one side to the other. */
export const bend = (from: Point2, corner: Point2, to: Point2, steps = 5) =>
  Array.from({ length: steps }, (_, at): Point2 => {
    const t = at / (steps - 1);
    const mix = (axis: 0 | 1) =>
      (1 - t) ** 2 * from[axis] + 2 * t * (1 - t) * corner[axis] + t ** 2 * to[axis];
    return [mix(0), mix(1)];
  });

/** Raises any shape without dents. Its corners run from x to y, and on. */
export function prismOf(corners: Point2[], z: number, height: number): Prism {
  const lift = (up: number) => (points: Point2[]) => points.map(([x, y]) => iso([x, y, z + up]));
  const [low, high] = [lift(0), lift(height)];
  const edges = corners.map((from, at) => {
    const to = corners[(at + 1) % corners.length];
    return { from, to, dx: to[0] - from[0], dy: to[1] - from[1] };
  });
  const seen = edges.map(({ dx, dy }) => dy - dx > 0.001);
  const start = seen.findIndex((is, at) => is && !seen.at(at - 1));
  const turned = [...corners.slice(start), ...corners.slice(0, start)];
  const count = seen.filter(Boolean).length;
  const near = turned.slice(0, count + 1);
  const cuts = [18, 36, 54, 72];
  return {
    outline: pathOf([...high([...turned.slice(count), turned[0]]), ...low(near)], true),
    top: pathOf(high(corners), true),
    rim: pathOf(high(near)),
    sides: cuts.map((cut, at) =>
      edges
        .filter(({ dx, dy }, edge) => {
          const heading = Math.atan2(-dx, dy) / DEG;
          return seen[edge] && heading < cut && heading >= (cuts[at - 1] ?? -99);
        })
        .map(({ from, to }) => pathOf([...high([from, to]), ...low([to, from])], true))
        .join(""),
    ),
  };
}

/**
 * Light falls from the left: a shadow runs this way, in degrees, and this far
 * for each unit of height.
 */
const FALL = -24;
const REACH = 0.38;

/** The shadow a solid of height `h` casts on the ground at `z`. */
export function shadow(of: Plan, h: number, z = 0) {
  const cast = {
    ...of,
    x: of.x + h * REACH * Math.cos(FALL * DEG),
    y: of.y + h * REACH * Math.sin(FALL * DEG),
  };
  return close(around(cast, z, FALL - 90, FALL + 90), around(of, z, FALL + 90, FALL + 270));
}
