const test = require('node:test');
const assert = require('node:assert/strict');
const { inventory, audit } = require('./audit-dependencies.cjs');
const lock = `# yarn lockfile v1\n\nminimatch@^10.2.2, minimatch@11.0.8:\n  version "11.0.8"\n\n"@scope/example@^2":\n  version "2.0.1"\n`;
const exceptions = [{
  package: 'minimatch',
  advisory: 'GHSA-test-1234-5678',
  versions: ['11.0.8'],
  expires: '2099-01-01',
  reason: 'Temporary, scoped fixture',
}];

function auditWith(items, now = Date.now()) {
  return audit(lock, async (_, options) => {
    assert.deepEqual(JSON.parse(options.body).minimatch, ['11.0.8']);
    return { ok: true, json: async () => ({ minimatch: items }) };
  }, exceptions, now);
}

test('audita a versão resolvida e aplica exceção somente ao advisory e versão exatos', async () => {
  assert.deepEqual(inventory(lock), { minimatch: ['11.0.8'], '@scope/example': ['2.0.1'] });
  const matched = await auditWith([{
    severity: 'high',
    url: 'https://github.com/advisories/GHSA-test-1234-5678',
    vulnerable_versions: '<12',
  }]);
  assert.equal(matched.advisories[0].exception, exceptions[0]);

  const otherAdvisory = await auditWith([{
    severity: 'high',
    url: 'https://github.com/advisories/GHSA-other-1234-5678',
    vulnerable_versions: '<12',
  }]);
  assert.equal(otherAdvisory.advisories[0].exception, undefined);

  const otherSeverity = await auditWith([{
    severity: 'critical',
    url: 'https://github.com/advisories/GHSA-test-1234-5678',
    vulnerable_versions: '<12',
  }]);
  assert.equal(otherSeverity.advisories[0].exception, exceptions[0]);
});

test('exceção expirada para o mesmo pacote/versão falha fechada', async () => {
  await assert.rejects(
    auditWith([], Date.parse('2100-01-01T00:00:00Z')),
    /Exceção expirada para minimatch/,
  );
});

test('não oculta avisos moderados nem falhas do registro', async () => {
  const result = await auditWith([{
    severity: 'moderate',
    url: 'https://example.test/advisory',
    vulnerable_versions: '<12',
  }]);
  assert.equal(result.counts.moderate, 1);
  await assert.rejects(audit(lock, async () => ({ ok: false, status: 503 }), []), /503/);
  await assert.rejects(audit(lock, async () => ({ ok: true, json: async () => null }), []), /inválida/);
});
