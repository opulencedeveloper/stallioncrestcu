import { BRAND } from "@/constants/brand";

// The safeguard sentence (PROJECT_SPEC.md, owner 2026-12-15): on every page,
// in every page description and on printed statements. Never soften it.
export const siteNotice = "Student project. Not a real financial institution.";

export const siteContent = {
  name: BRAND.NAME,
  fullName: BRAND.NAME,
};

// The description of a page: the safeguard sentence, then what the page is.
export const describePage = (text: string) => `${siteNotice} ${text}`;

export const notFoundContent = {
  title: "Page not found",
  body: "There is no page at this address. It may have moved, or the link may be mistyped.",
  home: "Go to the home page",
};

export const errorContent = {
  title: "Something went wrong",
  body: "This page could not be shown. Try again, or go to the home page.",
  retry: "Try again",
  home: "Go to the home page",
};
