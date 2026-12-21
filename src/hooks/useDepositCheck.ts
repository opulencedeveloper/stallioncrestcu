import { useCallback, useEffect, useState } from "react";
import { useDispatch } from "react-redux";
import { CHECK_DEPOSIT_API, CHECK_LIMITS } from "@/constants/check-deposit";
import { IDEMPOTENCY_HEADER } from "@/constants/transfers";
import { useAccounts } from "@/hooks/useAccounts";
import { useFlowSteps } from "@/hooks/useFlowSteps";
import { useHttp } from "@/hooks/useHttp";
import { depositContent as t } from "@/resources/check-deposits";
import { AppDispatch } from "@/store/redux";
import { accountsActions } from "@/store/redux/accounts-slice";
import { Account } from "@/types/account";
import { CheckDeposit, CheckDepositPage, DepositErrors, DepositForm, DrawnCheck } from "@/types/check-deposit";
import { FlowStep } from "@/utils/enum";
import { formatCents, parseDollarsToCents } from "@/utils/money";
import { openAccounts } from "@/utils/transfers";

const EMPTY: DepositForm = { accountId: "", amount: "" };
const SAYS_NOTHING = [401, 403, 429];

export interface DepositRequest {
  details: string;
  key: string;
  account: Account;
  amountCents: number;
  check: DrawnCheck;
  isUnknown: boolean;
}

// Deposit a check: a check the server makes (or one still waiting), then
// the details, review and done. Submitting moves no money (D63, D101).
export function useDepositCheck() {
  const dispatch = useDispatch<AppDispatch>();
  const { accounts, error: loadError, load } = useAccounts();
  const { isLoading, error, setError, sendHttpRequest } = useHttp();
  const page = useHttp();
  const { sendHttpRequest: askPage } = page;
  const maker = useHttp();
  const { sendHttpRequest: askChecks } = maker;
  const [limits, setLimits] = useState<CheckDepositPage | null>(null);
  const [form, setForm] = useState<DepositForm>(EMPTY);
  const [waiting, setWaiting] = useState<DrawnCheck[]>([]);
  const [check, setCheck] = useState<DrawnCheck | null>(null);
  const [errors, setErrors] = useState<DepositErrors>({});
  const [request, setRequest] = useState<DepositRequest | null>(null);
  const [done, setDone] = useState<CheckDeposit | null>(null);
  const flow = useFlowSteps(Boolean(request), Boolean(done));
  const { once, go, isOpen } = flow;

  const loadLimits = useCallback(() => askPage({ requestConfig: { url: CHECK_DEPOSIT_API.LIST, method: "GET" }, successRes: (res) => setLimits(res.data.data as CheckDepositPage) }), [askPage]);
  const loadChecks = useCallback(() => askChecks({ requestConfig: { url: CHECK_DEPOSIT_API.CHECKS, method: "GET" }, successRes: (res) => setWaiting((res.data.data as { checks: DrawnCheck[] }).checks) }), [askChecks]);
  useEffect(() => {
    loadLimits();
    loadChecks();
  }, [loadLimits, loadChecks]);

  const open = accounts ? openAccounts(accounts) : [];
  const values: DepositForm = { ...form, accountId: form.accountId || open[0]?.id || "" };
  const change = (next: Partial<DepositForm>) => setForm((before) => ({ ...before, ...next }));

  const getCheck = (amountCents: number) =>
    once(() =>
      askChecks({
        requestConfig: { url: CHECK_DEPOSIT_API.CHECKS, method: "POST", body: { amountCents } },
        successRes: (res) => {
          setErrors({});
          setCheck((res.data.data as { check: DrawnCheck }).check);
        },
      }),
    );

  const chooseCheck = (chosen: DrawnCheck) => {
    setErrors({});
    setCheck(chosen);
  };

  const changeCheck = () => {
    setErrors({});
    setCheck(null);
    loadChecks();
  };

  const review = () =>
    once(async () => {
      setError(null);
      const amountCents = parseDollarsToCents(values.amount);
      const left = limits?.leftTodayCents ?? CHECK_LIMITS.perDayCents;
      const account = open.find(({ id }) => id === values.accountId);
      const found: DepositErrors = {};
      if (!account) found.accountId = t.chooseAccount;
      if (!amountCents) found.amountCents = t.amountError;
      else if (amountCents > CHECK_LIMITS.perCheckCents) found.amountCents = t.overCheck(formatCents(CHECK_LIMITS.perCheckCents));
      const details = JSON.stringify([values.accountId, amountCents, check?.id]);
      const same = request?.details === details ? request : null;
      if (!found.amountCents && amountCents !== null && amountCents > left && !same?.isUnknown) found.amountCents = t.overDay(formatCents(left));
      setErrors(found);
      if (Object.keys(found).length || !check) return;
      setRequest({ details, key: same?.key ?? crypto.randomUUID(), account: account!, amountCents: amountCents!, check, isUnknown: same?.isUnknown ?? false });
      go(FlowStep.Review);
    });

  const send = () =>
    once(async () => {
      if (!request) return;
      setErrors({});
      const unknown = () => {
        setRequest((before) => before && { ...before, isUnknown: true });
        return false;
      };
      await sendHttpRequest({
        requestConfig: {
          url: CHECK_DEPOSIT_API.SUBMIT,
          method: "POST",
          headers: { [IDEMPOTENCY_HEADER]: request.key },
          body: { accountId: request.account.id, amountCents: request.amountCents, checkId: request.check.id },
        },
        successRes: (res) => {
          dispatch(accountsActions.forgetAccounts());
          load();
          loadLimits();
          if (!isOpen.current) return;
          setDone((res.data.data as { deposit: CheckDeposit }).deposit);
          setForm(EMPTY);
          setCheck(null);
          setRequest(null);
          go(FlowStep.Done, "replaceState");
        },
        noAnswer: unknown,
        errorRes: ({ status, data }) => {
          if (status >= 500) return unknown();
          if (SAYS_NOTHING.includes(status)) return;
          setRequest({ ...request, isUnknown: false });
          if (!isOpen.current) return false;
          const answer = data.data as { field?: string } | null;
          // The check is gone, or in another deposit: choose again.
          if (status === 404 || answer?.field === "checkId") {
            setCheck(null);
            setErrors({ form: status === 404 ? t.checkGone : data.description });
            loadChecks();
            flow.backToDetails();
            return false;
          }
          const list = Array.isArray(data.data) ? (data.data as { field: string; message: string }[]) : [{ field: answer?.field ?? "form", message: data.description }];
          const refused: DepositErrors = {};
          for (const { field, message } of list) refused[field === "accountId" || field === "amountCents" ? field : "form"] ??= message;
          setErrors(refused);
          loadLimits();
          flow.backToDetails();
          return false;
        },
      });
    });

  return {
    step: flow.step,
    accounts,
    open,
    loadError,
    load,
    limits,
    limitsError: page.error,
    loadLimits,
    form: values,
    waiting,
    check,
    isGetting: maker.isLoading,
    checkError: maker.error,
    errors,
    error,
    isLoading,
    request,
    done,
    change,
    getCheck,
    chooseCheck,
    changeCheck,
    review,
    send,
    changeDetails: flow.backToDetails,
  };
}
