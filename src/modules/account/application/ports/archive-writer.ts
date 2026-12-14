import type { ExportFile } from '../../domain/csv';

export const ARCHIVE_WRITER = Symbol('ARCHIVE_WRITER');

/** Packs files into one .zip. */
export interface ArchiveWriter {
  zip(files: ExportFile[]): Uint8Array;
}
