import type { Html } from "effect/ui/html"
import { Icon } from "../kit/Icon"
import { LinkButton } from "../kit/primitives/Button"
import { href } from "../route"

export const NotFoundPage = <M>(h: Html.H<M>, options: { readonly signedIn: boolean }) =>
	h.div
		.class("flex min-h-[60vh] flex-1 flex-col items-center justify-center gap-4 p-8 text-center")
		.children(
			Icon(h, { name: "warning-circle", className: "size-12 text-muted-foreground" }),
			h.h1.class("font-bold text-2xl tracking-tight").children("Page not found"),
			h.p
				.class("text-muted-foreground text-sm")
				.children("The page you are looking for does not exist or has moved."),
			LinkButton(h, { href: options.signedIn ? href.dashboard : href.home, variant: "outline" }, [
				options.signedIn ? "Go to dashboard" : "Go home",
			]),
		)
