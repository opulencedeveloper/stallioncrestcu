"use client";

import { isAxiosError, isCancel } from "axios";
import { usePathname } from "next/navigation";
import { useCallback, useState } from "react";
import { AUTH_QUERY_KEYS, AUTH_REALMS, CSRF } from "@/constants/auth";
import { ROUTES } from "@/constants/routes";
import axios from "@/lib/axios";
import { readCsrfToken } from "@/utils/csrf";
import { ApiBody, HttpRequestConfig, HttpRequestConfigProps } from "@/types/http";
import { AuthRealm } from "@/utils/enum";

const API_PREFIX = "/api/v1";
const WRITE_METHODS = ["POST", "PUT", "PATCH", "DELETE"];

// One refresh at a time for the whole tab: parallel requests that all get
// a 401 wait for the same refresh instead of each rotating the token
// (which would look like reuse). Members and staff have separate sessions,
// so each has its own.
const refreshInFlight: Partial<Record<AuthRealm, Promise<boolean>>> = {};

// Tabs share the refresh cookie too. If two tabs refresh at the same moment,
// the server rotates the token for one and answers the other with a 401
// (grace window: nothing is revoked), and that tab would lose its page. A
// browser-wide lock makes the second tab wait, then refresh with the new
// cookie. Web Locks need HTTPS or localhost, as our cookies do.
async function oneTabAtATime(lock: string, task: () => Promise<unknown>): Promise<void> {
  await (navigator.locks ? navigator.locks.request(lock, task) : task());
}

function refreshSession(realm: AuthRealm): Promise<boolean> {
  const { REFRESH_LOCK, REFRESH_URL } = AUTH_REALMS[realm];
  refreshInFlight[realm] ??= oneTabAtATime(REFRESH_LOCK, () =>
    axios.request({
      url: `${API_PREFIX}${REFRESH_URL}`,
      method: "POST",
      headers: { [CSRF.HEADER]: readCsrfToken() ?? "", "Content-Type": "application/json" },
    }),
  )
    .then(() => true)
    .catch(() => false)
    .finally(() => {
      delete refreshInFlight[realm];
    });
  return refreshInFlight[realm];
}

// Reads still on their way when a session ends would come back as 401 and
// send the tab to sign-in "to return here". They are dropped instead.
let reads = new AbortController();
export function abandonReads() {
  reads.abort();
  reads = new AbortController();
}

function send({ url, method, params, body, headers }: HttpRequestConfig) {
  return axios.request<ApiBody>({
    url: `${API_PREFIX}${url}`,
    method,
    params,
    data: body,
    signal: WRITE_METHODS.includes(method) ? undefined : reads.signal,
    headers: {
      ...headers,
      // A photo goes as its own bytes (check deposits, D63); the rest as JSON.
      "Content-Type": body instanceof Blob ? body.type || "application/octet-stream" : "application/json",
      ...(WRITE_METHODS.includes(method) && { [CSRF.HEADER]: readCsrfToken() ?? "" }),
    },
  });
}

const realmOf = (url: string) => (url.startsWith("/staff/") ? AuthRealm.Staff : AuthRealm.Member);
const isAuthEndpoint = (url: string) => url.startsWith(AUTH_REALMS[realmOf(url)].AUTH_PREFIX);

export const useHttp = () => {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The status of the answer behind `error`; null when none came. Staff
  // pages tell a refusal for the role (403) from a failure worth retrying.
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const pathname = usePathname();

  const sendHttpRequest = useCallback(
    async ({ requestConfig, successRes, errorRes, noAnswer }: HttpRequestConfigProps) => {
      setError(null);
      setErrorStatus(null);
      setIsLoading(true);
      try {
        let res;
        try {
          res = await send(requestConfig);
        } catch (caught) {
          // An expired access token: one silent refresh, then the request
          // once more. Auth endpoints answer 401 for their own reasons.
          const status = isAxiosError(caught) ? caught.response?.status : undefined;
          if (status !== 401 || isAuthEndpoint(requestConfig.url) || !(await refreshSession(realmOf(requestConfig.url)))) throw caught;
          res = await send(requestConfig);
        }
        successRes(res);
      } catch (caught) {
        if (isCancel(caught)) return;
        const failure = isAxiosError<ApiBody>(caught) ? caught : null;
        if (errorRes && failure?.response && errorRes(failure.response) === false) return;
        if (noAnswer && failure && !failure.response && noAnswer() === false) return;

        let message = "Something went wrong. Please try again.";
        if (failure?.code === "ERR_NETWORK" || failure?.code === "ECONNABORTED") {
          message = "Network error. Check your connection and try again.";
        } else if (failure?.response?.data?.description) {
          message = failure.response.data.description;
        }

        if (failure?.response?.status === 401 && !isAuthEndpoint(requestConfig.url)) {
          const realm = realmOf(requestConfig.url);
          // Staff have one page, so only members are brought back to theirs.
          const back = realm === AuthRealm.Member ? `?${new URLSearchParams({ [AUTH_QUERY_KEYS.REDIRECT_TO]: `${pathname ?? ROUTES.DASHBOARD}${window.location.search}` })}` : "";
          // The session is over: a full page load, so nothing this tab kept
          // in memory for the signed-in person is reused.
          window.location.replace(`${AUTH_REALMS[realm].SIGN_IN_PATH}${back}`);
          return;
        }
        setErrorStatus(failure?.response?.status ?? null);
        setError(message);
      } finally {
        setIsLoading(false);
      }
    },
    [pathname],
  );

  return { isLoading, error, errorStatus, setError, sendHttpRequest };
};
