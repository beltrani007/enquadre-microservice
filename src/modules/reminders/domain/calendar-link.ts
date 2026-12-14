/** The feed address, as `https:` for copying and as `webcal:` to subscribe with one click. */
export interface CalendarLink {
  url: string;
  webcalUrl: string;
}

export function calendarLink(apiUrl: string, token: string): CalendarLink {
  const url = `${apiUrl.replace(/\/+$/, '')}/v1/calendar/${token}.ics`;
  return { url, webcalUrl: url.replace(/^https?:/, 'webcal:') };
}
