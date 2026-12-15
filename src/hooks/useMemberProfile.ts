import { useCallback } from "react";
import { useDispatch, useSelector } from "react-redux";
import { MEMBER_API } from "@/constants/auth";
import { useHttp } from "@/hooks/useHttp";
import { AppDispatch, RootState } from "@/store/redux";
import { memberActions } from "@/store/redux/member-slice";
import { MemberProfile } from "@/types/member";

// The signed-in member's profile. The navigation loads it once per page
// load; member home shows the same one, and its error.
export function useMemberProfile() {
  const dispatch = useDispatch<AppDispatch>();
  const { profile, error } = useSelector((state: RootState) => state.member);
  const { sendHttpRequest } = useHttp();

  const load = useCallback(() => {
    dispatch(memberActions.setError(null));
    return sendHttpRequest({
      requestConfig: { url: MEMBER_API.ME, method: "GET" },
      successRes: (res) => dispatch(memberActions.setProfile(res.data.data as MemberProfile)),
      errorRes: (res) => void (res.status !== 401 && dispatch(memberActions.setError(res.data.description))),
    });
  }, [dispatch, sendHttpRequest]);

  return { profile, error, load };
}
