import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { type Plugin, defineConfig } from 'vite';
import { MAINNET, TESTNET } from '../src/network.ts';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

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
  plugins: [census, policy],
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
    rolldownOptions: {
      input: {
        motel: here('./index.html'),
        token: here('./token/index.html'),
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
