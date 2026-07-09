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