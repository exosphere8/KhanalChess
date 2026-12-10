# The API server's badge: a role only EC2 can wear, with two doors.

# Who may wear the badge: only the EC2 service.
data "aws_iam_policy_document" "ec2_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["ec2.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "api" {
  name               = "khanalchess-api"
  assume_role_policy = data.aws_iam_policy_document.ec2_assume.json
}

# Door 1: SSM Session Manager, a shell without SSH or an open port 22.
resource "aws_iam_role_policy_attachment" "api_ssm" {
  role       = aws_iam_role.api.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

# Door 2: read the API's three parameters, and only those.
data "aws_caller_identity" "current" {}

locals {
  ssm_parameter_arn = "arn:aws:ssm:${data.aws_region.current.region}:${data.aws_caller_identity.current.account_id}:parameter"
}

data "aws_iam_policy_document" "api_read_db_password" {
  statement {
    actions = ["ssm:GetParameter"]
    resources = [
      aws_ssm_parameter.db_password.arn,
      "${local.ssm_parameter_arn}/khanalchess/google/client_secret",
      "${local.ssm_parameter_arn}/khanalchess/google/client_id",
    ]
  }
}

resource "aws_iam_role_policy" "api_read_db_password" {
  name   = "read-db-password"
  role   = aws_iam_role.api.id
  policy = data.aws_iam_policy_document.api_read_db_password.json
}

# The clip that pins the badge onto the server.
resource "aws_iam_instance_profile" "api" {
  name = "khanalchess-api"
  role = aws_iam_role.api.name
}
