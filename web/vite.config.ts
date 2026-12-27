import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type Plugin, defineConfig } from 'vite';
import { MAINNET, TESTNET } from '../src/network.ts';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/** What the scripts have written down, as files that anybody can load. The last one is for wallets. */
const DATA = {
  'census.json': here('../data/mainnet-census.json'),
  'lists.json': here('../data/lists.json'),
  'final.json': here('../data/final-list.json'),
};
const data: Plugin = {
  name: 'data',
  configureServer(server) {
    for (const [name, file] of Object.entries(DATA)) {
      server.middlewares.use(`/${name}`, (_, answer) => {
        answer.setHeader('content-type', 'application/json');
        answer.end(readFileSync(file));
      });
    }
  },
  generateBundle() {
    for (const [fileName, file] of Object.entries(DATA)) {
      this.emitFile({ type: 'asset', fileName, source: readFileSync(file) });
    }
  },
};

/**
 * A site of somebody else that uses dudkey.js. It is only copied: whoever takes the folder and
 * puts it on any server has the same.
 */
const example: Plugin = {
  name: 'example',
  generateBundle() {
    const folder = here('../examples/listing-desk/');
    for (const name of readdirSync(folder)) {
      const source = readFileSync(join(folder, name));
      this.emitFile({ type: 'asset', fileName: `example/${name}`, source });
    }
  },
};

/** The motel at night, which is the same on several pages. One that knows its headline says it. */
const room: Plugin = {
  name: 'room',
  transformIndexHtml: {
    order: 'pre',
    handler: (html) =>
      html.replace(/<!-- room(?:: (.+?))? -->/, (_, headline: string = 'One moment.') =>
        readFileSync(here('./room.html'), 'utf8').replace('One moment.', headline),
      ),
  },
};

/**
 * The pages make keys. So they run no code from elsewhere, and talk to nobody but this site
 * and the servers of the network.
 */
const policy: Plugin = {
  name: 'policy',
  apply: 'build',
  transformIndexHtml() {
    const servers = [TESTNET, MAINNET].flatMap(({ rpc, horizon, friendbot }) => [
      ...rpc,
      horizon,
      ...(friendbot ? [friendbot] : []),
    ]);
    const content = [
      "default-src 'none'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline'",
      "font-src 'self'",
      "img-src 'self' data:",
      `connect-src 'self' ${servers.map((server) => new URL(server).origin).join(' ')}`,
      "base-uri 'none'",
      "form-action 'none'",
    ].join('; ');
    const attrs = { 'http-equiv': 'Content-Security-Policy', content };
    return [{ tag: 'meta', attrs, injectTo: 'head-prepend' }];
  },
};

export default defineConfig({
  root: import.meta.dirname,
  // Works at any address, also below /dudkey/ on GitHub Pages.
  base: './',
  plugins: [data, room, example, policy],
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
    rolldownOptions: {
      // Whole paths, because the build and the server look for short ones in different folders.
      input: {
        motel: here('./index.html'),
        token: here('./token/index.html'),
        list: here('./list/index.html'),
        wallet: here('./wallet/index.html'),
        receipt: here('./receipt/index.html'),
        sale: here('./sale/index.html'),
        payout: here('./payout/index.html'),
        badge: here('./badge/index.html'),
        dudkey: here('./src/dudkey.ts'),
      },
      // Others load dudkey.js by its name, and need what it exports.
      preserveEntrySignatures: 'allow-extension',
      output: {
        entryFileNames: ({ name }) => (name === 'dudkey' ? 'dudkey.js' : 'assets/[name]-[hash].js'),
      },
    },
  },
  server: { port: 5199, strictPort: true },
  preview: { port: 5198, strictPort: true },
});
