import { readFileSync, readdirSync } from 'node:fs';
import { type Plugin, defineConfig } from 'vite';
import { MAINNET, TESTNET } from '../src/network.ts';

const here = (path: string) => new URL(path, import.meta.url);

/** The last scan of mainnet, as a file that anybody can load. */
const census: Plugin = {
  name: 'census',
  configureServer(server) {
    server.middlewares.use('/census.json', (_, answer) => {
      answer.setHeader('content-type', 'application/json');
      answer.end(readFileSync(here('../data/mainnet-census.json')));
    });
  },
  generateBundle() {
    const source = readFileSync(here('../data/mainnet-census.json'));
    this.emitFile({ type: 'asset', fileName: 'census.json', source });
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
      const source = readFileSync(new URL(name, folder));
      this.emitFile({ type: 'asset', fileName: `example/${name}`, source });
    }
  },
};

/** The motel at night, which is the same on several pages. */
const room: Plugin = {
  name: 'room',
  transformIndexHtml: {
    order: 'pre',
    handler: (html) =>
      html.replace('<!-- room -->', () => readFileSync(here('./room.html'), 'utf8')),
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
  plugins: [census, room, example, policy],
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
    rolldownOptions: {
      input: {
        motel: 'web/index.html',
        token: 'web/token/index.html',
        list: 'web/list/index.html',
        receipt: 'web/receipt/index.html',
        sale: 'web/sale/index.html',
        payout: 'web/payout/index.html',
        badge: 'web/badge/index.html',
        dudkey: 'web/src/dudkey.ts',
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
