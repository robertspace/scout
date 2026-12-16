// Builds the npm packages into dist/npm/, at the version Cargo.toml states:
//   node npm/build-packages.mjs binary <rust-target>   the package holding that target's binary and the drivers
//   node npm/build-packages.mjs main                   the package users install, which depends on all of those
// A binary package is whole on its own (binary, drivers, the JavaScript driver's parsers as dependencies): hooks and
// the MCP server start the binary directly, without going through Node.
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Each Rust target built, as Node names its platform and processor. */
const TARGETS = {
  'x86_64-pc-windows-msvc': { os: 'win32', cpu: 'x64' },
  'aarch64-pc-windows-msvc': { os: 'win32', cpu: 'arm64' },
  'x86_64-apple-darwin': { os: 'darwin', cpu: 'x64' },
  'aarch64-apple-darwin': { os: 'darwin', cpu: 'arm64' },
  // Linked against musl, so one build runs on every Linux whatever its C library.
  'x86_64-unknown-linux-musl': { os: 'linux', cpu: 'x64' },
  'aarch64-unknown-linux-musl': { os: 'linux', cpu: 'arm64' },
};

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const main = JSON.parse(readFileSync(join(root, 'npm/package.json'), 'utf8'));
const version = readFileSync(join(root, 'Cargo.toml'), 'utf8').match(/^version = "(.+)"$/m)[1];
/** Under the publisher's scope: npm's spam filter refuses unscoped names that differ only by a platform. */
const binaryPackageName = ({ os, cpu }) => `@robertnguyenn/scout-${os}-${cpu}`;

function freshDirectory(name) {
  const directory = join(root, 'dist/npm', name.replace('@', '').replace('/', '-'));
  rmSync(directory, { recursive: true, force: true });
  mkdirSync(directory, { recursive: true });
  return directory;
}

function writePackage(directory, manifest) {
  writeFileSync(join(directory, 'package.json'), JSON.stringify(manifest, null, 2) + '\n');
  console.log(`${manifest.name}@${manifest.version}: ${directory}`);
}

function buildBinaryPackage(target) {
  const platform = TARGETS[target];
  if (!platform) throw new Error(`unknown target ${target}; known: ${Object.keys(TARGETS).join(', ')}`);
  const binaryName = platform.os === 'win32' ? 'scout.exe' : 'scout';
  const built = join(root, 'target', target, 'release', binaryName);
  if (!existsSync(built)) throw new Error(`${built} is missing: run cargo build --release --target ${target}`);
  const directory = freshDirectory(binaryPackageName(platform));
  cpSync(built, join(directory, binaryName));
  chmodSync(join(directory, binaryName), 0o755);
  cpSync(join(root, 'drivers'), join(directory, 'drivers'), {
    recursive: true,
    filter: (source) => !/[\\/](node_modules|__pycache__)$|package-lock\.json$/.test(source),
  });
  const parsers = JSON.parse(readFileSync(join(root, 'drivers/javascript/package.json'), 'utf8')).dependencies;
  writePackage(directory, {
    name: binaryPackageName(platform),
    version,
    description: `${main.name} for ${platform.os} ${platform.cpu}: installed by ${main.name}, not on its own.`,
    repository: main.repository,
    os: [platform.os],
    cpu: [platform.cpu],
    files: [binaryName, 'drivers'],
    dependencies: parsers,
  });
}

function buildMainPackage() {
  const directory = freshDirectory(main.name);
  cpSync(join(root, 'npm/scout.js'), join(directory, 'scout.js'));
  cpSync(join(root, 'README.md'), join(directory, 'README.md'));
  const binaries = Object.fromEntries(Object.values(TARGETS).map((platform) => [binaryPackageName(platform), version]));
  writePackage(directory, { ...main, version, optionalDependencies: binaries });
}

const [kind, target] = process.argv.slice(2);
if (kind === 'binary') buildBinaryPackage(target);
else if (kind === 'main') buildMainPackage();
else {
  console.error('usage: node npm/build-packages.mjs binary <rust-target> | main');
  process.exit(2);
}
