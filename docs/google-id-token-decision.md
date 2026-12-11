# Google ID token decision record

Status: built. Date: 2026-12-11. Built: 2026-12-11.

## Context

- Sign-in uses Google's authorization code flow. The callback checks the
  state cookie against the state in the address (compare_digest), then
  backend/google_auth.py swaps the code for tokens at Google's token
  endpoint over HTTPS, with our client secret.
- Google answers with an ID token: header.claims.signature. Today the
  code reads the claims and trusts them without checking any of them.
- Gaps, found in the Nov 30 audit:
  - aud (who the token was issued for) and iss (who issued it) are not
    checked. exp (expiry) and email_verified are not checked either.
  - A token without email or sub raises KeyError, which FastAPI turns
    into a 500. A token that is not three parts, or whose claims are not
    valid base64 or JSON, does the same.
  - A network error or a non-JSON answer from Google is also a 500.
- Only GoogleError is caught by the callback; it answers 502 "Google
  sign-in failed" and sets no session cookie.
- The Google app is in Testing: only listed test users can sign in.

## Options

- (a) Check the claims ourselves, with no new package: iss, aud, exp,
  sub, email and email_verified. Every failure raises GoogleError.
- (b) Google's google-auth library (verify_oauth2_token): also checks the
  signature against Google's public keys. New packages to keep updated,
  and it fetches Google's keys over the network.
- (c) PyJWT with Google's key set: as (b), with more wiring by hand.

## Decision

- (a). The token comes straight from Google's token endpoint over HTTPS,
  in answer to a request carrying our client secret. OpenID Connect Core
  1.0, section 3.1.3.7, allows TLS server validation in place of
  checking the signature for this flow. The claim checks stay required.
- The rules, all in google_auth.py:
  - iss is "accounts.google.com" or "https://accounts.google.com".
  - aud equals GOOGLE_CLIENT_ID.
  - exp is a number in the future.
  - sub and email are present and not empty.
  - email_verified is true.
  - The token has three parts; its claims decode as base64 and JSON into
    an object.
  - Google's answer is JSON and holds an id_token. A network error
    (httpx2.HTTPError) counts as a failed answer.
- Any broken rule raises GoogleError, so the callback answers 502 "Google
  sign-in failed" and sets no session cookie. The reason goes into the
  exception message only, never to the browser.

## Reasons

- Closes both gaps from the audit with about thirty lines and no new
  dependency.
- Every rule is a plain comparison with its own test.
- A clean 502 tells the user the sign-in failed, instead of a 500 that
  looks like a crash.

## Trade-offs

- No signature check. If tokens ever reach the API another way (for
  example from the browser), switch to (b).
- The rules are written by hand. If Google changes a claim's format,
  sign-in fails closed with a 502 until the code is updated.
- exp is checked against the server clock. The token is minutes old when
  it is read, so small clock drift does not matter.

## Work this creates

1. google_auth.py: read_claims and check_claims; get_identity uses them
   and turns network and JSON errors into GoogleError.
2. tests/test_google_claims.py: one test per rule, plus the callback
   answering 502, not 500, for a token without an email. No database
   needed.
3. Full test routine, then sign in once on the live site.

## Not in this change

- Deleting expired sessions, rate limiting the sign-in routes and the
  real client address behind Caddy. Each needs its own decision.

## Result

- Built in #119 (38e3d69): read_claims and check_claims in
  google_auth.py; get_identity turns network errors, non-JSON answers and
  a missing id_token into GoogleError.
- tests/test_google_claims.py, 33 tests, no database: every rule refused
  on its own, unreadable tokens refused, Google's bad answers refused,
  and the callback answering 502, not 500, for a token without an email.
  The suite: 88 passed, 0 skipped.
- Proven live on Dec 11 on 38e3d69: a real Google sign-in logged
  "GET /auth/google/callback HTTP/1.1" 302, then "GET /me HTTP/1.1" 200.
  Google's real token passes all six rules.
- Google skipped its own page on that sign-in: the browser was already
  signed in to Google and had agreed before. Adding prompt=select_account
  to the login address would show the account chooser every time.
