const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const lockfile = require('@yarnpkg/lockfile');
const room = require('./package.json');
const packageLock = require('./package-lock.json');

const lock = lockfile.parse(readFileSync(resolve(__dirname, '../../yarn.lock'), 'utf8')).object;

function yarnVersion(name) {
  const entries = Object.entries(lock).filter(([selector]) => selector.startsWith(`${name}@`));
  return [...new Set(entries.map(([, entry]) => entry.version))];
}

test('excalidraw-room fixes engine.io and ws to patched production versions', () => {
  assert.equal(room.overrides['engine.io'], '^6.6.13');
  assert.equal(room.overrides.ws, '^8.23.1');
  assert.equal(packageLock.packages['node_modules/engine.io'].version, '6.6.13');
  assert.equal(packageLock.packages['node_modules/engine.io/node_modules/ws'], undefined);
  assert.equal(packageLock.packages['node_modules/ws'].version, '8.23.1');
  assert.ok(yarnVersion('engine.io').every((version) => version === '6.6.13'));
  assert.ok(yarnVersion('ws').every((version) => version === '8.23.1'));
});
