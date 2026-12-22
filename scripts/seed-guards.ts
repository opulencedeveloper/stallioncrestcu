import config from "../src/lib/server/config";

// Which databases each seed mode and the weekly reset may touch (Phase 7D,
// the owner's prompt, task 6). Plain functions of what they are given, so
// the tests can try every case without a database. Messages name settings,
// never a value.

export type SeedMode = "full" | "staff-only";

const LOOPBACK = /^(localhost|127(\.\d{1,3}){3}|\[::1\])$/;

// True for an APP_URL on this computer; an empty one is a fresh clone on a
// laptop, not a host (a host always has APP_URL, or nothing works).
export function isLocalAppUrl(appUrl: string | null): boolean {
  if (!appUrl) return true;
  try {
    return LOOPBACK.test(new URL(appUrl).hostname);
  } catch {
    return false;
  }
}

// `npm run seed` takes nothing or `--staff-only`; anything else stops it.
export function seedModeFrom(args: string[]): SeedMode {
  const known = args.filter((arg) => arg !== "--");
  if (known.length === 0) return "full";
  if (known.length === 1 && known[0] === "--staff-only") return "staff-only";
  throw new Error(`Unknown option ${known.join(" ")}: npm run seed takes nothing, or --staff-only`);
}

// Why this seed must not run here, or null.
// - Both modes refuse the test and walkthrough databases (they build their own data).
// - The full seed (members with opening deposits) refuses the production
//   database and any hosted app: production gets staff only.
// - The staff-only seed refuses the laptop's development database too.
export function seedRefusal(mode: SeedMode, database: string, appUrl: string | null): string | null {
  if (config.seed.refusedDbNamePattern.test(database)) return `Refusing to seed "${database}": test and walkthrough databases build their own data`;
  if (mode === "full") {
    if (database === config.hosting.productionDbName) return `Refusing to seed "${database}" with members: it is the production database. Use npm run seed -- --staff-only`;
    if (!isLocalAppUrl(appUrl)) return "Refusing to seed members on a hosted app (APP_URL isn't this computer). Use npm run seed -- --staff-only";
    return null;
  }
  if (config.seed.staffOnlyRefusedDbNamePattern.test(database)) return `Refusing to seed "${database}" with --staff-only: it is the development database, which keeps the seeded members`;
  return null;
}

export interface ResetPlace {
  database: string;
  appUrl: string | null;
  platform: NodeJS.Platform;
  now: Date;
  confirm: string | null;
}

// Why the weekly reset must not run here, or null. Only the production
// database, only on the host (never on the laptop: macOS, or an APP_URL on
// this computer), never before the presentation is over, and only with the
// database's name typed after --confirm.
export function resetRefusal({ database, appUrl, platform, now, confirm }: ResetPlace): string | null {
  const production = config.hosting.productionDbName;
  if (database !== production) return `Refusing to reset "${database}": the reset works only on the production database, ${production}`;
  if (platform === "darwin") return "Refusing to reset on this Mac: the reset runs only on the host";
  if (isLocalAppUrl(appUrl)) return "Refusing to reset: APP_URL is this computer, not the hosted app";
  if (now.getTime() < Date.parse(config.hosting.resetNotBefore)) return `Refusing to reset before ${config.hosting.resetNotBefore} (00:00 New York time on 2026-12-29): the presentation comes first`;
  if (confirm !== production) return `Refusing to reset without --confirm ${production}`;
  return null;
}
