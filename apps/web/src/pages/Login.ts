import type { Html } from "effect/ui/html"
import { Logo } from "../kit/Logo"
import { LinkButton } from "../kit/primitives/Button"
import { getGoogleAuthUrl } from "../platform/auth"

const googleLogo = <M>(h: Html.H<M>) =>
	h.svg
		.attrs({
			class: "mr-2 size-4",
			viewBox: "0 0 24 24",
			role: "img",
			"aria-label": "Google Logo",
		})
		.children(
			h.path.attrs({
				d: "M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z",
				fill: "#4285F4",
			}),
			h.path.attrs({
				d: "M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z",
				fill: "#34A853",
			}),
			h.path.attrs({
				d: "M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.26.81-.58z",
				fill: "#FBBC05",
			}),
			h.path.attrs({
				d: "M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z",
				fill: "#EA4335",
			}),
		)

export const LoginPage = <M>(h: Html.H<M>) =>
	h.div
		.class("grid min-h-screen grid-cols-1 lg:grid-cols-2")
		.children(
			h.div
				.class("flex flex-col justify-between bg-foreground p-8 text-background lg:p-12")
				.children(
					h.div.children(
						h.a
							.attrs({ href: "/", class: "flex items-center gap-2 font-bold text-xl" })
							.children(Logo(h, { bowlClassName: "text-[#8F96D6] dark:text-[#3A4276]" }), h.span.children("Plutus")),
					),
					h.div
						.class("flex flex-col gap-4")
						.children(
							h.h1
								.class("font-bold text-4xl leading-tight lg:text-5xl")
								.children("Master your money, ", h.br, "unleash your freedom."),
							h.p
								.class("text-background/70 text-lg")
								.children(
									"Track expenses, manage subscriptions, and watch your investments grow. All in one beautiful place.",
								),
						),
					h.div
						.class("text-background/60 text-sm")
						.children(`© ${new Date().getFullYear()} Plutus. All rights reserved.`),
				),
			h.div
				.class("flex items-center justify-center bg-background p-8")
				.children(
					h.div
						.class("flex w-full max-w-sm flex-col gap-6")
						.children(
							h.div
								.class("mx-auto w-full max-w-md")
								.children(
									h.div
										.class("mb-8 text-center")
										.children(
											h.h1
												.class("font-bold text-3xl tracking-tight")
												.children("Welcome to Plutus"),
											h.p
												.class("mt-2 text-muted-foreground text-sm")
												.children("Sign in with your Google account to continue"),
										),
									LinkButton(
										h,
										{ href: getGoogleAuthUrl(), rel: "external", variant: "outline", className: "w-full" },
										[googleLogo(h), "Continue with Google"],
									),
								),
						),
				),
		)
