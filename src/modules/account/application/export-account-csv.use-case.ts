import { Inject, Injectable } from '@nestjs/common';
import { accountCsvFiles } from '../domain/csv';
import { ExportAccountData } from './export-account-data.use-case';
import { ARCHIVE_WRITER, type ArchiveWriter } from './ports/archive-writer';

/** The same data as the JSON export, as one CSV file per table in a .zip (PRD RNF-07). */
@Injectable()
export class ExportAccountCsv {
  constructor(
    private readonly data: ExportAccountData,
    @Inject(ARCHIVE_WRITER) private readonly archive: ArchiveWriter,
  ) {}

  async execute(userId: string): Promise<Uint8Array> {
    return this.archive.zip(accountCsvFiles(await this.data.execute(userId)));
  }
}
