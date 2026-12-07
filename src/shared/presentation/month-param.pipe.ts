import { BadRequestException, type PipeTransform } from '@nestjs/common';
import { monthSchema } from './schemas';

/** Validates a `:month` route parameter (`YYYY-MM`). */
export class MonthParamPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (!monthSchema.safeParse(value).success) {
      throw new BadRequestException({ statusCode: 400, code: 'invalid_month' });
    }
    return value;
  }
}
