import {
  BadGatewayException,
  BadRequestException,
  HttpException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const UNREACHABLE_MESSAGE = 'Asisten tidak dapat dihubungi. Coba lagi sebentar ya.';
/** Status dari agen yang aman diteruskan apa adanya ke aplikasi. */
const PASSTHROUGH_STATUS = new Set([400, 401, 403, 404, 409, 503]);

/**
 * Proxy ke layanan Python finfamily-agent. JWT pengguna diteruskan supaya agen
 * membaca & menulis data lewat API ini dengan hak akses pengguna itu sendiri.
 */
@Injectable()
export class AgentService {
  constructor(private readonly configService: ConfigService) {}

  async forward(
    path: string,
    authorization: string,
    body: object,
  ): Promise<unknown> {
    const base = (this.configService.get<string>('AGENT_API_URL') ?? '')
      .trim()
      .replace(/\/+$/, '');
    if (!base) {
      throw new ServiceUnavailableException('Asisten belum dikonfigurasi di server.');
    }
    const timeoutMs = this.configService.get<number>('AGENT_TIMEOUT_MS') ?? 60000;

    let response: Response;
    let payload: unknown;
    try {
      response = await fetch(`${base}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
      payload = await response.json();
    } catch {
      throw new BadGatewayException(UNREACHABLE_MESSAGE);
    }

    if (response.ok) return payload;

    const detail = (payload as { detail?: unknown } | null)?.detail;
    const message =
      typeof detail === 'string'
        ? detail
        : (detail as { message?: string } | undefined)?.message;
    if (PASSTHROUGH_STATUS.has(response.status) && message) {
      if (response.status === 400) throw new BadRequestException(message);
      throw new HttpException(message, response.status);
    }
    // Termasuk 422: biasanya agen belum diberi BACKEND_API_URL.
    throw new BadGatewayException(UNREACHABLE_MESSAGE);
  }
}
