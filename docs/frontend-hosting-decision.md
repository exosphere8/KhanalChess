# Frontend hosting decision record

Status: superseded by docs/frontend-aws-decision.md. Date: 2026-12-05.
Supersedes docs/cookie-domain-decision.md.

## Context

docs/cookie-domain-decision.md chose our own domain: khanalchess.com for the
frontend and api.khanalchess.com for the API, bought once development is
finished. Until then the frontend cannot go live, and the pipeline only
delivers the API.

Render's free static sites support rewrite rules, and a rule's destination
can be a full public URL. A rewrite serves the destination's response at the
original address, so the browser never sees the second address.

## Decision

Deploy the frontend as a free Render static site with one rewrite rule:
/api/* goes to https://khanalchess-api.onrender.com/*. The frontend calls
the API through /api on its own address. This is option A of the old
record.

The cookie stays SameSite=Lax with no Domain. The browser only ever talks
to one address, so the cookie is first-party.

## Reasons

- Free, and it works now instead of after a domain purchase.
- Keeps Lax, so no CSRF work is forced on us.
- No CORS is needed, because the frontend and the API share one origin.
- The frontend and the API still build and deploy separately.

## Trade-offs

- Every API call takes an extra hop through Render's rewrite, so it is
  slower. That is fine for a menu and a chess board.
- Render removes /api before the request reaches the API, but the browser
  still sees /api. A cookie limited to a path must use the browser's
  address. The state cookie's path is /auth/google today, so Google
  sign-in would fail through the rewrite until that changes.
- Render's docs do not say how a rewrite passes on cookies and headers.
  A full sign-in must be tested before the frontend is announced.
- Google brand verification still needs a domain we own. It waits until
  there is one.

## Work this creates

1. Take the state cookie's path from GOOGLE_REDIRECT_URI, so it becomes
   /api/auth/google on Render and stays /auth/google locally.
2. Create the static site: build in frontend/, publish frontend/dist, and
   set VITE_API_URL to /api.
3. Add the rewrite rule from /api/* to
   https://khanalchess-api.onrender.com/*.
4. Add the static site's /api/auth/google/callback address to Google and
   to GOOGLE_REDIRECT_URI.
5. Set FRONTEND_URL to the static site's address.
6. Test a full Google sign-in through the static site.
7. Update the README.

## Later

A domain of our own stays possible. It would change the addresses, not
this design.

## Result

Built on 2026-12-05. The frontend is live at https://khanalchess.onrender.com.
A full Google sign-in through it was tested by hand: /api/me answered with
the signed-in user, so the rewrite passes cookies in both directions. The
static site deploys only after all checks on main have passed.
