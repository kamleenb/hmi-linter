import assert from 'node:assert/strict';
import { type ChildProcess, execFile, spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { lstat, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const repoRoot = fileURLToPath(new URL('../../', import.meta.url));

/**
 * End-to-end proof that a real "npm install hmi-linter" from a registry --
 * as opposed to the `file:`-dependency shortcut examples/external-app uses
 * for its day-to-day demo -- leaves an external project able to lint with
 * this package's rules. Spins up Verdaccio (a real, if throwaway, private
 * npm registry) on an ephemeral port, publishes the actual built package to
 * it, installs it into a fresh project from nothing but that registry, and
 * runs Biome against it.
 *
 * This hits the network (Verdaccio proxies to the real npm registry for
 * this package's own dependencies) and spins up a server, so it's kept out
 * of `npm test`'s fast unit-test loop -- run it explicitly via
 * `npm run test:functional`.
 */

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (address && typeof address === 'object') {
        const { port } = address;
        server.close(() => resolve(port));
      } else {
        server.close(() => reject(new Error('Could not determine a free port')));
      }
    });
  });
}

async function waitForRegistry(url: string, timeoutMs = 30_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // not up yet
    }
    await sleep(300);
  }
  throw new Error(`Verdaccio never became reachable at ${url}`);
}

let registryDir: string;
let registryPort: number;
let registryUrl: string;
let registryProcess: ChildProcess;
let consumerDir: string;

const authArg = () => `--//localhost:${registryPort}/:_authToken=functional-test-token`;

before(async () => {
  registryDir = await mkdtemp(path.join(tmpdir(), 'hmi-linter-registry-'));
  registryPort = await getFreePort();
  registryUrl = `http://localhost:${registryPort}/`;

  // Anonymous publish/install on this throwaway instance only -- `**` still
  // proxies to the real npmjs registry so this package's own dependencies
  // (commander, wcag-contrast) resolve normally.
  await writeFile(
    path.join(registryDir, 'config.yaml'),
    `
storage: ${path.join(registryDir, 'storage')}
auth:
  htpasswd:
    file: ${path.join(registryDir, 'htpasswd')}
    max_users: -1
uplinks:
  npmjs:
    url: https://registry.npmjs.org/
packages:
  'hmi-linter':
    access: $all
    publish: $all
    unpublish: $all
  '@*/*':
    access: $all
    publish: $all
    proxy: npmjs
  '**':
    access: $all
    publish: $all
    proxy: npmjs
log: { type: stdout, format: pretty, level: warn }
`.trimStart(),
  );

  registryProcess = spawn(
    path.join(repoRoot, 'node_modules', '.bin', 'verdaccio'),
    ['--config', path.join(registryDir, 'config.yaml'), '--listen', String(registryPort)],
    { stdio: 'ignore' },
  );
  await waitForRegistry(registryUrl);

  // Build + publish the real package as it stands right now -- not a
  // fixture stand-in -- so this test fails if `files`/`bin`/exports drift.
  await execFileAsync('npm', ['run', 'build'], { cwd: repoRoot });
  await execFileAsync(
    'npm',
    ['publish', '--registry', registryUrl, authArg()],
    { cwd: repoRoot },
  );
});

after(async () => {
  registryProcess?.kill();
  await rm(registryDir, { recursive: true, force: true }).catch(() => {});
  await rm(consumerDir, { recursive: true, force: true }).catch(() => {});
});

test(
  'npm install from a private registry leaves an external project able to lint with hmi-linter\'s rules',
  { timeout: 120_000 },
  async () => {
    consumerDir = await mkdtemp(path.join(tmpdir(), 'hmi-linter-consumer-'));
    await writeFile(
      path.join(consumerDir, 'package.json'),
      JSON.stringify({ name: 'consumer-test', private: true, version: '0.0.0', type: 'module' }, null, 2),
    );
    await writeFile(
      path.join(consumerDir, 'biome.json'),
      JSON.stringify(
        {
          $schema: 'https://biomejs.dev/schemas/2.5.12/schema.json',
          vcs: { enabled: false },
          files: { includes: ['src/**'] },
          plugins: [
            './node_modules/hmi-linter/rules/no-literal-colors.grit',
            './node_modules/hmi-linter/rules/no-literal-spacing.grit',
          ],
        },
        null,
        2,
      ),
    );
    await mkdir(path.join(consumerDir, 'src'), { recursive: true });
    const fixturePath = path.join(consumerDir, 'src', 'example.tsx');
    await writeFile(fixturePath, "export const a = { color: '#ff0000', padding: '16px' };\n");

    // The actual install under test: nothing but the registry.
    await execFileAsync(
      'npm',
      ['install', 'hmi-linter', '--registry', registryUrl, authArg()],
      { cwd: consumerDir },
    );

    // A registry install copies real files -- unlike the file:../.. demo's
    // symlink -- confirm that, and that the bin entry landed.
    const hmiLinterDir = path.join(consumerDir, 'node_modules', 'hmi-linter');
    const stat = await lstat(hmiLinterDir);
    assert.equal(stat.isSymbolicLink(), false);
    const rulesFile = await readFile(
      path.join(hmiLinterDir, 'rules', 'no-literal-colors.grit'),
      'utf8',
    );
    assert.match(rulesFile, /register_diagnostic/);
    const binStat = await lstat(path.join(consumerDir, 'node_modules', '.bin', 'hmi-lint'));
    assert.ok(binStat.isSymbolicLink());

    // The actual functional claim: lint the external project, using this
    // repo's own Biome binary (a devDependency here only, same as any real
    // consumer would have their own), against the installed package's rules.
    const biomeBin = path.join(repoRoot, 'node_modules', '.bin', 'biome');
    const lintResult = await execFileAsync(biomeBin, ['lint', '.'], { cwd: consumerDir });
    // Biome writes the diagnostic bodies to stderr; stdout only carries the
    // "Checked N files.../Found N warnings" summary line.
    assert.match(lintResult.stderr, /Hardcoded color literal/);
    assert.match(lintResult.stderr, /Hardcoded pixel spacing/);

    // And the safe autofix, wired all the way through a real install.
    await execFileAsync(biomeBin, ['lint', '--write', '.'], { cwd: consumerDir });
    const fixed = await readFile(fixturePath, 'utf8');
    assert.match(fixed, /padding: theme\.spacing\(2\)/);
    assert.match(fixed, /color: '#ff0000'/); // unsafe fix correctly left alone
  },
);
