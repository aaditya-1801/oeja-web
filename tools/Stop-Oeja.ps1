. "$PSScriptRoot\Logger.ps1"
. "$PSScriptRoot\Update-Env.ps1"

Write-Log "=========================================" "INFO"
Write-Log "  Stopping Oeja Dev Environment...      " "INFO"
Write-Log "=========================================" "INFO"

$PidStateFile = Join-Path $PSScriptRoot ".oeja-pids.json"

# Helper to kill a specific process ID silently
function Kill-ProcessId {
    param([int]$Id)
    if ($Id -gt 0) {
        $Proc = Get-Process -Id $Id -ErrorAction SilentlyContinue
        if ($Proc) {
            # Use taskkill /T to kill the process AND all its child processes (e.g., node.exe)
            taskkill /F /T /PID $Id 2>&1 | Out-Null
            return $true
        }
    }
    return $false
}

if (Test-Path $PidStateFile) {
    # ── Safe targeted shutdown (using saved PIDs) ─────────────────────────
    Write-Log "Found PID state file. Performing targeted safe shutdown..." "INFO"
    $PidData = Get-Content $PidStateFile | ConvertFrom-Json

    $KilledNode = 0
    $KilledTunnel = 0

    # Kill Node.js wrapper processes (npm run dev)
    if (Kill-ProcessId -Id $PidData.BackendProcess) { $KilledNode++ }
    if (Kill-ProcessId -Id $PidData.FrontendProcess) { $KilledNode++ }

    # Kill Cloudflared wrapper processes (cmd.exe)
    if (Kill-ProcessId -Id $PidData.BackendTunnel) { $KilledTunnel++ }
    if (Kill-ProcessId -Id $PidData.FrontendTunnel) { $KilledTunnel++ }

    # Kill actual Cloudflared.exe processes
    if (Kill-ProcessId -Id $PidData.BackendCloudflaredPID) { $KilledTunnel++ }
    if (Kill-ProcessId -Id $PidData.FrontendCloudflaredPID) { $KilledTunnel++ }

    Write-Log "Stopped $KilledNode node/wrapper process(es)." "SUCCESS"
    Write-Log "Stopped $KilledTunnel tunnel process(es)." "SUCCESS"

    Remove-Item $PidStateFile -Force
    Write-Log "Cleared PID state file." "INFO"

} else {
    # ── Fallback shutdown (kill all by name) ──────────────────────────────
    Write-Log "WARNING: .oeja-pids.json not found." "WARN"
    Write-Log "Falling back to killing ALL node and cloudflared processes on the machine." "WARN"

    $NodeProcs = Get-Process node -ErrorAction SilentlyContinue
    if ($NodeProcs) {
        $NodeProcs | Stop-Process -Force
        Write-Log "All Node processes stopped." "SUCCESS"
    } else {
        Write-Log "No Node processes found." "INFO"
    }

    $CloudflaredProcs = Get-Process cloudflared -ErrorAction SilentlyContinue
    if ($CloudflaredProcs) {
        $CloudflaredProcs | Stop-Process -Force
        Write-Log "All Cloudflared processes stopped." "SUCCESS"
    } else {
        Write-Log "No Cloudflare tunnel processes found." "INFO"
    }
}

# Restore frontend .env from backup
Restore-Env

Write-Log "=========================================" "INFO"
Write-Log "  Oeja Dev Environment Stopped.         " "INFO"
Write-Log "=========================================" "INFO"