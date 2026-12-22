# Sign in

Sign in lets a visitor start Google OAuth, and it sends a signed-out visitor who opens an app page back to the login screen.

## Sub-features

- `signin-open` shows the login page.
- `signin-google` follows `Continue with Google` to `/api/auth/google`.
- `signin-guard` redirects a signed-out visit to `/dashboard` onto `/login`.
- `signin-home` returns to the landing page with `← Back to home`.

## How to get to it (user POV)

- Open `http://127.0.0.1:3000/login`.
- Choose `Get Started Free` or `View Demo` on the landing page.
- Open any signed-in route while signed out.

## Driving it with control-plutus

Preconditions:

- `control-plutus doctor` reports `doctor=ok`.
- No session cookie is seeded.

- **Open login.** Run `.cursor/skills/verify-plutus/scripts/control-plutus browser goto /login`. The page text contains `Welcome to Plutus` and `Continue with Google`.
- **Guard.** Run `.cursor/skills/verify-plutus/scripts/control-plutus browser goto /dashboard`. The final URL is `/login` and the page text contains `Welcome to Plutus`.
- **Google entry.** Run `.cursor/skills/verify-plutus/scripts/control-plutus browser click --url /login --role link --name "Continue with Google"`. The browser leaves the Plutus login page. With placeholder credentials this does not produce a Plutus session.
- **Proof.** Run `.cursor/skills/verify-plutus/scripts/control-plutus browser screenshot --url /login --path /tmp/plutus-verify/evidence/<run_id>/login.png` and `.cursor/skills/verify-plutus/scripts/control-plutus browser snapshot --url /login --path /tmp/plutus-verify/evidence/<run_id>/login.aria.txt`. Both artifacts show `Welcome to Plutus` and `Continue with Google`.

## Gotchas

- Placeholder `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` only let the API boot. They do not complete OAuth.
- `seed-session` can open signed-in pages, but it does not verify this feature.
- A successful `/api/auth/me` response of `{"user":null}` is the signed-out state, not a login failure.
