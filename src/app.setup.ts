import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter.js';
import { normalizeApiPrefix } from './common/utils/api-prefix.js';
import { TransformResponseInterceptor } from './interceptors/transform-response/transform-response.interceptor.js';

export interface AppSetupResult {
  /** Prefix global yang dipakai (tanpa garis miring di awal/akhir). */
  prefix: string;
  swaggerEnabled: boolean;
}

/**
 * Konfigurasi aplikasi yang sama untuk `main.ts` dan test e2e:
 * prefix global, CORS, ValidationPipe ketat, filter error, interceptors,
 * Swagger (opsional), dan shutdown hooks.
 */
export function configureApp(
  app: INestApplication,
  configService: ConfigService = app.get(ConfigService),
): AppSetupResult {
  const prefix = normalizeApiPrefix(configService.get<string>('API_PREFIX'));
  app.setGlobalPrefix(prefix);

  const corsOrigin = (configService.get<string>('CORS_ORIGIN') ?? '*').trim();
  const origins =
    corsOrigin === '*'
      ? true
      : corsOrigin
          .split(',')
          .map((origin) => origin.trim())
          .filter((origin) => origin.length > 0);
  app.enableCors({ origin: origins });

  // Validasi input ketat mengikuti project referensi kelas.
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalInterceptors(new TransformResponseInterceptor());

  const swaggerEnabled =
    configService.get<boolean>('SWAGGER_ENABLED') !== false;
  if (swaggerEnabled) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('FinFamily API')
      .setDescription(
        'Backend API aplikasi FinFamily (Capstone): autentikasi & keluarga, ' +
          'pengaturan keuangan, transaksi, pemasukan tambahan, Plan Masa Depan, ' +
          'analisis, beranda, notifikasi, scan struk, umpan balik, dan helper AI.',
      )
      .setVersion('1.0.0')
      .addBearerAuth()
      .addApiKey(
        { type: 'apiKey', name: 'x-admin-key', in: 'header' },
        'admin-key',
      )
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('docs', app, document, {
      swaggerOptions: { persistAuthorization: true },
    });
  }

  app.enableShutdownHooks();

  return { prefix, swaggerEnabled };
}
