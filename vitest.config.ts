import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';

/**
 * Vitest config séparé de vite.config.ts pour éviter le process.exit(1)
 * lié à VITE_FOLDER_NAME qui n'est pas nécessaire pour les tests.
 */
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      // Même alias que `lucide-catalog-dev` dans vite.config.ts.
      'lucide-react/dist/esm/lucide-react.mjs?catalog': 'lucide-react',
    },
  },
  // Injecté par vite.config.ts au build. Valeur factice ici : les tests ne
  // doivent pas dépendre de la version en cours (cf. ed65051).
  define: { __BUILD_VERSION__: '"test"' },
  // Même raison que dans vite.config.ts : ne pas surveiller les venvs Python.
  server: { watch: { ignored: ['**/.venv*/**'] } },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: [
      'src/**/*.test.{ts,tsx,js,jsx}',
      'server/**/*.test.{ts,js}', // Routes Express (uploads, config…)
      '*.test.{ts,tsx,js,jsx}', // Ajout pour server.test.js
    ],
    server: {
      deps: {
        // Force Vite à transformer les modules CJS (lodash, @hakit/*...)
        inline: ['@hakit/core', '@hakit/components', 'lodash'],
      },
    },
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov', 'html'],
      include: ['src/**/*.{ts,tsx}', 'server.js'],
      exclude: ['src/**/*.stories.tsx', 'src/main.tsx', 'src/test/**'],
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 80,
      },
    },
  },
});
