# Developer Guide: Server Management and Git Workflow

This guide provides clear instructions on how to manage the local development servers and push your changes to Git.

## 1. Server Management

The server operations are managed using PowerShell scripts located in the `tools` directory. You should run these commands from the root of your project using PowerShell.

### Stop the Server
To stop all running services (frontend, backend, and Cloudflare tunnels), run the following command from the project root:

```powershell
.\tools\Stop-Oeja.ps1
```

### Start the Server
To start the entire environment (backend, tunnels, and frontend), run the following command from the project root:

```powershell
.\tools\Start-Oeja.ps1
```

### Restart the Server
To restart the servers, you just need to stop them and then start them again:

1. First, stop the current environment:
   ```powershell
   .\tools\Stop-Oeja.ps1
   ```
2. Wait for a few seconds to ensure all processes have cleanly terminated.
3. Start the environment again:
   ```powershell
   .\tools\Start-Oeja.ps1
   ```

---

## 2. Git Workflow

When you have made changes to the codebase and want to save and share them, follow these steps in your terminal.

### Step 1: Check the Status
Always check which files have been modified before adding them to ensure you only commit the files you intend to.

```bash
git status
```
*This command lists all modified, new (untracked), and deleted files.*

### Step 2: Add Changes (Stage)
To stage your changes for a commit, use the `git add` command.

To add **all** modified and new files at once:
```bash
git add .
```

Alternatively, to add a **specific** file:
```bash
git add path/to/your/file.js
```

### Step 3: Commit Changes
Commit the staged changes with a short, descriptive message explaining what you modified or added.

```bash
git commit -m "Your descriptive commit message here"
```

### Step 4: Push Changes
Upload your committed changes to the remote repository.

```bash
git push
```
*(Note: If you are pushing a new branch for the first time, Git will prompt you to set the upstream tracking branch using a command like `git push --set-upstream origin your-branch-name`.)*
