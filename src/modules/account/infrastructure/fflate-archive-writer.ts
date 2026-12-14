import { strToU8, zipSync } from 'fflate';
import type { ArchiveWriter } from '../application/ports/archive-writer';
import type { ExportFile } from '../domain/csv';

export class FflateArchiveWriter implements ArchiveWriter {
  zip(files: ExportFile[]): Uint8Array {
    return zipSync(Object.fromEntries(files.map((f) => [f.name, strToU8(f.content)])));
  }
}
