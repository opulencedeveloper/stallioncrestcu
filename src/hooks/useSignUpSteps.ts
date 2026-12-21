"use client";

import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";

const HISTORY_KEY = "signUpStep";

// The steps of the application on one address (D95): each is an entry in the
// tab's history without anything typed in it, so the browser's Back and a
// phone's back gesture go one step back instead of leaving with everything
// typed lost. After a reload the application starts again at the first step.
// `onMoved` runs when the history moved the step.
export function useSignUpSteps(onMoved: () => void) {
  const [step, setStep] = useState(0);
  // The furthest step opened since the page loaded.
  const furthest = useRef(0);

  const onPop = useEffectEvent(({ state }: PopStateEvent) => {
    onMoved();
    setStep(Math.min(Number(state?.[HISTORY_KEY]) || 0, furthest.current));
  });

  useEffect(() => {
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const go = (next: number) => {
    if (next === step) return;
    furthest.current = Math.max(furthest.current, next);
    window.history.pushState({ [HISTORY_KEY]: next }, "");
    setStep(next);
  };

  return { step, go };
}

// A new step starts at its heading, unless an error is to be read.
export function useStepHeading(step: number, hasErrors: boolean) {
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(step);
  useLayoutEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    if (!hasErrors) heading.current?.focus();
  }, [step, hasErrors]);
  return heading;
}
