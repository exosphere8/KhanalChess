# PostgreSQL on the API server instead of RDS, to cut the bill from about
# $34 to about $13 a month: docs/database-on-server-decision.md.

# The database's own disk. It outlives the server: a new server mounts it
# again, so replacing the server never loses the data. 5 GB of gp3 costs
# about $0.48 a month and can grow later without stopping anything.
resource "aws_ebs_volume" "db" {
  availability_zone = aws_subnet.public.availability_zone
  size              = 5
  type              = "gp3"
  encrypted         = true

  tags = {
    Name = "khanalchess-db"
  }

  lifecycle {
    prevent_destroy = true
  }
}

resource "aws_volume_attachment" "db" {
  device_name = "/dev/sdf"
  volume_id   = aws_ebs_volume.db.id
  instance_id = aws_instance.api.id

  # When the server is replaced, stop it first, so PostgreSQL shuts down
  # cleanly before its disk is taken away.
  stop_instance_before_detaching = true
}

# Nightly backups (pg_dump), kept for 14 days. A few MB each: cents a month.
resource "aws_s3_bucket" "db_backups" {
  bucket = "khanalchess-db-backups-${data.aws_caller_identity.current.account_id}"
}

resource "aws_s3_bucket_public_access_block" "db_backups" {
  bucket                  = aws_s3_bucket.db_backups.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "db_backups" {
  bucket = aws_s3_bucket.db_backups.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "db_backups" {
  bucket = aws_s3_bucket.db_backups.id
  rule {
    id     = "keep-14-days"
    status = "Enabled"
    filter {
      prefix = "daily/"
    }
    expiration {
      days = 14
    }
  }
}

# HTTPS only, even for the owner.
data "aws_iam_policy_document" "db_backups_https_only" {
  statement {
    sid     = "HttpsOnly"
    effect  = "Deny"
    actions = ["s3:*"]
    principals {
      type        = "*"
      identifiers = ["*"]
    }
    resources = [aws_s3_bucket.db_backups.arn, "${aws_s3_bucket.db_backups.arn}/*"]
    condition {
      test     = "Bool"
      variable = "aws:SecureTransport"
      values   = ["false"]
    }
  }
}

resource "aws_s3_bucket_policy" "db_backups" {
  bucket = aws_s3_bucket.db_backups.id
  policy = data.aws_iam_policy_document.db_backups_https_only.json
}

# Door 3: the server's backups, and the parameter the move from RDS copied
# from. That parameter is gone, but reading it stays allowed, so a new
# server's first boot gets "not found" and restores the newest backup
# instead of stopping on "access denied" (see infra/server/db-init.sh).
data "aws_iam_policy_document" "api_db" {
  statement {
    sid       = "Backups"
    actions   = ["s3:PutObject", "s3:GetObject"]
    resources = ["${aws_s3_bucket.db_backups.arn}/daily/*"]
  }
  statement {
    sid       = "ListBackups"
    actions   = ["s3:ListBucket"]
    resources = [aws_s3_bucket.db_backups.arn]
    condition {
      test     = "StringLike"
      variable = "s3:prefix"
      values   = ["daily/*"]
    }
  }
  statement {
    sid       = "CopyFrom"
    actions   = ["ssm:GetParameter"]
    resources = ["${local.ssm_parameter_arn}/khanalchess/db/import_from"]
  }
}

resource "aws_iam_role_policy" "api_db" {
  name   = "db-backups"
  role   = aws_iam_role.api.id
  policy = data.aws_iam_policy_document.api_db.json
}

output "db_backup_bucket" {
  description = "S3 bucket with the nightly database backups"
  value       = aws_s3_bucket.db_backups.bucket
}
