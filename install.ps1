# Sets scout up on Windows from nothing: checks Rust, builds, then `scout setup` (the `scout` command, MCP for
# Claude Code and Codex, Claude Code hooks, agent instructions, JavaScript parsers). `--dry-run` only shows it.
$ErrorActionPreference = 'Stop'
if (-not (Get-Command cargo -ErrorAction SilentlyContinue)) {
    Write-Host 'Rust is required: https://rustup.rs (then run this again)'
    exit 1
}
cargo build --release --quiet --manifest-path "$PSScriptRoot\Cargo.toml"
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
& "$PSScriptRoot\target\release\scout.exe" setup @args
exit $LASTEXITCODE
