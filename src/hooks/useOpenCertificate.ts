import { useState } from "react";
import { useDispatch } from "react-redux";
import { ACCOUNT_API } from "@/constants/account";
import { CERTIFICATE_API } from "@/constants/certificate";
import { IDEMPOTENCY_HEADER } from "@/constants/transfers";
import { useAccounts } from "@/hooks/useAccounts";
import { useFlowSteps } from "@/hooks/useFlowSteps";
import { useHttp } from "@/hooks/useHttp";
import { certificateContent as t } from "@/resources/certificates";
import { AppDispatch } from "@/store/redux";
import { accountsActions } from "@/store/redux/accounts-slice";
import { Account, AccountList } from "@/types/account";
import { Certificate, CertificateErrors, CertificateForm, CertificateQuote } from "@/types/certificate";
import { CertificateAction, FlowStep } from "@/utils/enum";
import { formatCents, parseDollarsToCents } from "@/utils/money";
import { openAccounts } from "@/utils/transfers";

export const EMPTY_CERTIFICATE: CertificateForm = { fromId: "", amount: "", action: CertificateAction.Renew, toId: "", termsAccepted: false };
const SAYS_NOTHING = [401, 403, 429];

export interface CertificateRequest {
  details: string;
  key: string;
  from: Account;
  to: Account | null;
  amountCents: number;
  action: CertificateAction;
  quote: CertificateQuote;
  isUnknown: boolean;
}

// The API's refusals, next to their field when they name one.
function errorsFrom(description: string, data: unknown): CertificateErrors {
  const list = Array.isArray(data) ? (data as { field: string; message: string }[]) : [{ field: (data as { field?: string } | null)?.field ?? "form", message: description }];
  const errors: CertificateErrors = {};
  for (const { field, message } of list) {
    const name = (["fromAccountId", "amountCents", "toAccountId", "termsAccepted"].includes(field) ? field : field === "maturity.toAccountId" ? "toAccountId" : "form") as keyof CertificateErrors;
    errors[name] ??= message;
  }
  return errors;
}

// Open a certificate: details, review, done (D60). One key per set of
// details; a lost answer is tried again with the same key.
export function useOpenCertificate() {
  const dispatch = useDispatch<AppDispatch>();
  const { accounts, balancesHidden, error: loadError, load } = useAccounts();
  const { isLoading, error, setError, sendHttpRequest } = useHttp();
  const [form, setForm] = useState<CertificateForm>(EMPTY_CERTIFICATE);
  const [errors, setErrors] = useState<CertificateErrors>({});
  const [request, setRequest] = useState<CertificateRequest | null>(null);
  const [done, setDone] = useState<Certificate | null>(null);
  const flow = useFlowSteps(Boolean(request), Boolean(done));
  const { once, go, isOpen } = flow;

  const open = accounts ? openAccounts(accounts) : [];
  const values: CertificateForm = {
    ...form,
    fromId: form.fromId || open[0]?.id || "",
    toId: form.toId || open.find(({ type }) => type !== open[0]?.type)?.id || open[0]?.id || "",
  };

  const change = (next: Partial<CertificateForm>) => setForm((before) => ({ ...before, ...next }));

  const review = () =>
    once(async () => {
      setError(null);
      const amountCents = parseDollarsToCents(values.amount);
      const found: CertificateErrors = {};
      if (!values.fromId) found.fromAccountId = t.chooseFrom;
      if (amountCents === null) found.amountCents = t.amountError;
      if (values.action === CertificateAction.Move && !values.toId) found.toAccountId = t.chooseTo;
      setErrors(found);
      if (Object.keys(found).length) return;

      // The balances and the rate of this moment.
      let fresh: Account[] | null = null;
      await sendHttpRequest({
        requestConfig: { url: ACCOUNT_API.LIST, method: "GET" },
        successRes: (res) => {
          const list = res.data.data as AccountList;
          fresh = list.accounts;
          dispatch(accountsActions.setAccounts(list));
        },
      });
      if (!fresh || !isOpen.current) return;
      let quote: CertificateQuote | null = null;
      await sendHttpRequest({ requestConfig: { url: CERTIFICATE_API.QUOTE(amountCents!), method: "GET" }, successRes: (res) => (quote = res.data.data as CertificateQuote) });
      if (!quote || !isOpen.current) return;
      const { minOpenCents, maxOpenCents, openCount, maxOpen } = quote as CertificateQuote;
      const live = openAccounts(fresh);
      const from = live.find(({ id }) => id === values.fromId);
      const to = values.action === CertificateAction.Move ? (live.find(({ id }) => id === values.toId) ?? null) : null;
      const details = JSON.stringify([values.fromId, amountCents, values.action, to?.id ?? null]);
      const same = request?.details === details ? request : null;
      const next: CertificateErrors = {};
      if (!from) next.fromAccountId = t.chooseFrom;
      else if (amountCents! < minOpenCents) next.amountCents = t.amountUnder(formatCents(minOpenCents));
      else if (amountCents! > maxOpenCents) next.amountCents = t.amountOver(formatCents(maxOpenCents));
      // A lost answer may be why there isn't enough now.
      else if (amountCents! > from.availableCents && !same?.isUnknown) next.amountCents = t.notEnough(formatCents(from.availableCents));
      if (values.action === CertificateAction.Move && !to) next.toAccountId = t.chooseTo;
      if (openCount >= maxOpen && !same?.isUnknown) next.form = t.tooMany(maxOpen);
      setErrors(next);
      if (Object.keys(next).length) return;
      setRequest({ details, key: same?.key ?? crypto.randomUUID(), from: from!, to, amountCents: amountCents!, action: values.action, quote: quote as CertificateQuote, isUnknown: same?.isUnknown ?? false });
      change({ termsAccepted: same ? form.termsAccepted : false });
      go(FlowStep.Review);
    });

  const send = () =>
    once(async () => {
      if (!request) return;
      if (!form.termsAccepted) return setErrors({ termsAccepted: t.termsRequired });
      setErrors({});
      const unknown = () => {
        setRequest((before) => before && { ...before, isUnknown: true });
        dispatch(accountsActions.forgetAccounts());
        load();
        return false;
      };
      await sendHttpRequest({
        requestConfig: {
          url: CERTIFICATE_API.OPEN,
          method: "POST",
          headers: { [IDEMPOTENCY_HEADER]: request.key },
          body: {
            fromAccountId: request.from.id,
            amountCents: request.amountCents,
            maturity: { action: request.action, ...(request.to && { toAccountId: request.to.id }) },
            termsAccepted: true,
          },
        },
        successRes: (res) => {
          dispatch(accountsActions.forgetAccounts());
          load();
          if (!isOpen.current) return;
          setDone((res.data.data as { certificate: Certificate }).certificate);
          setForm(EMPTY_CERTIFICATE);
          setRequest(null);
          // In place of the review, so Back can't open it again.
          go(FlowStep.Done, "replaceState");
        },
        noAnswer: unknown,
        errorRes: ({ status, data }) => {
          if (status >= 500) return unknown();
          if (SAYS_NOTHING.includes(status)) return;
          // A clear no: nothing moved, under this key either.
          setRequest({ ...request, isUnknown: false });
          if (!isOpen.current) return false;
          const refused = errorsFrom(data.description, data.data);
          if (refused.termsAccepted) {
            setErrors(refused);
            return false;
          }
          setErrors(refused);
          flow.backToDetails();
          return false;
        },
      });
    });

  return {
    step: flow.step,
    accounts,
    open,
    balancesHidden,
    loadError,
    load,
    form: values,
    errors,
    error,
    isLoading,
    request,
    done,
    change,
    review,
    send,
    changeDetails: flow.backToDetails,
  };
}
