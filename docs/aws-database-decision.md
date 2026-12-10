# AWS database decision record

Status: accepted. Date: 2026-12-06.

## Context

- The free Render Postgres database, khanalchess-db, expires around
  28 Dec 2026, followed by a 14-day grace period.
- The API runs on Render in Singapore. The AWS project Future Unicorn is
  locked to Sydney (ap-southeast-2).
- The AWS free plan ends on 8 May 2027 and has $120 of credits left.
- The database must move before the Render database expires.

## Decision

- Move the database and the API to AWS in Sydney (option B).
- The database is RDS PostgreSQL, single-AZ db.t4g.micro, in a private
  subnet. Only the API can reach it.
- The frontend stays on Render for now. Its /api/* rewrite will point to
  the API on AWS. It moves to S3 and CloudFront later.
- Fallback: if the move is not done by 20 Dec 2026, upgrade the Render
  database to a paid plan so no data is lost.

## Reasons

- Option A (RDS in Sydney, API on Render in Singapore) makes every query
  cross regions, and the database must be public, with an allow-list and
  forced TLS.
- Option C (paid Render Postgres) is the easiest, but it teaches nothing
  about AWS or Terraform.
- With option B, the API and the database share a private network, so
  the database has no public address.
- It follows the roadmap: AWS and Terraform before Kubernetes.

## Trade-offs

- It is the biggest job of the three options, with about 3 weeks left.
- The free plan ends on 8 May 2027. After that, the account must move to
  the paid plan. Leftover credits apply until 12 months after the account
  was opened.
- RDS db.t4g.micro in Sydney costs $0.025 an hour, about $18 a month,
  before storage and other parts.
- A NAT gateway or a load balancer can cost as much as the database, or
  more. The design must avoid them or keep them small.
- Users in Nepal are further from Sydney than from Singapore.

## Work this creates

1. Terraform in infra/, with a pinned provider and remote state.
2. A record for where the API runs: docs/aws-api-hosting-decision.md.
3. Create RDS with Terraform, keeping the password out of state.
4. Run the API on AWS, connected to RDS.
5. Move the data with pg_dump and pg_restore (dropped, see the update
   below).
6. Point the Render /api/* rewrite at AWS and check /health/db.
7. Update the CI deploy, Banana and UptimeRobot for AWS.

## Later

- Move the frontend to S3 and CloudFront.
- Shut down the Render services.
- Add Terraform checks to CI.

## Update, 2026-12-10: start fresh

- The Render database holds only two sign-in accounts and their
  sessions. No games or other data exist yet.
- Decision: do not copy the data. RDS starts empty; the migration runner
  creates the tables, and players sign in with Google again. Sign-in
  creates their user again.
- Reasons: the dump and restore was the riskiest step of the move, and
  it would have needed a path from Render into the private network for
  data nobody needs.
- Trade-off: the two accounts and their sessions are lost, and user ids
  start again from 1.
- The fallback (a paid Render database by 20 Dec) is no longer needed
  once the frontend's /api/* rewrite points at AWS.

## Result

To be filled in once built.
