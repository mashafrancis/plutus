/**
 * Login Page
 * 
 * First-party Google OAuth sign-in screen.
 */
import { html, cx } from "../kit/primitives/html"
import { Button } from "../kit/primitives/Button"
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "../kit/primitives/Frame"
import { getGoogleAuthUrl } from "../platform/auth"

const GoogleIcon = `<svg class="size-5" viewBox="0 0 24 24" fill="currentColor">
	<path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
	<path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
	<path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
	<path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
</svg>`

export const renderLoginPage = (): string => {
	const url = new URL(window.location.href)
	const error = url.searchParams.get("error")

	const errorMessages: Record<string, string> = {
		token_exchange_failed: "Failed to sign in with Google. Please try again.",
		user_info_failed: "Could not retrieve your Google profile. Please try again.",
	}

	const errorMessage = error ? errorMessages[error] ?? "An error occurred. Please try again." : null

	return html(
		"div",
		{ class: "min-h-screen flex items-center justify-center bg-background p-6" },
		html(
			"div",
			{ class: "w-full max-w-md" },
			html(
				"div",
				{ class: "text-center mb-8" },
				html(
					"div",
					{ class: "size-16 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto mb-4" },
					html("span", { class: "text-3xl" }, "💰"),
				),
				html("h1", { class: "text-2xl font-bold" }, "Welcome to Plutus"),
				html("p", { class: "text-muted-foreground mt-2" }, "Sign in to manage your finances"),
			),
			errorMessage
				? html(
						"div",
						{ class: "mb-6 p-4 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-sm" },
						errorMessage,
					)
				: "",
			Card(
				null,
				CardContent(
					{ class: "pt-6" },
					html(
						"a",
						{
							href: getGoogleAuthUrl(),
							class: "flex items-center justify-center gap-3 w-full px-4 py-3 bg-white text-slate-900 font-medium rounded-lg hover:bg-slate-100 transition-colors border border-slate-200 shadow-sm",
						},
						GoogleIcon,
						"Continue with Google",
					),
				),
				CardFooter(
					{ class: "flex-col gap-4 text-center" },
					html(
						"p",
						{ class: "text-xs text-muted-foreground" },
						"By signing in, you agree to our Terms of Service and Privacy Policy.",
					),
				),
			),
			html(
				"div",
				{ class: "mt-8 text-center" },
				html(
					"a",
					{
						href: "/",
						class: "text-sm text-muted-foreground hover:text-foreground transition-colors",
					},
					"← Back to home",
				),
			),
		),
	)
}
