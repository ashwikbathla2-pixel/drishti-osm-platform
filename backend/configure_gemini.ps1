$ErrorActionPreference = "Stop"

$envPath = Join-Path $PSScriptRoot ".env"
$secureKey = Read-Host "Paste a NEW Gemini API key (input is hidden)" -AsSecureString
$keyPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureKey)

try {
    $plainKey = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($keyPointer)
    if ([string]::IsNullOrWhiteSpace($plainKey)) {
        throw "No key was entered."
    }

    $lines = if (Test-Path -LiteralPath $envPath) {
        [Collections.Generic.List[string]](Get-Content -LiteralPath $envPath)
    } else {
        [Collections.Generic.List[string]]::new()
    }

    $replaced = $false
    for ($index = 0; $index -lt $lines.Count; $index++) {
        if ($lines[$index] -match "^GEMINI_API_KEY=") {
            $lines[$index] = "GEMINI_API_KEY=$plainKey"
            $replaced = $true
            break
        }
    }
    if (-not $replaced) {
        $lines.Insert(0, "GEMINI_API_KEY=$plainKey")
    }

    [IO.File]::WriteAllLines($envPath, $lines, [Text.UTF8Encoding]::new($false))
    Write-Host ""
    Write-Host "Gemini 3.6 Flash is configured locally." -ForegroundColor Green
    Write-Host "Restart the Drishti backend, then refresh System Controls."
} finally {
    if ($keyPointer -ne [IntPtr]::Zero) {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($keyPointer)
    }
    $plainKey = $null
    $secureKey = $null
}
