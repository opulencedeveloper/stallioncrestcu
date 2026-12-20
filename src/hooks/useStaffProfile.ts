import { useEffect, useState } from "react";
import { STAFF_API } from "@/constants/auth";
import { useHttp } from "@/hooks/useHttp";
import { StaffProfile } from "@/types/security";

// The signed-in staff member and the tools their role holds (/staff/me), for
// pages that show a control only to some roles. Null until known, or when
// it couldn't be read: nothing is shown then.
export function useStaffProfile() {
  const { sendHttpRequest } = useHttp();
  const [profile, setProfile] = useState<StaffProfile | null>(null);
  useEffect(() => {
    sendHttpRequest({
      requestConfig: { url: STAFF_API.ME, method: "GET" },
      successRes: (res) => setProfile(res.data.data as StaffProfile),
      errorRes: () => false,
      noAnswer: () => false,
    });
  }, [sendHttpRequest]);
  return profile;
}
