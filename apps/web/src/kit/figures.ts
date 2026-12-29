import type { Html } from "effect/ui/html"
import { splitFigures } from "./format"

/** Render a mixed sentence with currency amounts and percents in mono tabular figures. */
export const figureContent = <M>(h: Html.H<M>, text: string) =>
	splitFigures(text).map((part) =>
		part.figure ? h.span.class("font-mono tabular-nums").children(part.text) : part.text,
	)
