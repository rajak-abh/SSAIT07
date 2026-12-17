$ErrorActionPreference = "Stop"

$root = $PSScriptRoot
$backend = Join-Path $root "backend"
$frontend = Join-Path $root "frontend\my-application"
$venv = Join-Path $backend ".venv"
$python = Join-Path $venv "Scripts\python.exe"

if (-not (Get-Command python -ErrorAction SilentlyContinue)) {
    throw "Python 3.10 or newer is required. Install Python and reopen PowerShell."
}
python -c "import sys; sys.exit(0 if sys.version_info >= (3, 10) else 1)"
if ($LASTEXITCODE -ne 0) { throw "Python 3.10 or newer is required." }
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
    throw "Node.js 20.19+ or 22.12+ is required. Install Node.js and reopen PowerShell."
}
node -e "const [major, minor] = process.versions.node.split('.').map(Number); process.exit(major > 22 || (major === 22 && minor >= 12) || (major === 20 && minor >= 19) ? 0 : 1)"
if ($LASTEXITCODE -ne 0) { throw "Node.js 20.19+ or 22.12+ is required." }

$venvCreated = $false
if (-not (Test-Path $python)) {
    Write-Host "Creating the backend virtual environment..."
    python -m venv $venv
    $venvCreated = $true
}
$requirementsFile = Join-Path $backend "requirements.txt"
$requirementsStamp = Join-Path $venv ".requirements.sha256"
$requirementsHash = (Get-FileHash -Path $requirementsFile -Algorithm SHA256).Hash
$installedHash = if (Test-Path $requirementsStamp) { (Get-Content $requirementsStamp -Raw).Trim() } else { "" }
if ($venvCreated -or ($installedHash -ne $requirementsHash)) {
    Write-Host "Installing backend dependencies..."
    & $python -m pip install -r $requirementsFile
    Set-Content -Path $requirementsStamp -Value $requirementsHash -NoNewline
}

$backendEnv = Join-Path $backend ".env"
if (-not (Test-Path $backendEnv)) {
    Copy-Item (Join-Path $backend ".env.example") $backendEnv
}
$frontendEnv = Join-Path $frontend ".env"
if (-not (Test-Path $frontendEnv)) {
    Copy-Item (Join-Path $frontend ".env.example") $frontendEnv
}

if (-not (Test-Path (Join-Path $frontend "node_modules"))) {
    Write-Host "Installing frontend dependencies..."
    Push-Location $frontend
    try { npm ci } finally { Pop-Location }
}

Write-Host "Preparing the local database..."
Push-Location $backend
try { & $python -m alembic upgrade head } finally { Pop-Location }

function Test-ApiReady {
    try {
        $health = Invoke-RestMethod -Uri "http://127.0.0.1:8000/api/health" -TimeoutSec 2
        return ($health.status -eq "ok")
    } catch {
        return $false
    }
}

$quotedBackend = $backend.Replace("'", "''")
$quotedPython = $python.Replace("'", "''")
$quotedFrontend = $frontend.Replace("'", "''")
$apiCommand = "Set-Location -LiteralPath '$quotedBackend'; & '$quotedPython' -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000"
$webCommand = "Set-Location -LiteralPath '$quotedFrontend'; npm run dev -- --host 127.0.0.1"

if (-not (Test-ApiReady)) {
    Start-Process powershell.exe -ArgumentList @("-NoProfile", "-NoExit", "-Command", $apiCommand)
} else {
    Write-Host "Backend API is already running on http://127.0.0.1:8000"
}

$apiReady = $false
for ($attempt = 0; $attempt -lt 30; $attempt++) {
    if (Test-ApiReady) { $apiReady = $true; break }
    Start-Sleep -Seconds 1
}
if (-not $apiReady) { throw "The API did not become ready. Check the backend PowerShell window for errors." }

$frontendListening = [bool](Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue)
if (-not $frontendListening) {
    Start-Process powershell.exe -ArgumentList @("-NoProfile", "-NoExit", "-Command", $webCommand)
} else {
    Write-Host "Frontend dev server is already running on port 5173"
}
Write-Host "API ready: http://127.0.0.1:8000/api/health"
Write-Host "API docs:  http://127.0.0.1:8000/docs"
Write-Host "Frontend:  http://127.0.0.1:5173"
Write-Host "Register or sign in at the frontend URL. Keep both PowerShell windows open."
