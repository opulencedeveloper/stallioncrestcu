"use client";

import { isAxiosError } from "axios";
import { usePathname } from "next/navigation";
import { useCallback, useState } from "react";
import { AUTH_API, AUTH_QUERY_KEYS, CSRF } from "@/constants/auth";
import { ROUTES } from "@/constants/routes";
import axios from "@/lib/axios";
import { readCsrfToken } from "@/utils/csrf";
import { ApiBody, HttpRequestConfig, HttpRequestConfigProps } from "@/types/http";

const API_PREFIX = "/api/v1";
const REFRESH_LOCK = "sc-refresh";
const WRITE_METHODS = ["POST", "PUT", "PATCH", "DELETE"];

// One refresh at a time for the whole tab: parallel requests that all get
// a 401 wait for the same refresh instead of each rotating the token
// (which would look like reuse).
let refreshInFlight: Promise<boolean> | null = null;

// Tabs share the refresh cookie too. If two tabs refresh at the same moment,
// the server rotates the token for one and answers the other with a 401
// (grace window: nothing is revoked), and that tab would lose its page. A
// browser-wide lock makes the second tab wait, then refresh with the new
// cookie. Web Locks need HTTPS or localhost, as our cookies do.
async function oneTabAtATime(task: () => Promise<unknown>): Promise<void> {
  await (navigator.locks ? navigator.locks.request(REFRESH_LOCK, task) : task());
}

function refreshSession(): Promise<boolean> {
  refreshInFlight ??= oneTabAtATime(() =>
    axios.request({
      url: `${API_PREFIX}${AUTH_API.REFRESH}`,
      method: "POST",
      headers: { [CSRF.HEADER]: readCsrfToken() ?? "", "Content-Type": "application/json" },
    }),
  )
    .then(() => true)
    .catch(() => false)
    .finally(() => {
      refreshInFlight = null;
    });
  return refreshInFlight;
}

function send({ url, method, params, body }: HttpRequestConfig) {
  return axios.request<ApiBody>({
    url: `${API_PREFIX}${url}`,
    method,
    params,
    data: body,
    headers: {
      "Content-Type": "application/json",
      ...(WRITE_METHODS.includes(method) && { [CSRF.HEADER]: readCsrfToken() ?? "" }),
    },
  });
}

const isAuthEndpoint = (url: string) => url.startsWith("/auth/");

export const useHttp = () => {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pathname = usePathname();

  const sendHttpRequest = useCallback(
    async ({ requestConfig, successRes, errorRes }: HttpRequestConfigProps) => {
      setError(null);
      setIsLoading(true);
      try {
        let res;
        try {
          res = await send(requestConfig);
        } catch (caught) {
          // An expired access token: one silent refresh, then the request
          // once more. Auth endpoints answer 401 for their own reasons.
          const status = isAxiosError(caught) ? caught.response?.status : undefined;
          if (status !== 401 || isAuthEndpoint(requestConfig.url) || !(await refreshSession())) throw caught;
          res = await send(requestConfig);
        }
        successRes(res);
      } catch (caught) {
        const failure = isAxiosError<ApiBody>(caught) ? caught : null;
        if (errorRes && failure?.response && errorRes(failure.response) === false) return;

        let message = "Something went wrong. Please try again.";
        if (failure?.code === "ERR_NETWORK" || failure?.code === "ECONNABORTED") {
          message = "Network error. Check your connection and try again.";
        } else if (failure?.response?.data?.description) {
          message = failure.response.data.description;
        }

        if (failure?.response?.status === 401 && !isAuthEndpoint(requestConfig.url)) {
          const signIn = new URLSearchParams({ [AUTH_QUERY_KEYS.REDIRECT_TO]: pathname ?? ROUTES.DASHBOARD });
          // The session is over: a full page load, so nothing this tab kept
          // in memory for the signed-in member is reused.
          window.location.replace(`${ROUTES.SIGN_IN}?${signIn}`);
          return;
        }
        setError(message);
      } finally {
        setIsLoading(false);
      }
    },
    [pathname],
  );

  return { isLoading, error, setError, sendHttpRequest };
};
