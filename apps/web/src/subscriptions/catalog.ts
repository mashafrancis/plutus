export type PlanFrequency = "daily" | "weekly" | "monthly" | "quarterly" | "yearly" | "once"

export interface KnownPlan {
	readonly service: string
	readonly plan: string
	readonly amount: number
	readonly currency: "KES" | "USD"
	readonly frequency: PlanFrequency
}

export type Suggestion =
	| { readonly _tag: "Known"; readonly plan: KnownPlan }
	| { readonly _tag: "Previous"; readonly name: string }

/** Month the catalog prices were last checked against published plan prices. */
export const pricesAsOf = "2026-12"

const plan = (
	service: string,
	name: string,
	amount: number,
	currency: KnownPlan["currency"],
	frequency: PlanFrequency = "monthly",
): KnownPlan => ({ service, plan: name, amount, currency, frequency })

/**
* Popular subscription plans. Kenya prices are in KES where the service
* sells in shillings. Services billed in dollars use USD list prices.
*/
export const knownPlans: ReadonlyArray<KnownPlan> = [
	plan("Netflix", "Mobile", 200, "KES"),
	plan("Netflix", "Basic", 300, "KES"),
	plan("Netflix", "Standard", 700, "KES"),
	plan("Netflix", "Premium", 1100, "KES"),
	plan("Spotify Premium", "Student", 209, "KES"),
	plan("Spotify Premium", "Individual", 419, "KES"),
	plan("Spotify Premium", "Duo", 549, "KES"),
	plan("Spotify Premium", "Family", 669, "KES"),
	plan("Spotify Premium", "Individual, prepaid 1 year", 4190, "KES", "once"),
	plan("YouTube Premium", "Lite", 299, "KES"),
	plan("YouTube Premium", "Individual", 499, "KES"),
	plan("YouTube Premium", "Family", 949, "KES"),
	plan("YouTube Music", "Premium", 419, "KES"),
	plan("DStv", "Starter", 750, "KES"),
	plan("DStv", "Select", 1500, "KES"),
	plan("DStv", "Sports", 3000, "KES"),
	plan("DStv", "Ultimate", 7300, "KES"),
	plan("GOtv", "Easy", 300, "KES"),
	plan("GOtv", "Starter", 750, "KES"),
	plan("GOtv", "Select", 1500, "KES"),
	plan("GOtv", "Sports", 3000, "KES"),
	plan("iCloud+", "50 GB", 0.99, "USD"),
	plan("iCloud+", "200 GB", 3.49, "USD"),
	plan("iCloud+", "2 TB", 11.99, "USD"),
	plan("iCloud+", "6 TB", 34.99, "USD"),
	plan("iCloud+", "12 TB", 69.99, "USD"),
	plan("Apple Music", "Student", 1.99, "USD"),
	plan("Apple Music", "Individual", 3.29, "USD"),
	plan("Apple Music", "Family", 5.49, "USD"),
	plan("Apple One", "Individual", 21.95, "USD"),
	plan("Apple One", "Family", 27.95, "USD"),
	plan("Apple One", "Premier", 39.95, "USD"),
	plan("Prime Video", "Monthly", 8.99, "USD"),
	plan("Amazon Prime", "Monthly", 14.99, "USD"),
	plan("Amazon Prime", "Annual", 139, "USD", "yearly"),
	plan("Disney+", "With Ads", 12.49, "USD"),
	plan("Disney+", "Premium", 21.49, "USD"),
	plan("Disney+", "Premium, annual", 214.99, "USD", "yearly"),
	plan("ChatGPT", "Go", 8, "USD"),
	plan("ChatGPT", "Plus", 20, "USD"),
	plan("Claude", "Pro", 20, "USD"),
	plan("Claude", "Pro, annual", 200, "USD", "yearly"),
	plan("Claude", "Max", 100, "USD"),
	plan("Cursor", "Plus", 8, "USD"),
	plan("Cursor", "Premium", 30, "USD"),
	plan("GitHub Copilot", "Pro", 10, "USD"),
	plan("GitHub Copilot", "Pro+", 39, "USD"),
	plan("Microsoft 365", "Basic", 1.99, "USD"),
	plan("Microsoft 365", "Personal", 9.99, "USD"),
	plan("Microsoft 365", "Personal, annual", 99.99, "USD", "yearly"),
	plan("Google One", "Basic 100 GB", 1.99, "USD"),
	plan("Google AI Plus", "2 TB", 9.99, "USD"),
	plan("Google AI Pro", "5 TB", 19.99, "USD"),
	plan("Adobe", "Lightroom 1 TB", 11.99, "USD"),
	plan("Adobe", "Photography 1 TB", 19.99, "USD"),
	plan("Adobe", "Creative Cloud Pro", 69.99, "USD"),
	plan("Canva", "Pro", 18, "USD"),
	plan("Notion", "Plus", 12, "USD"),
	plan("Dropbox", "Plus", 11.99, "USD"),
	plan("LinkedIn Premium", "Career", 39.99, "USD"),
	plan("LinkedIn Premium", "Career, annual", 239.88, "USD", "yearly"),
	plan("X Premium", "Plus", 8, "USD"),
	plan("X Premium", "Premium", 30, "USD"),
]

export const planName = (known: KnownPlan): string =>
	known.plan ? `${known.service} ${known.plan}` : known.service

const normalize = (value: string): string => value.trim().toLowerCase()

const matchRank = (text: string, query: string): number => {
	const value = normalize(text)
	if (value.startsWith(query)) return 0
	if (value.split(/\s+/).some((word) => word.startsWith(query))) return 1
	if (value.includes(query)) return 2
	return -1
}

/**
* Suggestions for the subscription name field. An empty query lists every
* known plan. Known plans come before names the user has saved before.
* `limit` caps the result when given.
*/
export const suggestPlans = (
	query: string,
	ownNames: ReadonlyArray<string>,
	limit?: number,
): ReadonlyArray<Suggestion> => {
	const needle = normalize(query)

	const known = knownPlans
		.map((item, order) => ({ item, order, rank: needle ? matchRank(planName(item), needle) : 0 }))
		.filter(({ rank }) => rank >= 0)
		.sort((a, b) => a.rank - b.rank || a.order - b.order)
		.map(({ item }): Suggestion => ({ _tag: "Known", plan: item }))

	const seen = new Set(
		known.map((suggestion) =>
			suggestion._tag === "Known" ? normalize(planName(suggestion.plan)) : "",
		),
	)
	const previous: Suggestion[] = []
	if (needle) {
		for (const name of ownNames) {
			const key = normalize(name)
			if (!key || seen.has(key) || matchRank(name, needle) < 0) continue
			seen.add(key)
			previous.push({ _tag: "Previous", name: name.trim() })
		}
	}

	const suggestions = [...known, ...previous]
	return limit === undefined ? suggestions : suggestions.slice(0, limit)
}

export const suggestionLabel = (suggestion: Suggestion): string =>
	suggestion._tag === "Known" ? planName(suggestion.plan) : suggestion.name
