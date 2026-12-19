import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import * as dates from "@/utils/date";

// Owner, Phase 5A review: the Security page shows its times in New York
// time with "ET", the same as the notification center, never in the
// browser's own time zone. A past event shows the minute it happened in;
// formatMoment rounds up, which is only right for a time that promises
// something ("this limit ends at").
describe("times of past events (MEM-006, MEM-008, NOTIF-001)", () => {
  const formatEventTime = (dates as Record<string, unknown>).formatEventTime as ((iso: string) => string) | undefined;

  it("are New York time with ET, the minute they happened in", () => {
    expect(formatEventTime).toBeTypeOf("function");
    expect(formatEventTime!("2026-12-17T20:04:59.900Z")).toBe("Dec 17, 2026, 3:04 PM ET");
    expect(formatEventTime!("2026-12-19T05:40:46.602Z")).toBe("Dec 19, 2026, 12:40 AM ET");
    // Daylight saving time, and the hour that repeats in November.
    expect(formatEventTime!("2027-07-04T16:00:00.000Z")).toBe("Jul 4, 2027, 12:00 PM ET");
    expect(formatEventTime!("2027-11-07T05:30:00.000Z")).toBe("Nov 7, 2027, 1:30 AM ET");
    expect(formatEventTime!("2027-11-07T06:30:00.000Z")).toBe("Nov 7, 2027, 1:30 AM ET");
  });

  it("are formatted that way on the Security page and in the notification center", () => {
    for (const file of ["src/components/security/SecurityAlerts.tsx", "src/components/security/ActiveSessions.tsx", "src/components/notifications/NotificationsPage.tsx", "src/components/notifications/NotificationDetailPage.tsx"]) {
      const code = fs.readFileSync(path.resolve(file), "utf8");
      expect(code, file).toMatch(/formatEventTime\(/);
      expect(code, file).not.toMatch(/formatMoment\(|Intl\.DateTimeFormat|toLocale(Date|Time)?String/);
    }
  });

  it("no screen formats a time of day in the browser's own time zone", () => {
    const files = (dir: string): string[] =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? files(path.join(dir, entry.name)) : /\.tsx?$/.test(entry.name) ? [path.join(dir, entry.name)] : []));
    for (const file of [...files(path.resolve("src/components")), ...files(path.resolve("src/utils")), ...files(path.resolve("src/app"))]) {
      const code = fs.readFileSync(file, "utf8");
      for (const [call] of code.matchAll(/Intl\.DateTimeFormat\([^)]*\)/g)) {
        if (/timeStyle|hour/.test(call)) expect(call, file).toMatch(/timeZone: "America\/New_York"/);
      }
      expect(code, file).not.toMatch(/toLocaleTimeString|toLocaleString\(/);
    }
  });
});
