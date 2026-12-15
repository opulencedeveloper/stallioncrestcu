"use client";

import LogoutRounded from "@mui/icons-material/LogoutRounded";
import Button from "@mui/material/Button";
import { AUTH_API } from "@/constants/auth";
import { abandonReads, useHttp } from "@/hooks/useHttp";
import { useSessionEnd } from "@/hooks/useSessionEnd";
import { dashboardContent as t } from "@/resources/dashboard";
import { hideIconOnPhones } from "@/theme/tokens";

export default function SignOutButton() {
  const { isLoading, sendHttpRequest } = useHttp();
  const leave = useSessionEnd();

  const signOut = () => {
    abandonReads();
    // Signed out locally even if the request fails: the cookies are
    // httpOnly, and the server clears them whenever it can.
    sendHttpRequest({ requestConfig: { url: AUTH_API.SIGN_OUT, method: "POST" }, successRes: leave, errorRes: () => (leave(), false) });
  };

  return (
    <Button variant="outlined" startIcon={<LogoutRounded />} onClick={signOut} disabled={isLoading} sx={{ px: { xs: 1.5, sm: 3 }, ...hideIconOnPhones }}>
      {isLoading ? t.signingOut : t.signOut}
    </Button>
  );
}
