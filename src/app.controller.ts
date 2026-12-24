import { Controller, Get } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiTags } from '@nestjs/swagger';
import { DataSource } from 'typeorm';
import { Public } from './common/decorators/public.decorator.js';
import { normalizeApiPrefix } from './common/utils/api-prefix.js';

@ApiTags('Status')
@Public()
@Controller()
export class AppController {
  constructor(
    private readonly dataSource: DataSource,
    private readonly configService: ConfigService,
  ) {}

  /** Informasi singkat layanan FinFamily API. */
  @Get()
  info() {
    const prefix = normalizeApiPrefix(this.configService.get<string>('API_PREFIX'));
    return {
      name: 'FinFamily API',
      version: '1.0.0',
      description: 'Backend API untuk aplikasi FinFamily (Capstone)',
      docs: '/docs',
      apiPrefix: prefix,
      health: `${prefix}/health`,
    };
  }

  /** Cek kesehatan layanan + koneksi database. */
  @Get('health')
  async health() {
    let database: 'up' | 'down' = 'up';
    try {
      await this.dataSource.query('SELECT 1');
    } catch {
      database = 'down';
    }
    return {
      status: database === 'up' ? 'ok' : 'degraded',
      service: 'FinFamily API',
      version: '1.0.0',
      database,
      uptime: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }
}
