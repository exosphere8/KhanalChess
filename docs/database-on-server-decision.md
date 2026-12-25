# Database on the server decision record

Status: applied in two changes. Date: 2026-12-22.

## Context

- The site costs about $34.32 a month on AWS in Sydney, and the database
  is the biggest part of it. Prices come from the AWS Price List API, as
  in docs/aws-api-hosting-decision.md. A month is 730 hours.

  | Part                                  | A month    |
  | ------------------------------------- | ---------- |
  | RDS db.t4g.micro, $0.025 an hour      | $18.25     |
  | RDS storage, 20 GB gp3                | $2.76      |
  | EC2 t4g.micro, $0.0106 an hour        | $7.74      |
  | Public IPv4                           | $3.65      |
  | EC2 disk, 20 GB gp3                   | $1.92      |
  | Total                                 | $34.32     |

- The account has $153.14 of credits, and the free plan ends on
  8 May 2027. At $34 a month the credits run out at about the same time
  as the plan.
- The database is tiny: a few MB. RDS is sized for far more.

## Options

- A: keep RDS. Nothing to do, but it costs the most.
- B: PostgreSQL in a container on the API server, its data on a separate
  EBS disk, with nightly backups to S3. About $12.85 a month.
- C: a cheaper managed database, such as Aurora Serverless v2 or a free
  plan outside AWS. Aurora's minimum costs more than RDS, and outside AWS
  the database leaves the private network.

## Decision

Option B.

- PostgreSQL 17.12 runs in a container on the server
  (public.ecr.aws/docker/library/postgres, the official image on AWS's
  own registry).
- It publishes no port. Only containers on the private Docker network
  khanalchess can reach it, so the API connects to khanalchess-db and the
  connection never leaves the server. SSL is turned off for that hop.
- Its files are on their own encrypted 5 GB gp3 disk, not on the server's
  disk. The server is replaced whenever its first-boot script changes, so
  a new server mounts the same disk again and the data stays.
  prevent_destroy stops Terraform from deleting that disk.
- Settings for 1 GB of memory: shared_buffers 64 MB, max_connections 40,
  and a 1 GB swap file as a safety net.
- Every night at 20:00 UTC a systemd timer runs pg_dump, checks the dump
  reads back, and sends it to a private S3 bucket. The bucket blocks
  public access, encrypts, refuses plain HTTP and deletes copies after
  14 days.
- The server's role can write and read only daily/ in that bucket.

The first boot fills an empty database once, in this order:

1. From the database named in the SSM parameter
   /khanalchess/db/import_from. During the move it holds the RDS address.
2. Else from the newest backup in S3, for a lost disk.
3. Else nothing: the migrations make the tables.

A database that already has its tables is never touched. A copy runs in
one transaction, so it is all or nothing. If the copy fails, the script
stops before the API starts, so the site never runs on an empty database
by mistake.

## Cost after the move

| Part                                  | A month    |
| ------------------------------------- | ---------- |
| EC2 t4g.micro                         | $7.74      |
| Public IPv4                           | $3.65      |
| EC2 disk, 10 GB gp3                   | $0.96      |
| Database disk, 5 GB gp3               | $0.48      |
| S3 backups, 14 copies of a few MB     | under $0.01 |
| Total                                 | about $12.85 |

About $21.50 a month less, or 63%. The credits then last past the end of
the free plan. The account must still move to the paid plan before
8 May 2027, or AWS closes it.

The server's own disk drops from 20 GB to 10 GB: the database has its
own disk now, each deploy deletes the images it replaced, and Docker
keeps at most 30 MB of logs a container.

## Trade-offs

- Backups are nightly, so a lost disk can lose up to a day of games.
  RDS could restore to any minute in its 1-day window.
- PostgreSQL upgrades are now ours: a new image tag, applied by
  replacing the server.
- The database and the API share 1 GB of memory and 2 burstable vCPUs.
  The swap file covers short spikes; a bigger server is one line if the
  site grows.
- One server is one point of failure. It was one before too: the API
  never had a second server.
- A new database password in SSM does not reach PostgreSQL by itself:
  the data already has the old one. Change it with ALTER ROLE first, then
  in SSM.

## How to apply it

The site is down for about 5 to 10 minutes while the server is replaced.

1. Merge the pull request and wait for CI to deploy. The site does not
   change yet.
2. On your computer, from the repository:

   ```bash
   git checkout main && git pull
   ```

   ```bash
   terraform -chdir=infra plan
   ```

   The plan should create the database disk, its attachment, the backup
   bucket and its settings, the parameter and the new role policy;
   replace aws_instance.api; and change deletion_protection on
   aws_db_instance.main to false. Nothing else should be destroyed.
3. Apply it:

   ```bash
   terraform -chdir=infra apply
   ```

   Terraform stops the old server first, so nothing is written to RDS
   during the copy. The new server copies RDS on its first boot.
4. Check the site: https://khanalchess.com/api/health/db should answer
   ok, and an old game should still open.
5. Check the first backup:

   ```bash
   aws s3 ls "s3://$(terraform -chdir=infra output -raw db_backup_bucket)/daily/"
   ```

If step 4 fails, read the first-boot log on the server: in the EC2
console, open the instance, Connect, Session Manager, then run
`sudo tail -n 60 /var/log/cloud-init-output.log`. RDS is untouched until
the next change, so the data is safe.

## Second change: remove RDS

Once the site has run on the new database and a backup is in S3, a
second change deletes RDS ($21 a month), its subnet group, its security
group, the two private subnets it needed, and the
/khanalchess/db/import_from parameter. The server's permission to read
that parameter stays, so a new server's first boot gets "not found" and
restores the newest backup. Nothing on the server changes, so it is not
replaced.

RDS leaves its final snapshot, khanalchess-db-final, which costs cents a
month. Delete it in the RDS console once the site has run well for a few
weeks.

To apply it:

```bash
terraform -chdir=infra plan
```

The plan should destroy aws_db_instance.main, aws_db_subnet_group.main,
aws_security_group.db, aws_vpc_security_group_ingress_rule.db_from_api,
aws_subnet.private_a, aws_subnet.private_b and
aws_ssm_parameter.db_import_from, and change or replace nothing else.
Then:

```bash
terraform -chdir=infra apply
```

Deleting RDS takes about 5 to 10 minutes, as AWS takes the final snapshot
first.
