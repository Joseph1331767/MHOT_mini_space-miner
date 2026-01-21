# Kill all node processes running in this directory's context
# This is a bit aggressive but works for local dev
Get-Process node -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "*node.exe" } | Stop-Process -Force
Write-Host "Servers stopped." -ForegroundColor Cyan
