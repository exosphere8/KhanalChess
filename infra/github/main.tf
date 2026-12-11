# The rules that protect main, kept as code.
# Applied from the laptop only, with GITHUB_TOKEN set from `gh auth token`.
# See docs/github-ruleset-decision.md.

provider "github" {
  owner = "exosphere8"
}

locals {
  # The GitHub Actions app: each required check must come from a workflow run.
  github_actions_app_id = 15368
}

# Adopt the ruleset made by hand on the website; do not create a new one.
import {
  to = github_repository_ruleset.protect_main
  id = "KhanalChess:27051550"
}

resource "github_repository_ruleset" "protect_main" {
  name        = "protect-main"
  repository  = "KhanalChess"
  target      = "branch"
  enforcement = "active"

  conditions {
    ref_name {
      include = ["~DEFAULT_BRANCH"]
      exclude = []
    }
  }

  rules {
    deletion         = true
    non_fast_forward = true

    pull_request {
      allowed_merge_methods             = ["squash"]
      required_approving_review_count   = 0
      dismiss_stale_reviews_on_push     = false
      require_code_owner_review         = false
      require_last_push_approval        = false
      required_review_thread_resolution = false
    }

    required_status_checks {
      strict_required_status_checks_policy = true
      do_not_enforce_on_create             = false

      required_check {
        context        = "test"
        integration_id = local.github_actions_app_id
      }
      required_check {
        context        = "lint"
        integration_id = local.github_actions_app_id
      }
      required_check {
        context        = "docker"
        integration_id = local.github_actions_app_id
      }
      required_check {
        context        = "docker-arm64"
        integration_id = local.github_actions_app_id
      }
      required_check {
        context        = "frontend"
        integration_id = local.github_actions_app_id
      }
      required_check {
        context        = "gitleaks"
        integration_id = local.github_actions_app_id
      }
      required_check {
        context        = "terraform"
        integration_id = local.github_actions_app_id
      }
    }
  }
}
