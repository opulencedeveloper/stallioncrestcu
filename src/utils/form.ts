import { AxiosResponse } from "axios";
import { ApiBody } from "@/types/http";

// The API answers a 400 with data = [{ field, message }]. Turns it into
// { "address.city": "City is required", ... } for the form's fields.
export function fieldErrorsFrom(res: AxiosResponse<ApiBody>): Record<string, string> {
  const data = res.data?.data;
  if (res.status !== 400 || !Array.isArray(data)) return {};
  const errors: Record<string, string> = {};
  for (const item of data as { field?: string; message?: string }[]) {
    if (item.field && item.message && !errors[item.field]) errors[item.field] = item.message;
  }
  return errors;
}
