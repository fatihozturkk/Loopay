$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Uvicorn = Join-Path $Root "backend\.venv\Scripts\uvicorn.exe"

if (-not (Test-Path $Uvicorn)) {
    Write-Error "backend\.venv bulunamadi. Lutfen once README.md icindeki backend kurulum adimlarini calistirin."
}

Write-Host "Loopay Backend (http://127.0.0.1:8001) baslatiliyor..." -ForegroundColor Cyan
$BackendProc = Start-Process -FilePath $Uvicorn `
    -ArgumentList "app.main:app", "--app-dir", (Join-Path $Root "backend"), "--reload", "--host", "0.0.0.0", "--port", "8001" `
    -PassThru

try {
    Write-Host "Loopay Web (http://localhost:5173) baslatiliyor..." -ForegroundColor Cyan
    npm --prefix (Join-Path $Root "web") run dev
}
finally {
    if ($BackendProc -and -not $BackendProc.HasExited) {
        Write-Host "Backend durduruluyor..." -ForegroundColor Yellow
        Stop-Process -Id $BackendProc.Id -Force -ErrorAction SilentlyContinue
    }
}
