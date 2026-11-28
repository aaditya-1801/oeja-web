param([switch]$IsolatedTest)
$ErrorActionPreference = 'Stop'
$avxType = 'System.Runtime.Intrinsics.X86.Avx' -as [type]
if (!$IsolatedTest -and $avxType -and !$avxType::IsSupported) {
    throw 'This CPU lacks AVX required by MongoDB. Use a supported host for existing data. -IsolatedTest permits installation solely for disposable diagnostic tests.'
}
$projectRoot = Split-Path $PSScriptRoot -Parent
$runtimeRoot = Join-Path $projectRoot '.local/auth'
$downloads = Join-Path $runtimeRoot 'downloads'
New-Item -ItemType Directory -Force $downloads | Out-Null
$mongoArchive = Join-Path $downloads 'mongodb.zip'
$redisInstaller = Join-Path $downloads 'memurai.msi'
if (!(Test-Path -LiteralPath $mongoArchive)) {
    Invoke-WebRequest -Uri 'https://fastdl.mongodb.org/windows/mongodb-windows-x86_64-8.0.38.zip' -OutFile $mongoArchive
}
if (!(Test-Path -LiteralPath $redisInstaller)) {
    $download = Invoke-RestMethod -Uri 'https://www.memurai.com/api/request-download-link?version=windows-redis'
    if (([uri]$download.url).Host -ne 'download.memurai.com') { throw 'Unexpected Memurai download host.' }
    Invoke-WebRequest -Uri $download.url -OutFile $redisInstaller
}
if ((Get-AuthenticodeSignature -LiteralPath $redisInstaller).Status -ne 'Valid') { throw 'Memurai installer signature is not valid.' }
Add-Type -AssemblyName System.IO.Compression.FileSystem
$mongoDirectory = New-Item -ItemType Directory -Force (Join-Path $runtimeRoot 'mongodb')
$archive = [IO.Compression.ZipFile]::OpenRead($mongoArchive)
try {
    foreach ($entry in $archive.Entries) {
        if ($entry.Name -eq 'mongod.exe' -or $entry.Name -match '\.dll$' -or $entry.Name -match '^LICENSE') {
            [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, (Join-Path $mongoDirectory.FullName $entry.Name), $true)
        }
    }
} finally { $archive.Dispose() }
if ((Get-AuthenticodeSignature -LiteralPath (Join-Path $mongoDirectory.FullName 'mongod.exe')).Status -ne 'Valid') { throw 'MongoDB binary signature is not valid.' }
$redisDirectory = Join-Path $runtimeRoot 'memurai'
$process = Start-Process msiexec.exe -ArgumentList @('/a', ('"' + $redisInstaller + '"'), '/qn', ('TARGETDIR="' + $redisDirectory + '"')) -WindowStyle Hidden -PassThru -Wait
if ($process.ExitCode -ne 0) { throw "Memurai extraction failed: $($process.ExitCode)" }
Write-Host 'Local runtimes extracted. No Windows service or firewall rule was installed.'
