# Usage guide

## How it works

```
scout callers X ──► per-project daemon ──► per-language driver ──► caller tree
   (CLI / MCP)       (watches saved files,   (PHP · Laravel · JS/TS ·     + affected entry points
                      caches answers)         Python · rust-analyzer)
```

- On the first query, scout starts a background daemon for the project. It shuts itself down after 10 idle minutes to free RAM; the next session restarts Python/JS/PHP quickly from cache, while large Rust projects take 15–40 seconds.
- The daemon notices files as you save them and updates right away, so most of the work is already done when you ask. Every query still runs a quick check over all files.
- Asking again is near-instant: answers are kept until a relevant file changes.
- For a 10,000-file Laravel backend (5,300 PHP files), the daemon holds about 600 MB when started from cache: PHP keeps parse results in igbinary format (repeated names stored once), compiled PHP code lives on disk (`~/.cache/scout/php-opcache`, pruned above 512 MB) instead of shared memory, and the pre-forked worker is re-forked after warm-up so it does not hold a stale copy of memory.
- Python, JavaScript/TypeScript and PHP store parse results in `~/.cache/scout` (a few MB to a few tens of MB per project). The first query of a new session drops from 11–15 seconds to about 1 second on 6,000–8,000-file projects, and from about 90 seconds to about 10 seconds on a 5,000-file Laravel backend. Files changed while the daemon was off are still re-read. `scout status` reports the cache size; `scout uninstall` removes it.
- A new git worktree of a PHP project that already has a cache starts from the parse results of its most recent sibling worktree and only re-reads files that differ. On a 5,000-file Laravel backend, warm-up CPU drops from about 29 seconds to 1–5 seconds, with identical results.
- Several projects starting at once do not take over the machine. Whole-project indexing at startup waits for one of the machine-wide slots (half the cores by default) and does not run when free RAM is below 1.5 GB. When the daemons together exceed the memory budget (40% of RAM by default), the one idle the longest is shut down. A daemon that is answering, or was asked within the last minute, is never shut down.

Each language is understood by its own tooling:

| Language | Analyzer |
|---|---|
| PHP | PHP's own tokenizer and Reflection |
| Laravel | boots the real app to read routes, events and commands |
| JavaScript, TypeScript, React, Vue, Svelte, MDX | the TypeScript parser, the Vue/Svelte compilers, the project's Vite config (aliases, auto-imported components, entry files) |
| Python | CPython's `ast`, nothing extra to install |
| Rust | `rust-analyzer` (`rustup component add rust-analyzer`) |

## Features

- [x] `scout callers` by function name, by `file#name`, or by `file:line` from a stack trace
- [x] `scout locate file:line`: which function owns this line
- [x] Caller trees that reach entry points: routes, artisan commands, events, schedules, top-level file code
- [x] Three confidence levels: `exact`, `likely`, `unresolved`
- [x] `--compact` for widely used functions; `--tests` to list call sites in tests too
- [x] Laravel: scopes, accessors, middleware, form requests, policies, facades, `__call`, macros
- [x] pnpm, yarn, bun and npm workspace monorepos: internal package imports resolve to source files via `exports`/`types`/`main`
- [x] Implicit calls in Python (`with`, `for`, `len(x)`, `__getattr__`...) and Rust (`?`, `Display`, `Iterator`, `Deref`...)
- [x] `scout locate file:line,line,…`: functions around several lines at once
- [x] MCP server (`callers`, `locate`) and Claude Code hooks: callers of the function about to be edited (before `Edit`), of a stack trace line or `Class::method` in the prompt, of any function just changed however it was changed, plus one reminder at the end of the turn
- [x] Other languages (C/C++, Java, C#, Go...): every call site by name, marked `unresolved`

## Install

Windows, macOS and Linux (x64 and arm64), with Node.js 18 or newer:

```bash
npm install -g scout-callers     # or: pnpm add -g, bun add -g, yarn global add
scout setup
```

The package brings a ready-built binary for the machine; no Rust is needed. To update, update the package the same way and run `scout setup` again (the binary's path can change with the version).

### From source

Requires Rust (`cargo`, from https://rustup.rs). Then:

```bash
git clone https://github.com/robertspace/scout.git ~/www/scout && ~/www/scout/install.sh
```

On Windows (PowerShell):

```powershell
git clone https://github.com/robertspace/scout.git $HOME\scout; powershell -ExecutionPolicy Bypass -File $HOME\scout\install.ps1
```

This builds the tool and runs `scout setup`.

### What `scout setup` does

- creates the `scout` command in `~/.local/bin` (on Windows: `scout.cmd` for PowerShell and cmd, and `scout` for Git Bash; setup says so when that folder is not in `PATH`);
- registers the MCP server for Claude Code and Codex (other agents: add an MCP server that runs `scout mcp`);
- installs Claude Code hooks:
  - session start: the repo's daemon starts indexing, and scout records the base commit to know what this session changes;
  - user prompt: a daemon that shut down while idle is restarted; if the prompt contains a stack trace line (`app/X.php:57`, PHP's `X.php(57)`, Python's `File "x.py", line 57`, including server paths such as `/var/www/html/app/...`, skipping frames in `vendor`/`node_modules`), a `Class::method`/`Class@method`, or a function name in backticks (`` `toSearchSlug` ``), the agent receives its callers along with the prompt (up to 3 locations, stack trace lines first);
  - before the agent edits with `Edit`/`MultiEdit`, or overwrites a file with `Write`: scout finds the function containing the text about to be replaced (for `Write`: the lines that differ between the current file and the new content) and provides its direct callers, so the agent edits knowing what depends on it. A function about to be deleted or renamed is looked up while it still has its old name. Warm daemon: about 60–90 ms; an edit is never held for more than 1.5 seconds;
  - after every code change by the agent, whether through `Edit`, `Write` or a shell command (`sed -i`, a Python script): scout diffs files against the base commit, finds the functions around the changed lines and immediately provides callers for the ones the agent has not seen yet. A shell command that changes no files costs a single `git status`;
  - before the agent ends its turn (including changes made by subagents): if any function changed in the session still has unseen callers, scout lists them and the agent goes one more round to check. Each function is mentioned only once, even if the agent committed in between;
  - the agent greps for a function name (including inside `$( … )` or chained searches): it also receives the exact caller list. The grep still runs normally; the hook adds 15 ms at the median and never more than 1.5 seconds. Greps that filter another command's output or search `.env`, `.md` or `.json` files are skipped. The first grep in a repo without a running daemon starts it, so it may not include results yet;
  - when the agent asks for `callers` itself (MCP or CLI), that function counts as seen; a function provided at one step is not repeated at a later one;
  - every time a hook hands callers to the agent, the user sees a line such as `scout: callers of App\Services\OrderService::place given to Claude`;
- adds a few lines of guidance to `~/.claude/CLAUDE.md` and `~/.codex/AGENTS.md`;
- installs a fallback JavaScript parser for projects without their own `typescript` (from source; the package brings it);
- reports which code analyzers the machine has (PHP, Node, Python, rust-analyzer).

> [!TIP]
> To preview without changing anything: `install.sh --dry-run` (Windows: `install.ps1 --dry-run`).

### Management

```bash
scout status          # what is wired up, which daemons are running
scout stop [repo]     # stop the daemon (the next query restarts it)
scout logs [repo]     # tail of the daemon log
scout update          # from source: pull the latest tool code, rebuild, reinstall
scout uninstall       # remove everything setup added
```

`scout stop` also stops the language analyzers the daemon opened, including a `rust-analyzer` that is still loading.

`scout status` also reports each daemon's RAM, slots in use, and, per day: the percentage of agent searches and code changes the hooks enriched with callers, and the percentage of turn endings where the agent had seen the callers of every function it changed (`finish … all-shown`), with reasons for the misses. Tunable through environment variables:

| Variable | Default | Meaning |
|---|---|---|
| `SCOUT_MAX_WORKERS` | half the cores | concurrent project indexing jobs machine-wide; `0` = unlimited |
| `SCOUT_MIN_AVAILABLE_MB` | `1536` | minimum free RAM to start an indexing job |
| `SCOUT_MEMORY_BUDGET` | 40% of RAM (MB) | RAM ceiling for all daemons combined; `0` = unlimited |

`scout setup` also installs the `scout` skill for Claude Code (`~/.claude/skills/scout/SKILL.md`) and registers the MCP server with `alwaysLoad`, so the `callers` tool loads with the session instead of sitting in the list of tools that must be searched for first.

## Querying

PHP uses class names:

```bash
scout callers 'OrderService::place'
```

Holding a stack trace line? Ask directly with file and line number:

```bash
scout callers app/Services/OrderService.php:57
scout locate  app/Services/OrderService.php:57    # only which function owns this line
```

JavaScript, TypeScript, Vue, Svelte, React, Python and Rust use `file#name` symbols:

```bash
scout callers 'src/utils/price.js#formatPrice'
scout callers 'src/components/CartItem.vue#default'   # who uses this component
scout callers 'app/billing.py#Invoice.total'           # a class method
scout callers 'src/cart.rs#Cart::add'                  # Rust uses `::` as in code
scout callers formatPrice                              # or just the name, if unique
```

- `--tests`: also list call sites in tests (by default they are only counted).
- `--compact`: a widely used function can produce a tree thousands of lines long. The compact form gives direct callers with their code line, then every other affected location grouped by file, then the lines that need manual reading. Agents using MCP get the compact form by default.
- `--depth`: limit the tree depth.

## Reading results

Each line tells you **who calls**, **how certain** it is, and **where**:

| Level | Meaning |
|---|---|
| `exact` | certain, because the type is declared explicitly |
| `likely` | almost certain, e.g. a call through a parent class or interface |
| `unresolved` | the tool cannot tell what the variable is, so it is still listed for you to check |

- "Affected entry points" are the entry points impacted: routes, artisan commands, events, schedules. Top-level file code (outside any function, as in `routes/console.php`) runs when the file loads, so it also counts as an entry point.
- The `#a1f3` suffix is a fingerprint of that code line. Editing the line changes the fingerprint, so it is easy to tell whether an older result still matches.
- Asking for a name that does not exist (typo, deleted) returns `Not found`.

## Limits

scout says plainly where it is unsure instead of silently skipping.

### All languages

- Calls through a name held in a variable, such as `$obj->$method()` or `$class::create()`, cannot be resolved with certainty by any tool. They are always listed as `unresolved`.
- Calls on an object of unknown origin (`item.save()` where `item` is passed in from elsewhere) are matched by name only, so they are listed as `unresolved`. For PHP, such lines are only listed in files that mention the class name (otherwise every `->save()` in the project would show up). Results of a project function (`const { save } = useCart()`, `const cart = useCart(); cart.add()`) are traced.
- The change-tracking hooks only see functions that still exist: for a deleted or renamed function, only the enclosing function of the deletion is looked up, and callers of the old name must be queried by hand. New files (absent from the session's base commit) are not looked up, since nothing called them before the session. Shell commands that edit files in a repo other than the working directory are only seen once the session has edited that repo with `Edit`/`Write`. When the agent touches a file that already had uncommitted changes before the session, those older changes are looked up too.
- Imports that point into the project but resolve to no file (wrong path, unbuilt package) still have their calls listed as `unresolved`, not dropped.
- A very broad query (no `--depth` on a widely used function) stops after 10 seconds, returns what it has walked so far and states where it was cut; query one of those callers to go deeper. If you interrupt the command, the daemon abandons that query immediately so the next one does not wait.
- If a language analyzer hangs (no progress for 20 seconds), scout restarts it and retries once. If it still hangs, the answer carries a warning that the language could not answer, instead of hanging forever.

### PHP and Laravel

- A function stored in a property to call later (`$this->handler = [$this, 'sendMail']`) is `unresolved`: its callers are the places that read that property.
- Methods in anonymous classes (`new class extends Base { ... }`) are named `OuterClass@anonymous_<line>::method`. Their callers are the callers of the same method on the parent class or interface, marked `likely`.
- If a file makes PHP abort while loading (for example a method declared twice), scout names that file and the files depending on it that could not be analyzed; other files still answer. Once fixed, the next file change re-reads them. Test files are only reported when you query with `--tests`.
- Classes whose `__call` forwards calls (JSON resource to model) and `@mixin X` docblocks: methods they do not declare resolve to `X`, marked `likely`.
- Git worktrees whose `vendor/` is a symlink to another checkout: the project's own classes still load from the worktree, not from the other checkout's branch.
- Laravel calls many things by convention, without naming them. The tool resolves: scope `scopeActive` ← `->active()`, accessor `getFullNameAttribute` ← `->full_name`, middleware ← the routes it is attached to (grouped into one line when many), form request ← the action that receives it, policy ← `authorize('update', ...)`/`can(...)`, the class behind a facade ← `Cache::remember(...)`, `__call` ← calls to undeclared methods, macros (`Builder::macro('myMacro', ...)` becomes method `Builder::myMacro`) ← every `->myMacro(`.
- Large projects: on first start the daemon reads every file (about 30 seconds for 5,000 files). Queries arriving meanwhile are still correct but take a few seconds; after that, each query takes tens of milliseconds.
- PHP uses `rg` (ripgrep) to find files quickly when available; otherwise scout builds a one-time word → file index (about 0.7 seconds for 5,000 files) and only reads files containing the searched word, with the same results.
- Laravel: scout boots the real app with the project's `.env`, so if the app queries the database at boot, scout does too. If boot fails (for example the database is unreachable), routes, events and commands are not linked and the answer carries a warning; scout retries on the next file change or after 30 seconds.
- On Windows, PHP has no `pcntl`: scout is still correct but slower after each PHP file edit (the PHP driver restarts, about a second). A hook that asks during that restart gets no answer within its 1.5 seconds and adds nothing; the next one does.

### JavaScript, TypeScript and MDX

- Monorepos: `import { x } from '@acme/utils'` resolves to that package's source file via `exports`/`types`/`main`; TypeScript ESM-style `./util.js` is understood as `./util.ts`.
- MDX: only `import`/`export` statements and component tags (`<Callout>`) are read; `{...}` expressions inside prose are not.

### Python

- Implicit calls `with X()`, `for x in X()`, `x()`, `len(x)`/`str(x)`/..., `x.missing_attribute` resolve to `__enter__`/`__exit__`, `__iter__`, `__call__`, `__len__`/`__str__`/..., `__getattr__`.
- The daemon pre-indexes the whole project with a few worker processes (about 12 seconds for 8,400 files).

### Rust

- `rust-analyzer` only starts when a query touches a `.rs` file (a mostly TypeScript project with one crate does not pay for it). The first Rust query waits for it to build its index (15–45 seconds on a 5,000-file workspace), and it holds several GB of RAM (about 4–6.5 GB on that workspace).
- In multi-crate workspaces, same-named calls in crates that do not depend on the target crate are excluded up front using `Cargo.toml`. The first query for a widely used function may take a few seconds; repeat queries are fast.
- Querying the instant after saving a large file takes about 0.5–1 second (rust-analyzer re-analyzes); a second later it takes tens of milliseconds.
- Implicit calls are listed as `unresolved` in functions that mention the target type: `?`/`.into()` for `From`, `{}`/`.to_string()` for `Display`, `{:?}` for `Debug`, `for ... in` for `Iterator`/`IntoIterator`, `*x` for `Deref`.
- Functions generated by `macro_rules!` are named `file.rs#name@line` (the line where `fn name` is written in the macro).
- scout only reads code: it does not run the project's build scripts or proc macros, and does not download the toolchain pinned by `rust-toolchain.toml` (if it is missing, answers carry a warning). Code that only compiles on another OS (`#[cfg(windows)]`) is listed as `unresolved`.

## Technology

Rust (CLI, daemon, MCP) · PHP, Node.js and Python drivers · [`rust-analyzer`](https://rust-analyzer.github.io) · [`notify`](https://github.com/notify-rs/notify) for file watching · [`ignore`](https://github.com/BurntSushi/ripgrep/tree/master/crates/ignore) for directory walking

## Releasing

Set the version in `Cargo.toml`, commit, then push a tag `v<version>`. The `release` workflow builds the six binaries, packs one npm package per platform (`npm/build-packages.mjs`) and publishes them with the main package. It needs the repository secret `NPM_TOKEN`, an npm token allowed to publish.

## Contributing

Each language is a driver in `drivers/<language>/` (declared in `driver.json`); the Rust code in `src/` handles the daemon, caching and caller trees. Open an issue or a PR against `main`.
