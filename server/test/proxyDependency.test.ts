import assert from 'node:assert/strict';
import http from 'node:http';
import { createRequire } from 'node:module';
import { connect, type Socket } from 'node:net';
import { test, type TestContext } from 'node:test';

const sqliteRequire = createRequire(require.resolve('sqlite3/package.json'));
const buildRequire = createRequire(
  sqliteRequire.resolve('node-gyp/package.json')
);
const { version } = buildRequire('./package.json');
const { download } = buildRequire('./lib/download.js');

async function listen(t: TestContext, server: http.Server) {
  const sockets = new Set<Socket>();
  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
  });
  t.after(async () => {
    for (const socket of sockets) socket.destroy();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  return address.port;
}

function downloadThrough(port: number, url: string) {
  return download(
    {
      version,
      opts: {
        proxy: 'http://127.0.0.1:' + port,
        noproxy: 'localhost.invalid',
      },
    },
    url
  );
}

test(
  'SQLite native-build downloader forwards HTTP through a CONNECT proxy',
  { timeout: 5000 },
  async (t) => {
    const target = http.createServer((request, response) => {
      assert.equal(request.url, '/package');
      response.end('proxied');
    });
    const targetPort = await listen(t, target);
    const proxy = http.createServer();
    let tunnels = 0;
    proxy.on('connect', (request, socket, head) => {
      assert.equal(request.url, '127.0.0.1:' + targetPort);
      const upstream = connect(targetPort, '127.0.0.1', () => {
        tunnels += 1;
        socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        upstream.write(head);
        socket.pipe(upstream).pipe(socket);
      });
      upstream.once('error', () => socket.destroy());
      upstream.once('close', () => socket.destroy());
      socket.once('close', () => upstream.destroy());
    });
    const proxyPort = await listen(t, proxy);
    const response = await downloadThrough(
      proxyPort,
      'http://127.0.0.1:' + targetPort + '/package'
    );
    assert.equal(response.status, 200);
    assert.equal(await response.text(), 'proxied');
    assert.equal(tunnels, 1);
  }
);

test(
  'SQLite native-build downloader rejects refused proxy tunnels',
  { timeout: 5000 },
  async (t) => {
    const proxy = http.createServer();
    let attempts = 0;
    proxy.on('connect', (_request, socket) => {
      attempts += 1;
      socket.end('HTTP/1.1 407 Proxy Authentication Required\r\n\r\n');
    });
    const port = await listen(t, proxy);
    await assert.rejects(
      downloadThrough(port, 'http://127.0.0.1:' + port + '/package')
    );
    assert.equal(attempts, 1);
  }
);
