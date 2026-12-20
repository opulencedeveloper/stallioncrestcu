import { useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { FlowStep } from "@/utils/enum";

const STEP_PARAM = "step";
const stepOf = (query: string): FlowStep => {
  const step = new URLSearchParams(query).get(STEP_PARAM);
  return step === FlowStep.Review || step === FlowStep.Done ? step : FlowStep.Details;
};
// The address's other parameters stay (a dispute's ?reference=, Phase 6B).
const hrefOf = (step: FlowStep) => {
  const params = new URLSearchParams(window.location.search);
  params.delete(STEP_PARAM);
  if (step !== FlowStep.Details) params.set(STEP_PARAM, step);
  const query = params.toString();
  return query ? `${window.location.pathname}?${query}` : window.location.pathname;
};

// Details, review, done with the step in the address (design.md §11, the
// Phase 3 rules): Back and Forward move between them, and a review or a
// result that isn't in memory (a reload, a bookmark) starts at the details.
// One press at a time, also before the button has turned off.
export function useFlowSteps(hasReview: boolean, hasDone: boolean) {
  const query = useSearchParams().toString();
  const [view, setView] = useState<FlowStep>(() => stepOf(query));
  const [shownQuery, setShownQuery] = useState(query);
  if (query !== shownQuery) {
    setShownQuery(query);
    setView(stepOf(query));
  }
  const isMissing = (view === FlowStep.Review && !hasReview) || (view === FlowStep.Done && !hasDone);
  const step = isMissing ? FlowStep.Details : view;
  const isBusy = useRef(false);
  const isOpen = useRef(true);

  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
    };
  }, []);

  useEffect(() => {
    if (!isMissing) return;
    // After Next.js has taken over the history (see useMoveMoney).
    const timer = setTimeout(() => {
      if (stepOf(window.location.search) === view) window.history.replaceState(null, "", hrefOf(FlowStep.Details));
    });
    return () => clearTimeout(timer);
  }, [isMissing, view]);

  const go = (next: FlowStep, how: "pushState" | "replaceState" = "pushState") => {
    window.history[how](null, "", hrefOf(next));
    setView(next);
  };

  const backToDetails = () => {
    // Already there when Back was pressed while the answer was on its way.
    if (stepOf(window.location.search) === FlowStep.Review) window.history.back();
    setView(FlowStep.Details);
  };

  const once = async (task: () => Promise<void>) => {
    if (isBusy.current) return;
    isBusy.current = true;
    try {
      await task();
    } finally {
      isBusy.current = false;
    }
  };

  return { step, go, backToDetails, once, isOpen };
}

// Each new step starts at its heading, unless an error is to be read.
export function useHeadingFocus(step: FlowStep, hasErrors: boolean) {
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(step);
  // Before the step is drawn: a moment later it would take focus back from
  // someone already pressing Tab.
  useLayoutEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    if (!hasErrors) heading.current?.focus();
  }, [step, hasErrors]);
  return heading;
}
