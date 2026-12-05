$ErrorActionPreference = 'Stop'
Set-Location 'C:\Users\18681\Documents\deepseek-harness\default-workspace\boss-chrome\boss-recruiting-scan-chrome'
$log = 'data\project-manager\loop.log'
function Log($m) { $line = "[$(Get-Date -Format 'HH:mm:ss')] $m"; $line | Tee-Object -FilePath $log -Append }

Log 'loop start; frozen method: company-name strong words/whitelist -> open -> actual PM in latest work -> ultrasound/BCI -> favorite'
$last = if ($env:START_LAST) { [int]$env:START_LAST } else { 15 }
$maxRounds = if ($env:MAX_ROUNDS) { [int]$env:MAX_ROUNDS } else { 12 }
for ($round = 1; $round -le $maxRounds; $round++) {
  $s = node scripts/scroll-recommend-slow.mjs | ConvertFrom-Json
  Log "scroll round=$round cards=$($s.after.cards) last=$last footer=$($s.after.footer) sameOrigin=$($s.sameOrigin)"
  if (-not $s.sameOrigin) { Log 'origin changed; stop'; break }

  if ($s.after.cards -le $last -and $s.after.footer) {
    Log 'true bottom; click page refresh'
    $r = node scripts/refresh-recommend-list.mjs | ConvertFrom-Json
    Log "refresh ok=$($r.ok) cards=$($r.after.cards) sameOrigin=$($r.after.timeOrigin -eq $r.origin0)"
    $last = 0
    continue
  }
  if ($s.after.cards -le $last) { Log 'no new cards; stop'; break }

  $t = node scripts/bridge.mjs eval-file scripts/expr-company-card-filter.js | ConvertFrom-Json
  $new = @($t.matches | Where-Object { $_.index -ge $last })
  Log "triage company/PM cards=$($t.cards) new=$($new.Count) names=$((($new | ForEach-Object { $_.name }) -join '/'))"
  if ($new.Count -gt 0) {
    $env:ONLY_INDEXES = ($new | ForEach-Object { $_.index }) -join ','
    $env:MAX_CARDS = [string]$new.Count
    $outFile = "data\project-manager\scan-round-$round.log"
    $ErrorActionPreference = 'Continue'
    $out = node scripts/fav-keyword-scan.mjs 2>&1
    $scanExit = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
    $out | Out-File -FilePath $outFile -Encoding utf8
    $out | ForEach-Object { Log $_ }
    if ($scanExit -ne 0) {
      Log "scan exit=$scanExit; close any leftover popup and continue"
      try { node scripts/close-current.mjs | Out-Null } catch { }
    }
    if ($out -match '"favorited":\s*true') {
      Log 'FAVORITE FOUND; stop'
      $out | Out-File -FilePath 'data\project-manager\found-favorite.log' -Encoding utf8
      break
    }
  }
  $last = $s.after.cards
}
Log 'loop end'
