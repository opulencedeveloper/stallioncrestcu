import { TRANSACTION_FILTERS } from "@/constants/account";
import { TransactionFilterForm } from "@/types/account";
import { centsToInput, parseDollarsToCents } from "./money";

// The filters live in the page's address, so a reload, the Back button and
// a return from sign-in keep them. Anything else in it is left out.
export const filterQuery = (search: string) => keepParams(search, TRANSACTION_FILTERS);

export function keepParams(search: string, keys: readonly string[]): string {
  const all = new URLSearchParams(search);
  const kept = new URLSearchParams();
  for (const key of keys) {
    const value = all.get(key);
    if (value) kept.set(key, value);
  }
  return kept.toString();
}

// An amount typed into the address by hand may not be a number: shown as it
// is, and refused by the API.
const toInput = (cents: string | null) => (cents && /^\d{1,15}$/.test(cents) ? centsToInput(Number(cents)) : (cents ?? ""));

export function queryToForm(query: string): TransactionFilterForm {
  const params = new URLSearchParams(query);
  return {
    search: params.get("search") ?? "",
    type: params.get("type") ?? "",
    direction: params.get("direction") ?? "",
    from: params.get("from") ?? "",
    to: params.get("to") ?? "",
    min: toInput(params.get("minCents")),
    max: toInput(params.get("maxCents")),
  };
}

export function formToQuery(form: TransactionFilterForm): string {
  const cents = (input: string) => (input.trim() ? String(parseDollarsToCents(input)) : "");
  return filterQuery(
    new URLSearchParams({
      search: form.search.trim(),
      type: form.type,
      direction: form.direction,
      from: form.from,
      to: form.to,
      minCents: cents(form.min),
      maxCents: cents(form.max),
    }).toString(),
  );
}
