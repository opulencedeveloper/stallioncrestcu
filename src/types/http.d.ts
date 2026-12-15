import { AxiosResponse } from "axios";

export type HttpRequestConfig = {
  url: string;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  params?: Record<string, unknown>;
  body?: unknown;
  // Sent again unchanged when the request is repeated after a refresh.
  headers?: Record<string, string>;
};

// The body of every API response.
export interface ApiBody<T = unknown> {
  message: string;
  description: string;
  data: T;
}

export interface HttpRequestConfigProps {
  requestConfig: HttpRequestConfig;
  successRes: (res: AxiosResponse<ApiBody>) => void;
  // Return false to take over the error (no message shown by the hook).
  errorRes?: (res: AxiosResponse<ApiBody>) => boolean | void;
  // No answer came back: a write may or may not have been carried out.
  // Return false to take over the error.
  noAnswer?: () => boolean | void;
}
