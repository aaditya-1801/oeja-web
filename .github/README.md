# 🏥 SwasthSetu — DevOps & CI/CD Workflow Guide

> [!IMPORTANT]
> This document is the official **DevOps & CI/CD Workflow Guide** for the **SwasthSetu** platform (`OejaSwasthSetu/Oeja-Web-Application`).  
> It governs our 3-tier promotion branch model, automated GitHub Actions pipelines, pull request requirements, security standards, and daily developer workflows.

---

## 📋 Table of Contents

1. [Branching Strategy & Promotion Flow](#1-branching-strategy--promotion-flow)
   - [Architecture Overview](#architecture-overview)
   - [Promotion Model Diagram](#promotion-model-diagram)
   - [Core Permanent Branches](#core-permanent-branches)
   - [Allowed Topic Branch Prefixes](#allowed-topic-branch-prefixes)
2. [CI/CD Automated Pipelines (`.github/workflows`)](#2-cicd-automated-pipelines-githubworkflows)
   - [CI/CD Pipeline Architecture Diagram](#cicd-pipeline-architecture-diagram)
   - [Workflow Specifications](#workflow-specifications)
3. [Standard CI/CD Developer Workflow (Step-by-Step)](#3-standard-cicd-developer-workflow-step-by-step)
4. [Release Promotion Flow](#4-release-promotion-flow)
   - [Staging & QA Promotion (`dev` → `rel`)](#staging--qa-promotion-dev--rel)
   - [Production Release Promotion (`rel` → `main`)](#production-release-promotion-rel--main)
   - [Cherry-Picking Hotfixes & Partial Releases](#cherry-picking-hotfixes--partial-releases)
5. [Essential Git Commands Cheat Sheet](#5-essential-git-commands-cheat-sheet)
6. [Troubleshooting CI/CD Check Failures](#6-troubleshooting-cicd-check-failures)
   - [Invalid Branch Name (`branch-name.yml`)](#1-invalid-branch-name-branch-nameyml-failed)
   - [Invalid Pull Request Target (`validate-pr.yml`)](#2-invalid-pull-request-target-validate-pryml-failed)
   - [Security Scan Failure / `.env` Detected (`security.yml`)](#3-security-scan-failure--env-detected-securityyml-failed)
7. [Repository Governance & References](#7-repository-governance--references)

---

## 1. Branching Strategy & Promotion Flow

### Architecture Overview

SwasthSetu enforces a strict **3-tier promotional branching strategy** designed to ensure code stability, rigorous QA testing, and secure production deployments.  

All code changes originate in temporary **Topic Branches** cut from `dev`. These branches must be integrated into `dev` via Pull Requests. Once features are stabilized in `dev`, they are promoted to `rel` for staging and Release Candidate (RC) verification, and finally promoted from `rel` to `main` for production release.

> [!WARNING]
> **No direct pushes** are permitted to `main`, `rel`, or `dev`. All changes must be introduced via Pull Requests and pass all automated CI checks and code owner reviews per [`CODEOWNERS`](./CODEOWNERS).

### Promotion Model Diagram

```mermaid
graph LR
  subgraph Topic["Topic Branches (Temporary)"]
    F["feature/*"]
    B["bugfix/*"]
    H["hotfix/*"]
    D["docs/*"]
    R["refactor/*"]
    RV["revert/*"]
  end

  subgraph Core["Core Permanent Branches"]
    DEV["dev (Active Development)"]
    REL["rel (QA / Staging / RC)"]
    MAIN["main (Production)"]
  end

  F -->|Pull Request| DEV
  B -->|Pull Request| DEV
  H -->|Pull Request| DEV
  D -->|Pull Request| DEV
  R -->|Pull Request| DEV
  RV -->|Pull Request| DEV

  DEV -->|QA Promotion PR| REL
  REL -->|Production Release PR| MAIN
```

### Core Permanent Branches

| Branch | Environment | Role & Responsibilities | Allowed Source Branches |
|---|---|---|---|
| **`main`** | Production | **Immutable Production History**. Represents the live, stable release of the SwasthSetu platform. Tagged with release versions. | `rel` (via Pull Request) |
| **`rel`** | QA / Staging / RC | **Pre-Production Release Candidate**. Used for QA regression testing, integration testing, and staging verification. | `dev` (via Pull Request) |
| **`dev`** | Active Development | **Daily Integration Target**. Active feature development, bug fixes, and refactoring merge here after CI verification. | `feature/*`, `bugfix/*`, `hotfix/*`, `docs/*`, `refactor/*`, `revert/*`, `revert-*` |

### Allowed Topic Branch Prefixes

Every temporary branch created by developers **must** use one of the approved prefixes below. Naming conventions are enforced at the CI level by [`branch-name.yml`](./workflows/branch-name.yml).

| Prefix | Purpose | Example Branch Name | Allowed PR Target |
|---|---|---|---|
| **`feature/`** | New features or enhancements | `feature/patient-otp-login` | `dev` |
| **`bugfix/`** | Standard bug fixes during development or QA | `bugfix/payment-timeout-fix` | `dev` |
| **`hotfix/`** | Critical production issue fixes | `hotfix/critical-auth-bypass` | `dev` |
| **`docs/`** | Documentation-only additions or updates | `docs/api-documentation` | `dev` |
| **`refactor/`** | Code refactoring without behavioral changes | `refactor/emergency-controller` | `dev` |
| **`revert/`** | Manual reverts of previous commits or PRs | `revert/payment-timeout-fix` | `dev` |
| **`revert-*`** | GitHub UI auto-generated revert branches | `revert-123-feature-name` | `any` (`main` / `rel` / `dev`) |

> [!NOTE]
> **GitHub UI Revert Exception**: Branches starting with `revert-*` generated automatically by GitHub's "Revert" button are permitted by CI to target `main`, `rel`, or `dev` directly in order to quickly undo breaking changes.

---

## 2. CI/CD Automated Pipelines (`.github/workflows`)

### CI/CD Pipeline Architecture Diagram

```mermaid
flowchart TD
  A["Git Event: push / pull_request"] --> B{"Event Type & Target"}
  
  B -->|Every push & PR| C["Security Scan (security.yml)"]
  B -->|Every push & PR| D["Project Health Check (test.yml)"]
  B -->|pull_request to main/rel/dev| E["Validate PR Target Branch (validate-pr.yml)"]
  B -->|pull_request to main/rel/dev| F["Validate Branch Name (branch-name.yml)"]
  B -->|push/PR to main| G["Node.js CI Matrix (node.js.yml)"]

  C --> H{"All CI Pipelines Pass?"}
  D --> H
  E --> H
  F --> H
  G --> H

  H -->|Yes| I["PR Unlocked for Code Owner Review (@OejaSwasthSetu / @Prabhat01-Y)"]
  H -->|No| J["CI Fails & Blocks Merge / Rejects Push"]
```

### Workflow Specifications

Our repository automates governance, security scanning, health checking, and test execution using GitHub Actions workflows located in [`/.github/workflows/`](./workflows/).

| Workflow File | Trigger Event | Rules Validated | Failure Behavior & Remediation |
|---|---|---|---|
| **[`validate-pr.yml`](./workflows/validate-pr.yml)**<br>*(PR Target Branch Validator)* | `pull_request` (`opened`, `reopened`, `synchronize`, `ready_for_review`) on `main`, `rel`, `dev` | • Enforces SwasthSetu promotion flow.<br>• Allows topic branches → `dev`.<br>• Allows `dev` → `rel` and `rel` → `main`.<br>• Allows `revert-*` → any branch. | **Fails and blocks PR** if a topic branch targets `rel` or `main`, or if `dev` targets `main` directly.<br>**Remediation**: Edit PR target base branch to `dev` on GitHub. |
| **[`branch-name.yml`](./workflows/branch-name.yml)**<br>*(Branch Name Validator)* | `pull_request` (`opened`, `reopened`, `synchronize`, `ready_for_review`) on `main`, `rel`, `dev` | • Verifies branch begins with an allowed prefix (`feature/`, `bugfix/`, `hotfix/`, `docs/`, `refactor/`, `revert/`, `revert-*`).<br>• Ensures branch name has a non-empty suffix.<br>• Whitelists `main`, `rel`, `dev`. | **Fails and blocks PR** if branch name is un-prefixed (e.g., `my-feature`, `fix123`).<br>**Remediation**: Rename local branch with `git branch -m` and push with allowed prefix. |
| **[`security.yml`](./workflows/security.yml)**<br>*(Secret & Credential Scanner)* | `push` and `pull_request` on all branches | Scans repository content (excluding `.git`, `node_modules`, `dist`, `build`) for:<br>• Committed `.env` / `.env.*` files<br>• `.pem` certificate files<br>• Private key blocks (`BEGIN RSA PRIVATE KEY`, etc.)<br>• GitHub PAT tokens (`ghp_`, `github_pat_`)<br>• Azure Storage connection strings<br>• OpenAI API keys (`sk-`) | **Fails immediately and blocks push/PR** if any sensitive pattern is detected.<br>**Remediation**: Untrack the file via `git rm --cached`, add to `.gitignore`, and **immediately rotate exposed credentials**. |
| **[`test.yml`](./workflows/test.yml)**<br>*(Project Health Check)* | `push` and `pull_request` on all branches | • Verifies runner status & Node.js 20 environment.<br>• Ensures required folders (`backend/`, `frontend/`) exist.<br>• Verifies core files (`package.json`, `.gitignore`, `.env.example`, `CODEOWNERS`, `PULL_REQUEST_TEMPLATE.md`).<br>• Validates root `package.json` JSON syntax.<br>• Checks `.gitignore` for critical entries (`node_modules`, `.env`, `*.log`). | **Fails and blocks pipeline** if repository structure is incomplete or `package.json` is corrupted.<br>**Remediation**: Restore missing files or correct JSON formatting. |
| **[`node.js.yml`](./workflows/node.js.yml)**<br>*(Node.js CI)* | `push` and `pull_request` to `main` | Runs clean dependency installation, build, and test suite across a matrix of Node.js versions (`18.x`, `20.x`, `22.x`):<br>• `npm ci`<br>• `npm run build --if-present`<br>• `npm test` | **Fails and blocks merge** if build fails or unit/integration tests do not pass on any supported Node.js version.<br>**Remediation**: Fix test failures or build errors locally before pushing. |

---

## 3. Standard CI/CD Developer Workflow (Step-by-Step)

Follow this exact step-by-step workflow when developing new features, fixing bugs, or updating documentation in SwasthSetu.

```mermaid
flowchart LR
  S1["1. Sync dev<br>git pull origin dev"] --> S2["2. Cut Prefix Branch<br>git checkout -b feature/xyz"]
  S2 --> S3["3. Develop & Stage<br>git add <filepath>"]
  S3 --> S4["4. Rebase on dev<br>git rebase origin/dev"]
  S4 --> S5["5. Push Remote<br>git push -u origin feature/xyz"]
  S5 --> S6["6. Open PR to dev<br>Complete PR Template"]
```

### Step 1: Start from the Latest `dev` Branch
Always synchronize your local `dev` branch with the remote repository before starting work to prevent merge conflicts.
```bash
git checkout dev
git pull origin dev
```

### Step 2: Create a Compliant Prefixed Feature Branch
Cut your branch off `dev` using an approved prefix (`feature/`, `bugfix/`, `hotfix/`, `docs/`, `refactor/`).
```bash
# Example: Creating a new feature branch for patient OTP authentication
git checkout -b feature/patient-otp-login dev
```

### Step 3: Write Code, Test Locally, and Stage Files Safely
Make your code changes, test your application locally (`npm run dev`), and stage only the intended files.

> [!IMPORTANT]
> **Never blindly run `git add .` or `git add -A`**. Staging all files indiscriminately is the leading cause of accidentally committing `.env` files, logs, or local scratch files, which will trigger an immediate failure from `security.yml`.

```bash
# 1. Inspect modified and untracked files
git status

# 2. Stage only the specific source files you modified
git add frontend/src/components/Login.jsx backend/src/controllers/auth.js

# 3. Commit with a clear, conventional commit message
git commit -m "feat(auth): add patient OTP login form and verification endpoint"
```

### Step 4: Keep Your Feature Branch Synced with `dev`
If other developers merge PRs into `dev` while you are working, rebase your branch on top of the updated `dev` branch.
```bash
git fetch origin
git rebase origin/dev
```
*(If merge conflicts occur, resolve them in your editor, run `git add <resolved-files>`, and run `git rebase --continue`.)*

### Step 5: Push Your Branch to the Remote Repository
Push your local branch to GitHub and set the upstream tracking branch.
```bash
git push -u origin feature/patient-otp-login
```

### Step 6: Open a Pull Request to `dev`
1. Navigate to the **SwasthSetu** repository on GitHub and click **Compare & pull request**.
2. **Ensure Target Branch is `dev`**: Set `base: dev` ← `compare: feature/patient-otp-login`.
3. **Complete the Pull Request Template** ([`.github/PULL_REQUEST_TEMPLATE.md`](./PULL_REQUEST_TEMPLATE.md)):
   - Complete the **Summary**, select the **Type of Change**, and link the **Related Issue** (`Closes #123`).
   - Check off all items in the **Pre-Merge Checklist** (Code Quality, Functionality, Documentation, GitHub Hygiene).
   - Document **Testing Performed** and provide **Screenshots / Recordings** for frontend changes.
4. **Wait for Automated CI Pipelines**: Ensure `Validate Branch Name`, `Validate PR Target Branch`, `Security Scan`, and `Project Health Check` pass.
5. **Request Code Owner Review**: The PR will automatically request review from our CODEOWNERS (`@OejaSwasthSetu` and `@Prabhat01-Y`). Once approved, squash-merge into `dev`.

---

## 4. Release Promotion Flow

SwasthSetu isolates active development from staging and production through formal **Promotion Pull Requests**.

### Staging & QA Promotion (`dev` → `rel`)
When sprint features in `dev` are complete and ready for QA testing:
1. Open a Pull Request on GitHub with: `base: rel` ← `compare: dev`.
2. Title the PR according to the release milestone (e.g., `release: QA Staging Promotion — v1.4.0-rc.1`).
3. Automated CI check `validate-pr.yml` verifies that `dev` → `rel` is a whitelisted QA promotion path.
4. QA engineers deploy and perform regression testing against the `rel` branch.
5. Upon QA sign-off and CODEOWNER approval, merge `dev` into `rel`.

### Production Release Promotion (`rel` → `main`)
When the release candidate in `rel` has passed full QA verification:
1. Open a Production Release Pull Request on GitHub with: `base: main` ← `compare: rel`.
2. Title the PR with the formal version number (e.g., `release: Production Release v1.4.0`).
3. Automated CI checks validate:
   - `validate-pr.yml`: Confirms `rel` → `main` is the only legal production promotion path.
   - `node.js.yml`: Executes multi-version Node.js builds and test matrices on `main`.
4. Upon approval from the Repository Maintainer (`@Prabhat01-Y`) and Org Admin (`@OejaSwasthSetu`), merge into `main`.
5. Tag the merge commit on `main` with the release version (`git tag -a v1.4.0 -m "Release v1.4.0"`).

### Cherry-Picking Hotfixes & Partial Releases
If a critical production fix (`hotfix/*`) was merged into `dev`, but `dev` also contains incomplete feature work that cannot be promoted to `rel` yet, use **cherry-picking** to promote only the hotfix commit to `rel`:

```bash
# 1. Identify the SHA of the hotfix commit on dev
git log dev --oneline -n 10

# 2. Checkout the rel branch and ensure it is updated
git checkout rel
git pull origin rel

# 3. Cherry-pick only the specific hotfix commit hash
git cherry-pick <commit-sha>

# 4. Push the cherry-picked commit to rel (or open a PR from a release branch)
git push origin rel
```

---

## 5. Essential Git Commands Cheat Sheet

Use this reference table for daily developer tasks and Git operations in SwasthSetu.

| Operation | Command | Explanation |
|---|---|---|
| **Sync `dev`** | `git checkout dev && git pull origin dev` | Switch to `dev` and pull the latest merged changes from GitHub. |
| **Create Feature Branch** | `git checkout -b <prefix>/<name> dev` | Create and switch to a new branch cut from `dev` with a valid prefix. |
| **Check Status** | `git status` | View modified, staged, and untracked files. Check branch state. |
| **Stage Specific Files** | `git add <filepath-1> <filepath-2>` | Safely stage explicit source files (prevents adding `.env` or logs). |
| **Commit Changes** | `git commit -m "<type>(<scope>): <msg>"` | Commit staged files with a clear conventional description. |
| **Rebase on `dev`** | `git fetch origin && git rebase origin/dev` | Replay your local commits on top of the latest upstream `dev` branch. |
| **Push & Set Upstream** | `git push -u origin <branch-name>` | Push your branch to GitHub and link local branch to remote upstream. |
| **List All Branches** | `git branch -a` | List all local branches and remote-tracking branches (`remotes/origin/*`). |
| **Rename Local Branch** | `git branch -m <old-name> <new-name>` | Rename a branch locally (e.g., to fix an invalid branch prefix). |
| **Untrack Sensitive File** | `git rm --cached <filepath>` | Remove a file from git tracking without deleting it from disk. |
| **View Recent Log** | `git log --oneline -n 10` | Show the last 10 commits with abbreviated SHA hashes and titles. |
| **Cherry-Pick Commit** | `git cherry-pick <commit-sha>` | Apply a specific commit from another branch onto your active branch. |

---

## 6. Troubleshooting CI/CD Check Failures

When a GitHub Actions check fails on your Pull Request, use these step-by-step remediation procedures to resolve the issue.

### 1. Invalid Branch Name (`branch-name.yml` failed)

#### Symptoms
- The GitHub job **🏷️ Validate Branch Naming Convention** fails with error:
  `❌ REJECTED: Branch 'my-login-feature'` — `Branch name does not follow the naming convention.`

#### Root Cause
- You created a branch without an allowed prefix (`feature/`, `bugfix/`, `hotfix/`, `docs/`, `refactor/`, `revert/`).

#### Step-by-Step Remediation
1. **Rename your branch locally** to include a valid prefix:
   ```bash
   git branch -m my-login-feature feature/patient-otp-login
   ```
2. **Push the newly named branch to GitHub**:
   ```bash
   git push -u origin feature/patient-otp-login
   ```
3. **Delete the old incorrectly-named remote branch**:
   ```bash
   git push origin --delete my-login-feature
   ```
4. **Open a new Pull Request** on GitHub from `feature/patient-otp-login` targeting `dev`.

---

### 2. Invalid Pull Request Target (`validate-pr.yml` failed)

#### Symptoms
- The GitHub job **🔀 Validate PR Branch Flow** fails with error:
  `❌ BLOCKED: 'feature/patient-otp-login' → 'main'` — `This PR violates the SwasthSetu branching strategy.`

#### Root Cause
- You opened a Pull Request from a topic branch targeting `main` or `rel` instead of `dev`.

#### Step-by-Step Remediation
> [!TIP]
> **You do NOT need to close your Pull Request or recreate your branch!** You can fix the target branch directly in the GitHub web interface.

1. Go to your Pull Request page on GitHub.
2. Near the top title of the PR, locate the branch comparison line:  
   `user wants to merge 1 commit into main from feature/patient-otp-login`.
3. Click the **Edit** button on the right side of the PR title.
4. Click the **base branch dropdown** (currently showing `main` or `rel`) and change it to **`dev`**.
5. Click **Save**.
6. GitHub Actions will automatically re-run `validate-pr.yml` and pass.

---

### 3. Security Scan Failure / `.env` Detected (`security.yml` failed)

#### Symptoms
- The GitHub job **🔐 Scan for Exposed Secrets** fails with error:
  `❌ DETECTED committed .env file(s)` or `❌ DETECTED private key content / GitHub PAT token`.

#### Root Cause
- You accidentally staged and committed a `.env` file, PEM certificate, private key, or API token.

#### Step-by-Step Remediation
1. **Untrack the sensitive file** from Git without deleting your local copy:
   ```bash
   # Example: removing an accidentally committed .env file from Git tracking
   git rm --cached .env
   ```
2. **Verify `.gitignore`** includes the exclusion so it cannot be committed again:
   ```bash
   echo ".env" >> .gitignore
   ```
3. **Commit the fix and push** to update your Pull Request:
   ```bash
   git add .gitignore
   git commit -m "chore: untrack sensitive .env file and update .gitignore"
   git push origin <your-branch-name>
   ```

> [!CAUTION]
> **CRITICAL: Immediate Credential Rotation Required**  
> Even after removing a sensitive file from Git history, if a live API key, GitHub token, or database credential was pushed to a remote repository, **it is compromised**.  
> You must **immediately revoke and regenerate** the exposed credentials in your cloud console (GitHub Settings, OpenAI Dashboard, Azure Portal, etc.). Never rely solely on deleting the file from Git.

---

## 7. Repository Governance & References

### Code Ownership (`CODEOWNERS`)
Pull request review requirements are automatically enforced by [`.github/CODEOWNERS`](./CODEOWNERS). GitHub requires approval from any listed code owner before merging into protected branches.

| Repository Area | Responsible Reviewers | Role |
|---|---|---|
| **Default (`*`)** | `@OejaSwasthSetu` / `@Prabhat01-Y` | Organization Admin / Repository Maintainer |
| **Frontend (`frontend/`)** | `@OejaSwasthSetu` / `@Prabhat01-Y` | Frontend Code Owners |
| **Backend (`backend/`)** | `@OejaSwasthSetu` / `@Prabhat01-Y` | Backend Code Owners |
| **Governance (`.github/`)** | `@OejaSwasthSetu` & `@Prabhat01-Y` | DevOps & Governance Leads |
| **Documentation (`docs/`)** | `@OejaSwasthSetu` / `@Prabhat01-Y` | Documentation Reviewers |

### Documentation References
For deep-dive architectural documentation, refer to our official guides in the [`docs/`](../docs/) folder:
- **[`BRANCHING_STRATEGY.md`](../docs/BRANCHING_STRATEGY.md)** — Comprehensive branch hierarchy, merge rules, and versioning.
- **[`DEVELOPMENT_WORKFLOW.md`](../docs/DEVELOPMENT_WORKFLOW.md)** — Full developer lifecycle from setup to PR merge.
- **[`RELEASE_PROCESS.md`](../docs/RELEASE_PROCESS.md)** — QA release verification, production deployment, and rollbacks.
- **[`PULL_REQUEST_TEMPLATE.md`](./PULL_REQUEST_TEMPLATE.md)** — Standard checklist and template required for all pull requests.

---

*Last updated: August 2026 | Maintained by the SwasthSetu DevOps Team (`OejaSwasthSetu`)*
