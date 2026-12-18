import { useRef, useState } from "react";
import { IDEMPOTENCY_HEADER } from "@/constants/transfers";
import { useHttp } from "@/hooks/useHttp";
import { Schedule } from "@/types/schedule";

// One change, skip or cancel of a schedule, behind a confirm dialog. The
// key stays the same for the same request until there is an answer, so
// trying again after a lost one is safe (D39). A clear refusal (it ran in
// between, or was cancelled in another tab) ends it with the server's words.
export function useScheduleAction(url: string, onDone: (schedule: Schedule | null, text: string, isError: boolean) => void) {
  const { isLoading, error, setError, sendHttpRequest } = useHttp();
  const [isOpen, setIsOpen] = useState(false);
  const [isUnknown, setIsUnknown] = useState(false);
  const key = useRef<{ body: string; value: string } | null>(null);
  const isBusy = useRef(false);

  const end = (schedule: Schedule | null, text: string, isError: boolean) => {
    key.current = null;
    setIsUnknown(false);
    setIsOpen(false);
    onDone(schedule, text, isError);
  };

  const confirm = async (body: object = {}) => {
    if (isBusy.current) return;
    isBusy.current = true;
    const text = JSON.stringify(body);
    // Other details: another request, with its own key.
    if (key.current?.body !== text) key.current = { body: text, value: crypto.randomUUID() };
    const unknown = () => {
      setIsUnknown(true);
      return false;
    };
    await sendHttpRequest({
      requestConfig: { url, method: "POST", headers: { [IDEMPOTENCY_HEADER]: key.current.value }, body },
      successRes: (res) => end((res.data.data as { schedule: Schedule }).schedule, res.data.description, false),
      noAnswer: unknown,
      errorRes: ({ status, data }) => {
        if (status >= 500) return unknown();
        // A refusal about a field stays in the dialog, where it can be fixed.
        if (status === 422 || status === 400) {
          key.current = null;
          setIsUnknown(false);
          return;
        }
        if (![409, 404].includes(status)) return;
        end(null, data.description, true);
        return false;
      },
    });
    isBusy.current = false;
  };

  return {
    isOpen,
    isUnknown,
    isLoading,
    error,
    confirm,
    open: () => {
      setError(null);
      setIsOpen(true);
    },
    close: () => setIsOpen(false),
  };
}
