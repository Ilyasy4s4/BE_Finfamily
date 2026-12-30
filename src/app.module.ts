import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { CacheModule } from '@nestjs/cache-manager';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { redisStore } from 'cache-manager-redis-yet';
import Joi from 'joi';
import { AiModule } from './ai/ai.module.js';
import { AnalysisModule } from './analysis/analysis.module.js';
import { AppController } from './app.controller.js';
import { AuthModule } from './auth/auth.module.js';
import { DashboardModule } from './dashboard/dashboard.module.js';
import { FamiliesModule } from './families/families.module.js';
import { FeedbackModule } from './feedback/feedback.module.js';
import { FinanceModule } from './finance/finance.module.js';
import { IncomesModule } from './incomes/incomes.module.js';
import { LogMiddlewareMiddleware } from './middleware/log-middleware/log-middleware.middleware.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { PlansModule } from './plans/plans.module.js';
import { ReceiptsModule } from './receipts/receipts.module.js';
import { SeedModule } from './seed/seed.module.js';
import { TransactionsModule } from './transactions/transactions.module.js';

@Module({
  imports: [
    // Konfigurasi environment + validasi sejak awal (gagal cepat bila salah).
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: Joi.object({
        PORT: Joi.number().integer().min(1).max(65535).default(3000),

        NODE_ENV: Joi.string()
          .valid('development', 'staging', 'production', 'test')
          .default('development'),

        CORS_ORIGIN: Joi.string().default('*'),
        API_PREFIX: Joi.string().default('api/v1'),
        REDIS_HOST: Joi.string().default('localhost'),
        REDIS_PORT: Joi.number().integer().min(1).max(65535).default(6379),
        REDIS_PASSWORD: Joi.string().allow('').optional(),
        REDIS_DEFAULT_TTL: Joi.number().integer().min(1).default(60000),

        DB_HOST: Joi.string().required(),
        DB_PORT: Joi.number().integer().default(5432),
        DB_USERNAME: Joi.string().required(),
        DB_PASSWORD: Joi.string().required().allow(''),
        DB_DATABASE: Joi.string().required(),
        // Kosong = otomatis: true hanya saat NODE_ENV=development.
        DB_SYNCHRONIZE: Joi.boolean().optional(),

        JWT_SECRET: Joi.string().min(32).required().messages({
          'string.min': 'JWT_SECRET minimal 32 karakter',
          'any.required': 'JWT_SECRET wajib diisi',
        }),
        JWT_EXPIRES_IN: Joi.string().default('7d'),
        GOOGLE_WEB_CLIENT_ID: Joi.string().required().messages({
          'any.required': 'GOOGLE_WEB_CLIENT_ID wajib diisi',
        }),

        SEED_ON_START: Joi.boolean().default(false),
        ADMIN_API_KEY: Joi.string()
          .min(8)
          .default('finfamily-admin-dev-key'),

        OCR_SERVICE_URL: Joi.string().allow('').default(''),
        OCR_TIMEOUT_MS: Joi.number()
          .integer()
          .min(1000)
          .max(120000)
          .default(30000),

        SWAGGER_ENABLED: Joi.boolean().default(true),
      }),
    }),

    CacheModule.registerAsync({
      isGlobal: true,
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: async (configService: ConfigService) => ({
        store: await redisStore({
          socket: {
            host: configService.get<string>('REDIS_HOST', 'localhost'),
            port: configService.get<number>('REDIS_PORT', 6379),
          },
          password: configService.get<string>('REDIS_PASSWORD') || undefined,
          ttl: configService.get<number>('REDIS_DEFAULT_TTL', 60000),
          keyPrefix: `finfamily:${configService.get<string>('NODE_ENV', 'development')}:${configService.get<string>('DB_DATABASE', 'default')}`,
        }),
      }),
    }),

    // Koneksi PostgreSQL (TypeORM). Entitas dimuat otomatis dari modul fitur.
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const nodeEnv = configService.get<string>('NODE_ENV');
        const explicitSync = configService.get<boolean>('DB_SYNCHRONIZE');
        return {
          type: 'postgres' as const,
          host: configService.get<string>('DB_HOST'),
          port: configService.get<number>('DB_PORT'),
          username: configService.get<string>('DB_USERNAME'),
          password: configService.get<string>('DB_PASSWORD'),
          database: configService.get<string>('DB_DATABASE'),
          autoLoadEntities: true,
          // Sinkronisasi skema hanya untuk pengembangan/test, bukan production.
          synchronize: explicitSync ?? nodeEnv === 'development',
        };
      },
    }),

    AuthModule,
    FamiliesModule,
    FinanceModule,
    TransactionsModule,
    IncomesModule,
    PlansModule,
    AnalysisModule,
    DashboardModule,
    NotificationsModule,
    FeedbackModule,
    AiModule,
    ReceiptsModule,
    SeedModule,
  ],
  controllers: [AppController],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    // Express 5 (Nest 12) memakai wildcard bernama: cocok untuk semua route.
    consumer.apply(LogMiddlewareMiddleware).forRoutes('{*splat}');
  }
}
