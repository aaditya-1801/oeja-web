# 🌿 SwasthSetu — Branching Strategy

> This document defines the official branch hierarchy, naming conventions, merge rules,  
> and governance policies for the **SwasthSetu** repository.  
> All contributors must follow these rules without exception.

---

## 1. Branch Hierarchy

SwasthSetu uses a **3-tier permanent branch model** inspired by GitFlow, adapted for a healthcare platform with strict QA and production controls.

```
┌─────────────────────────────────────────────────────────┐
│                        main                             │
│              Production — always deployable             │
└────────────────────────┬────────────────────────────────┘
                         │  Only from: rel
                         ▼
┌─────────────────────────────────────────────────────────┐
│                        rel                              │
│              QA / Staging — release candidate           │
└────────────────────────┬────────────────────────────────┘
                         │  Only from: dev
                         ▼
┌─────────────────────────────────────────────────────────┐
│                        dev                              │
│         Active Development — integration branch         │
└────────────────────────┬────────────────────────────────┘
                         │  Only from: feature/*, bugfix/*,
                         │            hotfix/*, docs/*, refactor/*
                         ▼
┌─────────────────────────────────────────────────────────┐
│         Temporary Branches (created per task)           │
│   feature/*  │  bugfix/*  │  hotfix/*                   │
│   docs/*     │  refactor/*                              │
└─────────────────────────────────────────────────────────┘
```

---

## 2. Permanent Branches

These branches **always exist** and are **never deleted**.

| Branch | Purpose | Direct Push | Who Merges Into It |
|---|---|---|---|
| `main` | Production — live system | ❌ Forbidden | Only `rel` via PR |
| `rel` | QA / Staging — release candidate | ❌ Forbidden | Only `dev` via PR |
| `dev` | Active development — integration | ❌ Forbidden | Temporary branches via PR |

> **Direct pushes to `main`, `rel`, and `dev` are forbidden.**  
> All changes must arrive via Pull Request only.

---

## 3. Temporary Branches

Temporary branches are **created by developers for a single task** and deleted after merging.

| Prefix | Use Case | Merges Into | Lifetime |
|---|---|---|---|
| `feature/` | New functionality | `dev` | Until feature is merged |
| `bugfix/` | Fixing a bug found in dev/rel | `dev` | Until fix is merged |
| `hotfix/` | Emergency fix — critical bug | `dev` | Until fix is merged |
| `docs/` | Documentation-only changes | `dev` | Until docs are merged |
| `refactor/` | Code restructuring (no behavior change) | `dev` | Until refactor is merged |

---

## 4. Branch Naming Convention

### Format

```
<type>/<short-description-in-kebab-case>
```

### Rules

- Use **lowercase only** — no uppercase letters
- Use **hyphens** as word separators — no underscores or spaces
- Keep the description **short and meaningful** (3–6 words)
- Must start with one of the 5 approved prefixes
- The suffix after the prefix must be **non-empty**

### Valid Examples ✅

```bash
feature/patient-otp-login
feature/doctor-availability-calendar
feature/zoom-video-consultation

bugfix/payment-timeout-fix
bugfix/jwt-refresh-token-expiry
bugfix/emergency-contact-validation

hotfix/critical-auth-bypass
hotfix/twilio-sms-null-crash

docs/api-endpoint-documentation
docs/deployment-guide-update

refactor/emergency-controller-cleanup
refactor/ai-analysis-service-split
```

### Invalid Examples ❌

```bash
wip/something               ← invalid prefix
my-feature-branch           ← no prefix
FEATURE/login               ← uppercase
feature_login               ← underscore instead of slash
feature/                    ← empty suffix
fix-stuff                   ← no prefix
test123                     ← no prefix, not meaningful
Feature/login               ← mixed case
```

> Invalid branch names are **automatically rejected** by the `branch-name.yml` workflow when a PR is opened.

---

## 5. Allowed Merge Flow (PR Rules)

| Source Branch | Target Branch | Allowed | CI Enforcement |
|---|---|---|---|
| `feature/*` | `dev` | ✅ Yes | `validate-pr.yml` passes |
| `bugfix/*` | `dev` | ✅ Yes | `validate-pr.yml` passes |
| `hotfix/*` | `dev` | ✅ Yes | `validate-pr.yml` passes |
| `docs/*` | `dev` | ✅ Yes | `validate-pr.yml` passes |
| `refactor/*` | `dev` | ✅ Yes | `validate-pr.yml` passes |
| `dev` | `rel` | ✅ Yes | `validate-pr.yml` passes |
| `rel` | `main` | ✅ Yes | `validate-pr.yml` passes |
| `feature/*` | `rel` | ❌ No | `validate-pr.yml` **FAILS** |
| `feature/*` | `main` | ❌ No | `validate-pr.yml` **FAILS** |
| `bugfix/*` | `rel` | ❌ No | `validate-pr.yml` **FAILS** |
| `bugfix/*` | `main` | ❌ No | `validate-pr.yml` **FAILS** |
| `dev` | `main` | ❌ No | `validate-pr.yml` **FAILS** |
| `rel` | `dev` | ❌ No | `validate-pr.yml` **FAILS** |
| Any other | Anywhere | ❌ No | `validate-pr.yml` **FAILS** |

> The `validate-pr.yml` GitHub Actions workflow enforces this table on **every PR automatically**.  
> It cannot be bypassed without admin override.

---

## 6. Visual Merge Flow

```
[feature/my-feature]
        │
        │  PR: feature/* → dev
        ▼
      [dev]  ──────────────────────── Active development / integration
        │
        │  PR: dev → rel  (after sprint completion / release cut)
        ▼
      [rel]  ──────────────────────── QA / Staging testing
        │
        │  PR: rel → main  (after QA sign-off)
        ▼
      [main] ──────────────────────── Production deployment
```

---

## 7. Hotfix Special Case

A hotfix is a critical production bug that must be fixed immediately. Despite the urgency:

1. Create a `hotfix/` branch **from `dev`** (not from `main`)
2. Fix the issue on the `hotfix/` branch
3. Open a PR: `hotfix/* → dev`
4. After merge to `dev`, promote through the normal `dev → rel → main` flow
5. Do **not** bypass QA — even for hotfixes

> We do not support direct `hotfix → main` to preserve stability and audit history.

---

## 8. Branch Lifecycle

```
1. Developer creates branch:
   git checkout -b feature/my-feature

2. Developer pushes and opens PR → dev

3. CI validates:
   - branch-name.yml  (name is valid?)
   - validate-pr.yml  (target is dev?)
   - security.yml     (no secrets?)
   - test.yml         (repo is healthy?)

4. Code owner reviews and approves

5. PR is merged (squash merge recommended)

6. Developer deletes the branch:
   git branch -d feature/my-feature
   git push origin --delete feature/my-feature
```

---

## 9. Enforcement Summary

| Rule | Enforced By |
|---|---|
| Branch naming convention | `branch-name.yml` (CI) |
| PR target validation | `validate-pr.yml` (CI) |
| Code owner review | `CODEOWNERS` + Branch Protection |
| No direct push to permanent branches | GitHub Branch Protection Rules |
| No secrets committed | `security.yml` (CI) |

---

*Document Owner: SwasthSetu DevOps Team | Last Updated: July 2026*
