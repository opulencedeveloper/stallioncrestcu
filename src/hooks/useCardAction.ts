import { useRef, useState } from "react";
import { useHttp } from "@/hooks/useHttp";
import { CardChange } from "@/types/card";

// One freeze, unfreeze or report lost. A second press while one is on its
// way does nothing; the server also treats a repeat as already done. When
// no answer came, trying again is safe for the same reason.
export function useCardAction(onDone: (change: CardChange | null, text: string, isError: boolean) => void) {
  const { isLoading, error, setError, sendHttpRequest } = useHttp();
  const [isUnknown, setIsUnknown] = useState(false);
  const isBusy = useRef(false);

  const run = async (url: string) => {
    if (isBusy.current) return;
    isBusy.current = true;
    setIsUnknown(false);
    await sendHttpRequest({
      requestConfig: { url, method: "POST", body: {} },
      successRes: (res) => onDone(res.data.data as CardChange, res.data.description, false),
      noAnswer: () => {
        setIsUnknown(true);
        return false;
      },
      errorRes: ({ status, data }) => {
        if (status >= 500) {
          setIsUnknown(true);
          return false;
        }
        if (![404, 409, 429].includes(status)) return;
        onDone(null, data.description, true);
        return false;
      },
    });
    isBusy.current = false;
  };

  const reset = () => {
    setError(null);
    setIsUnknown(false);
  };

  return { run, isLoading, isUnknown, error, reset };
}
