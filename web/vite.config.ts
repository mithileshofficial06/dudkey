import { readFileSync } from 'node:fs';
import { type Plugin, defineConfig } from 'vite';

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

export default defineConfig({
  root: import.meta.dirname,
  // Works at any address, also below /dudkey/ on GitHub Pages.
  base: './',
  plugins: [census],
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
    rolldownOptions: {
      input: {
        motel: 'web/index.html',
        token: 'web/token/index.html',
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
