# CI deploys to the API server through SSM: docs/ci-aws-deploy-decision.md.

# Door 1: GitHub's token service, trusted by this AWS account.
resource "aws_iam_openid_connect_provider" "github" {
  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]
}

# Door 2: only runs of this repository, on main, may wear the role.
data "aws_iam_policy_document" "github_assume" {
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]
    principals {
      type        = "Federated"
      identifiers = [aws_iam_openid_connect_provider.github.arn]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values   = ["repo:exosphere8@101312106/KhanalChess@1454191298:ref:refs/heads/main"]
    }
  }
}

resource "aws_iam_role" "github_deploy" {
  name                 = "khanalchess-github-deploy"
  assume_role_policy   = data.aws_iam_policy_document.github_assume.json
  max_session_duration = 3600
}

# The one sentence CI may say: pull this commit's images, restart, then
# apply any new database migrations.
resource "aws_ssm_document" "deploy" {
  name            = "khanalchess-deploy"
  document_type   = "Command"
  document_format = "YAML"
  content         = <<-DOC
    schemaVersion: "2.2"
    description: Deploy the KhanalChess API and frontend images of one commit.
    parameters:
      Commit:
        type: String
        description: The full 40-character commit hash.
        allowedPattern: "^[0-9a-f]{40}$"
    mainSteps:
      - action: aws:runShellScript
        name: deploy
        inputs:
          runCommand:
            - set -eu
            - docker pull "ghcr.io/exosphere8/khanalchess:{{ Commit }}"
            - docker pull "ghcr.io/exosphere8/khanalchess-frontend:{{ Commit }}"
            - echo "ghcr.io/exosphere8/khanalchess:{{ Commit }}" > /etc/khanalchess/image
            - echo "ghcr.io/exosphere8/khanalchess-frontend:{{ Commit }}" > /etc/khanalchess/web-image
            - systemctl restart khanalchess-api khanalchess-web
            # Apply new database migrations with the new image, once its
            # container is up. The server's start script has RUN_MIGRATIONS=0.
            - for i in $(seq 1 30); do docker exec khanalchess-api true 2>/dev/null && break; sleep 2; done
            - docker exec khanalchess-api python -m backend.migrate
            # Old images are never used again (a rollback pulls its own), so
            # free their space; a failed clean-up does not fail the deploy.
            - docker image prune -af || true
            - echo "Deployed {{ Commit }}"
  DOC
}

# Door 3: what the role may do, and nothing more.
data "aws_iam_policy_document" "github_deploy" {
  statement {
    sid       = "OnlyTheDeployDocument"
    actions   = ["ssm:SendCommand"]
    resources = [aws_ssm_document.deploy.arn]
  }
  statement {
    sid       = "OnlyOnTheApiServer"
    actions   = ["ssm:SendCommand"]
    resources = ["arn:aws:ec2:${data.aws_region.current.region}:${data.aws_caller_identity.current.account_id}:instance/*"]
    condition {
      test     = "StringEquals"
      variable = "ssm:resourceTag/Name"
      values   = ["khanalchess-api"]
    }
  }
  statement {
    sid       = "ReadTheResult"
    actions   = ["ssm:GetCommandInvocation", "ssm:ListCommandInvocations"]
    resources = ["*"]
  }
}

resource "aws_iam_role_policy" "github_deploy" {
  name   = "deploy-api"
  role   = aws_iam_role.github_deploy.id
  policy = data.aws_iam_policy_document.github_deploy.json
}

output "github_deploy_role_arn" {
  value = aws_iam_role.github_deploy.arn
}
