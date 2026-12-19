// Hour-of-day in a named IANA time zone (the occupancy profiles are LOCAL-hour shapes,
// so a server running in UTC must not use Date#getHours()).
export function localHour(date, timeZone = 'Asia/Kolkata') {
  const h = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone }).format(date);
  return Number(h);
}
