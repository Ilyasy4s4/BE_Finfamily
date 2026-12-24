import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// Unit test murni (domain/logika keuangan). Nest DI tidak dipakai di sini.
export default defineConfig({
  plugins: [
    swc.vite({
      module: { type: 'es6' },
      jsc: {
        target: 'es2023',
        parser: { syntax: 'typescript', decorators: true },
        transform: { legacyDecorator: true, decoratorMetadata: true },
      },
    }),
  ],
  test: {
    globals: true,
    root: './',
    include: ['src/**/*.spec.ts'],
  },
});
