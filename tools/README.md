# Oeja Swasth Setu - Development Toolkit (Version 1)

## Overview

This toolkit is being developed as an internal automation framework for the Oeja Swasth Setu project.

The purpose of this toolkit is to automate the complete local development workflow so that developers do not have to manually start applications, create Cloudflare tunnels, update environment variables, or manage development processes.

This toolkit is intended ONLY for development.

Production deployment will be designed separately.

---

# Current Status

Project Status

Version: 1.0

Architecture Status:

- Logger Module ✔
- Configuration Module ✔
- Environment Module ✔
- Backend Starter ✔
- Frontend Starter ✔
- Backend Wait Module ✔
- Frontend Wait Module ✔
- Tunnel Module ✔ (Initial Version)
- Runtime Module ✔
- Stop Module ✔

Testing:
Pending

Documentation:
In Progress

---

# Important Rule

This project follows a strict rule.

DO NOT redesign the architecture while Version 1 is under development.

The first objective is to complete Version 1 from start to finish.

After Version 1 is completed and tested, architectural improvements may be discussed.

No AI or developer should:

- Replace PowerShell with another technology.
- Convert the toolkit to Node.js.
- Change folder structure.
- Add new architecture.
- Introduce new design patterns.

Until Version 1 is complete.

---

# Goal of Version 1

One command should perform the complete development setup.

Example

Start-Oeja.ps1

should automatically perform:

1. Start Backend
2. Wait until Backend is ready
3. Start Frontend
4. Wait until Frontend is ready
5. Create Backend Cloudflare Tunnel
6. Capture Backend Tunnel URL
7. Update Frontend API URL
8. Create Frontend Tunnel
9. Capture Frontend Tunnel URL
10. Display URLs
11. Log all actions

No manual work should be required.

---

# Folder Structure

```
OejaSwasthSetu/

│
├── frontend/
│
├── backend/
│
├── logs/
│
└── tools/
    │
    ├── Config.ps1
    ├── Logger.ps1
    ├── Helpers.ps1
    ├── Runtime.ps1
    ├── Update-Env.ps1
    │
    ├── Start-Backend.ps1
    ├── Wait-For-Backend.ps1
    ├── Start-Frontend.ps1
    ├── Wait-For-Frontend.ps1
    ├── Start-Tunnel.ps1
    │
    ├── Start-Oeja.ps1
    ├── Stop-Oeja.ps1
    │
    ├── config.json
    └── README.md
```

---

# Architecture

```
                     Start-Oeja.ps1
                             │
                             ▼
                  Start-Backend.ps1
                             │
                             ▼
               Wait-For-Backend.ps1
                             │
                             ▼
                 Start-Frontend.ps1
                             │
                             ▼
              Wait-For-Frontend.ps1
                             │
                             ▼
                  Start-Tunnel.ps1
                             │
              ┌──────────────┴──────────────┐
              ▼                             ▼
      Backend Tunnel                Frontend Tunnel
              │                             │
              ▼                             ▼
     Update-Env.ps1                 Runtime.ps1
              │
              ▼
          Logger.ps1
```

---

# Module Responsibilities

## Config.ps1

Responsible for

- Reading config.json
- Returning configuration object
- No hardcoded paths inside other scripts

---

## config.json

Stores all configurable values.

Examples

- frontend path
- backend path
- frontend port
- backend port
- environment file
- tunnel information

No script should hardcode these values.

---

## Logger.ps1

Responsible for

- Logging messages
- Creating log files
- Timestamping entries
- Writing console output

All scripts must use Logger.ps1.

---

## Helpers.ps1

Utility functions.

Examples

- Test-Port
- Wait-UntilPortAvailable
- Open-Browser

No business logic should exist here.

---

## Runtime.ps1

Stores runtime-only information.

Examples

Backend URL

Frontend URL

Backend Process

Frontend Process

Tunnel Processes

No permanent configuration should be stored here.

---

## Update-Env.ps1

Responsible for

- Backup .env
- Update API URL
- Restore .env

No other script should edit environment files.

---

## Start-Backend.ps1

Responsible only for

Starting backend server.

No waiting logic.

No tunnel logic.

---

## Wait-For-Backend.ps1

Waits until backend port becomes available.

Does not start backend.

---

## Start-Frontend.ps1

Responsible only for

Starting Vite.

---

## Wait-For-Frontend.ps1

Waits until frontend becomes available.

---

## Start-Tunnel.ps1

Responsible for

Creating Cloudflare tunnels

Capturing URLs

Updating Runtime

Calling Update-Env.ps1

Saving tunnel information

Nothing else.

---

## Start-Oeja.ps1

Main entry point.

Responsible for orchestrating every module.

Should never contain implementation logic.

Only call modules.

---

## Stop-Oeja.ps1

Responsible for

Stopping

Node

Cloudflared

Restoring environment

Cleaning runtime

---

# Logging Strategy

Every operation should be logged.

Example

```
2026-07-10 08:00:00 [INFO] Starting Backend

2026-07-10 08:00:04 [SUCCESS] Backend Started

2026-07-10 08:00:10 [INFO] Creating Backend Tunnel

2026-07-10 08:00:15 [SUCCESS] Tunnel Created
```

Logs are stored inside

```
logs/
```

One file per day.

---

# Configuration Strategy

All configurable values belong inside

```
config.json
```

Never hardcode

- Ports
- Paths
- URLs

inside PowerShell scripts.

---

# Cloudflare Tunnel Strategy

Version 1 uses

Cloudflare Quick Tunnel

Example

```
https://xxxx.trycloudflare.com
```

Temporary URLs are acceptable.

Support for permanent tunnels will be designed in Version 2.

---

# Environment Strategy

Frontend API URL should never be manually edited.

Toolkit should automatically

Backup

↓

Update

↓

Restore

environment files.

---

# Version 1 Principles

Single Responsibility

Every PowerShell file performs only one job.

Modular

Every module should be reusable.

Configuration Driven

Everything configurable belongs inside config.json.

Logging First

Every important action should be logged.

Automation First

Developer should not manually perform repetitive work.

---

# Version 1 Scope

Included

✔ Local Backend

✔ Local Frontend

✔ Cloudflare Quick Tunnel

✔ Logging

✔ Environment Update

✔ Runtime Management

✔ One-click Startup

✔ One-click Stop

Not Included

Azure

Docker

Permanent Cloudflare Tunnel

Windows Service

CI/CD

Production Deployment

Authentication

Monitoring

These belong to Version 2.

---

# Future Versions

Version 2

Permanent Cloudflare Tunnel

Custom Domain

Automatic Tunnel Recovery

Runtime Dashboard

Health Monitoring

Windows Service

Version 3

Azure Deployment

Production Mode

Docker

CI/CD

Multi-developer Support

---

# Development Rule

Complete Version 1.

Test Version 1.

Document Version 1.

Only then discuss improvements.

No architectural changes are allowed before Version 1 is finished.

This ensures stability and avoids unnecessary redesign during active development.