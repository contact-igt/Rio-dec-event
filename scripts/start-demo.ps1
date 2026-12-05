[CmdletBinding()]
param(
    [string]$Ec2Host = $(if ($env:RIO_DEMO_EC2_HOST) { $env:RIO_DEMO_EC2_HOST } else { "ec2-13-239-85-156.ap-southeast-2.compute.amazonaws.com" }),
    [string]$AdminKeyPath = $(if ($env:RIO_DEMO_ADMIN_KEY) { $env:RIO_DEMO_ADMIN_KEY } else { Join-Path $env:USERPROFILE "Downloads\rio-backend-key.pem" }),
    [string]$OperatorKeyPath = $(if ($env:RIO_DEMO_OPERATOR_KEY) { $env:RIO_DEMO_OPERATOR_KEY } else { Join-Path $env:USERPROFILE ".ssh\rio-kolam-operator" }),
    [ValidateRange(15, 120)]
    [int]$DurationMinutes = 60,
    [int]$AdapterPort = 4300,
    [int]$TunnelPort = 4401
)

$ErrorActionPreference = "Stop"

if ($AdapterPort -in @(4000, 4001, $TunnelPort)) {
    throw "AdapterPort ($AdapterPort) cannot collide with 4000, 4001, or TunnelPort ($TunnelPort)."
}

$repoRoot = Split-Path -Parent $PSScriptRoot
$frontendDir = Join-Path $repoRoot "frontend"
$backendDir = Join-Path $repoRoot "backend"
$adapterEntry = Join-Path $backendDir "dist\private-website-adapter.js"

if (-not (Test-Path -LiteralPath $AdminKeyPath)) {
    throw "Admin SSH key not found at: $AdminKeyPath"
}
if (-not (Test-Path -LiteralPath $OperatorKeyPath)) {
    throw "Operator SSH key not found at: $OperatorKeyPath"
}

Write-Host "[1/7] Cleaning up any stale local demo processes on ports $AdapterPort and $TunnelPort..." -ForegroundColor Cyan
Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
    Where-Object {
        ($_.Name -eq "node.exe" -and $_.CommandLine -like "*private-website-adapter*") -or
        ($_.Name -eq "ssh.exe" -and ($_.CommandLine -like "*rio-kolam-operator*" -or $_.CommandLine -like "*:${TunnelPort}:127.0.0.1:4001*"))
    } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }

if (-not (Test-Path -LiteralPath $adapterEntry)) {
    Write-Host "Building backend adapter..." -ForegroundColor Cyan
    Push-Location $backendDir
    try {
        & npm.cmd run build
        if ($LASTEXITCODE -ne 0) { throw "Backend build failed." }
    } finally {
        Pop-Location
    }
}

Write-Host "[2/7] Checking EC2 SSH reachability and port 4000 baseline..." -ForegroundColor Cyan
$probeOut = & ssh -o BatchMode=yes -o ConnectTimeout=8 -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -i $AdminKeyPath "ubuntu@$Ec2Host" "echo `$SSH_CLIENT; systemctl is-active rio-kolam-backend.service; systemctl show -p MainPID --value rio-kolam-backend.service"
if ($LASTEXITCODE -eq 255 -or -not $probeOut) {
    Write-Host ""
    Write-Host "Cannot connect to EC2 ($Ec2Host) on port 22." -ForegroundColor Red
    Write-Host "If your public IP changed, refresh the EC2 Security Group 'SSH (TCP 22) -> My IP' rule in AWS Console and re-run .\scripts\start-demo.ps1." -ForegroundColor Yellow
    exit 1
}
if ($LASTEXITCODE -ne 0) {
    throw "EC2 baseline check failed with exit code $LASTEXITCODE."
}
$probeLines = @($probeOut | ForEach-Object { "$_".Trim() } | Where-Object { $_ })
$clientIp = (($probeLines[0] -split '\s+')[0]).Trim()
if (-not $clientIp) { throw "Could not determine client IP from SSH session." }
if ($probeLines[1] -ne "active") { throw "Port 4000 service rio-kolam-backend.service is not active." }
$baselinePid = $probeLines[2].Trim()
Write-Host "  EC2 reachable from IP $clientIp (port 4000 PID=$baselinePid)." -ForegroundColor Green

$nowUtc = (Get-Date).ToUniversalTime()
$opensAtUtc = $nowUtc.AddMinutes(-1).ToString("yyyy-MM-ddTHH:mm:ssZ")
$cutoffUtc = $nowUtc.AddMinutes([Math]::Max(10, $DurationMinutes - 15)).ToString("yyyy-MM-ddTHH:mm:ssZ")
$expiresAtObj = $nowUtc.AddMinutes($DurationMinutes)
$expiresAtUtc = $expiresAtObj.ToString("yyyy-MM-ddTHH:mm:ssZ")
$expiresAtCompact = $expiresAtObj.ToString("yyyyMMddHHmmssZ")
$expiresAtCalendar = $expiresAtObj.ToString("yyyy-MM-dd HH:mm:ss UTC")

Write-Host "[3/7] Arming EC2 $DurationMinutes-minute flexible demo window (expires $expiresAtUtc)..." -ForegroundColor Cyan
$ec2PrepScript = @"
set -euo pipefail
set +x
root=/etc/rio-kolam/private-registration
sudo -n systemctl stop rio-kolam-private-photo.service 2>/dev/null || true
sudo -n systemctl reset-failed rio-kolam-private-photo.service 2>/dev/null || true
sudo -n rm -f /tmp/rio-demo-dba-ready

sudo -n /usr/bin/node -e '
  const fs = require("node:fs");
  const { randomBytes } = require("node:crypto");
  const token = randomBytes(32).toString("base64url");
  fs.writeFileSync("/etc/rio-kolam/private-registration/operator-token.tmp", token + "\n", { mode: 0o600 });
  fs.chownSync("/etc/rio-kolam/private-registration/operator-token.tmp", 0, 0);
  fs.renameSync("/etc/rio-kolam/private-registration/operator-token.tmp", "/etc/rio-kolam/private-registration/operator-token");
  const check = fs.readFileSync("/etc/rio-kolam/private-registration/operator-token", "utf8").replace(/\r?\n$/, "");
  if (!/^[A-Za-z0-9_-]{43}$/.test(check) || Buffer.from(check, "base64url").toString("base64url") !== check) process.exit(1);
'

sudo -n tee "`$root/photo-window.env" >/dev/null <<'EOF'
NODE_ENV=production
PORT=4001
ENABLE_PRIVATE_RDS_REGISTRATION=true
ENABLE_PRIVATE_S3_UPLOADS=true
RIO_PRIVATE_DEMO_FLEXIBLE_SYNTHETIC=true
RIO_DATABASE_MODE=rds
RIO_RDS_STAGE=sydney-development
RIO_RDS_HOST=rio-kolam-db.cf4y0yagcxfv.ap-southeast-2.rds.amazonaws.com
RIO_RDS_CA_FILE=/etc/rio-kolam/ap-southeast-2-bundle.pem
RIO_PRIVATE_PHOTO_ROUND_ID=6a240d77-418f-42ea-a161-69cb4ee08011
RIO_PRIVATE_PHOTO_BUCKET_OWNER=926904335616
RIO_PRIVATE_REGISTRATION_EXPIRES_AT=$expiresAtUtc
EOF
sudo -n chmod 0600 "`$root/photo-window.env"

printf 'restrict,port-forwarding,permitopen="127.0.0.1:4001",from="%s",expiry-time="%s" ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAILnO64JG2k5XINwgHu5og/o9vKDINTa80eJx9ZuSQjUa\n' '$clientIp' '$expiresAtCompact' | sudo -n tee "`$root/photo-operator.keys" >/dev/null
sudo -n chmod 0600 "`$root/photo-operator.keys"

sudo -n tee "`$root/rio-kolam-private-photo.service" >/dev/null <<'EOF'
[Unit]
Description=RIO isolated Sydney flexible demo upload test
After=network-online.target

[Service]
User=rio-kolam-private
Group=rio-kolam-private
WorkingDirectory=/opt/rio-kolam/private-registration-releases/demo-flexible-20261203
EnvironmentFile=/etc/rio-kolam/private-registration/photo-window.env
LoadCredential=db-password:/etc/rio-kolam/private-registration/db-password
LoadCredential=operator-token:/etc/rio-kolam/private-registration/operator-token
Environment=RIO_PRIVATE_PHOTO_RDS_PASSWORD_FILE=%d/db-password
Environment=RIO_PRIVATE_REGISTRATION_TOKEN_FILE=%d/operator-token
ExecStartPre=/usr/bin/node -e "const now=Date.now(); process.exit(now >= Date.parse('$opensAtUtc') && now < Date.parse('$cutoffUtc') ? 0 : 1)"
ExecStart=/usr/bin/node dist/private-registration-server.js
RuntimeMaxSec=${DurationMinutes}min
Restart=no
NoNewPrivileges=true
PrivateTmp=true
ProtectHome=true
ProtectSystem=strict
EOF
sudo -n chmod 0600 "`$root/rio-kolam-private-photo.service"

sudo -n python3 - <<'PY'
import re
path = "/etc/rio-kolam/private-registration/dba-setup.py"
with open(path, "r", encoding="utf-8") as f:
    src = f.read()
src = re.sub(r'OPENS_AT = "[^"]+"', 'OPENS_AT = "$opensAtUtc"', src)
src = re.sub(r'CLOSES_AT = "[^"]+"', 'CLOSES_AT = "$expiresAtUtc"', src)
with open(path, "w", encoding="utf-8") as f:
    f.write(src)
PY

sudo -n cp "`$root/photo-operator.keys" /etc/ssh/rio-kolam-photo-operator.keys
sudo -n chown root:root /etc/ssh/rio-kolam-photo-operator.keys
sudo -n chmod 0644 /etc/ssh/rio-kolam-photo-operator.keys
sudo -n cp "`$root/photo-sshd.conf" /etc/ssh/sshd_config.d/90-rio-kolam-photo.conf
sudo -n chown root:root /etc/ssh/sshd_config.d/90-rio-kolam-photo.conf
sudo -n chmod 0644 /etc/ssh/sshd_config.d/90-rio-kolam-photo.conf
sudo -n /usr/sbin/sshd -t
sudo -n systemctl reload ssh

sudo -n cp "`$root/rio-kolam-private-photo.service" /etc/systemd/system/rio-kolam-private-photo.service
sudo -n chown root:root /etc/systemd/system/rio-kolam-private-photo.service
sudo -n chmod 0644 /etc/systemd/system/rio-kolam-private-photo.service
sudo -n systemd-analyze verify /etc/systemd/system/rio-kolam-private-photo.service
sudo -n systemctl daemon-reload

sudo -n systemctl stop rio-demo-window-close.timer 2>/dev/null || true
sudo -n systemctl reset-failed rio-demo-window-close.timer rio-demo-window-close.service 2>/dev/null || true
sudo -n systemd-run --unit=rio-demo-window-close --on-calendar='$expiresAtCalendar' /bin/bash /etc/rio-kolam/private-registration/photo-window-close.sh

test "`$(systemctl show rio-kolam-backend.service -p MainPID --value)" = '$baselinePid'
"@
($ec2PrepScript -replace "`r", "") | & ssh -o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -i $AdminKeyPath "ubuntu@$Ec2Host" "tr -d '\r' | bash -s"
if ($LASTEXITCODE -eq 255) { throw "SSH connection to EC2 dropped while arming the demonstration window." }
if ($LASTEXITCODE -ne 0) { throw "Failed to arm EC2 demonstration window (exit code $LASTEXITCODE)." }

Write-Host "[4/7] Running masked DBA preflight, temporary role, and synthetic round setup..." -ForegroundColor Cyan
Write-Host "Enter your RDS rio_admin password when prompted (hidden)." -ForegroundColor Yellow
& ssh -t -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -i $AdminKeyPath "ubuntu@$Ec2Host" "sudo /usr/bin/python3 /etc/rio-kolam/private-registration/dba-setup.py"
if ($LASTEXITCODE -ne 0) {
    Write-Host ""
    Write-Host "DBA setup failed. If leftover data from a previous expired demo exists, run .\scripts\stop-demo.ps1 first, then retry .\scripts\start-demo.ps1." -ForegroundColor Red
    exit 1
}

Write-Host "[5/7] Starting EC2 isolated backend on 127.0.0.1:4001 and verifying port 4000..." -ForegroundColor Cyan
$ec2StartScript = @"
set -euo pipefail
sudo -n systemctl start rio-kolam-private-photo.service
for i in `$(seq 1 20); do
  if ss -ltn | grep -Fq '127.0.0.1:4001 '; then
    break
  fi
  sleep 0.5
done
systemctl is-active rio-kolam-private-photo.service >/dev/null
ss -ltn | grep -Fq '127.0.0.1:4001 '
test "`$(curl -sS -o /dev/null -w '%{http_code}' -X POST http://127.0.0.1:4001/api/registrations)" = 401
curl -fsS http://127.0.0.1:4000/api/health >/dev/null
curl -fsS http://127.0.0.1:4000/api/ready >/dev/null
test "`$(curl -sS -o /dev/null -w '%{http_code}' -X POST http://127.0.0.1:4000/api/registrations)" = 404
echo "EC2_BACKEND_VERIFIED"
"@
($ec2StartScript -replace "`r", "") | & ssh -o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -i $AdminKeyPath "ubuntu@$Ec2Host" "tr -d '\r' | bash -s"
if ($LASTEXITCODE -eq 255) { throw "SSH connection to EC2 dropped while starting the private backend." }
if ($LASTEXITCODE -ne 0) { throw "Failed to verify EC2 private backend startup (exit code $LASTEXITCODE)." }

Write-Host "[6/7] Building protected private test static export (frontend/out)..." -ForegroundColor Cyan
Push-Location $frontendDir
$prevLocalReg = $env:NEXT_PUBLIC_ENABLE_LOCAL_REGISTRATION
$prevPrivForm = $env:NEXT_PUBLIC_ENABLE_PRIVATE_TEST_FORM
try {
    Remove-Item Env:NEXT_PUBLIC_ENABLE_LOCAL_REGISTRATION -ErrorAction SilentlyContinue
    $env:NEXT_PUBLIC_ENABLE_PRIVATE_TEST_FORM = "true"
    & npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw "Frontend private build failed." }
} finally {
    if ($null -ne $prevLocalReg) { $env:NEXT_PUBLIC_ENABLE_LOCAL_REGISTRATION = $prevLocalReg } else { Remove-Item Env:NEXT_PUBLIC_ENABLE_LOCAL_REGISTRATION -ErrorAction SilentlyContinue }
    if ($null -ne $prevPrivForm) { $env:NEXT_PUBLIC_ENABLE_PRIVATE_TEST_FORM = $prevPrivForm } else { Remove-Item Env:NEXT_PUBLIC_ENABLE_PRIVATE_TEST_FORM -ErrorAction SilentlyContinue }
    Pop-Location
}

Write-Host "[7/7] Starting local website adapter on http://127.0.0.1:$AdapterPort/..." -ForegroundColor Cyan
$token = (& ssh -o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -i $AdminKeyPath "ubuntu@$Ec2Host" "sudo -n /usr/bin/cat -- /etc/rio-kolam/private-registration/operator-token").Trim()
if ($token -notmatch '^[A-Za-z0-9_-]{43}$') { throw "Invalid operator token retrieved from EC2." }

$nodeExe = (Get-Command node.exe -ErrorAction Stop).Source
$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = $nodeExe
$psi.Arguments = "dist/private-website-adapter.js"
$psi.WorkingDirectory = $backendDir
$psi.UseShellExecute = $false
$psi.CreateNoWindow = $true
$psi.EnvironmentVariables["ENABLE_PRIVATE_WEBSITE_ADAPTER"] = "true"
$psi.EnvironmentVariables["RIO_PRIVATE_ADAPTER_PORT"] = [string]$AdapterPort
$psi.EnvironmentVariables["RIO_PRIVATE_API_BASE_URL"] = "http://127.0.0.1:$TunnelPort"
$psi.EnvironmentVariables["RIO_PRIVATE_API_ORIGIN"] = "http://127.0.0.1:4401"
$psi.EnvironmentVariables["RIO_PRIVATE_OPERATOR_TOKEN"] = $token
$token = $null

$adapterProc = [System.Diagnostics.Process]::Start($psi)
$psi.EnvironmentVariables.Remove("RIO_PRIVATE_OPERATOR_TOKEN")

$adapterReady = $false
for ($i = 0; $i -lt 20; $i++) {
    if ($adapterProc.HasExited) { break }
    try {
        $status = Invoke-RestMethod -Uri "http://127.0.0.1:$AdapterPort/api/private-test/status" -TimeoutSec 2
        if ($status.enabled -eq $true) {
            $adapterReady = $true
            break
        }
    } catch {
        Start-Sleep -Milliseconds 300
    }
}
if (-not $adapterReady) {
    if (-not $adapterProc.HasExited) { Stop-Process -Id $adapterProc.Id -Force -ErrorAction SilentlyContinue }
    throw "Local website adapter failed to become ready on http://127.0.0.1:$AdapterPort/"
}
$pageCheck = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:$AdapterPort/" -TimeoutSec 5
if ($pageCheck.StatusCode -ne 200) { throw "Unexpected status from adapter page: $($pageCheck.StatusCode)" }

Write-Host ""
Write-Host "==================================================================" -ForegroundColor Green
Write-Host " Website adapter ready: http://127.0.0.1:$AdapterPort/#registration" -ForegroundColor Green
Write-Host " Window expires at:   $expiresAtUtc" -ForegroundColor Green
Write-Host " WhatsApp demo range: +12025550100 to +12025550199" -ForegroundColor Green
Write-Host "==================================================================" -ForegroundColor Green
Write-Host "Unlock your rio-kolam-operator SSH key passphrase below to open the 127.0.0.1:$TunnelPort tunnel." -ForegroundColor Yellow
Write-Host "Keep this terminal open during your demo. When finished, press Ctrl+C and run: .\scripts\stop-demo.ps1" -ForegroundColor Yellow
Write-Host ""

& ssh -N -o IdentitiesOnly=yes -o ExitOnForwardFailure=yes -o StrictHostKeyChecking=yes -o ServerAliveInterval=30 -i $OperatorKeyPath -L "127.0.0.1:${TunnelPort}:127.0.0.1:4001" "rio-kolam-operator@$Ec2Host"
