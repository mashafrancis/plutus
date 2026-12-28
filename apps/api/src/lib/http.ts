/**
 * HTTP helpers
 *
 * Preserve Set-Cookie when copying a worker response. Object.fromEntries()
 * keeps only the last Set-Cookie value, which would drop the session cookie
 * after Google OAuth.
 */
export const withCorsHeaders = (response: Response): Response => {
	const headers = new Headers(response.headers)
	headers.set("Access-Control-Allow-Origin", "*")
	headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
	headers.set("Access-Control-Allow-Headers", "Content-Type, Content-Encoding, Authorization, traceparent")

	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers,
	})
}
