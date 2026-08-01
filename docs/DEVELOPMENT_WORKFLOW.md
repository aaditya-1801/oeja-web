# 🛠️ OejaSwasthSetu — Development Workflow

> This document describes the complete end-to-end workflow every developer must follow —  
> from setting up the repository to getting code merged into the `dev` branch.

---

## 1. Overview

OejaSwasthSetu follows a **PR-only development model**. No code reaches `dev`, `rel`, or `main` without:

1. A properly named branch
2. A complete Pull Request (using the template)
3. All CI checks passing (4 workflows)
4. At least one code owner approval

---

## 2. Initial Repository Setup

### 2.1 Clone the Repository

```bash
git clone https://github.com/OejaSwasthSetu/Oeja-Web-Application.git
cd Oeja-Web-Application
```

### 2.2 Verify Remote

```bash
git remote -v
# Expected output:
# origin  https://github.com/OejaSwasthSetu/Oeja-Web-Application.git (fetch)
# origin  https://github.com/OejaSwasthSetu/Oeja-Web-Application.git (push)
```

### 2.3 Set Up Environment Files

```bash
# Backend
cp backend/.env.example backend/.env
# Fill in your local credentials — never commit the .env file

# Frontend (if applicable)
cp frontend/.env.example frontend/.env
```

### 2.4 Install Dependencies

```bash
# Install root dependencies
npm install

# Install backend dependencies
cd backend && npm install && cd ..

# Install frontend dependencies
cd frontend && npm install && cd ..
```

### 2.5 Start Local Development

```bash
# Start both backend and frontend (see tools/ for platform scripts)
# On Windows:
.\tools\Start-Oeja.ps1
```

---

## 3. Feature Development Lifecycle

### Step 1 — Always Start from an Updated `dev`

Before creating a branch, ensure your local `dev` is current:

```bash
git checkout dev
git pull origin dev
```

> ⚠️ **Never branch from `main` or `rel`.**  
> Always branch from `dev`.

---

### Step 2 — Create a Branch with the Correct Name

```bash
# Pattern: <type>/<description-in-kebab-case>
git checkout -b feature/patient-otp-login
git checkout -b bugfix/payment-timeout-fix
git checkout -b docs/api-documentation-update
git checkout -b refactor/emergency-controller
git checkout -b hotfix/critical-auth-bypass
```

See [BRANCHING_STRATEGY.md](./BRANCHING_STRATEGY.md) for full naming rules.

---

### Step 3 — Make Your Changes

```bash
# Edit your files
# Stage changes
git add .

# Commit with a descriptive message
# Format: <type>: <short description>
git commit -m "feat: add OTP verification for patient login"
git commit -m "fix: resolve payment gateway timeout on slow networks"
git commit -m "docs: update API endpoint documentation for auth routes"
git commit -m "refactor: split emergency controller into service layer"
```

### Commit Message Convention

| Prefix | Use Case |
|---|---|
| `feat:` | New feature |
| `fix:` | Bug fix |
| `hotfix:` | Critical production fix |
| `docs:` | Documentation changes |
| `refactor:` | Code restructuring |
| `chore:` | Build scripts, tooling, dependencies |
| `test:` | Adding or updating tests |
| `style:` | Formatting only — no logic change |

---

### Step 4 — Push Your Branch

```bash
git push origin feature/patient-otp-login
```

---

### Step 5 — Open a Pull Request

1. Go to `https://github.com/OejaSwasthSetu/Oeja-Web-Application`
2. Click **"Compare & pull request"** on your branch
3. **Target branch must be `dev`** — change it if GitHub pre-selects otherwise
4. Fill in **every section** of the PR template — do not leave blanks
5. Add screenshots for any frontend changes
6. Click **"Create Pull Request"**

---

### Step 6 — Wait for CI to Pass

After opening the PR, 4 automated checks run:

| Workflow | What it checks | Must pass? |
|---|---|---|
| `validate-pr.yml` | Is the target branch `dev`? | ✅ Required |
| `branch-name.yml` | Does the branch follow naming rules? | ✅ Required |
| `security.yml` | Are there any committed secrets? | ✅ Required |
| `test.yml` | Is the repo structure healthy? | ✅ Required |

> **All 4 must be green before review is requested.**  
> If any fail, fix the issue on your branch and push again.

---

### Step 7 — Request a Review

Once CI is green:

1. GitHub automatically notifies code owners (defined in `CODEOWNERS`)
2. You may also manually request a specific reviewer
3. Do **not** merge until you have at least **1 approving review**

---

### Step 8 — Address Review Comments

```bash
# Make changes requested by the reviewer
git add .
git commit -m "fix: address reviewer comments on OTP input validation"
git push origin feature/patient-otp-login
# CI reruns automatically on the new push
```

---

### Step 9 — Merge the PR

Once:
- ✅ All CI checks pass
- ✅ At least 1 code owner has approved
- ✅ No outstanding review comments

The reviewer (or you, if self-reviewing is allowed) clicks **"Merge pull request"**.

> **Recommended merge strategy: Squash and Merge**  
> This keeps `dev` history clean — one commit per feature.

---

### Step 10 — Clean Up Your Branch

After merging:

```bash
# Delete remote branch (GitHub may do this automatically if configured)
git push origin --delete feature/patient-otp-login

# Delete local branch
git branch -d feature/patient-otp-login

# Update your local dev
git checkout dev
git pull origin dev
```

---

## 4. Working in Parallel with Other Developers

When multiple developers work simultaneously, keep your branch up to date with `dev` to avoid large merge conflicts.

```bash
# While on your feature branch:
git fetch origin
git rebase origin/dev
# or
git merge origin/dev
```

> Prefer `rebase` for cleaner history, but only rebase **unpublished** commits.  
> If you've already pushed the branch, use `merge` to avoid force-push issues.

---

## 5. Code Review Standards

### As the Author

- Self-review your diff before requesting review
- Ensure all checklist items in the PR template are checked
- Write a clear summary of what changed and why
- Respond to all reviewer comments — do not leave any unresolved
- Do not merge without approval

### As the Reviewer

- Review within **24 hours** of being requested
- Check logic, security, naming, and code style
- Use GitHub's suggestion feature for small fixes
- Approve only when you are confident the code is production-ready
- Leave comments on anything unclear — do not assume

---

## 6. What NOT to Do

| ❌ Prohibited | ✅ Correct Alternative |
|---|---|
| Push directly to `dev`, `rel`, or `main` | Always use a PR |
| Create a branch without a proper prefix | Use `feature/`, `bugfix/`, etc. |
| Commit `.env` files | Add to `.gitignore`, use `.env.example` |
| Leave `console.log` in production code | Remove before committing |
| Merge your own PR without a review | Request at least 1 reviewer |
| Branch from `main` or `rel` | Always branch from `dev` |
| Force-push to a shared branch | Only force-push to your own temporary branches |
| Skip the PR template | Fill every section |

---

## 7. Quick Reference Commands

```bash
# --- Daily Start -------------------------------------------------------
git checkout dev
git pull origin dev
git checkout -b feature/your-task-name

# --- During Development ------------------------------------------------
git add .
git commit -m "feat: description of what you did"
git push origin feature/your-task-name

# --- Keep Branch Updated -----------------------------------------------
git fetch origin
git merge origin/dev   # or: git rebase origin/dev

# --- After PR is Merged ------------------------------------------------
git checkout dev
git pull origin dev
git branch -d feature/your-task-name
git push origin --delete feature/your-task-name
```

---

*Document Owner: OejaSwasthSetu DevOps Team | Last Updated: July 2026*
