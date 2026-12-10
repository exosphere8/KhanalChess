# The API server: one small ARM machine in the public subnet, no SSH.

# The newest Amazon Linux 2023 for ARM, from AWS's public list.
data "aws_ssm_parameter" "al2023_arm64" {
  name = "/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-arm64"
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

  # Runs once, on first boot: install Docker and start it.
  user_data = <<-EOF
    #!/bin/bash
    dnf install -y docker
    systemctl enable --now docker
  EOF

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
