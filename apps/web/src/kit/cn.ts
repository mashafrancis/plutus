import { twMerge } from "tailwind-merge"

export type ClassValue = string | false | null | undefined

export const cn = (...inputs: ReadonlyArray<ClassValue>): string =>
	twMerge(inputs.filter((value): value is string => typeof value === "string" && value.length > 0).join(" "))
