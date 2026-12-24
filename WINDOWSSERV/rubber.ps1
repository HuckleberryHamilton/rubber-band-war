# Control the installed Rubber band war duel server.
#   rubber status | link | update | restart | pause | resume | logs | uninstall
param([Parameter(Position = 0)][string]$Command = 'status')
$PSDefaultParameterValues['*:ErrorAction'] = 'Stop'
$Root = if ($env:RBW_HOME) { $env:RBW_HOME } else { 'C:\RubberBandWar' }
$env:RBW_HOME = $Root
$ops = Join-Path $Root 'app\WINDOWSSERV\ops'
$state = Join-Path $Root 'state'
# only this game's tasks: SomethingWicked's are left alone
$tasks = @('RubberBandWar', 'RubberBandWar-Update', 'RubberBandWar-Tunnel')

switch ($Command) {
  'status'  { & node (Join-Path $ops 'status.mjs') }
  'update'  { & node (Join-Path $ops 'update.mjs') --force }
  'restart' { New-Item -ItemType File -Force -Path (Join-Path $state 'stop.request') | Out-Null; Write-Host 'Asked the duel server to restart. It is back in a few seconds.' }
  'logs'    { Get-Content -Path (Join-Path $Root 'logs\server.log') -Tail 40 -Wait }
  'link' {
    # the quick tunnel's address right now, and what the game page was told
    $f = Join-Path $state 'tunnel.json'
    if (-not (Test-Path $f)) { Write-Host 'No tunnel yet (setup.ps1 sets one up).'; break }
    $t = Get-Content -Raw $f | ConvertFrom-Json
    Write-Host ('Tunnel address:  ' + $(if ($t.url) { $t.url } else { '(none yet)' }))
    Write-Host ('Game page told:  ' + $(if ($t.publishedUrl) { $t.publishedUrl + '   (published ' + $t.published + ')' } else { 'not yet' }))
    if ($t.note) { Write-Host ('Note:            ' + $t.note) -ForegroundColor Yellow }
    Write-Host ('Log:             ' + (Join-Path $Root 'logs\tunnel.log'))
  }
  'pause' {
    New-Item -ItemType File -Force -Path (Join-Path $state 'halt') | Out-Null
    New-Item -ItemType File -Force -Path (Join-Path $state 'stop.request') | Out-Null
    Disable-ScheduledTask -TaskName 'RubberBandWar-Update' | Out-Null
    Write-Host 'Paused: the duel server is stopping and auto-update is off. "rubber resume" turns both back on.'
  }
  'resume' {
    Remove-Item -Force -ErrorAction SilentlyContinue (Join-Path $state 'halt')
    Enable-ScheduledTask -TaskName 'RubberBandWar-Update' | Out-Null
    Start-ScheduledTask -TaskName 'RubberBandWar'
    Write-Host 'Resumed.'
  }
  'uninstall' {
    New-Item -ItemType File -Force -Path (Join-Path $state 'halt') | Out-Null
    New-Item -ItemType File -Force -Path (Join-Path $state 'stop.request') | Out-Null
    Start-Sleep -Seconds 4
    foreach ($t in $tasks) { if (Get-ScheduledTask -TaskName $t -ErrorAction SilentlyContinue) { Stop-ScheduledTask -TaskName $t -ErrorAction SilentlyContinue; Unregister-ScheduledTask -TaskName $t -Confirm:$false } }
    # the tunnel's own programs can outlive their task: stop them by the ids it saved
    $pf = Join-Path $state 'tunnel.pids'
    if (Test-Path $pf) {
      $p = Get-Content -Raw $pf | ConvertFrom-Json
      foreach ($pair in @(@($p.cloudflared, 'cloudflared'), @($p.runner, 'node'))) {
        if ($pair[0]) { Get-Process -Id $pair[0] -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -eq $pair[1] } | Stop-Process -Force }
      }
    }
    Write-Host "Removed this game's scheduled tasks. The database and settings are still in $Root. Delete that folder yourself when you are sure."
  }
  default { Write-Host 'Usage: rubber status | link | update | restart | pause | resume | logs | uninstall' }
}
