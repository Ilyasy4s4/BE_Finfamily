import {
  Injectable,
  NotFoundException,
  type ArgumentMetadata,
  type PipeTransform,
} from '@nestjs/common';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Parameter id bukan UUID dianggap data tidak ditemukan (404), bukan error database. */
@Injectable()
export class ParseUuidPipe implements PipeTransform<string, string> {
  transform(value: string, metadata: ArgumentMetadata): string {
    if (typeof value !== 'string' || !UUID_RE.test(value)) {
      const label = metadata.data ? `${metadata.data} ` : 'Data ';
      throw new NotFoundException(`${label}tidak ditemukan`.replace(/\s+/g, ' '));
    }
    return value;
  }
}
