<!--
  OejaSwasthSetu — Pull Request Template
  ===================================
  Fill in ALL sections before requesting a review.
  Incomplete PRs will be sent back for revision.
  Delete any section that is genuinely not applicable, with a brief note why.
-->

## 📋 Summary

<!-- Provide a clear and concise description of WHAT this PR does and WHY. -->
<!-- Example: "Adds OTP-based login for patients. Previously only email/password was supported." -->

> 

---

## 🔖 Type of Change

<!-- Check all that apply. -->

- [ ] ✨ **Feature** — New functionality added
- [ ] 🐛 **Bugfix** — Fixes a broken or incorrect behavior
- [ ] 🔥 **Hotfix** — Critical production fix on `main`
- [ ] 📝 **Docs** — Documentation only (no code changes)
- [ ] ♻️ **Refactor** — Code restructuring without behavior change
- [ ] 🔐 **Security** — Security patch or vulnerability fix
- [ ] ⚙️ **Config / CI** — Workflow, environment, or build config change
- [ ] 🧪 **Test** — Adding or updating tests only

---

## 🔗 Related Issue

<!-- Link the GitHub Issue this PR resolves. Use "Closes #123" to auto-close the issue on merge. -->
<!-- If no issue exists, briefly explain why this PR was raised without one. -->

Closes #

---

## 🌿 Branch Information

| Field | Value |
|---|---|
| **Source Branch** | `branch-name-here` |
| **Target Branch** | `dev` / `rel` / `main` |
| **Branch Type** | `feature` / `bugfix` / `hotfix` / `docs` / `refactor` |

---

## ✅ Pre-Merge Checklist

<!-- Check every item before requesting a review. Unchecked items = PR not ready. -->

### Code Quality
- [ ] My code follows the project's existing style and conventions
- [ ] I have reviewed my own diff before requesting review
- [ ] No hardcoded secrets, API keys, or credentials are present
- [ ] No `console.log`, debug statements, or commented-out code left behind
- [ ] All new functions and modules are clearly named and purposeful

### Functionality
- [ ] The feature/fix works as intended
- [ ] I have tested the happy path AND edge cases
- [ ] No existing functionality is broken by this change
- [ ] Error handling is implemented where required

### Documentation
- [ ] Code is self-documenting or has appropriate inline comments
- [ ] `README.md` or relevant docs updated (if behavior changed)
- [ ] Environment variables added to `.env.example` (if new vars added)

### GitHub Hygiene
- [ ] PR title is descriptive and follows the format: `type: short description`
- [ ] PR is targeting the correct branch per branching strategy
- [ ] PR is linked to a relevant Issue (if applicable)
- [ ] Draft PRs are marked as Draft until ready for review

---

## 🧪 Testing Performed

<!-- Describe exactly how you tested this change. Be specific. -->
<!-- Include: steps to reproduce, environment, data used, tools used. -->

### Manual Testing
<!-- Describe the steps you followed manually to verify the change. -->

1. 
2. 
3. 

### Test Environment
| Field | Value |
|---|---|
| **OS** | Windows / Linux / macOS |
| **Node.js Version** | |
| **Browser (if frontend)** | |
| **Database State** | Fresh / Seeded / Production-like |

### Automated Tests
<!-- Did you run any tests? Output? Did they pass? -->

```
# Paste relevant test output here
```

---

## 📸 Screenshots / Screen Recordings

<!-- Required for ALL frontend changes. Optional for backend-only changes. -->
<!-- Drag and drop images directly into this text area. -->

| Before | After |
|---|---|
| _(paste screenshot)_ | _(paste screenshot)_ |

---

## ⚠️ Breaking Changes

<!-- Does this PR break any existing API, behavior, or contract? -->
<!-- If YES — describe what breaks and what the migration path is. -->

- [ ] This PR introduces breaking changes

**Details (if yes):**
> 

---

## 🗒️ Additional Notes for Reviewer

<!-- Anything the reviewer should specifically focus on, known limitations, follow-up tasks, or open questions. -->

> 

---

<!-- 
  ============================================================
  REVIEWER GUIDE (delete this section before submitting)
  ============================================================
  Before approving, verify:
  1. All checklist items are checked
  2. Branch target matches our branching strategy
  3. No secrets or debug code in the diff
  4. Screenshots provided for UI changes
  5. Testing steps are reproducible
  ============================================================
-->
