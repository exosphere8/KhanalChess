# The old database: PostgreSQL on RDS, in the two private subnets. Only the
# API server can reach it. The database now runs on the API server
# (db-server.tf); RDS stays until the move is checked, then the next change
# deletes it, with a final snapshot.

resource "aws_db_subnet_group" "main" {
  name        = "khanalchess-db"
  description = "KhanalChess database, private subnets only"
  subnet_ids = [
    aws_subnet.private_a.id,
    aws_subnet.private_b.id,
  ]

  tags = {
    Name = "khanalchess-db"
  }
}

# The master password. Terraform makes it during apply and never saves it in
# state. Letters and digits only, so it is safe in a connection URL. To change
# it, raise db_password_version by one and apply.
ephemeral "random_password" "db_master" {
  length  = 32
  special = false
}

locals {
  db_password_version = 2
}

resource "aws_db_instance" "main" {
  identifier     = "khanalchess-db"
  engine         = "postgres"
  engine_version = "17" # Same major as the app; minor upgrades are automatic.
  instance_class = "db.t4g.micro"
  multi_az       = false

  # 20 GB is the gp3 minimum. No autoscaling: storage can never shrink.
  allocated_storage = 20
  storage_type      = "gp3"
  storage_encrypted = true

  db_name             = "khanalchess"
  username            = "khanalchess"
  password_wo         = ephemeral.random_password.db_master.result
  password_wo_version = local.db_password_version

  db_subnet_group_name   = aws_db_subnet_group.main.name
  vpc_security_group_ids = [aws_security_group.db.id]
  publicly_accessible    = false

  # The AWS free plan allows only 1 day of backups. Raise it to 7 once the
  # account is on the paid plan.
  # Times are UTC: about 01:45 and 02:30 on Monday morning in Nepal.
  backup_retention_period    = 1
  backup_window              = "20:00-20:30"
  maintenance_window         = "sun:20:45-sun:21:15"
  auto_minor_version_upgrade = true

  # Off, so the next change can delete it; prevent_destroy below still stops
  # a mistaken delete until then. A last snapshot is kept when it goes.
  deletion_protection       = false
  skip_final_snapshot       = false
  final_snapshot_identifier = "khanalchess-db-final"
  copy_tags_to_snapshot     = true

  tags = {
    Name = "khanalchess-db"
  }

  lifecycle {
    prevent_destroy = true
  }
}

# The same password, for the API server and the database on it to read at
# startup. A SecureString in the standard tier is free. A new password
# (db_password_version) reaches the database on the server only through
# ALTER ROLE, as the docs say.
resource "aws_ssm_parameter" "db_password" {
  name             = "/khanalchess/db/password"
  description      = "KhanalChess database master password"
  type             = "SecureString"
  value_wo         = ephemeral.random_password.db_master.result
  value_wo_version = local.db_password_version
}

output "db_endpoint" {
  description = "Host name of the database, for the API server"
  value       = aws_db_instance.main.address
}
