# The database password. PostgreSQL runs on the API server (db-server.tf);
# RDS, where the database started, was deleted once the move was checked,
# leaving its final snapshot, khanalchess-db-final.

# Terraform makes the password during apply and never saves it in state.
# Letters and digits only, so it is safe in a connection URL.
ephemeral "random_password" "db_master" {
  length  = 32
  special = false
}

locals {
  db_password_version = 2
}

# For the API server and the database on it to read at startup. A
# SecureString in the standard tier is free. A new password
# (db_password_version) reaches the database only through ALTER ROLE, as
# docs/database-on-server-decision.md says.
resource "aws_ssm_parameter" "db_password" {
  name             = "/khanalchess/db/password"
  description      = "KhanalChess database master password"
  type             = "SecureString"
  value_wo         = ephemeral.random_password.db_master.result
  value_wo_version = local.db_password_version
}
