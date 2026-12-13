# Frontend on AWS decision record

Status: accepted. Date: 2026-12-13.
Supersedes docs/frontend-hosting-decision.md.

## Context

The frontend is a free Render static site with one rewrite rule that sends
/api to https://api.khanalchess.com. Everything else already runs on the
EC2 server in Sydney, where Caddy serves api.khanalchess.com. The domain
khanalchess.com is ours, its DNS is on Cloudflare, and it points nowhere.
The README planned S3 and CloudFront for the frontend later.

CI already builds a frontend image (nginx serving the built site), but only
for amd64, the server is ARM, and nothing runs the image.

## Options

- (a) The same EC2 server: the frontend image as a third container, and
  khanalchess.com as a second site in the Caddy that is already there.
- (b) S3 and CloudFront, as the README planned.
- (c) Stay on Render, with khanalchess.com as a custom domain.

## Decision

(a). On the server:

- A khanalchess-web systemd service runs the frontend image on
  127.0.0.1:8080, the same way the API runs on 127.0.0.1:8000.
- Caddy serves khanalchess.com: /api/* goes to the API with /api removed,
  exactly as Render's rewrite does, and everything else goes to the
  frontend. www.khanalchess.com redirects to khanalchess.com.
- DNS: A records for khanalchess.com and www.khanalchess.com ->
  52.62.226.165, DNS only (grey cloud), made by hand before the apply, so
  Caddy can get the certificates on first boot.

In CI and the deploy:

- The frontend image is built with VITE_API_URL=/api, on amd64 and arm64,
  and joined under one tag like the API image.
- The khanalchess-deploy document pulls both images of the same commit and
  restarts both services, so the site and the API always match.

## Reasons

- No new AWS resources and no new cost: the server, Caddy, the security
  group and the deploy already exist.
- One origin, so the session cookie stays first-party with SameSite=Lax and
  the API still needs no CORS, as with Render.
- The site and the API deploy together, from one commit.

## Trade-offs

- One server serves everything: if it is down, the site is down too. That
  was already true of every API call.
- No CDN. Players far from Sydney load the site more slowly than from
  CloudFront. The site is small.
- Changing the server's start script replaces the server (about five
  minutes down), and it starts from the images pinned in ec2.tf until the
  next deploy.
- Rollback can only target commits from this change onward: older commits
  have no ARM frontend image.

## Not changed yet

Google sign-in still returns to https://khanalchess.onrender.com, so it
works there and not yet on khanalchess.com. Moving it needs the new
redirect URI added in Google Cloud Console first, then GOOGLE_REDIRECT_URI
and FRONTEND_URL changed in ec2.tf. That is the next change, and Render is
shut down after it.

## Work this creates

1. Add the two A records in Cloudflare (done 2026-12-13).
2. Merge; CI publishes the first multi-arch frontend image as latest.
3. terraform plan, then apply: the server is replaced.
4. Run Banana with main's commit, so the server pins that commit's images.
5. Check https://khanalchess.com, /api/health and a move.
6. Next change: Google sign-in on khanalchess.com, then shut Render down.

## Result

Built on 2026-12-13. Terraform replaced the server with the new start
script, CI published the frontend image and deployed it, and
https://khanalchess.com now serves the menu over HTTPS from the AWS
server. Google sign-in moved to khanalchess.com in the next pull request,
then the Render static site was deleted.
