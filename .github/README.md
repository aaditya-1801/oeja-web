# 🏥 SwasthSetu — Repository Governance

> This folder contains all GitHub governance configuration for the **SwasthSetu** platform.  
> It defines branch rules, automated workflows, code ownership, and contribution standards.

---

## 📁 What's in This Folder

| File / Folder | Purpose |
|---|---|
| [`CODEOWNERS`](./CODEOWNERS) | Auto-assigns reviewers to PRs based on changed file paths |
| [`PULL_REQUEST_TEMPLATE.md`](./PULL_REQUEST_TEMPLATE.md) | Template auto-loaded when a developer opens a Pull Request |
| [`workflows/`](./workflows/) | GitHub Actions CI/CD pipelines |

---

## 🌿 Branch Strategy

SwasthSetu follows a **3-tier permanent branch model**:

```
main  ──────────────────────────────────────  Production
  ↑
rel   ──────────────────────────────────────  QA / Staging
  ↑
dev   ──────────────────────────────────────  Active Development
  ↑
feature/* │ bugfix/* │ hotfix/* │ docs/* │ refactor/*   (Temporary)
```

### Allowed Merge Flow

| From | To | Allowed |
|---|---|---|
| `feature/*` | `dev` | ✅ Yes |
| `bugfix/*` | `dev` | ✅ Yes |
| `hotfix/*` | `dev` | ✅ Yes |
| `docs/*` | `dev` | ✅ Yes |
| `refactor/*` | `dev` | ✅ Yes |
| `dev` | `rel` | ✅ Yes |
| `rel` | `main` | ✅ Yes |
| `feature/*` | `rel` | ❌ Blocked |
| `feature/*` | `main` | ❌ Blocked |
| `dev` | `main` | ❌ Blocked |
| Any other | Anywhere | ❌ Blocked |

### Branch Naming Rules

Temporary branches **must** follow one of these prefixes:

```
feature/   →  New features
bugfix/    →  Bug fixes
hotfix/    →  Critical production fixes
docs/      →  Documentation changes only
refactor/  →  Code restructuring (no behavior change)
```

**Examples of valid names:**
```
feature/patient-otp-login
bugfix/payment-timeout-fix
hotfix/critical-auth-bypass
docs/api-documentation
refactor/emergency-controller
```

**Examples of invalid names that will be rejected:**
```
wip/something
my-branch
fix-stuff
FEATURE-login
test123
```

---

## ⚙️ GitHub Actions Workflows

All workflows live in [`.github/workflows/`](./workflows/).

### `validate-pr.yml` — PR Target Branch Validator
- **Trigger**: Every Pull Request opened or updated
- **Purpose**: Enforces the allowed merge flow above
- **Result**: Fails if a PR targets the wrong branch (e.g., `feature/* → main`)

### `branch-name.yml` — Branch Name Validator
- **Trigger**: Every Pull Request opened or updated
- **Purpose**: Rejects branches that don't follow the naming convention
- **Result**: Fails if the source branch doesn't start with an allowed prefix

### `security.yml` — Secret & Credential Scanner
- **Trigger**: Every push and every Pull Request
- **Purpose**: Scans committed files for accidentally exposed secrets
- **Detects**: `.env` files, private keys, GitHub tokens, Azure connection strings, OpenAI keys
- **Result**: Fails and blocks the PR/push if any secret pattern is found

### `test.yml` — Proof-of-Life Test
- **Trigger**: Every push and every Pull Request
- **Purpose**: Confirms GitHub Actions is operational and the project structure is valid
- **Result**: Passes when environment is healthy

### `node.js.yml` — Node.js CI (Legacy)
- **Trigger**: Push/PR to `main`
- **Purpose**: Runs `npm ci` and `npm test` across multiple Node.js versions
- **Note**: Retained from original repo setup

---

## 📖 Full Documentation

For detailed guides, see the [`docs/`](../docs/) folder:

| Document | Description |
|---|---|
| [`BRANCHING_STRATEGY.md`](../docs/BRANCHING_STRATEGY.md) | Full branch hierarchy, naming rules, and merge policies |
| [`DEVELOPMENT_WORKFLOW.md`](../docs/DEVELOPMENT_WORKFLOW.md) | End-to-end developer workflow from setup to PR merge |
| [`RELEASE_PROCESS.md`](../docs/RELEASE_PROCESS.md) | QA, production release process, and rollback strategy |

---

## 🛡️ Code Ownership

The [`CODEOWNERS`](./CODEOWNERS) file maps repository paths to responsible reviewers.

| Path | Owner |
|---|---|
| `frontend/` | Frontend Lead |
| `backend/` | Backend Lead |
| `.github/` | DevOps Lead |
| `docs/` | Project Lead |
| `*` (everything else) | Repository Owner |

> To update owners, edit [`CODEOWNERS`](./CODEOWNERS) and replace `@OejaSwasthSetu` with specific GitHub usernames.

---

## 🔐 Security Policy

- **No secrets in code** — The `security.yml` workflow scans every push
- **No direct pushes to `main` or `rel`** — All changes must go through PRs
- **All PRs require a code owner review** — Enforced via `CODEOWNERS` + branch protection
- **Report vulnerabilities** privately to the repository administrators — do NOT open a public issue

---

## 🤝 Contributing

1. Create a branch following the naming convention above
2. Make your changes (never touch application code without a linked issue)
3. Open a Pull Request — fill in **all sections** of the PR template
4. Wait for CI workflows to pass (all green)
5. Request a review from the appropriate code owner
6. Address all review comments before merging

---

*Last updated: July 2026 | Maintained by the SwasthSetu DevOps Team*
