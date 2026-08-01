# OejaSwasthSetu — DevOps & CI/CD Workflow Guide

This guide documents the automated CI/CD pipelines, branching strategy, security enforcement, and Git workflow for the **OejaSwasthSetu** web application repository (`OejaSwasthSetu/Oeja-Web-Application`).

---

## 1. Branching Strategy & Promotion Flow

Our repository enforces a **strict promotional branching model** to ensure code quality, security, and stability from development to production release.

```mermaid
graph LR
    subgraph Topic Branches
        F[feature/*]
        B[bugfix/*]
        H[hotfix/*]
        D[docs/*]
        R[refactor/*]
        RV[revert/*]
    end

    DEV[dev<br/>Development]
    REL[rel<br/>Staging / RC]
    MAIN[main<br/>Production]

    F -->|PR Only| DEV
    B -->|PR Only| DEV
    H -->|PR Only| DEV
    D -->|PR Only| DEV
    R -->|PR Only| DEV
    RV -->|PR Only| DEV

    DEV -->|Release PR| REL
    REL -->|Production PR| MAIN
```

### Core Branches
| Branch | Role | Allowed Source Branches | Description |
| :--- | :--- | :--- | :--- |
| **`main`** | Production | `rel` only | Stable production release branch. Direct pushes and non-`rel` PRs are blocked. |
| **`rel`** | Staging / Release Candidate | `dev` only | Pre-production testing and QA. Only accepts release PRs from `dev`. |
| **`dev`** | Integration / Development | `feature/*`, `bugfix/*`, `hotfix/*`, `docs/*`, `refactor/*`, `revert/*` | Main active development branch where feature work is integrated. |

### Supporting Branch Prefixes
Every branch created in this repository **must** start with one of the following prefixes (enforced by automated CI):
- `feature/*` — New functionality or user stories
- `bugfix/*` — Bug fixes during active development
- `hotfix/*` — Urgent fixes
- `refactor/*` — Architectural or code cleanup without feature changes
- `docs/*` — Documentation changes
- `chore/*` — Tooling, dependency updates, or configuration
- `release/*` — Release preparation branches
- `revert/*` & `revert-*` — Reverting previous commits or PRs (`revert-*` is allowed for GitHub UI auto-reverts)

---

## 2. CI/CD Automated Pipelines (`.github/workflows`)

Our CI/CD pipelines automatically validate branch names, enforce PR promotion paths, and scan for security vulnerabilities on every push and pull request.

```mermaid
flowchart TD
    A[Git Push / Create Branch] --> B[Validate Branch Name CI]
    A --> C[PR Created / Updated]
    C --> D[Validate Pull Request CI]
    C --> E[Repository Security Scan CI]

    B -->|Valid Prefix| OK1[✅ Pass]
    B -->|Invalid Name| ERR1[❌ Fail Build]

    D -->|Valid Promotion Path| OK2[✅ Pass]
    D -->|Invalid PR Target| ERR2[❌ Reject PR]

    E -->|No Secrets / Keys| OK3[✅ Pass]
    E -->|Secret or .env Detected| ERR3[❌ Block PR]
```

### 1. Branch Name Validator ([`branch-name.yml`](./workflows/branch-name.yml))
- **Trigger**: Every pull request event (`on: pull_request`).
- **Validation**: Checks that the branch name matches allowed regex prefixes (`feature/`, `bugfix/`, `hotfix/`, `refactor/`, `docs/`, `revert/`, `revert-*`, or core branches `dev`, `rel`, `main`).
- **Result**: Fails CI immediately if a branch is created with an arbitrary or unstructured name.

### 2. Pull Request Flow Validator ([`validate-pr.yml`](./workflows/validate-pr.yml))
- **Trigger**: `pull_request` (`opened`, `edited`, `synchronize`, `reopened`).
- **Validation**: Enforces strict promotional paths:
  - `feature/*`, `bugfix/*`, `hotfix/*`, `docs/*`, `refactor/*`, `revert/*` → **must target `dev`**
  - `dev` → **must target `rel`**
  - `rel` → **must target `main`**
- **Result**: Any cross-environment PR (e.g., `feature/login` directly to `main` or `rel`) is rejected by GitHub Actions.

### 3. Repository Security Scanner ([`security.yml`](./workflows/security.yml))
- **Trigger**: `push` and `pull_request` targeting `dev`, `rel`, `main`.
- **Validation**: Scans all repository files (excluding `.git`, `.github`, `node_modules`, `dist`, `build`) for leaked secrets and sensitive files:
  - Accidentally committed `.env` files
  - Private SSH / RSA / EC Keys (`BEGIN RSA PRIVATE KEY`, etc.)
  - GitHub Personal Access Tokens (`ghp_`, `gho_`, etc.)
  - Azure Storage Connection Strings
  - OpenAI API Keys (`sk-...`)
  - AWS Access Keys & Service Account Credentials
- **Result**: Fails the security check and flags the PR if any credential or `.env` file is detected.

### 4. Project Health Check ([`test.yml`](./workflows/test.yml))
- **Trigger**: `push` and `pull_request` targeting `dev`, `rel`, `main`.
- **Validation**: Confirms GitHub Actions runner operational status, Node.js 20 setup, presence of required project paths (`backend/`, `frontend/`, `package.json`, `.gitignore`, `.env.example`, `CODEOWNERS`, `PULL_REQUEST_TEMPLATE.md`), root `package.json` JSON validity, and critical `.gitignore` exclusions.
- **Result**: Fails and blocks pipeline if repository structure is incomplete or `package.json` is corrupted.

---

## 3. Standard CI/CD Developer Workflow

### Step 1: Start from the latest `dev` branch
Always branch off the latest `dev` branch before starting work:
```bash
git checkout dev
git pull origin dev
```

### Step 2: Create a compliant topic branch
Use an allowed prefix (`feature/`, `bugfix/`, `hotfix/`, `refactor/`, `docs/`, `chore/`):
```bash
git checkout -b feature/doctor-onboarding-ui dev
```

### Step 3: Write code & test locally
Make sure your changes build and run cleanly locally before committing:
```bash
# Check status and staged files
git status

# Add files (avoid `git add .` to prevent staging .env or secrets)
git add frontend/src/components/ backend/src/controllers/

# Commit with a clear descriptive message
git commit -m "feat: implement doctor basic info and document upload steps"
```

### Step 4: Keep your branch up to date with `dev`
If other developers merged changes into `dev`, update your branch before pushing:
```bash
git fetch origin
git rebase origin/dev
# Or if you prefer merging:
# git merge origin/dev
```

### Step 5: Push your branch to remote
```bash
git push -u origin feature/doctor-onboarding-ui
```

### Step 6: Open a Pull Request to `dev`
1. On GitHub, open a Pull Request from `feature/doctor-onboarding-ui` → `dev`.
2. Fill out all sections in the **Pull Request Template** ([`PULL_REQUEST_TEMPLATE.md`](./PULL_REQUEST_TEMPLATE.md)).
3. **Code Owners** ([`CODEOWNERS`](./CODEOWNERS)) are automatically requested for review.
4. Confirm that all automated GitHub Actions checks pass:
   - ✅ **Validate Branch Name**
   - ✅ **Validate Pull Request**
   - ✅ **Repository Security Scan**
   - ✅ **Project Health Check**

---

## 4. Release Promotion Flow (`dev` → `rel` → `main`)

### Promoting to Staging (`rel`)
When a milestone or sprint is ready for QA/testing:
```bash
# 1. Ensure dev is up to date
git checkout dev
git pull origin dev

# 2. Push or create a Pull Request from `dev` -> `rel` on GitHub
```
*The `Validate Pull Request` check will verify `dev -> rel` and allow the PR.*

### Promoting to Production (`main`)
Once QA is signed off on `rel`:
```bash
# 1. Open a Pull Request from `rel` -> `main` on GitHub
```
*The `Validate Pull Request` check will verify `rel -> main` and allow the production release.*

---

## 5. Essential Git Commands Cheat Sheet

| Task | Command |
| :--- | :--- |
| **Switch to `dev` & update** | `git checkout dev && git pull origin dev` |
| **Create a valid feature branch** | `git checkout -b feature/<name> dev` |
| **Create a bugfix branch** | `git checkout -b bugfix/<name> dev` |
| **Check repository status** | `git status` |
| **Stage specific files** | `git add <filepath>` |
| **Commit changes** | `git commit -m "type: description"` |
| **Push new branch & set upstream** | `git push -u origin feature/<name>` |
| **Rebase feature branch on `dev`** | `git fetch origin && git rebase origin/dev` |
| **View branch history** | `git log --oneline -n 10` |
| **Check remote branches** | `git branch -a` |
| **Delete local merged branch** | `git branch -d feature/<name>` |

---

## 6. What to Do If a CI/CD Check Fails

1. **`❌ Invalid branch name`**
   - **Reason**: Your branch does not start with an allowed prefix.
   - **Fix**: Rename your local branch and push again:
     ```bash
     git branch -m feature/my-correct-branch-name
     git push origin -u feature/my-correct-branch-name
     ```
2. **`❌ Invalid Pull Request!`**
   - **Reason**: You opened a PR targeting the wrong base branch (e.g., `feature/...` → `main`).
   - **Fix**: Edit the Pull Request on GitHub and change the target base branch to **`dev`**.
3. **`::error::.env file detected` / Security Scan Failure**
   - **Reason**: A `.env` file, private key, or secret token was committed.
   - **Fix**:
     ```bash
     # Remove the .env file from git tracking without deleting it locally
     git rm --cached .env
     git commit -m "chore: remove untracked .env file"
     git push origin <your-branch>
     ```
