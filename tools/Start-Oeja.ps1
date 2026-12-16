. "$PSScriptRoot\Runtime.ps1"
. "$PSScriptRoot\Logger.ps1"

$PidStateFile = Join-Path $PSScriptRoot ".oeja-pids.json"

function Save-OejaPidState {
    $PidData = @{
        BackendProcess         = if ($Runtime.BackendProcess) { $Runtime.BackendProcess.Id } else { $null }
        FrontendProcess        = if ($Runtime.FrontendProcess) { $Runtime.FrontendProcess.Id } else { $null }
        BackendTunnel          = if ($Runtime.BackendTunnel) { $Runtime.BackendTunnel.Id } else { $null }
        FrontendTunnel         = if ($Runtime.FrontendTunnel) { $Runtime.FrontendTunnel.Id } else { $null }
        BackendCloudflaredPID  = $Runtime.BackendCloudflaredPID
        FrontendCloudflaredPID = $Runtime.FrontendCloudflaredPID
    }

    $PidData | ConvertTo-Json | Set-Content $PidStateFile -Force
    Write-Log "Process state saved for safe cleanup." "INFO"
}

function Assert-ToolkitReady {
    if ($Runtime.StartupFailed) {
        Save-OejaPidState
        Write-Log "Oeja Dev Environment startup failed: $($Runtime.FailureReason)" "ERROR"
        Write-Log "Run .\tools\Stop-Oeja.ps1 to clean up any partially started services before retrying." "WARN"
        exit 1
    }
}

Write-Log "=========================================" "INFO"
Write-Log "  Oeja Swasth Setu - Dev Toolkit v1.0  " "INFO"
Write-Log "=========================================" "INFO"

# Step 1 — Start Backend
. "$PSScriptRoot\Start-Backend.ps1"
Assert-ToolkitReady

# Step 2 — Wait for Backend to be fully ready
. "$PSScriptRoot\Wait-For-Backend.ps1"
Assert-ToolkitReady

# Step 3 — Create Backend Tunnel + update frontend .env
. "$PSScriptRoot\Start-Tunnel.ps1"
Assert-ToolkitReady

# Step 4 — Start Frontend
. "$PSScriptRoot\Start-Frontend.ps1"
Assert-ToolkitReady

# Step 5 — Wait for Frontend to be ready
. "$PSScriptRoot\Wait-For-Frontend.ps1"
Assert-ToolkitReady

# Step 6 — Create Frontend Tunnel
. "$PSScriptRoot\Start-Frontend-Tunnel.ps1"
Assert-ToolkitReady

# ── Save PIDs to State File ────────────────────────────────────────────────
Save-OejaPidState
# ───────────────────────────────────────────────────────────────────────────

# Step 7 — Display final URLs
Write-Host ""
Write-Host "=========================================" -ForegroundColor Cyan
Write-Host "   Oeja Dev Environment Ready!          " -ForegroundColor Green
Write-Host "=========================================" -ForegroundColor Cyan
Write-Host "  Frontend  : $($Runtime.FrontendUrl)" -ForegroundColor Yellow
Write-Host "  Backend   : $($Runtime.BackendUrl)" -ForegroundColor Yellow
Write-Host "=========================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "  Share the Frontend URL with your team." -ForegroundColor Green
Write-Host ""

Write-Log "Oeja Dev Environment is fully up and running." "SUCCESS"