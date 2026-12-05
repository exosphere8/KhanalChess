# Cookie domain decision record

Status: superseded by docs/frontend-hosting-decision.md on 2026-12-05.
Was: accepted, not built. Date: 2026-12-04.

## Context

The sign-in cookie kc_session is set by the API with SameSite=Lax and no
Domain (see docs/session-decision.md). A browser sends a Lax cookie only on
requests that stay inside the same site.

Today the API runs at khanalchess-api.onrender.com. The frontend would get
its own onrender.com address. onrender.com is on the public suffix list, so
two onrender.com addresses count as two different sites. The frontend's
requests to the API would go without the cookie, and the menu would always
look signed out, even right after a successful Google sign-in.

## Options

A. One address for both. The API also serves the built frontend, or one
   front door sends /api to the API and the rest to the frontend.
   - Same site, so the cookie works as it is. Free.
   - The frontend and the API stop being deployed separately.

B. Our own domain, with the frontend and the API under it:
   khanalchess.com for the frontend, api.khanalchess.com for the API.
   - Both share the site khanalchess.com, so the Lax cookie is sent.
   - Frontend and API stay separate. Google brand verification (a logo on
     the sign-in screen) needs a domain we own anyway.
   - Costs a yearly domain fee and some DNS setup.

C. Keep two onrender.com addresses and set SameSite=None.
   - Free, one setting.
   - The browser sends the cookie on requests started by any website, so
     CSRF protection becomes required. Browsers that block third-party
     cookies would break sign-in for some players.

## Decision

Option B. The frontend will live at khanalchess.com and the API at
api.khanalchess.com. The cookie stays SameSite=Lax with no Domain.

The domain is bought when development is finished, just before the
frontend goes live. Until then everything runs on localhost. localhost:5173
and localhost:8000 are the same site (the port does not count), so the
cookie already works locally.

## Reasons

- Keeps Lax, which is the stronger setting. No CSRF work is forced on us.
- Keeps the frontend and the API as two separate images and deploys.
- Works the same in every browser, because the cookie is first-party.

## Trade-offs

- A yearly domain fee, and the domain is lost if a renewal is missed.
- The frontend and the API are the same site but different origins. The
  frontend's calls to the API need CORS that allows exactly
  https://khanalchess.com with credentials, and fetch must send
  credentials: "include". Neither exists yet.

## Work this creates

1. Buy khanalchess.com.
2. Point api.khanalchess.com at the Render web service.
3. Deploy the frontend and point khanalchess.com at it.
4. Add the new callback address to Google and to GOOGLE_REDIRECT_URI.
5. Set FRONTEND_URL to https://khanalchess.com.
6. Add CORS for https://khanalchess.com with credentials.
7. Update the smoke test and the README to the new addresses.

## Not checked

- Render's custom domain limits on the free plan.
- Which registrar to use.
