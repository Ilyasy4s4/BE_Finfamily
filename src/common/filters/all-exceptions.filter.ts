import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

interface DbErrorShape {
  code?: string;
  driverError?: { code?: string };
}

interface HttpErrorBody {
  message?: string | string[];
  error?: string;
}

/**
 * Semua error dikembalikan dengan bentuk yang konsisten:
 * { success: false, statusCode, error, message, path, timestamp }
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let error = 'Internal Server Error';
    let message: string | string[] = 'Terjadi kesalahan pada server';

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
        error = exception.name;
      } else if (body && typeof body === 'object') {
        const parsed = body as HttpErrorBody;
        message = parsed.message ?? exception.message;
        error = parsed.error ?? exception.name;
      }
    } else if (
      exception instanceof Error &&
      exception.name === 'MulterError'
    ) {
      // Error upload file dari multer (mis. file terlalu besar / field salah).
      const uploadCode = (exception as { code?: string }).code;
      if (uploadCode === 'LIMIT_FILE_SIZE') {
        status = HttpStatus.PAYLOAD_TOO_LARGE;
        error = 'Payload Too Large';
        message = 'Ukuran file terlalu besar (maksimal 10MB)';
      } else {
        status = HttpStatus.BAD_REQUEST;
        error = 'Bad Request';
        message = 'File yang diunggah tidak valid';
      }
    } else {
      const code = (exception as DbErrorShape | null)?.code ??
        (exception as DbErrorShape | null)?.driverError?.code;
      if (code === '23505') {
        status = HttpStatus.CONFLICT;
        error = 'Conflict';
        message = 'Data dengan nilai yang sama sudah ada';
      } else if (code === '23503') {
        status = HttpStatus.BAD_REQUEST;
        error = 'Bad Request';
        message = 'Data masih berhubungan dengan data lain';
      } else if (code === '22P02') {
        status = HttpStatus.BAD_REQUEST;
        error = 'Bad Request';
        message = 'Format data tidak valid';
      } else {
        this.logger.error(
          `${request.method} ${request.originalUrl} -> ${String(exception)}`,
          exception instanceof Error ? exception.stack : undefined,
        );
      }
    }

    // FileInterceptor Nest mengubah MulterError LIMIT_FILE_SIZE menjadi
    // PayloadTooLargeException("File too large"); samakan pesannya dengan
    // error upload lain agar klien selalu menerima pesan berbahasa Indonesia.
    if (status === HttpStatus.PAYLOAD_TOO_LARGE && message === 'File too large') {
      message = 'Ukuran file terlalu besar (maksimal 10MB)';
    }

    response.status(status).json({
      success: false,
      statusCode: status,
      error,
      message,
      path: request.originalUrl,
      timestamp: new Date().toISOString(),
    });
  }
}
