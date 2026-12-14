import { Controller, Get, HttpCode, Param, Post, Res } from '@nestjs/common';
import { ApiProduces, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { ApiSession, Public } from '../../../shared/presentation/auth/auth.decorators';
import {
  CurrentCompany,
  RequireCompany,
  type CompanyContext,
} from '../../../shared/presentation/company/company-context';
import { GetCalendarLink, type CalendarLink } from '../application/get-calendar-link.use-case';
import { RenewCalendarLink } from '../application/renew-calendar-link.use-case';
import { ViewCalendarFeed } from '../application/view-calendar-feed.use-case';

type CalendarLinkResponse = CalendarLink | { url: null; webcalUrl: null };

@ApiTags('calendar')
@Controller('calendar')
export class CalendarController {
  constructor(
    private readonly link: GetCalendarLink,
    private readonly renew: RenewCalendarLink,
    private readonly feed: ViewCalendarFeed,
  ) {}

  @Get('link')
  @ApiSession()
  @RequireCompany()
  async getLink(@CurrentCompany() company: CompanyContext): Promise<CalendarLinkResponse> {
    return (await this.link.execute(company)) ?? { url: null, webcalUrl: null };
  }

  @Post('link/renew')
  @HttpCode(200)
  @ApiSession()
  @RequireCompany()
  renewLink(@CurrentCompany() company: CompanyContext): Promise<CalendarLink> {
    return this.renew.execute(company);
  }

  /** Public: the secret token in the path is the credential (it is masked in the logs). */
  @Get(':token.ics')
  @Public()
  @ApiProduces('text/calendar')
  async view(
    @Param('token') token: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<string> {
    const feed = await this.feed.execute(token);
    // Set only on success, so an error keeps its JSON body.
    res.set({ 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'no-store' });
    return feed;
  }
}
