/** Somebody whose computer reaches the network only through a proxy. The proxy here lets nobody out. */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';

const PROXY = new URL('../src/proxy.ts', import.meta.url).href;
/** `.invalid` is an address that nobody can have, so without the proxy this goes nowhere. */
const ASK = `import(${JSON.stringify(PROXY)}).then(() => fetch('https://ledger.invalid/')).catch(() => {})`;

/** What the proxy was asked for, and what the program said. */
async function askThrough(env: (proxy: string) => NodeJS.ProcessEnv) {
  const asked: string[] = [];
  const proxy = http.createServer().on('connect', ({ url }, socket) => {
    asked.push(url!);
    socket.end('HTTP/1.1 502 Bad Gateway\r\n\r\n');
  });
  await new Promise<void>((done) => proxy.listen(0, '127.0.0.1', done));
  const address = `http://127.0.0.1:${(proxy.address() as AddressInfo).port}`;
  const clean = Object.entries(process.env).filter(([name]) => !/proxy/i.test(name));
  const child = spawn(process.execPath, ['-e', ASK], {
    env: { ...Object.fromEntries(clean), ...env(address) },
  });
  let said = '';
  child.stderr.on('data', (part) => (said += part));
  await new Promise((done) => child.on('close', done));
  proxy.close();
  return { asked, said };
}

test('questions go through a proxy, if there is one', async () => {
  const { asked, said } = await askThrough((proxy) => ({ HTTPS_PROXY: proxy }));
  if ('setGlobalProxyFromEnv' in http) assert.deepEqual(asked, ['ledger.invalid:443']);
  else assert.match(said, /set NODE_USE_ENV_PROXY=1/);
});

test('and nobody hears of proxies who has none', async () => {
  const { asked, said } = await askThrough(() => ({}));
  assert.deepEqual(asked, []);
  assert.equal(said, '');
});
