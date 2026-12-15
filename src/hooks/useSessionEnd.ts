import { useCallback } from "react";
import { useDispatch } from "react-redux";
import { ROUTES } from "@/constants/routes";
import { abandonReads } from "@/hooks/useHttp";
import { AppDispatch } from "@/store/redux";
import { accountsActions } from "@/store/redux/accounts-slice";
import { memberActions } from "@/store/redux/member-slice";

// Leaves a session that was just ended here. A full page load, not the
// router: it drops everything this tab kept in memory, including pages
// fetched ahead while signed in (the footer's sign-in link, prefetched as a
// redirect back to member home).
export function useSessionEnd() {
  const dispatch = useDispatch<AppDispatch>();
  return useCallback(() => {
    abandonReads();
    dispatch(memberActions.clear());
    dispatch(accountsActions.clear());
    window.location.replace(ROUTES.SIGN_IN);
  }, [dispatch]);
}
