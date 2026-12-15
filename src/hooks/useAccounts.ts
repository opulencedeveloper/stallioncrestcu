import { useCallback, useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import { ACCOUNT_API } from "@/constants/account";
import { useHttp } from "@/hooks/useHttp";
import { AppDispatch, RootState } from "@/store/redux";
import { accountsActions } from "@/store/redux/accounts-slice";
import { Account } from "@/types/account";

// The member's accounts, loaded again every time a page that lists them
// opens, so a balance on screen is never an old one for long.
export function useAccounts() {
  const dispatch = useDispatch<AppDispatch>();
  const { accounts, balancesHidden } = useSelector((state: RootState) => state.accounts);
  const { error, sendHttpRequest } = useHttp();

  const load = useCallback(
    () =>
      sendHttpRequest({
        requestConfig: { url: ACCOUNT_API.LIST, method: "GET" },
        successRes: (res) => dispatch(accountsActions.setAccounts((res.data.data as { accounts: Account[] }).accounts)),
      }),
    [dispatch, sendHttpRequest],
  );

  useEffect(() => {
    load();
  }, [load]);

  return { accounts, balancesHidden, error, load };
}
