# Landing

Landing lets a visitor read what Plutus does and choose either Google sign-in or the demo path into the app.

## Sub-features

- `landing-open` shows the public home page without a session.
- `landing-signin` sends `Get Started Free` toward Google sign-in.
- `landing-demo` sends `View Demo` to `/dashboard`, which redirects a signed-out visitor to `/login`.

## How to get to it (user POV)

- Open `http://127.0.0.1:3000/`.
- Choose `← Back to home` on the login page.

## Driving it with control-plutus

Preconditions:

- `control-plutus doctor` reports `doctor=ok`.
- No `plutus_session` cookie is seeded.

- **Open home.** Run `.cursor/skills/verify-plutus/scripts/control-plutus browser goto /`. The page text contains `Take control of your`, `financial future`, `Get Started Free`, and `View Demo`.
- **Demo path.** Run `.cursor/skills/verify-plutus/scripts/control-plutus browser click --url / --role link --name "View Demo"`. The browser lands on `/login` and the heading is `Welcome to Plutus`.
- **Proof.** Run `.cursor/skills/verify-plutus/scripts/control-plutus browser screenshot --url / --path /tmp/plutus-verify/evidence/<run_id>/landing.png` and `.cursor/skills/verify-plutus/scripts/control-plutus browser snapshot --url / --path /tmp/plutus-verify/evidence/<run_id>/landing.aria.txt`. Both artifacts show the Plutus landing heading and both calls to action.

## Gotchas

- The first HTML response can still show the bootshell `Loading...`. Wait until the landing heading is in the page text.
- `Get Started Free` points at `/api/auth/google`. With placeholder Google credentials the browser leaves Plutus and does not return signed in.
- `View Demo` is not a signed-in demo. A signed-out visitor is redirected to `/login`.
