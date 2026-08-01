# OejaSwasthSetu Repository Git & Branching Rules

## 1. Strict PR-Only Workflow (No Direct Pushes to Core Branches)
- **NEVER** commit directly to `dev`, `rel`, or `main`.
- **NEVER** push directly to `dev`, `rel`, or `main`.
- All code changes, bug fixes, refactoring, and documentation updates **MUST** be introduced via a Pull Request targeting `dev`.

## 2. Mandatory Compliant Branch Prefixes
- Before starting any coding or documentation task, branch off the latest `dev` (`git checkout -b <prefix>/<descriptive-name> dev`).
- The branch name **must** use one of the following CI-approved prefixes:
  - `feature/*` — New functionality or user stories
  - `bugfix/*` — Bug fixes during active development
  - `hotfix/*` — Urgent staging or production fixes
  - `refactor/*` — Architectural or code cleanup without feature changes
  - `docs/*` — Documentation changes
  - `chore/*` — Tooling, scripts, dependencies, or configuration

## 3. Safe Staging & Pull Request Promotion
- Never use `git add .` or wildcard staging that could stage untracked `.env` files, secrets, or log files. Always stage files explicitly (`git add <path>`).
- Confirm that `.env` files and `node_modules` remain untracked and excluded from commits.
- After committing, push the topic branch to remote origin (`git push -u origin <branch-name>`) and provide the user with the link to open a Pull Request to `dev`.
