// The API's calendar dates ("YYYY-MM-DD") and months ("YYYY-MM") belong to
// New York already. They are formatted as UTC so no time zone moves them.
const day = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
const month = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

// "2026-11-03" → "Nov 3, 2026"
export const formatDate = (date: string) => day.format(new Date(`${date}T00:00:00Z`));

// "2026-11" → "November 2026"
export const formatMonth = (period: string) => month.format(new Date(`${period}-01T00:00:00Z`));

// Today, where the credit union is (D36).
const today = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "America/New_York" });
export const formatToday = () => today.format(new Date());
