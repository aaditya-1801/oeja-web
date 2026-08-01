. "$PSScriptRoot\Config.ps1"
. "$PSScriptRoot\Logger.ps1"
. "$PSScriptRoot\Helpers.ps1"

$config = Get-ToolkitConfig

Write-Log "Starting Backend..." "INFO"

$BackendPath = Join-Path $PSScriptRoot $config.backend.path

# Pre-flight check: reuse an already-running app if it is healthy.
# This prevents the toolkit from creating a tunnel that points to the wrong app.
$ShouldStartBackend = Assert-PortFree -Port $config.backend.port -ServiceName "Backend"

if (-not $ShouldStartBackend) {
    Write-Log "Skipping backend start because it is already available on port $($config.backend.port)." "INFO"
    return
}

# ── Auto-initialize .env if missing ─────────────────────────────────────────
$envPath = Join-Path $BackendPath ".env"
$envExamplePath = Join-Path $BackendPath ".env.example"
if (-not (Test-Path $envPath) -and (Test-Path $envExamplePath)) {
    Write-Log "Missing backend .env detected: Creating from .env.example..." "WARN"
    Copy-Item $envExamplePath $envPath
}

# ── Auto-install dependencies if node_modules is missing ────────────────────
if (-not (Test-Path (Join-Path $BackendPath "node_modules"))) {
    Write-Log "First run detected: Installing Backend dependencies (this may take a minute)..." "WARN"
    Start-Process -FilePath "npm.cmd" -ArgumentList "install" -WorkingDirectory $BackendPath -Wait -NoNewWindow
}

# ── Auto-seed demo accounts (idempotent) ────────────────────────────────────
if (Test-Path (Join-Path $BackendPath "scripts\seed-demo.mjs")) {
    Write-Log "Ensuring demo accounts are seeded in MongoDB..." "INFO"
    Start-Process -FilePath "npm.cmd" -ArgumentList "run seed" -WorkingDirectory $BackendPath -Wait -NoNewWindow
}

$Runtime.BackendProcess = Start-Process powershell `
    -WorkingDirectory $BackendPath `
    -ArgumentList "-Command", "npm run dev" `
    -WindowStyle Hidden `
    -PassThru

Write-Log "Backend process started (PID: $($Runtime.BackendProcess.Id))." "SUCCESS"