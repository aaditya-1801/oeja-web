function Test-Port {

    param(
        [int]$Port
    )

    $Connection = Get-NetTCPConnection -LocalPort $Port -ErrorAction SilentlyContinue

    return ($null -ne $Connection)
}

function Wait-UntilPortAvailable {

    param(
        [int]$Port
    )

    while (!(Test-Port $Port)) {

        Start-Sleep -Milliseconds 500

    }
}

function Open-Browser {

    param(
        [string]$Url
    )

    Start-Process $Url
}

# ── Pre-flight Port Check ───────────────────────────────────────────────────
# Verifies that a port is FREE before we try to start a service on it.
# If the port is already occupied by another process (not ours), logs an
# actionable error message and exits — preventing the toolkit from creating
# a tunnel that points to the wrong application.

function Assert-PortFree {

    param(
        [int]$Port,
        [string]$ServiceName
    )

    $Connection = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue

    if ($null -ne $Connection) {

        try {
            $HealthUrl = "http://localhost:$Port/"
            $Response = Invoke-WebRequest -Uri $HealthUrl -UseBasicParsing -TimeoutSec 2 -ErrorAction Stop
            if ($Response.StatusCode -lt 500) {
                Write-Log "$ServiceName is already running on port $Port." "SUCCESS"
                return $false
            }
        } catch {
            # fall through to the conflict error below
        }

        $OwnerPID  = $Connection.OwningProcess | Select-Object -First 1
        $OwnerProc = Get-Process -Id $OwnerPID -ErrorAction SilentlyContinue
        $OwnerName = if ($OwnerProc) { $OwnerProc.Name } else { "unknown" }

        Write-Log "Port $Port is already in use by '$OwnerName' (PID: $OwnerPID)." "ERROR"
        Write-Log "Stop that process before starting $ServiceName, or change the port in config.json." "ERROR"
        throw "Port conflict detected. Aborting startup."
    }

    return $true
}