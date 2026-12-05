$ErrorActionPreference = 'Continue'
$seen = if ($env:SEEN) { [int]$env:SEEN } else { 207 }
for ($i = 1; $i -le 12; $i++) {
  node scripts/scroll-recommend-slow.mjs 2>$null | Out-Null
  $raw = node scripts/bridge.mjs eval-file scripts/expr-medical-cards.js 2>$null
  if (-not $raw) { Start-Sleep -Seconds 5; continue }
  try { $json = $raw | ConvertFrom-Json } catch { Start-Sleep -Seconds 5; continue }
  $items = @($json.matches | Where-Object { $_.index -ge $seen })
  $seen = [int]$json.cards
  Write-Output "BATCH $i cards=$seen new=$($items.Count)"
  if ($items.Count -gt 0) {
    $idx = ($items | ForEach-Object { $_.index }) -join ','
    $env:ONLY_INDEXES = $idx
    $env:MAX_CARDS = "$($items.Count)"
    $out = node scripts/fav-keyword-scan.mjs 2>$null
    $out
    if ($out -match '"favorited"\s*:\s*true') { Write-Output 'FAVORITE_FOUND'; break }
  }
  if ($seen -ge 450) { break }
  Start-Sleep -Seconds 2
}
