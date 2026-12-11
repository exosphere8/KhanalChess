# Terraform state decision record

Status: built. Date: 2026-12-06. Built: 2026-12-06.

## Context

- Terraform keeps a state file that lists every resource it manages.
- If the state is lost, Terraform no longer knows what it built.
- CI will run Terraform later, so the state must not live only on one
  laptop.

## Decision

- Store the state in an S3 bucket in Sydney (ap-southeast-2) named
  khanalchess-tfstate-590679081555.
- Turn on bucket versioning, so old versions of the state can be
  restored.
- Use S3 native locking (use_lockfile = true), so two runs cannot write
  the state at the same time.
- Create the bucket once with the AWS CLI. Terraform does not manage the
  bucket that holds its own state.

## Reasons

- Local state is lost if the laptop dies, and CI cannot read it.
- S3 native locking needs no DynamoDB table.
- The bucket costs almost nothing at this size.

## Trade-offs

- The bucket is created by hand, outside Terraform.
- Secrets must never be written to state, because state is plain text.

## Result

- The bucket khanalchess-tfstate-590679081555 was created with the AWS
  CLI on Dec 6: versioning on, all four public access blocks on.
- #89: the S3 backend in infra/, key khanalchess/terraform.tfstate,
  use_lockfile = true, encrypt = true. The first plan said "No changes"
  between acquiring and releasing the state lock.
- Every apply since then used this state: the network (#101), RDS
  (#102), the API server (#103, #105, #107, #109) and the CI deploy role
  (#112, #114).
- No secret is in the state. The database password is ephemeral and
  write-only; a search of the state for it found 0 matches (Dec 9).
- Not yet: Terraform in CI (fmt and validate first).
