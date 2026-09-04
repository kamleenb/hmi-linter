import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const repoRoot = fileURLToPath(new URL('../../', import.meta.url));

// Biome's `files.includes` only lints paths under src/** and examples/**, so
// the fixture has to live there even though it's scratch — not a repo-tracked
// example. Runs `biome lint --write` for real (this is an integration test
// against the actual plugin, not a unit test against rule logic in isolation).
async function lintWriteFixture(source: string): Promise<string> {
  const fixturePath = path.join(repoRoot, 'examples', `.tmp-${Date.now()}.tsx`);
  await writeFile(fixturePath, source);
  try {
    await execFileAsync('npx', ['biome', 'lint', '--write', fixturePath], {
      cwd: repoRoot,
    }).catch(() => {
      // biome exits non-zero when diagnostics remain (expected: the
      // non-multiple case is intentionally left as a manual warning)
    });
    return await readFile(fixturePath, 'utf8');
  } finally {
    await rm(fixturePath, { force: true });
  }
}

test('no-literal-spacing: exact 8px-scale multiples are safely autofixed to theme.spacing(n)', async () => {
  const result = await lintWriteFixture(
    `export const a = { padding: '16px' };\nexport const b = styled('div')({ gap: '4px' });\n`,
  );
  assert.match(result, /padding: theme\.spacing\(2\)/);
  assert.match(result, /gap: theme\.spacing\(0\.5\)/);
});

test('no-literal-spacing: non-multiple px values are left untouched (manual fix required)', async () => {
  const result = await lintWriteFixture(
    `export const a = { margin: '13px' };\n`,
  );
  assert.match(result, /margin: '13px'/);
});
