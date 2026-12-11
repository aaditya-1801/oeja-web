$Runtime = @{

    BackendUrl  = ""
    FrontendUrl = ""

    # Powershell.exe wrapper processes (what Start-Process returns)
    BackendProcess  = $null
    FrontendProcess = $null

    # cmd.exe wrapper processes for cloudflared (Start-CloudflaredTunnel returns)
    BackendTunnel  = $null
    FrontendTunnel = $null

    # Actual cloudflared.exe PIDs (captured by before/after snapshot)
    BackendCloudflaredPID  = $null
    FrontendCloudflaredPID = $null

    # Startup failure tracking across dot-sourced toolkit modules
    StartupFailed = $false
    FailureReason = ""

}