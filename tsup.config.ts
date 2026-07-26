import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/cli.ts'],
  format: ['cjs'],
  outDir: 'dist',
  clean: true,
  target: 'node18',
  platform: 'node',
  splitting: false,
  sourcemap: true,
  banner: {
    js: '#!/usr/bin/env node',
  },
  // Only keep @inquirer/prompts external (it has dynamic requires)
  // Bundle everything else — esbuild converts ESM→CJS
  external: ['@inquirer/prompts'],
  // Shims for Node built-ins that esbuild can't bundle
  esbuildOptions(options) {
    options.platform = 'node';
  },
});
