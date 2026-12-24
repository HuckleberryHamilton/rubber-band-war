<#
 .SYNOPSIS
  Make this Windows PC the Rubber band war duel server: the game server and a
  free Cloudflare quick tunnel start at boot, and pushes to main update it by
  themselves. The game page itself lives on GitHub Pages; the tunnel is only
  for online duels. Safe to run again: it only fills in what is missing.

  Adapted from SomethingWicked's WINDOWSSERV kit, with its own folder, port,
  tasks and command, so both games can run on the same PC.

 .EXAMPLE
  # In an Administrator PowerShell, in the rubber-band-war folder:
  powershell -ExecutionPolicy Bypass -File .\WINDOWSSERV\setup.ps1

 .NOTES
  Options:
   -Repo URL      git address to deploy from (default: this checkout's origin)
   -Branch NAME   branch to follow (default main)
   -Port N        port the game listens on, on this PC only (default 8390)
   -Root PATH     where to install (default C:\RubberBandWar)
#>
param(
  [string]$Repo = '',
  [string]$Branch = 'main',
  [int]$Port = 8390,
  [string]$Root = 'C:\RubberBandWar'
)
# Cmdlet failures stop the script; native programs (git, winget, node, npm) are checked by hand.
$PSDefaultParameterValues['*:ErrorAction'] = 'Stop'
trap { Write-Host ''; Write-Host ('STOP: ' + $_.Exception.Message) -ForegroundColor Red; exit 1 }

function Step($m) { Write-Host ''; Write-Host "==> $m" -ForegroundColor Cyan }
function Die($m) { Write-Host ''; Write-Host "STOP: $m" -ForegroundColor Red; exit 1 }
function Have($n) { return [bool](Get-Command $n -ErrorAction SilentlyContinue) }
function Refresh-Path { $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User') }
function NodeOk {
  if (-not (Have 'node')) { return $false }
  $v = (& node -p 'process.versions.node').Trim().Split('.')
  return ([int]$v[0] -ge 20)
}
function Winget-Install($id) {
  if (-not (Have 'winget')) { Die "winget is not available on this PC. Install $id by hand (Node: https://nodejs.org  Git: https://git-scm.com), open a new window, and run this again." }
  & winget install --id $id -e --silent --accept-package-agreements --accept-source-agreements
  Refresh-Path
}
# Our own /api/health answer, or $null (nothing there, or another program on the port).
function Game-Health {
  try { $h = Invoke-RestMethod -UseBasicParsing -TimeoutSec 2 -Uri "http://127.0.0.1:$Port/api/health"; if ($h.ok -and $h.app -eq 'rubber-band-war') { return $h } } catch { }
  return $null
}
function Port-Busy {
  $c = New-Object Net.Sockets.TcpClient
  try { $c.Connect('127.0.0.1', $Port); return $true } catch { return $false } finally { $c.Close() }
}

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) { Die 'Open PowerShell as Administrator (right-click, Run as administrator) and run this again.' }
if ($Port -lt 1024 -or $Port -gt 65535) { Die '-Port should be between 1024 and 65535' }
if ($Port -eq 8080) { Die 'Port 8080 is SomethingWicked''s. Leave -Port out to use 8390.' }

$HereRepo = Split-Path -Parent $PSScriptRoot
if (-not $Repo) {
  $Repo = (& git -c safe.directory=* -C $HereRepo remote get-url origin 2>&1 | Out-String).Trim()
  if ($LASTEXITCODE -ne 0) { $Repo = '' }
  if (-not $Repo) { Die 'Could not tell which repo to deploy. Add -Repo https://github.com/OWNER/rubber-band-war' }
}
$Repo = $Repo -replace '^git@github\.com:', 'https://github.com/'
if ($Repo -notmatch 'github\.com[/:]([A-Za-z0-9-]+)/([A-Za-z0-9._-]+?)(\.git)?/?$') { Die "The repo should be a GitHub address like https://github.com/OWNER/rubber-band-war (got $Repo)" }
$Owner = $Matches[1]
$PagesOrigin = 'https://' + $Owner.ToLower() + '.github.io'

$App = Join-Path $Root 'app'
$Conf = Join-Path $Root 'rubber.env'

Step 'Tools (Git, Node.js 20 or newer, cloudflared)'
if (-not (Have 'git')) { Winget-Install 'Git.Git' }
if (-not (Have 'git')) { Die 'Git is still not found. Open a new PowerShell window and run this again.' }
if (-not (NodeOk)) { Winget-Install 'OpenJS.NodeJS.LTS' }
if (-not (NodeOk)) { Die 'Node.js 20 or newer is still not found. Open a new PowerShell window and run this again.' }
if (-not (Have 'cloudflared')) { Winget-Install 'Cloudflare.cloudflared' }
$cloudflared = $null
if (Have 'cloudflared') { $cloudflared = (Get-Command cloudflared).Source }
else { foreach ($c in @("${env:ProgramFiles(x86)}\cloudflared\cloudflared.exe", "$env:ProgramFiles\cloudflared\cloudflared.exe", "$env:LOCALAPPDATA\Microsoft\WinGet\Links\cloudflared.exe")) { if (Test-Path $c) { $cloudflared = $c } } }
if (-not $cloudflared) { Die 'cloudflared installed but was not found. Open a new PowerShell window and run this again.' }
$Node = (Get-Command node).Source
$NpmCli = Join-Path (Split-Path -Parent $Node) 'node_modules\npm\bin\npm-cli.js'
if (-not (Test-Path $NpmCli)) { Die "npm was not found next to node ($NpmCli). Reinstall Node.js and run this again." }
Write-Host ('node ' + (& node --version) + ', ' + (& git --version) + ', cloudflared ' + $cloudflared)

Step "Port $Port"
if ((Port-Busy) -and -not (Game-Health)) { Die "Something else already uses port $Port on this PC. Run this again with -Port and another number, like -Port 8391." }
Write-Host 'free, or already ours'

Step "Folders under $Root"
foreach ($d in @('', 'data', 'state', 'logs')) { New-Item -ItemType Directory -Force -Path (Join-Path $Root $d) | Out-Null }

Step "Game code from $Repo ($Branch)"
if (Test-Path (Join-Path $App '.git')) {
  & git -C $App fetch --quiet origin $Branch
  if ($LASTEXITCODE -ne 0) { Die 'git fetch failed. Check the internet connection.' }
  & git -C $App checkout --quiet -B $Branch FETCH_HEAD
} else {
  & git clone --quiet --branch $Branch $Repo $App
  if ($LASTEXITCODE -ne 0) { Die "git clone failed for $Repo (branch $Branch). If the repo is private, sign git in to GitHub on this PC first." }
}

$env:RBW_HOME = $Root
Step "Settings file $Conf"
if (Test-Path $Conf) {
  Write-Host 'already there: leaving it alone'
} else {
  $origins = "$PagesOrigin,https://*.trycloudflare.com,http://localhost:$Port,http://127.0.0.1:$Port"
  $t = Get-Content -Raw (Join-Path $App 'WINDOWSSERV\rubber.env.example')
  $t = $t.Replace('@REPO@', $Repo).Replace('@BRANCH@', $Branch).Replace('@PORT@', [string]$Port).Replace('@ROOT@', $Root).Replace('@ORIGINS@', $origins)
  [IO.File]::WriteAllText($Conf, $t, (New-Object Text.UTF8Encoding $false))
  Write-Host 'written'
}
# it holds the GitHub token: only this account, Administrators and Windows itself may read it
$meNow = [Security.Principal.WindowsIdentity]::GetCurrent().Name
& icacls $Conf /inheritance:r /grant:r "${meNow}:(F)" '*S-1-5-18:(F)' '*S-1-5-32-544:(F)' | Out-Null
if ($LASTEXITCODE -ne 0) { Write-Host "Note: could not limit who can read $Conf" -ForegroundColor Yellow }
foreach ($line in Get-Content $Conf) { if ($line -match '^\s*PORT\s*=\s*(\d+)') { $Port = [int]$Matches[1] } }

Step 'Game packages (npm ci)'
$wasUp = [bool](Game-Health)
if ($wasUp) {
  # Windows will not replace files the running game has open: hold it down meanwhile
  New-Item -ItemType File -Force -Path (Join-Path $Root 'state\hold') | Out-Null
  New-Item -ItemType File -Force -Path (Join-Path $Root 'state\stop.request') | Out-Null
  for ($i = 0; $i -lt 30 -and (Game-Health); $i++) { Start-Sleep -Seconds 1 }
}
Push-Location $App
try {
  & $Node $NpmCli ci --omit=dev --no-audit --no-fund --loglevel=error
  $npmOk = ($LASTEXITCODE -eq 0)
} finally { Pop-Location; Remove-Item -Force -ErrorAction SilentlyContinue (Join-Path $Root 'state\hold') }
if (-not $npmOk) { Die 'npm ci failed (see the lines above).' }
(& git -C $App rev-parse HEAD) | Set-Content -Encoding ascii (Join-Path $Root 'state\last-good')

Step 'Background tasks (start at boot, run as you, no window)'
$me = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$principal = New-ScheduledTaskPrincipal -UserId $me -LogonType S4U -RunLevel Limited
function New-Wrapped($script, $extraEnv) {
  $cmd = "/c set `"RBW_HOME=$Root`" && $extraEnv `"$Node`" `"$script`""
  return New-ScheduledTaskAction -Execute 'cmd.exe' -Argument $cmd -WorkingDirectory $App
}
$forever = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Seconds 0)
$short = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 15)

Register-ScheduledTask -TaskName 'RubberBandWar' -Principal $principal -Settings $forever `
  -Action (New-Wrapped (Join-Path $App 'WINDOWSSERV\ops\supervise.mjs') '') -Trigger (New-ScheduledTaskTrigger -AtStartup) -Force | Out-Null
Register-ScheduledTask -TaskName 'RubberBandWar-Update' -Principal $principal -Settings $short `
  -Action (New-Wrapped (Join-Path $App 'WINDOWSSERV\ops\update.mjs') '') `
  -Trigger (New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 1) -RepetitionDuration (New-TimeSpan -Days 3650)) -Force | Out-Null
Register-ScheduledTask -TaskName 'RubberBandWar-Tunnel' -Principal $principal -Settings $forever `
  -Action (New-Wrapped (Join-Path $App 'WINDOWSSERV\ops\tunnel.mjs') "set `"CLOUDFLARED=$cloudflared`" &&") -Trigger (New-ScheduledTaskTrigger -AtStartup) -Force | Out-Null
if (Test-Path (Join-Path $env:USERPROFILE '.cloudflared\config.yml')) { Write-Host "Note: $env:USERPROFILE\.cloudflared\config.yml exists. cloudflared refuses quick tunnels while it does; rename it if the tunnel never gets an address." -ForegroundColor Yellow }
Write-Host 'Tasks: RubberBandWar (the game), RubberBandWar-Update (every minute), RubberBandWar-Tunnel (the tunnel and play link).'

Step 'Starting'
if ($wasUp) {
  # it was running before npm ci: the supervisor starts it again by itself
  Write-Host 'restarting the game with the new settings'
}
Start-ScheduledTask -TaskName 'RubberBandWar'
$up = $false
for ($i = 0; $i -lt 40; $i++) {
  if (Game-Health) { $up = $true; break }
  Start-Sleep -Seconds 1
}
if (-not $up) { Die "The game did not start. Look at $Root\logs\server.log" }
# a fresh start picks up new code and settings (it stops any tunnel an earlier run left)
Stop-ScheduledTask -TaskName 'RubberBandWar-Tunnel' -ErrorAction SilentlyContinue
Start-ScheduledTask -TaskName 'RubberBandWar-Tunnel'
$since = (Get-Date).ToUniversalTime()
$tunnelUrl = ''
for ($i = 0; $i -lt 60; $i++) {
  Start-Sleep -Seconds 1
  try {
    $t = Get-Content -Raw (Join-Path $Root 'state\tunnel.json') | ConvertFrom-Json
    if ($t.url -and $t.since -and ([datetime]$t.since).ToUniversalTime() -ge $since.AddSeconds(-5)) { $tunnelUrl = $t.url; break }
  } catch { }
}

$ctl = Join-Path $App 'WINDOWSSERV\rubber.cmd'
Write-Host ''
Write-Host 'Installed. The duel server answers on this PC.' -ForegroundColor Green
Write-Host ''
Write-Host "  Players open:   the game's GitHub Pages site ($PagesOrigin/...). Online duels follow the tunnel."
if ($tunnelUrl) { Write-Host "  Tunnel now:     $tunnelUrl" } else { Write-Host "  The tunnel has no address yet. Look at $Root\logs\tunnel.log ($ctl link shows it once it has one)." -ForegroundColor Yellow }
Write-Host "  Check on it:    $ctl status"
Write-Host "  Settings:       notepad $Conf   then   $ctl restart"
Write-Host "  Updates:        automatic. Every push to '$Branch' is tested and goes live within about a minute."
$tok = ''
foreach ($line in Get-Content $Conf) { if ($line -match '^\s*PLAYLINK_TOKEN\s*=\s*(.*)$') { $tok = $Matches[1].Trim() } }
if (-not $tok -or $tok -eq 'your-github-token-here') {
  Write-Host ''
  Write-Host 'One step left, so the game page can find the duel server:' -ForegroundColor Yellow
  Write-Host '  1. On github.com: Settings > Developer settings > Fine-grained tokens > Generate new token.'
  Write-Host '     Repository access: only the rubber-band-war repo. Permissions: Contents = Read and write. Nothing else.'
  Write-Host "  2. notepad $Conf   and replace your-github-token-here with the token. Save."
  Write-Host '  3. Stop-ScheduledTask RubberBandWar-Tunnel; Start-ScheduledTask RubberBandWar-Tunnel   (or restart the PC)'
}
Write-Host "  See the address and the play link: $ctl link"
