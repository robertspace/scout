#!/usr/bin/env node
// Starts the scout binary built for this machine: it comes in a package of its own, named after the platform, which
// the package manager installs alone among its siblings.
const { spawnSync } = require('node:child_process');
const { optionalDependencies } = require('./package.json');

const platform = `${process.platform}-${process.arch}`;
const binaryPackage = Object.keys(optionalDependencies).find((name) => name.endsWith(`-${platform}`));
if (!binaryPackage) {
  console.error(`scout: there is no build for ${platform}.`);
  process.exit(1);
}
let binary;
try {
  binary = require.resolve(`${binaryPackage}/${process.platform === 'win32' ? 'scout.exe' : 'scout'}`);
} catch {
  console.error(`scout: the package ${binaryPackage} is not installed: optional dependencies were left out (install again without --omit=optional / --no-optional).`);
  process.exit(1);
}
const run = spawnSync(binary, process.argv.slice(2), { stdio: 'inherit' });
if (run.error) {
  console.error(`scout: cannot start ${binary}: ${run.error.message}`);
  process.exit(1);
}
process.exit(run.status ?? 1);
