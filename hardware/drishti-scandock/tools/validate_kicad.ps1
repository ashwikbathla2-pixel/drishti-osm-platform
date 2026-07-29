[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$schematic = Join-Path $projectRoot 'drishti-scandock.kicad_sch'
$board = Join-Path $projectRoot 'drishti-scandock.kicad_pcb'
$reportDir = Join-Path $projectRoot 'reports'

$kicad = Get-Command 'kicad-cli' -ErrorAction SilentlyContinue
if ($null -eq $kicad) {
    [Console]::Error.WriteLine('kicad-cli was not found. Install KiCad 9.x and add its bin directory to PATH. No ERC/DRC claim can be made.')
    exit 2
}

$version = (& $kicad.Source version 2>&1 | Out-String).Trim()
Write-Host "KiCad CLI: $($kicad.Source)"
Write-Host "Version: $version"

if ($version -notmatch '^9\.') {
    [Console]::Error.WriteLine("This scaffold targets KiCad 9.x; detected '$version'. Open/save conversion has not been reviewed.")
    exit 3
}

New-Item -ItemType Directory -Path $reportDir -Force | Out-Null

$ercReport = Join-Path $reportDir 'erc.json'
& $kicad.Source sch erc --format json --severity-all --exit-code-violations --output $ercReport $schematic
$ercExit = $LASTEXITCODE

$drcReport = Join-Path $reportDir 'drc.json'
& $kicad.Source pcb drc --format json --severity-all --all-track-errors --schematic-parity --exit-code-violations --output $drcReport $board
$drcExit = $LASTEXITCODE

if ($ercExit -ne 0 -or $drcExit -ne 0) {
    [Console]::Error.WriteLine("Validation failed. ERC exit=$ercExit; DRC exit=$drcExit. Review $reportDir.")
    exit 5
}

Write-Host "KiCad ERC and DRC completed with zero reported violations."
Write-Warning 'This does not validate signal integrity, impedance, thermals, safety, EMC, optics, mechanics, or manufacturability.'
