# CI deploy to AWS decision record

Status: built. Date: 2026-12-10. Built: 2026-12-10.

## Context

- Since Dec 10 the app runs on AWS: the frontend's /api/* rewrite points
  at https://api.khanalchess.com, served by the EC2 server (#105, #109).
- CI's deploy job and the Banana rollback still deploy to Render, so new
  code never reaches AWS.
- On the server, a deploy is: write the new image tag to
  /etc/khanalchess/image, then systemctl restart khanalchess-api.
- The server has no SSH. It is reached through SSM (Session Manager and
  Run Command), using the IAM role on the server.
- The AWS account has no IAM users and no access keys, by design.

## Options

How GitHub Actions gets into AWS:

- (a) GitHub OIDC. Each run gets a short-lived signed token from GitHub;
  AWS checks it and returns credentials for about an hour, for one IAM
  role. Nothing is stored in GitHub.
- (b) Access keys in GitHub secrets. Long-lived keys that keep working if
  they leak, and they need an IAM user, which this account avoids.
- (c) The server pulls new images by itself. No AWS access for GitHub,
  but the deploy leaves the pipeline: no smoke test gating it, and Banana
  cannot choose a version.

What CI may run on the server:

- (a1) AWS-RunShellScript: any command, as root.
- (a2) Our own SSM document, khanalchess-deploy, that takes only a full
  40-character commit hash, writes the image tag and restarts the API.

## Decision

- (a) with (a2).
- Terraform creates the GitHub OIDC provider and an IAM role,
  khanalchess-github-deploy. Its trust policy accepts only tokens for
  this repository on the main branch, with the audience
  sts.amazonaws.com. The repository uses GitHub's immutable subject, so
  the sub names the owner and repository by name and numeric id:
  repo:exosphere8@101312106/KhanalChess@1454191298:ref:refs/heads/main.
  A deleted and re-created repository with the same name gets a new id
  and is refused.
- The role may call ssm:SendCommand only with the khanalchess-deploy
  document, only on instances tagged Name=khanalchess-api, and read the
  command's result. Nothing else.
- The document's parameter must match ^[0-9a-f]{40}$, so nothing but a
  commit hash can be passed in.
- The deploy job and Banana call the document through SSM, wait for it,
  then run the same smoke test as today against https://api.khanalchess.com
  (/version shows the commit, then /health and /health/db).
- The Render deploy hook is removed from both workflows. Render's API
  service stays up but unused until it is shut down.

## Reasons

- No stored secret can leak: the credentials expire within the hour.
- Least privilege: a stolen CI token could only deploy an existing
  image to this one server, not run commands on it.
- The deploy stays in the pipeline, gated by the smoke test, and Banana
  keeps working with any image from #73 onward.
- OIDC and narrow roles are core DevSecOps skills.

## Trade-offs

- More Terraform: an OIDC provider, a role, a policy and a document.
- The trust policy is tied to the main branch. Banana must run from main
  (it does today).
- A restart drops requests for a few seconds. One server, no load
  balancer: accepted.
- The workflow files change by hand (.github is a protected path for my
  tools), checked with actionlint and the blob hash.

## Work this creates

1. Terraform: the OIDC provider, the role and its policy, the
   khanalchess-deploy document. Apply.
2. Test the document by hand with the CLI: deploy the current commit,
   check /version.
3. ci.yml: the deploy job assumes the role (id-token: write) and calls
   the document; smoke test on https://api.khanalchess.com.
4. rollback.yml (Banana, keep the name): the same.
5. After a green deploy to AWS: shut down Render's API and database.

## Result

- #112, infra/deploy.tf: the OIDC provider, the role
  khanalchess-github-deploy (1-hour sessions), its policy and the
  khanalchess-deploy document.
- Tested by hand: "abc; reboot" was refused with InvalidParameters; a
  real commit deployed. The repository variable AWS_DEPLOY_ROLE_ARN
  holds the role's ARN.
- #113: the deploy job in ci.yml and Banana assume the role
  (configure-aws-credentials pinned to a full commit, v6.3.2), share the
  concurrency group api-deploy and smoke-test
  https://api.khanalchess.com.
- The first run was refused. CloudTrail showed the immutable subject;
  #114 fixed the trust policy, and #114's own deploy went green: AWS ran
  02265d0.
- Banana proven on AWS on Dec 11: back to 68c2444, then forward to
  1b55397, about 25 seconds each, smoke test green both times.
- Render: the deploy hook secret RENDER_DEPLOY_HOOK_URL was deleted on
  Dec 10, so the repository stores no Actions secrets. The API service
  chess-api is suspended; the Render database expires about 28 Dec.

## Update 2026-12-14: migrations on deploy

The server's start script runs the API with RUN_MIGRATIONS=0 (see
api-runtime-decision.md), so PR #137's new tables (migrations 004 and
005) were not created by its deploy, and the leaderboard failed. They
were applied by hand once through SSM. The deploy document now runs
python -m backend.migrate inside the new API container after the
restart, so a deploy also applies new migrations. A failed migration
fails the deploy. This takes effect after terraform apply.
