<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/lockup-dark.svg">
    <img src="docs/brand/lockup-light.svg" alt="scout" width="300">
  </picture>
</h1>

<p align="center"><strong>Give your AI agent X-ray vision: see every caller and every route a change will ripple through, before it writes a single line.</strong></p>

scout builds the caller tree of a function (or of a `file:line` from a stack trace) and walks it up to the routes, commands and events it affects. Use it from the command line, or through MCP in Claude Code and Codex.

Supports PHP, Laravel, JavaScript/TypeScript, Vue, Svelte, Python and Rust.

## Example

```bash
scout callers 'OrderService::place'
```

```text
OrderService::place  app/Services/OrderService.php:42
├─ CheckoutController::store  [call]  app/Http/Controllers/CheckoutController.php:30
│  └─ route POST /checkout  [route]
└─ RetryFailedOrders::handle  [call]  app/Jobs/RetryFailedOrders.php:18
```

## Install

Requires Rust ([rustup.rs](https://rustup.rs)).

```bash
git clone https://github.com/robertspace/scout.git ~/www/scout && ~/www/scout/install.sh
```

On Windows (PowerShell):

```powershell
git clone https://github.com/robertspace/scout.git $HOME\scout; powershell -ExecutionPolicy Bypass -File $HOME\scout\install.ps1
```

This installs the `scout` command and wires up the MCP server and hooks for Claude Code and Codex. Remove everything with `scout uninstall`.

## Usage

```bash
scout callers 'OrderService::place'               # PHP: class name
scout callers 'src/utils/price.js#formatPrice'    # JS/TS/Python/Rust: file#name
scout callers app/Services/OrderService.php:57    # from a stack trace
scout locate  app/Services/OrderService.php:57    # which function owns this line
scout status                                      # setup and background processes
```

Every caller comes with a confidence level: `exact`, `likely` or `unresolved`.

How it works, hooks and per-language limits: [docs/usage.md](docs/usage.md).
