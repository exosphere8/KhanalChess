# GitHub ruleset as code decision record

Status: accepted. Date: 2026-12-11.

## Context

- main is protected by the repository ruleset protect-main: a pull
  request is required, squash merge only, no force push, the branch must
  be up to date, and 7 checks must pass (test, lint, docker,
  docker-arm64, frontend, gitleaks, terraform).
- The ruleset lives in GitHub's settings, not in git. It is changed by
  hand on the website. No commit records who changed it, when, or why.
  On 2026-12-11 the terraform check was added this way, and the first
  save did not take; only gh api showed it.
- Terraform already manages the AWS side in infra/, with its state in
  the S3 bucket khanalchess-tfstate-590679081555.
- Terraform's GitHub provider (integrations/github) can manage
  repository rulesets and import an existing one.

## Options

Where the code lives:

- (1) In infra/, next to AWS, in the same state.
- (2) In its own folder, infra/github/, with its own state file in the
  same bucket (key khanalchess/github.tfstate).

Which key Terraform uses to talk to GitHub:

- (a) My own gh login, read at run time with gh auth token into
  GITHUB_TOKEN in that terminal window only. Nothing new is stored.
- (b) A new fine-grained token with only Administration on this
  repository.

Who applies:

- Laptop only, or CI.

## Decision

- (2), (a), laptop only.
- infra/github/ is a separate root module with its own backend key, the
  GitHub provider pinned with ~> and its own committed lock file.
- The existing protect-main is imported, not created. The first goal is
  a plan that says "No changes": the code matches what GitHub enforces.
- GITHUB_TOKEN is set from gh auth token for the run and removed after.
  It is never written to a file, a .tf file or the state.
- CI only formats and validates infra/github/; it never plans or applies
  it, so CI needs no GitHub admin key.

## Reasons

- A GitHub mistake cannot touch AWS resources, and an AWS apply cannot
  touch the rules: separate states, separate providers.
- Every change to the rules becomes a pull request with a commit, a
  reviewed diff and a history.
- (a) adds no new secret to store or rotate.
- Laptop only keeps the admin key out of CI.

## Trade-offs

- The gh login is broad: it can do much more than edit rulesets. (b) is
  narrower; move to it if this ever runs anywhere but my laptop.
- A wrong apply could remove main's protection or block every merge.
  Read every plan; apply only "No changes" or a change I understand.
- Changes made on the website from now on are drift. The next plan will
  show them, and they must be copied into the code or undone.
- One more state file and one more provider to keep updated.

## Work this creates

1. infra/github/: versions.tf (provider, backend), main.tf (the
   ruleset), an import block for protect-main's id (read with gh api).
2. terraform -chdir=infra/github init, then plan until it says "No
   changes". Apply only to complete the import.
3. CI: the terraform job also runs init -backend=false and validate in
   infra/github/.
4. A test: change one thing in code (for example a check name) on a
   branch, read the plan, and do not apply it.

## Result

To be filled in once built.
