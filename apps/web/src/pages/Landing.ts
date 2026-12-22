import type { Html } from "effect/ui/html"
import { Icon, type IconName } from "../kit/Icon"
import { LinkButton } from "../kit/primitives/Button"
import { href } from "../route"

const highlights: ReadonlyArray<{ title: string; paragraph: string; icon: IconName }> = [
	{
		title: "Easy to use",
		paragraph: "Track expenses on-the-go with categorization and logging.",
		icon: "globe-hemisphere-west",
	},
	{
		title: "Data-driven insights",
		paragraph:
			"Expense tracker can provide valuable insights into your spending habits, allowing you to make more informed decisions",
		icon: "list-bullets",
	},
	{
		title: "Identify overspending",
		paragraph:
			"Take control of your finances by identifying and reducing overspending with an expense tracker",
		icon: "chart-pie-slice",
	},
	{
		title: "Real-time visibility",
		paragraph:
			"Monitor your expenses in real-time, whether you are at home or on-the-go, with a user-friendly interface",
		icon: "eye",
	},
]

export const LandingPage = <M>(h: Html.H<M>, options: { readonly signedIn: boolean }) =>
	h.div
		.class("relative mx-auto w-full max-w-full overflow-hidden bg-muted/30 py-16 lg:py-24")
		.children(
			h.section
				.class(
					"container relative mx-auto grid grid-cols-12 px-6 py-0 sm:py-0 md:py-0 lg:px-16 lg:py-0",
				)
				.children(
					h.div
						.class("relative z-10 col-span-12 grid gap-4 lg:col-span-5")
						.children(
							h.div.children(
								h.h1
									.class(
										"h1 text-3xl tracking-[-.15px] md:text-4xl! lg:text-4xl! 2xl:text-6xl!",
									)
									.children("Unleashing Your Financial IQ"),
							),
							h.div.children(
								h.p
									.class("max-w-lg text-muted-foreground lg:max-w-none lg:text-lg")
									.children(
										"It's not whether you're right or wrong that's important, but how much money you make when you're right and how much you lose when you're wrong.",
									),
							),
							h.div
								.class("flex flex-row gap-2 md:items-center")
								.children(
									LinkButton(
										h,
										{ size: "lg", href: options.signedIn ? href.dashboard : href.login },
										["Manage finances"],
									),
								),
						),
					h.div
						.class(
							"relative col-span-12 mt-8 min-h-75 lg:col-span-7 lg:mt-0 xl:col-span-6 xl:col-start-7",
						)
						.children(
							h.div
								.attrs({
									id: "functions-hero",
									class:
										"absolute inset-0 top-4 -left-28 aspect-978/678 w-[150%] sm:-top-2 sm:-left-32 md:-left-44 md:w-[150%] lg:-top-10 lg:-left-10 lg:w-[130%] xl:-left-32 xl:w-[130%]",
								})
								.children(
									h.img.attrs({
										alt: "globe wireframe",
										class: "block h-full w-full dark:hidden",
										src: "/images/globe-light.svg",
										width: "400",
										height: "400",
									}),
									h.img.attrs({
										alt: "globe wireframe",
										class: "hidden h-full w-full dark:block",
										src: "/images/globe.svg",
										width: "400",
										height: "400",
									}),
								),
						),
					h.div
						.class("relative z-10 col-span-12 mt-4 md:mt-8 lg:mt-20 xl:mt-32")
						.children(
							h.div
								.class("grid grid-cols-1 gap-4 sm:grid-cols-2 md:gap-8 lg:grid-cols-4 xl:gap-16")
								.children(
									highlights.map((highlight) =>
										h.div
											.key(highlight.title)
											.class("flex flex-col")
											.children(
												h.div
													.class("relative mb-4 w-full")
													.children(
														h.div
															.class(
																"flex h-12 w-12 items-center justify-center rounded-lg border border-primary/50 bg-primary/10 p-2",
															)
															.children(
																Icon(h, { name: highlight.icon, className: "size-7 text-primary" }),
															),
													),
												h.div
													.class("flex flex-col gap-2")
													.children(
														h.h3.class("text-foreground text-lg").children(highlight.title),
														h.p.class("text-muted-foreground").children(highlight.paragraph),
													),
											),
									),
								),
						),
				),
		)
