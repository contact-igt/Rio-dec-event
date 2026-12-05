[CmdletBinding()]
param(
    [Parameter(Mandatory, Position=0)]
    [ValidateSet('Start', 'Stop')]
    [string]$Action,
    [string]$StaticDirectory,
    [string]$TunnelTarget,
    [string]$TunnelKey,
    [string]$OwnerTarget,
    [string]$OwnerKey,
    [string]$RegistrationOrigin,
    [switch]$UseExistingTunnel
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$stateDir = Join-Path $env:LOCALAPPDATA 'RIO\members-demo'
$stateFile = Join-Path $stateDir 'processes.json'
New-Item -ItemType Directory -Path $stateDir -Force | Out-Null
$lock = [IO.File]::Open((Join-Path $stateDir 'operation.lock'), 'OpenOrCreate', 'ReadWrite', 'None')

function Stop-DemoProcesses($records) {
    foreach ($record in $records) {
        $running = Get-Process -Id $record.Id -ErrorAction SilentlyContinue
        if ($running -and $running.StartTime.ToUniversalTime().Ticks.ToString() -eq $record.StartTicks -and
            $running.Path -eq $record.Executable) {
            Stop-Process -Id $record.Id
        }
    }
}

function Start-DemoProcess($executable, $directory, $arguments, $variables) {
    $info = [Diagnostics.ProcessStartInfo]::new($executable)
    $info.UseShellExecute = $false
    $info.CreateNoWindow = $true
    $info.WorkingDirectory = $directory
    foreach ($argument in $arguments) { $info.ArgumentList.Add($argument) }
    foreach ($keyName in $variables.Keys) { $info.Environment[$keyName] = $variables[$keyName] }
    $child = [Diagnostics.Process]::Start($info)
    @{ Id = $child.Id; StartTicks = $child.StartTime.ToUniversalTime().Ticks.ToString(); Executable = $executable }
}

function Get-ExistingTunnel($executable, $target, $keyPath) {
    $listeners = @(Get-NetTCPConnection -State Listen -LocalAddress 127.0.0.1 -LocalPort 4401,4402 -ErrorAction SilentlyContinue)
    if ($listeners.Count -ne 2 -or $listeners[0].OwningProcess -ne $listeners[1].OwningProcess) {
        throw 'Start the restricted SSH tunnel for both loopback ports first.'
    }
    $id = $listeners[0].OwningProcess
    $process = Get-CimInstance Win32_Process -Filter "ProcessId=$id"
    $launch = $process.CommandLine
    if ($process.ExecutablePath -ne $executable -or !$launch.Contains($target) -or !$launch.Contains($keyPath) -or
        !$launch.Contains('127.0.0.1:4401:127.0.0.1:4001') -or !$launch.Contains('127.0.0.1:4402:127.0.0.1:4002')) {
        throw 'The loopback ports do not belong to the specified restricted SSH tunnel.'
    }
    $running = Get-Process -Id $id
    @{ Id = $id; StartTicks = $running.StartTime.ToUniversalTime().Ticks.ToString(); Executable = $executable }
}

$started = @()
try {
    if ($Action -eq 'Stop') {
        if (Test-Path -LiteralPath $stateFile) {
            $records = @(Get-Content -LiteralPath $stateFile -Raw | ConvertFrom-Json)
            [array]::Reverse($records)
            Stop-DemoProcesses $records
            Remove-Item -LiteralPath $stateFile
        }
        Write-Host 'Local members demo stopped.'
        return
    }

    if (Test-Path -LiteralPath $stateFile) { throw 'Stop the existing local members demo first.' }
    if (!$StaticDirectory -or !$TunnelTarget -or !$TunnelKey -or !$OwnerTarget -or !$OwnerKey) {
        throw 'Supply the private static build, restricted SSH account and key, and authorized credential-reader SSH account and key.'
    }
    foreach ($target in @($TunnelTarget, $OwnerTarget)) {
        if ($target -cnotmatch '^[a-z][a-z0-9_-]*@[a-zA-Z0-9][a-zA-Z0-9.\-]*$') { throw 'Invalid SSH target.' }
    }
    foreach ($port in @(3001, 4300, 4401, 4402)) {
        if ($UseExistingTunnel -and $port -in @(4401, 4402)) { continue }
        if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) {
            throw "Local port $port is in use."
        }
    }
    $static = (Resolve-Path -LiteralPath $StaticDirectory).Path
    $backend = Join-Path $repo 'backend'
    $admin = Join-Path $repo 'admin'
    $adapter = Join-Path $backend 'dist\private-website-adapter.js'
    $next = Join-Path $admin 'node_modules\next\dist\bin\next'
    foreach ($required in @((Join-Path $static 'index.html'), $adapter, $next, (Join-Path $admin '.next\BUILD_ID'))) {
        if (!(Test-Path -LiteralPath $required -PathType Leaf)) { throw 'Build the private website, backend and admin app first.' }
    }
    $ssh = (Get-Command ssh.exe -CommandType Application | Select-Object -First 1).Source
    $node = (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
    $sshOptions = @('-F', 'none', '-o', 'BatchMode=yes', '-o', 'IdentitiesOnly=yes', '-o', 'StrictHostKeyChecking=yes',
        '-o', 'ConnectTimeout=8', '-o', 'ServerAliveInterval=30')
    $restrictedKey = (Resolve-Path -LiteralPath $TunnelKey).Path
    $credentialKey = (Resolve-Path -LiteralPath $OwnerKey).Path
    $token = & $ssh @sshOptions -i $credentialKey $OwnerTarget 'sudo -n /usr/bin/cat -- /etc/rio-kolam/private-registration/operator-token'
    if ($LASTEXITCODE -ne 0 -or $token -isnot [string] -or $token -cnotmatch '^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$') {
        throw 'Could not load the protected EC2 operator credential.'
    }
    if ($UseExistingTunnel) {
        $started += Get-ExistingTunnel $ssh $TunnelTarget $restrictedKey
    } else {
        $started += Start-DemoProcess $ssh $repo ($sshOptions + @('-N', '-T', '-o', 'ExitOnForwardFailure=yes', '-i', $restrictedKey,
            '-L', '127.0.0.1:4401:127.0.0.1:4001', '-L', '127.0.0.1:4402:127.0.0.1:4002', $TunnelTarget)) @{}
    }
    $adapterVariables = @{
        ENABLE_PRIVATE_WEBSITE_ADAPTER = 'true'
        RIO_PRIVATE_ADAPTER_PORT = '4300'
        RIO_PRIVATE_API_BASE_URL = 'http://127.0.0.1:4401'
        RIO_PRIVATE_API_ORIGIN = 'http://127.0.0.1:4401'
        RIO_PRIVATE_WEBSITE_STATIC_DIR = $static
        RIO_PRIVATE_WEBSITE_PARTICIPANT_WORKFLOW = 'true'
        RIO_PRIVATE_WEBSITE_INDIAN_MOBILES = 'true'
        RIO_PRIVATE_WEBSITE_HTTPS_ORIGIN = $RegistrationOrigin
        RIO_PRIVATE_OPERATOR_TOKEN_FILE = ''
        RIO_PRIVATE_OPERATOR_TOKEN = $token
    }
    try { $started += Start-DemoProcess $node $backend @($adapter) $adapterVariables }
    finally { $adapterVariables.Remove('RIO_PRIVATE_OPERATOR_TOKEN'); $token = $null }
    $started += Start-DemoProcess $node $admin @($next, 'start', '--hostname', '127.0.0.1', '--port', '3001') @{
        RIO_ADMIN_UPSTREAM_PORT = '4402'
    }

    $ready = $false
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
        $listeners = @(Get-NetTCPConnection -State Listen -LocalAddress 127.0.0.1 -LocalPort 3001,4300,4401,4402 -ErrorAction SilentlyContinue)
        if (($listeners | Where-Object { $_.LocalPort -eq 4300 -and $_.OwningProcess -eq $started[1].Id }) -and
            ($listeners | Where-Object { $_.LocalPort -eq 3001 -and $_.OwningProcess -eq $started[2].Id }) -and
            @($listeners | Where-Object { $_.LocalPort -in @(4401,4402) -and $_.OwningProcess -eq $started[0].Id }).Count -eq 2) {
            $ready = $true
            break
        }
        Start-Sleep -Seconds 1
    }
    if (!$ready) { throw 'The expected loopback listeners did not start.' }
    Set-Content -LiteralPath $stateFile -Value (ConvertTo-Json -InputObject $started -Compress)
    if ($RegistrationOrigin) {
        Write-Host 'Local bridge ready. Open the approved HTTPS registration and admin URLs.'
    } else {
        Write-Host 'Local listeners ready. Registration http://127.0.0.1:4300/#registration and admin http://localhost:3001/login'
    }
} catch {
    $owned = if ($UseExistingTunnel) { @($started | Select-Object -Skip 1) } else { $started }
    if ($owned) {
        $owned = @($owned)
        [array]::Reverse($owned)
        Stop-DemoProcesses $owned
    }
    throw
} finally {
    $lock.Dispose()
}
