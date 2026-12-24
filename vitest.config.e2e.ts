import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// E2E test: menjalankan Nest app penuh (Express + TypeORM + PostgreSQL test).
// SWC dipakai agar emitDecoratorMetadata (DI Nest) tetap bekerja di Vitest.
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
    include: ['test/**/*.e2e-spec.ts'],
    // Semua file e2e memakai database yang sama: jalankan berurutan.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
