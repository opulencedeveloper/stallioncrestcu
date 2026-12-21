import fs from "node:fs";
import path from "node:path";
import { withoutIds } from "./address-names";

// OPS-005 (D90): every page of the app, listed from the files under
// src/app, against the page states the walkthrough's design checks
// recorded. Used by the unit test and by the walkthrough's own summary.

export interface PageRoute {
  // As in the results files: "/staff/members/[id]".
  address: string;
  file: string;
}

const APP = path.join("src", "app");

function pageFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "api" ? [] : pageFiles(full);
    return entry.name === "page.tsx" ? [full] : [];
  });
}

// A page's address the way the results files name it: route groups dropped,
// and a sample value in each dynamic part, named by the same function that
// names what a walkthrough saw.
const SAMPLES: Record<string, string> = { period: "2027-01" };
export function pageRoutes(): PageRoute[] {
  return pageFiles(APP)
    .map((file) => {
      const parts = path.relative(APP, path.dirname(file)).split(path.sep).filter((part) => part && !/^\(.*\)$/.test(part));
      const address = `/${parts.map((part) => part.replace(/^\[(.+)\]$/, (_all, name: string) => SAMPLES[name] ?? "sample-value")).join("/")}`;
      return { address: withoutIds(address), file };
    })
    .sort((a, b) => a.address.localeCompare(b.address));
}

// The pages that have no address of their own, and the state that proves each.
export const SPECIAL_PAGES = [
  { file: "src/app/not-found.tsx", states: (page: string, state: string) => page === "/no-such-page" && state === "default" },
  { file: "src/app/error.tsx", states: (_page: string, state: string) => state === "error page" },
] as const;

// Replaces the whole document only when the root layout itself fails to
// draw. No request a browser can make causes that, so it is listed, not
// checked; its text is covered by the unit safeguard tests.
export const UNREACHABLE = ["src/app/global-error.tsx"] as const;

export interface CheckedState {
  size: string;
  page: string;
  state: string;
}

export function checkedStates(folder: string): CheckedState[] {
  return fs
    .readdirSync(folder)
    .filter((name) => /^prod-(phone|desktop)\.phase-.+\.json$/.test(name))
    .flatMap((name) => {
      const { steps } = JSON.parse(fs.readFileSync(path.join(folder, name), "utf8")) as { steps: { design: { page: string; state: string }[] }[] };
      return steps.flatMap((step) => step.design).map(({ page, state }) => ({ size: name.split(".")[0], page, state }));
    });
}

// A page that only showed that something doesn't exist was not checked.
const shows = (state: string) => !/not found/i.test(state);

// "prod-phone: /help" for every page and size with no design check.
export function neverChecked(states: CheckedState[], sizes: readonly string[] = ["prod-phone", "prod-desktop"]): string[] {
  return sizes.flatMap((size) => {
    const here = states.filter((each) => each.size === size);
    const routes = pageRoutes().filter(({ address }) => !here.some(({ page, state }) => page === address && shows(state)));
    const special = SPECIAL_PAGES.filter(({ states: proves }) => !here.some(({ page, state }) => proves(page, state)));
    return [...routes.map(({ address }) => `${size}: ${address}`), ...special.map(({ file }) => `${size}: ${file}`)];
  });
}

export const FINAL_SETS = path.join("docs", "qa");
export const latestFinalSet = () => path.join(FINAL_SETS, fs.readdirSync(FINAL_SETS).filter((name) => /^\d{4}-.+-phase-\w+$/.test(name)).sort().at(-1)!);
