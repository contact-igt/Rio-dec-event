[CmdletBinding()]
param(
    [string]$Ec2Host = $(if ($env:RIO_DEMO_EC2_HOST) { $env:RIO_DEMO_EC2_HOST } else { "ec2-13-239-85-156.ap-southeast-2.compute.amazonaws.com" }),
    [string]$AdminKeyPath = $(if ($env:RIO_DEMO_ADMIN_KEY) { $env:RIO_DEMO_ADMIN_KEY } else { Join-Path $env:USERPROFILE "Downloads\rio-backend-key.pem" }),
    [int]$AdapterPort = 4300,
    [int]$TunnelPort = 4401,
    [switch]$SkipRdsCleanup,
    [switch]$SkipPublicBuild
)

$ErrorActionPreference = "Stop"
$repoRoot = Split-Path -Parent $PSScriptRoot
$frontendDir = Join-Path $repoRoot "frontend"

Write-Host "[1/4] Stopping local website adapter and operator SSH tunnel..." -ForegroundColor Cyan
Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
    Where-Object {
        ($_.Name -eq "node.exe" -and $_.CommandLine -like "*private-website-adapter*") -or
        ($_.Name -eq "ssh.exe" -and ($_.CommandLine -like "*rio-kolam-operator*" -or $_.CommandLine -like "*:${TunnelPort}:127.0.0.1:4001*"))
    } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }

Start-Sleep -Milliseconds 400
$p4300 = (Test-NetConnection 127.0.0.1 -Port $AdapterPort -WarningAction SilentlyContinue).TcpTestSucceeded
$p4401 = (Test-NetConnection 127.0.0.1 -Port $TunnelPort -WarningAction SilentlyContinue).TcpTestSucceeded
Write-Host "  Local ports open -> ${AdapterPort}: $p4300, ${TunnelPort}: $p4401" -ForegroundColor Green

Write-Host "[2/4] Checking EC2 SSH reachability and closing private services..." -ForegroundColor Cyan
if (-not (Test-Path -LiteralPath $AdminKeyPath)) {
    throw "Admin SSH key not found at: $AdminKeyPath"
}

$sshProbe = & ssh -o BatchMode=yes -o ConnectTimeout=8 -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -i $AdminKeyPath "ubuntu@$Ec2Host" "echo EC2_SSH_OK"
if ($LASTEXITCODE -eq 255 -or -not $sshProbe) {
    Write-Host "SSH connection to EC2 ($Ec2Host) failed or timed out. Refresh the EC2 Security Group 'SSH (TCP 22) -> My IP' rule and re-run .\scripts\stop-demo.ps1." -ForegroundColor Yellow
    exit 1
}
if ($LASTEXITCODE -ne 0) {
    throw "Unexpected remote failure while probing EC2 (exit code $LASTEXITCODE)."
}

$ec2CloseScript = @'
set -euo pipefail
sudo -n systemctl stop rio-demo-window-close.timer 2>/dev/null || true
sudo -n systemctl reset-failed rio-demo-window-close.timer rio-demo-window-close.service 2>/dev/null || true
sudo -n /bin/bash /etc/rio-kolam/private-registration/photo-window-close.sh
sudo -n rm -f /tmp/rio-demo-dba-ready
test ! -e /etc/ssh/rio-kolam-photo-operator.keys
test ! -e /etc/ssh/sshd_config.d/90-rio-kolam-photo.conf
test ! -e /etc/systemd/system/rio-kolam-private-photo.service
sudo -n test ! -s /etc/rio-kolam/private-registration/db-password
sudo -n test ! -s /etc/rio-kolam/private-registration/operator-token
! ss -ltn | grep -Fq '127.0.0.1:4001 '
systemctl is-active rio-kolam-backend.service >/dev/null
curl -fsS http://127.0.0.1:4000/api/health >/dev/null
curl -fsS http://127.0.0.1:4000/api/ready >/dev/null
test "$(curl -sS -o /dev/null -w '%{http_code}' -X POST http://127.0.0.1:4000/api/registrations)" = 404
echo "EC2_CLOSED_AND_PORT_4000_HEALTHY"
'@
($ec2CloseScript -replace "`r", "") | & ssh -o BatchMode=yes -o ConnectTimeout=8 -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -i $AdminKeyPath "ubuntu@$Ec2Host" "tr -d '\r' | bash -s"
if ($LASTEXITCODE -eq 255) {
    throw "SSH connection to EC2 dropped during cleanup."
}
if ($LASTEXITCODE -ne 0) {
    throw "Remote EC2 cleanup command failed with exit code $LASTEXITCODE."
}

if (-not $SkipRdsCleanup) {
    Write-Host "[3/4] Running exact-ID RDS & S3 cleanup (masked rio_admin prompt)..." -ForegroundColor Cyan
    & ssh -t -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -i $AdminKeyPath "ubuntu@$Ec2Host" "sudo /usr/bin/python3 /etc/rio-kolam/private-registration/dba-cleanup.py"
    if ($LASTEXITCODE -eq 255) {
        throw "SSH connection to EC2 failed during RDS/S3 cleanup."
    }
    if ($LASTEXITCODE -ne 0) {
        throw "RDS/S3 cleanup command failed with exit code $LASTEXITCODE. Review output above."
    }
} else {
    Write-Host "[3/4] Skipping RDS/S3 cleanup (-SkipRdsCleanup)." -ForegroundColor Yellow
}

if (-not $SkipPublicBuild) {
    Write-Host "[4/4] Restoring default public static build (submissions disabled)..." -ForegroundColor Cyan
    Push-Location $frontendDir
    $prevLocalReg = $env:NEXT_PUBLIC_ENABLE_LOCAL_REGISTRATION
    $prevPrivForm = $env:NEXT_PUBLIC_ENABLE_PRIVATE_TEST_FORM
    try {
        Remove-Item Env:NEXT_PUBLIC_ENABLE_LOCAL_REGISTRATION -ErrorAction SilentlyContinue
        Remove-Item Env:NEXT_PUBLIC_ENABLE_PRIVATE_TEST_FORM -ErrorAction SilentlyContinue
        & npm.cmd run build
        if ($LASTEXITCODE -ne 0) { throw "Public frontend build failed." }
    } finally {
        if ($null -ne $prevLocalReg) { $env:NEXT_PUBLIC_ENABLE_LOCAL_REGISTRATION = $prevLocalReg } else { Remove-Item Env:NEXT_PUBLIC_ENABLE_LOCAL_REGISTRATION -ErrorAction SilentlyContinue }
        if ($null -ne $prevPrivForm) { $env:NEXT_PUBLIC_ENABLE_PRIVATE_TEST_FORM = $prevPrivForm } else { Remove-Item Env:NEXT_PUBLIC_ENABLE_PRIVATE_TEST_FORM -ErrorAction SilentlyContinue }
        Pop-Location
    }
    $html = Get-Content -Raw -Encoding UTF8 (Join-Path $frontendDir "out\index.html")
    if ($html -notmatch "Submission is disabled") {
        throw "Public export verification failed: disabled notice not found."
    }
    Write-Host "  Public static build restored with submissions disabled." -ForegroundColor Green
} else {
    Write-Host "[4/4] Skipping public static build restoration (-SkipPublicBuild)." -ForegroundColor Yellow
}

Write-Host ""
Write-Host "Demonstration environment cleanly stopped." -ForegroundColor Green
