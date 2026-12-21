"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

// Each band's content fades and rises once, the first time it scrolls into
// view (design.md §13.8), never again. Only bands below the window are set
// back first, and only when the browser can tell when they arrive: the page
// as served has nothing hidden, so a slow phone, a script error or reduced
// motion leaves every band simply visible. A band that gets keyboard focus
// shows at once.
export default function RevealBands() {
  // Again for each page: the layout stays while the pages change.
  const pathname = usePathname();
  useEffect(() => {
    if (
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      !("IntersectionObserver" in window)
    )
      return;
    const show = (band: HTMLElement) => {
      if (band.dataset.reveal === "pending") band.dataset.reveal = "shown";
    };
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          show(entry.target as HTMLElement);
          observer.unobserve(entry.target);
        }
      },
      { threshold: 0.1 },
    );
    const bands = [
      ...document.querySelectorAll<HTMLElement>("[data-band]"),
    ].filter(
      (band) =>
        !band.dataset.reveal &&
        band.getBoundingClientRect().top > window.innerHeight,
    );
    const onFocus = (event: FocusEvent) => {
      const band = (event.target as HTMLElement | null)?.closest<HTMLElement>(
        "[data-band]",
      );
      if (band) show(band);
    };
    for (const band of bands) {
      band.dataset.reveal = "pending";
      observer.observe(band);
    }
    document.addEventListener("focusin", onFocus);
    return () => {
      observer.disconnect();
      document.removeEventListener("focusin", onFocus);
    };
  }, [pathname]);
  return null;
}
