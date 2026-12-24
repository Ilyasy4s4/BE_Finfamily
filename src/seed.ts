import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { SeedService } from './seed/seed.service.js';

// Saat dijalankan lewat CLI (`npm run seed`), seeding otomatis saat bootstrap
// dimatikan supaya tidak berjalan dua kali; CLI memanggil seedIfEmpty sendiri.
process.env.SEED_ON_START = 'false';

async function bootstrap(): Promise<void> {
  const logger = new Logger('Seed');
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });
  try {
    const seedService = app.get(SeedService);
    const result = await seedService.seedIfEmpty();
    logger.log(result.message);
  } finally {
    await app.close();
  }
}

await bootstrap();
