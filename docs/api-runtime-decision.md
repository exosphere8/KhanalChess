# API runtime decision record

Status: built. Date: 2026-12-10. Built: 2026-12-10.

## Context

- The API server stands in Sydney (#103): one EC2 t4g.micro with Docker,
  an Elastic IP, Session Manager instead of SSH, and an IAM role that can
  read only the database password parameter.
- The container needs these settings, the same names as on Render:
  RUN_MIGRATIONS, the database host, name, user and password,
  GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI and
  FRONTEND_URL. Two of them are secrets: the database password and the
  Google client secret.
- The database password is already an SSM SecureString,
  /khanalchess/db/password, written by Terraform and never in state.
- RDS PostgreSQL 17 forces SSL.
- HTTPS on the server (api.khanalchess.com) is a later step.

## Options

Where the Google client secret lives:

- (a) A second SSM SecureString. Free in the standard tier, the same
  pattern as the database password. No automatic rotation.
- (b) Secrets Manager. Built for secrets, with rotation, but it costs per
  secret each month, and rotating a Google secret would need a custom
  Lambda.
- (c) In user_data or a .tf file. It would sit in the state, in git and in
  the instance metadata. Rejected.

How the container starts and restarts:

- (i) A systemd service with a start script. The script reads both
  secrets from SSM into memory and runs docker run. systemd restarts it
  after a crash or a reboot.
- (ii) docker run --restart unless-stopped with an env file on disk. The
  simplest, but the secrets sit on disk.
- (iii) Docker Compose on the server. An extra tool for one container,
  and it still needs (i) or (ii) for the secrets.

## Decision

- (a): the Google client secret is the SSM SecureString
  /khanalchess/google/client_secret. I create it by hand with the AWS
  CLI, typed in my own terminal, because the value comes from Google, not
  from Terraform. Terraform only grants the server's role
  ssm:GetParameter on its ARN.
- (i): a systemd service, khanalchess-api, written by user_data.
  - On every start the script reads both secrets with the AWS CLI and
    passes them to docker run. They are never written to disk.
  - Non-secret settings live in the script. The database host comes from
    Terraform.
  - SSL: PGSSLMODE=require.
  - The image is ghcr.io/exosphere8/khanalchess:<full commit sha>. The
    tag sits in a file on the server, so a deploy is "write the new tag,
    restart the service", run through SSM.
  - Restart=always. Logs go to journald.
- The container listens on 127.0.0.1:8000 only. Nothing is public until
  the reverse proxy and HTTPS are in place.
- user_data_replace_on_change = true: a change to the setup replaces the
  server instead of patching it. The Elastic IP moves to the new one.
- RUN_MIGRATIONS=0 until the data has moved from Render. Migrations on
  the empty database first would clash with pg_restore. After the
  restore, set it to 1.

## Reasons

- (a) is free, matches the database password, and keeps one secret store
  with one IAM permission per secret.
- (i) keeps secrets off the disk and off the receipt, and gives CI one
  clean handle for deploys: systemctl restart.
- systemd is the standard Linux service manager, a core DevOps skill.
- Replacing the server on a setup change keeps the server the same as
  its Terraform, with no hand-made changes.

## Trade-offs

- No rotation for the Google secret. Rotate it by hand in Google, then
  update the parameter and restart the service.
- The Google secret parameter is made outside Terraform, like the state
  bucket. Terraform knows only its name.
- A setup change replaces the server: a short downtime.
- The start script fails if SSM cannot be reached. systemd retries.

## Work this creates

1. Create /khanalchess/google/client_secret with aws ssm put-parameter.
2. Terraform: the second permission on the role, the start script and
   the systemd unit in user_data, user_data_replace_on_change.
3. Check through SSM: the service is active, /health and /health/db
   answer on 127.0.0.1:8000.
4. Then HTTPS (api.khanalchess.com), the data move, and RUN_MIGRATIONS=1.

## Result

- Built in #105. Two SSM parameters were made by hand:
  /khanalchess/google/client_secret (SecureString) and
  /khanalchess/google/client_id (String). With the Terraform-made
  /khanalchess/db/password, the role may read exactly these three.
- The systemd service khanalchess-api runs
  /usr/local/bin/khanalchess-api-start: it reads the three parameters
  into memory and runs the container on 127.0.0.1:8000. Restart=always.
  Logs: journalctl -u khanalchess-api.
- Proven through SSM on Dec 10: the service active, /health and
  /health/db (RDS over SSL) ok on 127.0.0.1:8000.
- Our files never hold a secret. Honest limit: Docker keeps a running
  container's settings in its own root-only folder until the container
  stops.
- The data was not copied (aws-database-decision.md, update of Dec 10),
  so there was no pg_restore. Migrations ran once by hand through SSM.
  RUN_MIGRATIONS is still 0 in the template; set it to 1 at the next
  server replacement.
- The image tag in user_data still names ead1067. A replaced server
  starts on that image until the next deploy. Fix it at the same
  replacement.
- Deploys now go through CI and Banana (ci-aws-deploy-decision.md).
