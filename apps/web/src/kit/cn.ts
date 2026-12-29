import { extendTailwindMerge } from "tailwind-merge"

export type ClassValue = string | false | null | undefined

const twMerge = extendTailwindMerge({
	extend: {
		classGroups: {
			"font-size": [{ text: ["caption", "body", "title", "page", "kpi"] }],
		},
	},
})

export const cn = (...inputs: ReadonlyArray<ClassValue>): string =>
	twMerge(inputs.filter((value): value is string => typeof value === "string" && value.length > 0).join(" "))
