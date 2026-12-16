import { useRef, useState } from "react";
import { useDispatch } from "react-redux";
import { IDEMPOTENCY_HEADER, TRANSFER_API } from "@/constants/transfers";
import { useHttp } from "@/hooks/useHttp";
import { transferContent as t } from "@/resources/external-transfers";
import { AppDispatch } from "@/store/redux";
import { accountsActions } from "@/store/redux/accounts-slice";

// Cancelling one transfer. Its key stays the same until there is an answer,
// so trying again after a lost one is safe (D39).
export function useCancelTransfer(reference: string, reload: () => void) {
  const dispatch = useDispatch<AppDispatch>();
  const { isLoading, error, setError, sendHttpRequest } = useHttp();
  const [isOpen, setIsOpen] = useState(false);
  const [isUnknown, setIsUnknown] = useState(false);
  const [notice, setNotice] = useState<{ text: string; isError: boolean } | null>(null);
  const key = useRef<string | null>(null);
  const isBusy = useRef(false);

  const end = (text: string, isError: boolean) => {
    key.current = null;
    setIsUnknown(false);
    setIsOpen(false);
    setNotice({ text, isError });
    dispatch(accountsActions.forgetAccounts());
    reload();
  };

  const confirm = async () => {
    if (isBusy.current) return;
    isBusy.current = true;
    key.current ??= crypto.randomUUID();
    const unknown = () => {
      setIsUnknown(true);
      return false;
    };
    await sendHttpRequest({
      requestConfig: { url: TRANSFER_API.CANCEL(reference), method: "POST", headers: { [IDEMPOTENCY_HEADER]: key.current }, body: {} },
      successRes: () => end(t.cancelled, false),
      noAnswer: unknown,
      errorRes: ({ status, data }) => {
        if (status >= 500) return unknown();
        // Too late, or done in another tab: the page shows how it is now.
        if (![409, 422, 404].includes(status)) return;
        end(data.description, true);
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
    notice,
    confirm,
    open: () => {
      setError(null);
      setNotice(null);
      setIsOpen(true);
    },
    close: () => setIsOpen(false),
  };
}
