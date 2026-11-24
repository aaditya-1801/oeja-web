# OejaSwasthSetu
Healthcare platform

> A digital health platform connecting patients, doctors, and healthcare partners.

## Runtime support

Node.js 22 is the minimum supported version. Node.js 24 is the local development default; production should use Node.js 24 or 26. Node.js 18 and 20 are no longer supported. CI tests Node.js 22, 24, and 26.

---

## 🏗️ Repository Structure

```
Oeja-Web-Application/
│
├── backend/                 # Node.js / Express API server
├── frontend/                # React frontend application
├── tools/                   # Developer tooling and scripts
├── docs/                    # Project documentation
│   ├── BRANCHING_STRATEGY.md
│   ├── DEVELOPMENT_WORKFLOW.md
│   └── RELEASE_PROCESS.md
├── .github/                 # GitHub governance configuration
│   ├── CODEOWNERS
│   ├── PULL_REQUEST_TEMPLATE.md
│   ├── README.md
│   └── workflows/
│       ├── validate-pr.yml
│       ├── branch-name.yml
│       ├── security.yml
│       └── test.yml
├── .env.example             # Environment variable template
└── docker-compose.yml       # Local container orchestration
```

---

## 🌿 Branch Strategy

| Branch | Purpose | Accepts PRs From |
|---|---|---|
| `main` | Production | `rel` only |
| `rel` | QA / Staging | `dev` only |
| `dev` | Active Development | `feature/*`, `bugfix/*`, `hotfix/*`, `docs/*`, `refactor/*` |

**Allowed flow:** `feature/* → dev → rel → main`

See [docs/BRANCHING_STRATEGY.md](./docs/BRANCHING_STRATEGY.md) for complete rules.

---

## ⚙️ GitHub Actions Workflows

| Workflow | Trigger | Purpose |
|---|---|---|
| `validate-pr.yml` | Every PR | Blocks PRs targeting wrong branches |
| `branch-name.yml` | Every PR | Rejects non-standard branch names |
| `security.yml` | Push + PR | Scans for committed secrets and credentials |
| `test.yml` | Push + PR | Project health and structure validation |

---

## 📖 Documentation

| Document | Description |
|---|---|
| [BRANCHING_STRATEGY.md](./docs/BRANCHING_STRATEGY.md) | Branch hierarchy, naming rules, merge policies |
| [DEVELOPMENT_WORKFLOW.md](./docs/DEVELOPMENT_WORKFLOW.md) | End-to-end developer guide from setup to PR merge |
| [RELEASE_PROCESS.md](./docs/RELEASE_PROCESS.md) | QA, production release, rollback strategy |
| [.github/README.md](./.github/README.md) | Governance overview and contribution rules |

---

## 🤝 Contributing

1. **Branch** from `dev` using a valid prefix:
   ```bash
   git checkout dev && git pull origin dev
   git checkout -b feature/your-feature-name
   ```

2. **Commit** with a descriptive message:
   ```bash
   git commit -m "feat: description of what you did"
   ```

3. **Push** and open a PR targeting `dev`:
   ```bash
   git push origin feature/your-feature-name
   ```

4. Fill in the **PR template** completely, wait for CI to pass, then request a review.

See [docs/DEVELOPMENT_WORKFLOW.md](./docs/DEVELOPMENT_WORKFLOW.md) for the full guide.

---

## 🔐 Security

- Never commit `.env` files — use `.env.example` as the template
- The `security.yml` workflow scans every push for secrets
- Report vulnerabilities privately to the repository administrators

---

## 📋 Quick Reference

```bash
# Clone
git clone https://github.com/OejaSwasthSetu/Oeja-Web-Application.git

# Setup
cp backend/.env.example backend/.env
cd backend && npm install
cd ../frontend && npm install

# Start (Windows)
.\tools\Start-Oeja.ps1
```

---

*OejaSwasthSetu — Oeja Health Technologies | Repository maintained by the OejaSwasthSetu DevOps Team*
