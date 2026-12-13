# The API server: one small ARM machine in the public subnet, no SSH.

# The newest Amazon Linux 2023 for ARM, from AWS's public list.
data "aws_ssm_parameter" "al2023_arm64" {
  name = "/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-arm64"
}

data "aws_region" "current" {}

locals {
  # The image the server starts with. Later deploys change the tag on the
  # server, not here.
  api_image = "ghcr.io/exosphere8/khanalchess:ead1067eb955f9b09c90a1712aedfac2304b317c"
  # The first multi-arch frontend image is published by this change's own
  # merge, so first boot takes latest; the next deploy pins a commit.
  web_image = "ghcr.io/exosphere8/khanalchess-frontend:latest"
}

resource "aws_instance" "api" {
  ami                    = data.aws_ssm_parameter.al2023_arm64.insecure_value
  instance_type          = "t4g.micro"
  subnet_id              = aws_subnet.public.id
  vpc_security_group_ids = [aws_security_group.api.id]
  iam_instance_profile   = aws_iam_instance_profile.api.name

  root_block_device {
    volume_size = 20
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

  # Runs once, on first boot: Docker, the API and frontend services, Caddy.
  # A change here replaces the server; the Elastic IP moves with it.
  user_data = templatefile("${path.module}/api-server.sh.tftpl", {
    image        = local.api_image
    web_image    = local.web_image
    region       = data.aws_region.current.region
    db_host      = aws_db_instance.main.address
    redirect_uri = "https://khanalchess.onrender.com/api/auth/google/callback"
    frontend_url = "https://khanalchess.onrender.com"
    api_domain   = "api.khanalchess.com"
    site_domain  = "khanalchess.com"
    caddy_image  = "caddy:2.11.9"
  })
  user_data_replace_on_change = true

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
