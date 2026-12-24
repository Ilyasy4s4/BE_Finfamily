import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';

async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule);
  const configService = app.get(ConfigService);
  const { prefix, swaggerEnabled } = configureApp(app);

  const port = configService.get<number>('PORT', 3000);
  await app.listen(port, '0.0.0.0');
  logger.log(`FinFamily API berjalan di http://localhost:${port}/${prefix}`);
  if (swaggerEnabled) {
    logger.log(`Dokumentasi Swagger: http://localhost:${port}/docs`);
  }
}

await bootstrap();
