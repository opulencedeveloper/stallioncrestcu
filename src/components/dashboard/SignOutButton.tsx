"use client";

import LogoutRounded from "@mui/icons-material/LogoutRounded";
import Button from "@mui/material/Button";
import { useRouter } from "next/navigation";
import { useDispatch } from "react-redux";
import { AUTH_API } from "@/constants/auth";
import { ROUTES } from "@/constants/routes";
import { useHttp } from "@/hooks/useHttp";
import { dashboardContent as t } from "@/resources/dashboard";
import { AppDispatch } from "@/store/redux";
import { memberActions } from "@/store/redux/member-slice";

export default function SignOutButton() {
  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();
  const { isLoading, sendHttpRequest } = useHttp();

  const signOut = () => {
    const done = () => {
      dispatch(memberActions.clear());
      router.replace(ROUTES.SIGN_IN);
    };
    // Signed out locally even if the request fails: the cookies are
    // httpOnly, and the server clears them whenever it can.
    sendHttpRequest({ requestConfig: { url: AUTH_API.SIGN_OUT, method: "POST" }, successRes: done, errorRes: () => (done(), false) });
  };

  return (
    <Button variant="outlined" startIcon={<LogoutRounded />} onClick={signOut} disabled={isLoading}>
      {isLoading ? t.signingOut : t.signOut}
    </Button>
  );
}
