# AWS API hosting decision record

Status: built. Date: 2026-12-07. Built: 2026-12-10.

## Context

- The AWS database decision moves the API and the database to AWS in
  Sydney (ap-southeast-2). The database is RDS in a private subnet that
  only the API can reach.
- The account has $120 of credits. The budget alert is $20 a month.
- No NAT gateway: it costs money every hour, even with no traffic.
- The API is one container image on GHCR, built by CI for x86 only.
- Prices below come from the AWS Price List API for Sydney, read on
  2026-12-07. A month is 730 hours.

## Options

- App Runner: closed to new customers since 30 Apr 2026. Not possible.
- ECS Express Mode (Fargate behind a load balancer): about $39.55 a
  month. Fargate ARM, 0.25 vCPU and 1 GB: $10.20. Load balancer:
  $0.0252 an hour, $18.40. Its public IPv4 addresses (at least two):
  $7.30. The task's public IPv4: $3.65.
- EC2 t3.micro (x86): about $15.21 a month. Server $0.0132 an hour,
  $9.64. Public IPv4 $3.65. 20 GB gp3 disk $1.92.
- EC2 t4g.micro (ARM, Graviton): about $13.31 a month. Server $0.0106
  an hour, $7.74. Public IPv4 $3.65. 20 GB gp3 disk $1.92.
- Lightsail 1 GB: $7 a month, disk and public IPv4 included. It sits
  outside our own network and can only peer with the default VPC.

## Decision

- Run the API on one EC2 t4g.micro (ARM, Graviton) in a public subnet,
  with one public IPv4 address. No load balancer, no NAT gateway.
- RDS stays in private subnets. Its security group allows port 5432
  only from the API's security group.
- The API's security group allows only HTTPS (443) and HTTP (80) for
  the certificate. No SSH: shell access goes through SSM Session
  Manager.
- A small reverse proxy on the server serves HTTPS with a free
  certificate. This needs a domain name for the API.
- CI builds the image for both x86 and ARM, so Render keeps working
  until the move is done.
- Build it all with Terraform.

## Reasons

- The load balancer alone costs more than the whole EC2 option.
- EC2, VPCs, security groups and IAM roles are core AWS skills.
- RDS can live in our own private network, as the database decision
  planned. Lightsail would force the default VPC.
- t4g.micro is $1.90 a month cheaper than t3.micro, and building one
  image for two chips is a skill worth learning.

## Trade-offs

- I look after the server: updates, disk space and restarts.
- One server, one zone: if it stops, the API is down until it is
  replaced. UptimeRobot will tell me.
- CI must build an ARM image before the server can run it.
- 1 GB of memory is small. Watch it once the API runs.
- IPv6 only would save $3.65 a month, but GHCR has no IPv6.
- API plus RDS is about $31 a month before RDS storage, more than the
  $20 budget alert. The credits last about three to four months.

## Work this creates

1. CI builds and pushes the image for linux/amd64 and linux/arm64.
2. Terraform: VPC, subnets and security groups, then RDS.
3. Terraform: the EC2 server with an IAM role for SSM.
4. A domain name for the API, and HTTPS on the server.
5. Then the rest of the database decision: data, rewrite, CI deploy,
   Banana, UptimeRobot.

## Later

- Move the image to ECR and try IPv6 only.
- Replace the server automatically if it fails.

## Result

- CI builds and smoke-tests the image on a native arm64 runner
  (docker-arm64, #98) and publishes one image for both chips (#100).
- #101: VPC, one public and two private subnets, the api and db security
  groups. No NAT gateway, no load balancer.
- #103: the IAM role, an EC2 t4g.micro (Amazon Linux 2023, arm64, IMDSv2
  required, no key pair, no SSH) and the Elastic IP 52.62.226.165.
- #105: the API runs on the server (see api-runtime-decision.md). #107:
  cpu_credits = "standard". #109: HTTPS with Caddy (see
  api-https-decision.md); the server was replaced, the Elastic IP kept.
- Live since Dec 10 at https://api.khanalchess.com. Shell access only
  through SSM.
- Cost: about $13.31 a month for the server, its IPv4 and its disk;
  about $34.32 a month with RDS. The budget alert was raised from $20 to
  $40 a month on Dec 10. At that rate the $120 of credits run out before
  the free plan ends on 8 May 2027.
- Still later: the image on ECR with IPv6 only, and replacing the server
  automatically if it fails.
