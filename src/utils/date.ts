// The API's calendar dates ("YYYY-MM-DD") and months ("YYYY-MM") belong to
// New York already. They are formatted as UTC so no time zone moves them.
const day = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
const month = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

// "2026-11-03" → "Nov 3, 2026"
export const formatDate = (date: string) => day.format(new Date(`${date}T00:00:00Z`));

// "2026-12-17" → "Thursday, December 17"
const weekday = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
export const formatWeekday = (date: string) => weekday.format(new Date(`${date}T00:00:00Z`));

// "2026-11" → "November 2026"
export const formatMonth = (period: string) => month.format(new Date(`${period}-01T00:00:00Z`));

// "2026-12-17T20:04:00.001Z" → "Dec 17, 2026, 3:05 PM ET": the next whole
// minute, so what it promises is true at the time shown.
const moment = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/New_York" });
export const formatMoment = (iso: string) => `${moment.format(new Date(Math.ceil(Date.parse(iso) / 60_000) * 60_000))} ET`;
