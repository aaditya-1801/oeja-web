# 🚀 OejaSwasthSetu — Release Process

> This document defines the official process for promoting code from development  
> through QA to production, including rollback procedures.

---

## 1. Release Pipeline Overview

OejaSwasthSetu uses a **3-stage release pipeline**:

```
┌──────────────────────────────────────────────────────────────────┐
│  STAGE 1: Development                                            │
│  Branch: dev                                                     │
│  All feature/bugfix PRs merged here                              │
│  Automated CI: validate-pr, branch-name, security, test          │
└─────────────────────────────┬────────────────────────────────────┘
                              │
                              │  PR: dev → rel
                              │  Trigger: Sprint complete / release cut
                              ▼
┌──────────────────────────────────────────────────────────────────┐
│  STAGE 2: QA / Staging (rel)                                     │
│  Branch: rel                                                     │
│  QA team validates on staging environment                        │
│  Manual testing, regression, and sign-off required               │
└─────────────────────────────┬────────────────────────────────────┘
                              │
                              │  PR: rel → main
                              │  Trigger: QA sign-off received
                              ▼
┌──────────────────────────────────────────────────────────────────┐
│  STAGE 3: Production (main)                                      │
│  Branch: main                                                    │
│  Live system — deployed to production environment                │
│  Must remain stable and deployable at all times                  │
└──────────────────────────────────────────────────────────────────┘
```

---

## 2. Stage 1 → Stage 2: Promoting `dev` to `rel`

### When to Promote

Promote `dev → rel` when:
- All planned features/bugfixes for the sprint are merged into `dev`
- All CI checks on `dev` are green
- No known critical bugs remain in `dev`
- The team lead has confirmed the release cut is ready

### Steps

#### 2.1 Verify `dev` is stable

```bash
git checkout dev
git pull origin dev

# Confirm no uncommitted PRs are pending that should be in this release
# Check GitHub: Pull Requests → Open → target: dev
```

#### 2.2 Open the Promotion PR

1. Go to the repository on GitHub
2. Click **"New Pull Request"**
3. Set:
   - **Base**: `rel`
   - **Compare**: `dev`
4. Title format: `release: promote dev → rel for v<version>`  
   Example: `release: promote dev → rel for v1.2.0`
5. Fill in the PR template:
   - **Summary**: List all features/fixes included in this release
   - **Type of Change**: ♻️ Refactor (or use a Release type)
   - **Testing**: Describe what will be tested in QA
6. Request review from the team lead

#### 2.3 CI Validation

The following automated checks will run on the `dev → rel` PR:

| Workflow | Expected Result |
|---|---|
| `validate-pr.yml` | ✅ Passes — `dev → rel` is an allowed flow |
| `branch-name.yml` | ✅ Passes — `dev` is a whitelisted permanent branch |
| `security.yml` | ✅ Must pass — no secrets allowed |
| `test.yml` | ✅ Must pass — structure is healthy |

#### 2.4 Merge

Once CI passes and team lead approves → Merge using **Merge Commit** (not squash) to preserve history.

---

## 3. Stage 2: QA on `rel`

Once `rel` is updated, the QA process begins on the staging environment.

### 3.1 Deploy to Staging

```bash
# Checkout rel locally or trigger staging deployment pipeline
git checkout rel
git pull origin rel
# Deploy to staging server / Docker environment
```

### 3.2 QA Checklist

The QA team must validate:

| Area | Tests |
|---|---|
| **Authentication** | Login, logout, OTP, JWT refresh, session expiry |
| **Patient Flows** | Registration, profile, appointments, AI analysis |
| **Doctor Flows** | Availability, consultations, medical records |
| **Partner Flows** | Dashboard, analytics, partner onboarding |
| **Payments** | Checkout, confirmation, failure handling, refunds |
| **Emergency** | Emergency trigger, alert routing, contact notification |
| **Video Consultations** | Zoom integration, session creation, join/leave |
| **API** | All endpoints return correct status codes and payloads |
| **Security** | Auth-protected routes reject unauthorized requests |
| **Performance** | Page load times are acceptable under normal load |

### 3.3 Bug Tracking During QA

If bugs are found on `rel` during QA:

```bash
# Fix is done on a bugfix branch from dev (not directly on rel)
git checkout dev
git checkout -b bugfix/qa-fix-description

# ... fix the bug ...
git commit -m "fix: resolve issue found in QA"
git push origin bugfix/qa-fix-description

# Open PR: bugfix/* → dev
# After merge to dev, re-promote: dev → rel (repeat Section 2)
```

> ⚠️ **Do NOT commit directly to `rel`.**  
> All fixes must go through `dev` first, then re-promote.

### 3.4 QA Sign-Off

QA is complete when:
- All test cases pass
- No P0 or P1 bugs remain open
- QA lead formally signs off (comment on the next promotion PR)

---

## 4. Stage 2 → Stage 3: Promoting `rel` to `main`

### When to Promote

Promote `rel → main` only when:
- QA sign-off is received from the QA lead
- All CI checks on `rel` are green
- No open critical issues are linked to this release
- Deployment window is confirmed (avoid deploying on Fridays)

### Steps

#### 4.1 Create the Production Release PR

1. Go to the repository on GitHub
2. Click **"New Pull Request"**
3. Set:
   - **Base**: `main`
   - **Compare**: `rel`
4. Title format: `release: promote rel → main for v<version>`  
   Example: `release: promote rel → main for v1.2.0`
5. Fill in the PR template:
   - **Summary**: Final feature list, changelog summary
   - **Testing**: Reference the completed QA checklist
   - **Breaking Changes**: Document any breaking changes

#### 4.2 Required Approvals

The `rel → main` PR requires:
- ✅ All CI checks green
- ✅ QA lead sign-off (comment on the PR)
- ✅ At least 1 code owner approval (enforced by `CODEOWNERS`)

#### 4.3 Merge and Tag

Once approved → Merge using **Merge Commit**.

Immediately after merging, create a version tag:

```bash
git checkout main
git pull origin main
git tag -a v1.2.0 -m "Release v1.2.0 — July 2026"
git push origin v1.2.0
```

#### 4.4 Deploy to Production

```bash
# On your production server or CI/CD deployment pipeline:
git pull origin main
# Restart services as needed
```

---

## 5. Release Versioning

OejaSwasthSetu uses **Semantic Versioning** (`MAJOR.MINOR.PATCH`):

| Version Bump | When to Use | Example |
|---|---|---|
| `PATCH` | Bug fixes, minor improvements | `v1.2.0 → v1.2.1` |
| `MINOR` | New features, backward-compatible | `v1.2.1 → v1.3.0` |
| `MAJOR` | Breaking changes, major redesigns | `v1.3.0 → v2.0.0` |

---

## 6. Rollback Strategy

If a production release is found to be broken **after** merging to `main`:

### Option A — Revert the Merge Commit (Preferred)

```bash
git checkout main
git pull origin main

# Find the merge commit SHA
git log --oneline -10

# Revert the merge commit
git revert -m 1 <merge-commit-sha>
git push origin main
```

This creates a new commit that undoes the release — history is preserved, and the revert itself is recorded.

### Option B — Hotfix Flow

If only a specific part of the release is broken:

```bash
# Create hotfix branch from dev
git checkout dev
git pull origin dev
git checkout -b hotfix/critical-production-fix

# Fix the issue
git commit -m "hotfix: fix critical issue in v1.2.0"
git push origin hotfix/critical-production-fix

# Open PR: hotfix/* → dev
# Merge to dev
# Re-promote: dev → rel → main at the fastest safe pace
```

### Rollback Decision Tree

```
Production issue detected
        │
        ▼
Is the entire release broken?
        │
   YES ─┼─ NO
        │       │
        ▼       ▼
   Revert    Only one
   merge     feature/fix
   commit    is broken?
        │       │
        │       ▼
        │   Create hotfix/* branch
        │   Fix → dev → rel → main
        ▼
   Announce rollback
   to the team
   Open issue to track root cause
```

### Post-Rollback Actions

1. Open a GitHub Issue documenting what went wrong
2. Link the issue to the reverted PR
3. Conduct a brief post-mortem
4. Fix the root cause properly before re-releasing

---

## 7. Release Checklist

Use this checklist before every `rel → main` promotion:

### Pre-Release
- [ ] All sprint features are merged into `dev`
- [ ] `dev → rel` PR is merged and CI is green
- [ ] QA testing is complete on staging
- [ ] QA lead has signed off
- [ ] No P0 or P1 bugs are open
- [ ] `.env.example` is up to date with all new variables
- [ ] `README.md` is updated if needed

### Deployment
- [ ] Deployment window is agreed (avoid Fridays)
- [ ] Production database is backed up
- [ ] Team is available during deployment
- [ ] `rel → main` PR is merged
- [ ] Version tag is created and pushed
- [ ] Production deployment is triggered

### Post-Release
- [ ] Production environment is verified live
- [ ] Key user flows are smoke-tested in production
- [ ] Monitoring/logs show no critical errors
- [ ] GitHub Release is created with changelog
- [ ] Team is notified of successful release

---

*Document Owner: OejaSwasthSetu DevOps Team | Last Updated: July 2026*
