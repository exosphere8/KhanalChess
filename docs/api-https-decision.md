# API HTTPS decision record

Status: built. Date: 2026-12-10. Built: 2026-12-10.

## Context

- The API runs on the EC2 server in Sydney (#105) on 127.0.0.1:8000 only.
  Nothing is public yet.
- The server has a fixed address, the Elastic IP 52.62.226.165. Its
  security group allows 443 and 80 in, and nothing else.
- khanalchess.com is registered at Cloudflare, so its DNS is on
  Cloudflare. The API gets the name api.khanalchess.com.
- docs/aws-api-hosting-decision.md (#97) planned "a small reverse proxy
  on the server with a free certificate".
- Let's Encrypt certificates last 90 days and must be renewed.

## Options

- (a) Caddy. A reverse proxy that gets and renews Let's Encrypt
  certificates by itself. The whole config is a few lines.
- (b) Nginx with certbot. The industry standard, but two tools, a longer
  config, and renewal on a timer I must set up and watch.
- (c) Cloudflare proxy (orange cloud) with an origin certificate.
  Cloudflare serves the public HTTPS, but the server still needs a proxy
  for the origin certificate, so it adds a layer instead of replacing
  one.

## Decision

- (a): Caddy, in its official container image, pinned to an exact
  version, run by a systemd service like the API.
- It uses the host network, listens on 80 and 443, and passes requests
  to 127.0.0.1:8000. Port 80 answers the certificate check and
  redirects everything else to HTTPS.
- Its config and certificates live on the server's disk
  (/etc/khanalchess, /var/lib/caddy), so a restart reuses the
  certificate.
- DNS: an A record api.khanalchess.com -> 52.62.226.165 in Cloudflare,
  DNS only (grey cloud), made by hand before the apply, so the
  certificate can be issued on first boot.
- The Caddy service, its config and its unit come from the same
  user_data template, so the change replaces the server.

## Reasons

- Renewal is built in: no timer to forget, no expired certificate.
- The smallest setup that does the job, with the 20 Dec fallback date
  close.
- The same pattern as the API: a container under systemd, checked
  through SSM.

## Trade-offs

- Nginx appears in more job posts. Learn it later on a project with no
  deadline.
- A replaced server asks Let's Encrypt for a new certificate. Let's
  Encrypt limits duplicate certificates per week, so avoid replacing
  the server many times in a row.
- The DNS record is made by hand, outside Terraform, like the Google
  parameters.

## Work this creates

1. The A record in Cloudflare, grey cloud. Check it with nslookup.
2. Terraform: the Caddy config, start script and systemd unit in the
   user_data template. Apply (the server is replaced).
3. Check from my laptop: https://api.khanalchess.com/health,
   /health/db and /version, and that http:// redirects to https://.

## Later

- Manage the DNS record with Terraform's Cloudflare provider.
- Point the Render /api/* rewrite at https://api.khanalchess.com when
  the data has moved.

## Result

- The A record api.khanalchess.com -> 52.62.226.165 was made by hand in
  Cloudflare, DNS only (grey cloud).
- #109: Caddy 2.11.9 under systemd, from the user_data template. The
  server was replaced (now i-04c24c9df16578420); the Elastic IP moved
  with it. The certificate was issued on first boot.
- Proven from my laptop on Dec 10: https://api.khanalchess.com/health,
  /health/db and /version answer; http:// answers 308 to https://;
  /.env answers 404.
- Bots probed /.env, /.git and /.ssh within seconds of the certificate,
  because every certificate is published in Certificate Transparency
  logs.
- The Render /api/* rewrite points at https://api.khanalchess.com since
  the cutover on Dec 10.
- Still later: the DNS record in Terraform.
