import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const require = createRequire(import.meta.url);
const sqlitePackage = require.resolve('sqlite3/package.json');
const expectedTar = require('../package.json').pnpm.overrides.tar;
const sqliteRequire = createRequire(sqlitePackage);
const gypPackages = [
  require.resolve('node-gyp/package.json'),
  sqliteRequire.resolve('node-gyp/package.json'),
];
const tar = createRequire(gypPackages[0])('tar');
const scratch = await mkdtemp(join(tmpdir(), 'requests-native-archive-'));
const version = process.versions.node;
const header = 'synthetic header\n';
const archiveRoot = `node-v${version}`;
const archiveName = `${archiveRoot}-headers.tar.gz`;
const lib = Buffer.from('synthetic node.lib fixture');
let archive;
let checksumMatches = true;

function digest(data) {
  return createHash('sha256').update(data).digest('hex');
}

const server = createServer((request, response) => {
  const relative = request.url?.replace(`/v${version}/`, '');
  if (relative === archiveName) {
    response.end(archive);
  } else if (/^win-(x86|x64|arm64)\/node\.lib$/.test(relative ?? '')) {
    response.end(lib);
  } else if (relative === 'SHASUMS256.txt') {
    response.end(
      `${checksumMatches ? digest(archive) : '0'.repeat(64)}  ${archiveName}\n` +
        ['x86', 'x64', 'arm64']
          .map((arch) => `${digest(lib)}  win-${arch}/node.lib\n`)
          .join('')
    );
  } else {
    response.writeHead(404).end();
  }
});

try {
  const input = join(scratch, archiveRoot, 'include', 'node');
  await mkdir(input, { recursive: true });
  await writeFile(join(input, 'node.h'), header);
  await writeFile(join(input, 'ignored.txt'), 'outside the header allowlist');
  const archivePath = join(scratch, archiveName);
  await tar.create({ cwd: scratch, file: archivePath, gzip: true }, [
    archiveRoot,
  ]);
  archive = await readFile(archivePath);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const dist = `http://127.0.0.1:${server.address().port}`;
  for (const [index, gypPackage] of gypPackages.entries()) {
    const gypRequire = createRequire(gypPackage);
    assert.equal(gypRequire('tar/package.json').version, expectedTar);
    const gyp = join(dirname(gypPackage), 'bin', 'node-gyp.js');
    const temporary = join(scratch, `tmp-${index}`);
    await mkdir(temporary);
    const env = {
      ...process.env,
      NO_PROXY: '127.0.0.1',
      no_proxy: '127.0.0.1',
      TMPDIR: temporary,
      TEMP: temporary,
      TMP: temporary,
    };
    const install = (kind, ...extra) =>
      run(
        process.execPath,
        [
          gyp,
          'install',
          '--devdir',
          join(scratch, kind),
          '--dist-url',
          dist,
          ...extra,
        ],
        { env, timeout: 30000 }
      );
    for (const [kind, extra] of [
      [`download-${index}`, []],
      [`local-${index}`, ['--tarball', archivePath]],
    ]) {
      await install(kind, ...extra);
      const installed = join(scratch, kind, version, 'include', 'node');
      assert.equal(await readFile(join(installed, 'node.h'), 'utf8'), header);
      assert(!existsSync(join(installed, 'ignored.txt')));
      assert(!existsSync(join(scratch, kind, version, '.headers.tgz')));
    }
    checksumMatches = false;
    await assert.rejects(install(`mismatch-${index}`), /not match remote/);
    checksumMatches = true;
    assert(
      !existsSync(join(scratch, `mismatch-${index}`, version, 'installVersion'))
    );
    assert.deepEqual(await readdir(temporary), []);
    console.log(
      `node-gyp ${gypRequire('./package.json').version}: download, local archive and checksum rollback passed`
    );
  }

  assert.equal(sqliteRequire('tar/package.json').version, expectedTar);
  const extract = join(dirname(sqlitePackage), 'deps', 'extract.js');
  const sqliteOutput = join(scratch, 'sqlite');
  await mkdir(sqliteOutput);
  await run(process.execPath, [extract, archivePath, sqliteOutput], {
    timeout: 30000,
  });
  assert.equal(
    await readFile(
      join(sqliteOutput, archiveRoot, 'include', 'node', 'node.h'),
      'utf8'
    ),
    header
  );
  console.log('sqlite3 extraction completed before process exit');

  if (process.argv.includes('--build-sqlite')) {
    const nodeRoot = dirname(dirname(process.execPath));
    const build = await run(
      process.execPath,
      [
        join(dirname(gypPackages[0]), 'bin', 'node-gyp.js'),
        'rebuild',
        '--directory',
        dirname(sqlitePackage),
        '--nodedir',
        nodeRoot,
      ],
      { timeout: 240000, maxBuffer: 8 * 1024 * 1024 }
    );
    process.stdout.write(build.stdout);
    process.stderr.write(build.stderr);
    const sqlite = require('sqlite3');
    const db = new sqlite.Database(':memory:');
    try {
      const row = await new Promise((resolve, reject) => {
        db.get(
          'SELECT sqlite_version() AS version, 42 AS value',
          (error, value) => (error ? reject(error) : resolve(value))
        );
      });
      assert.equal(row.value, 42);
      assert.match(row.version, /^\d+\.\d+\.\d+$/);
      console.log(
        `Compiled SQLite ${row.version} and queried it on ${process.version} ${process.arch}`
      );
    } finally {
      await new Promise((resolve, reject) => {
        db.close((error) => (error ? reject(error) : resolve()));
      });
    }
  }
} catch (error) {
  if (error.stderr) process.stderr.write(error.stderr);
  throw error;
} finally {
  if (server.listening) await new Promise((resolve) => server.close(resolve));
  await rm(scratch, { recursive: true, force: true, maxRetries: 3 });
}
