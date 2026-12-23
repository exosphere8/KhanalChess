# The API server: one small ARM machine in the public subnet, no SSH.

# The newest Amazon Linux 2023 for ARM, from AWS's public list.
data "aws_ssm_parameter" "al2023_arm64" {
  name = "/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-arm64"
}

data "aws_region" "current" {}

locals {
  # The images a new server starts with: the last deploy before the database
  # moved onto the server (#152).
  # Later deploys change the tags on the server, not here.
  api_image = "ghcr.io/exosphere8/khanalchess:5346dd9a06016bcdfca10c5807a008ab29845dd8"
  web_image = "ghcr.io/exosphere8/khanalchess-frontend:5346dd9a06016bcdfca10c5807a008ab29845dd8"
}

resource "aws_instance" "api" {
  ami                    = data.aws_ssm_parameter.al2023_arm64.insecure_value
  instance_type          = "t4g.micro"
  subnet_id              = aws_subnet.public.id
  vpc_security_group_ids = [aws_security_group.api.id]
  iam_instance_profile   = aws_iam_instance_profile.api.name

  # 10 GB holds the system, swap and the images, with old images and logs
  # cleaned up; the database has its own disk (db-server.tf).
  root_block_device {
    volume_size = 10
    volume_type = "gp3"
    encrypted   = true
  }

  # Only token-based metadata requests (IMDSv2).
  metadata_options {
    http_tokens = "required"
  }

  # Slow down when CPU credits run out, instead of paying for extra.
  credit_specification {
    cpu_credits = "standard"
  }

  # Runs once, on first boot: Docker, PostgreSQL on its own disk, the API
  # and frontend services, Caddy and backups. A change here replaces the
  # server; the Elastic IP and the database disk move to the new one.
  user_data = templatefile("${path.module}/api-server.sh.tftpl", {
    image          = local.api_image
    web_image      = local.web_image
    region         = data.aws_region.current.region
    redirect_uri   = "https://khanalchess.com/api/auth/google/callback"
    frontend_url   = "https://khanalchess.com"
    api_domain     = "api.khanalchess.com"
    site_domain    = "khanalchess.com"
    caddy_image    = "caddy:2.11.9"
    postgres_image = "public.ecr.aws/docker/library/postgres:17.12-alpine"
    db_volume      = aws_ebs_volume.db.id
    backup_bucket  = aws_s3_bucket.db_backups.bucket
    db_start       = file("${path.module}/server/db-start.sh")
    db_init        = file("${path.module}/server/db-init.sh")
    db_backup      = file("${path.module}/server/db-backup.sh")
  })
  user_data_replace_on_change = true

  # On first boot the server reads where to copy the database from, with
  # its permissions: both must exist before it starts.
  depends_on = [aws_ssm_parameter.db_import_from, aws_iam_role_policy.api_db]

  # A newer image must not replace the running server by itself.
  lifecycle {
    ignore_changes = [ami]
  }

  tags = {
    Name = "khanalchess-api"
  }
}

# A fixed public address, so DNS never has to change.
resource "aws_eip" "api" {
  instance = aws_instance.api.id
  domain   = "vpc"

  tags = {
    Name = "khanalchess-api"
  }
}

output "api_public_ip" {
  description = "Fixed public address of the API server, for DNS"
  value       = aws_eip.api.public_ip
}
