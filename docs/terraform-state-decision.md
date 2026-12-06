# Terraform state decision record

Status: accepted. Date: 2026-12-06.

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

To be filled in once built.
