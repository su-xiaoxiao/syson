import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { defineConfig, loadEnv } from 'vite';

const commitHash = require('child_process').execSync('git rev-parse --short HEAD').toString();

// Keep the optional reader's worker same-origin and load it only on demand.
function readerAssets() {
  const directory = dirname(require.resolve('elkjs/package.json'));
  const assets = new Map(['lib/elk-api.js', 'lib/elk-worker.min.js', 'LICENSE.md'].map((file) =>
    ['reader/' + file.split('/').pop(), readFileSync(resolve(directory, file))]
  ));
  return {
    name: 'syson-reader-assets',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const name = request.url?.split('?')[0].slice(1);
        if (!assets.has(name)) return next();
        response.setHeader('Content-Type', name.endsWith('.js') ? 'text/javascript' : 'text/plain');
        response.end(assets.get(name));
      });
    },
    generateBundle() {
      for (const [fileName, source] of assets) this.emitFile({ type: 'asset', fileName, source });
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), readerAssets()],
  build: {
    minify: mode !== 'development',
  },
  test: {
    environment: 'jsdom',
    coverage: {
      reporter: ['text', 'html'],
    },
  },
  //We define the process.env to avoid 'Uncaught ReferenceError: process is not defined'.
  //Dependencies (such as react-trello) might expect environment variables to be defined (REDUX_LOGGING in this case).
  define: {
    'process.env': { ...process.env, ...loadEnv(mode, process.cwd()) },
    'import.meta.env.VITE_APP_VERSION': JSON.stringify(process.env.npm_package_version),
    'import.meta.env.COMMIT_HASH': JSON.stringify(commitHash.trim()),
  },
}));
