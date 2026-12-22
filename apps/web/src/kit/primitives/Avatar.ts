/**
 * Avatar Primitive
 * 
 * User avatar with image, initials fallback, and group support.
 */
import { cx, html, escapeHtml } from "./html"

export type AvatarSize = "xs" | "sm" | "default" | "lg" | "xl"

export interface AvatarProps {
	readonly src?: string | null
	readonly alt?: string
	readonly name?: string
	readonly size?: AvatarSize
	readonly class?: string
}

const sizeClasses: Record<AvatarSize, string> = {
	xs: "size-5 text-[8px]",
	sm: "size-6 text-[10px]",
	default: "size-8 text-xs",
	lg: "size-10 text-sm",
	xl: "size-12 text-base",
}

/** Get initials from name */
const getInitials = (name?: string): string => {
	if (!name) return "?"
	const parts = name.trim().split(/\s+/)
	if (parts.length === 1) return parts[0][0]?.toUpperCase() ?? "?"
	return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

/** Generate a consistent color from a string */
const getColorFromString = (str: string): string => {
	let hash = 0
	for (let i = 0; i < str.length; i++) {
		hash = str.charCodeAt(i) + ((hash << 5) - hash)
	}
	const hue = Math.abs(hash % 360)
	return `oklch(0.55 0.15 ${hue})`
}

export const Avatar = (props: AvatarProps): string => {
	const {
		src,
		alt,
		name,
		size = "default",
		class: className,
	} = props

	const baseClasses = cx(
		"relative inline-flex items-center justify-center rounded-full overflow-hidden",
		"bg-muted font-medium text-muted-foreground",
		sizeClasses[size],
		className,
	)

	if (src) {
		return html(
			"span",
			{ class: baseClasses },
			html("img", {
				src: escapeHtml(src),
				alt: alt ?? name ?? "",
				class: "aspect-square size-full object-cover",
			} as never),
		)
	}

	const initials = getInitials(name)
	const bgColor = name ? getColorFromString(name) : undefined

	return html(
		"span",
		{
			class: baseClasses,
			style: bgColor ? `background-color: ${bgColor}; color: white;` : undefined,
			"aria-label": name ?? alt,
		},
		initials,
	)
}

/** Avatar Group */
export interface AvatarGroupProps {
	readonly avatars: readonly AvatarProps[]
	readonly max?: number
	readonly size?: AvatarSize
	readonly class?: string
}

export const AvatarGroup = (props: AvatarGroupProps): string => {
	const {
		avatars,
		max = 4,
		size = "sm",
		class: className,
	} = props

	const visible = avatars.slice(0, max)
	const remaining = avatars.length - max

	const avatarEls = visible
		.map((avatar) =>
			html(
				"span",
				{ class: "ring-2 ring-background rounded-full" },
				Avatar({ ...avatar, size }),
			),
		)
		.join("")

	const overflowEl = remaining > 0
		? html(
				"span",
				{
					class: cx(
						"ring-2 ring-background rounded-full",
						"inline-flex items-center justify-center",
						"bg-muted text-muted-foreground",
						sizeClasses[size],
					),
				},
				`+${remaining}`,
			)
		: ""

	return html(
		"div",
		{
			class: cx(
				"flex -space-x-1",
				className,
			),
		},
		avatarEls,
		overflowEl,
	)
}
