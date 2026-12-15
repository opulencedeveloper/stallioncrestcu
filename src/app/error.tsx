"use client";

import { useDispatch } from "react-redux";
import ErrorMessage from "@/components/layout/ErrorMessage";
import { AppDispatch } from "@/store/redux";
import { accountsActions } from "@/store/redux/accounts-slice";

// A page that failed to render. Inside the root layout, so it carries the
// footer line. The error itself is never shown.
export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  const dispatch = useDispatch<AppDispatch>();
  // What the page could not draw may still be in the store: without it, the
  // page asks the API again.
  const tryAgain = () => {
    dispatch(accountsActions.clear());
    retry();
  };
  return <ErrorMessage onRetry={tryAgain} />;
}
