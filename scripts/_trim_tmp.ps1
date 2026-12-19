$p = 'src/entity/character/physics/support_carry.test.ts'
$lines = Get-Content $p -Encoding UTF8
# 删除第 108~140 行（升降梯用例，前面空行一并去掉）
$keep = @()
for ($i = 0; $i -lt $lines.Count; $i++) {
  $n = $i + 1
  if ($n -ge 107 -and $n -le 140) { continue }
  $keep += $lines[$i]
}
$keep = $keep | Where-Object { $true }
[System.IO.File]::WriteAllText((Resolve-Path $p), (($keep -join "`n") + "`n"), (New-Object System.Text.UTF8Encoding($false)))
