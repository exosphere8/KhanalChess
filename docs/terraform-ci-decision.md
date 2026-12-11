# Terraform in CI decision record

Status: accepted. Date: 2026-12-11.

## Context

- infra/ holds all the AWS Terraform (network, database, server, deploy
  role). It is checked only on my laptop: terraform fmt -check and
  terraform plan before each apply.
- CI checks the Python (ruff, pytest), the image (docker, docker-arm64)
  and the frontend, but never reads infra/.
- The backend is S3. A plain terraform init would need AWS access.
  terraform init -backend=false skips the backend and only installs the
  providers pinned in .terraform.lock.hcl, which holds hashes for every
  platform.
- infra/database.tf uses an ephemeral resource and write-only arguments,
  so CI must use the same Terraform as my laptop: 1.17.2.

## Options

- (a) fmt and validate: terraform fmt -check -recursive, init
  -backend=false, validate. No AWS access.
- (b) (a) plus a security scan of the .tf files (Trivy).
- (c) (a) plus terraform plan, through OIDC and a read-only role.

How to get Terraform on the runner:

- The official image hashicorp/terraform:1.17.2, run with docker. The
  version is in the tag; nothing else to pin.
- The hashicorp/setup-terraform action, pinned by commit hash.

## Decision

- (a) now, with the hashicorp/terraform:1.17.2 image, as a new job
  "terraform" in ci.yml on every pull request and push to main.
- The image is pinned by tag and digest
  (sha256:6e9c1e64...0475, read from docker pull on 2026-12-11), so a
  moved tag cannot change what runs.
- fmt runs with -diff, so a failure shows the lines to fix.
- After the first green run, add "terraform" to the required checks in
  the protect-main ruleset.
- (b) is the next step, in its own PR. (c) comes later.

## Reasons

- Catches badly formatted files, typos, unknown arguments and broken
  references before review, with no AWS access and no secret.
- The same Terraform version as the laptop, so CI and the laptop agree.
- A docker image needs no new action to pin, like the actionlint check.

## Trade-offs

- validate does not know what AWS would change; only plan does. The
  laptop plan before every apply stays the rule.
- validate does not judge security. That is (b).
- The digest pin means a Terraform upgrade is a hand edit of ci.yml:
  new tag and new digest together.
- One more required check: a rename of the job would block every merge,
  as with "docker".

## Work this creates

1. ci.yml: the terraform job (pasted by hand; .github is a protected
   path for my tools), checked with actionlint and the blob hash.
2. A first run on the PR. Prove the job can fail: a throwaway commit
   with a badly formatted line must turn it red.
3. After the merge: add "terraform" to the required checks.

## Result

To be filled in once built.
