import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useDispatch } from "react-redux";
import { ACCOUNT_API } from "@/constants/account";
import { IDEMPOTENCY_HEADER, LINKED_ACCOUNT_API, PAYEE_API, SCHEDULE_API, TRANSFER_API } from "@/constants/transfers";
import { useAccounts } from "@/hooks/useAccounts";
import { useHttp } from "@/hooks/useHttp";
import { AppDispatch } from "@/store/redux";
import { accountsActions } from "@/store/redux/accounts-slice";
import { Account, AccountList } from "@/types/account";
import { Payee } from "@/types/payee";
import { Schedule, ScheduleTiming } from "@/types/schedule";
import { LinkedAccount, Recipient, Transfer, TransferErrors, TransferForm, TransferRefusal, TransferRequest, TransferSchedule, TransferView } from "@/types/transfer";
import { MoveKind, MoveWhen, TransferKind, TransferStep } from "@/utils/enum";
import { parseDollarsToCents } from "@/utils/money";
import { checkWhen, isStepped, ruleBody, ruleOf, transferKindOf } from "@/utils/schedules";
import { checkDayLeft, checkForm, checkPaymentDayLeft, checkRecipientLimits, coverFor, EMPTY_FORM, hrefOf, openAccounts, viewOf, withDefaults } from "@/utils/transfers";

// The API's field names, as the form calls them.
const FIELDS: Record<string, keyof TransferForm> = {
  fromAccountId: "fromId", toAccountId: "toId", recipient: "recipient", confirmation: "recipient", amountCents: "amount", note: "note", accountId: "fromId", linkedAccountId: "linkedId", kind: "direction",
  payeeId: "payeeId", startDate: "startDate", frequency: "frequency", monthDay: "monthDay", end: "endType", "end.type": "endType", "end.count": "endCount", "end.date": "endDate",
};
const CONFIRMATION_INVALID = "confirmation_invalid";
// Stopped before the server looked at the key: says nothing about an
// earlier try.
const SAYS_NOTHING = [401, 403, 429];

// Next to its field, when the answer names one. A schedule that starts on a
// date: the refusal names the first date's field.
function errorsFrom(status: number, description: string, data: unknown, isOnce: boolean): TransferErrors | null {
  const errors: TransferErrors = {};
  const list = Array.isArray(data) ? (data as { field: string; message: string }[]) : [{ field: (data as TransferRefusal | null)?.field ?? "", message: description }];
  for (const { field, message } of list) {
    const name = isOnce && field === "startDate" ? "date" : FIELDS[field];
    if (name) errors[name] ??= message;
  }
  return status < 500 && Object.keys(errors).length ? errors : null;
}

type Done = { kind: MoveKind; transfer: Transfer; schedule?: undefined; reviewedOverdraftCents: number; reviewedBusinessDate: string | null } | { kind: MoveKind; schedule: Schedule; transfer?: undefined };

// The Move money page: the step is in the address, everything typed only in
// this component's memory. One key per set of details (D39).
export function useMoveMoney() {
  const dispatch = useDispatch<AppDispatch>();
  const { accounts, today, balancesHidden, error: loadError, load } = useAccounts();
  const { isLoading, error, setError, sendHttpRequest } = useHttp();
  const query = useSearchParams().toString();

  const [view, setView] = useState<TransferView>(() => viewOf(query));
  const [form, setForm] = useState<TransferForm>(EMPTY_FORM);
  const [errors, setErrors] = useState<TransferErrors>({});
  const [request, setRequest] = useState<TransferRequest | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [linkedAccounts, setLinkedAccounts] = useState<LinkedAccount[] | null>(null);
  const [payees, setPayees] = useState<Payee[] | null>(null);
  const linked = useHttp();
  const { sendHttpRequest: askLinked } = linked;
  const payeeList = useHttp();
  const { sendHttpRequest: askPayees } = payeeList;
  // A press while the last one is still on its way does nothing, also
  // before the button has had time to turn off.
  const isBusy = useRef(false);
  const isOpen = useRef(true);

  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
    };
  }, []);

  // Back, Forward and links change the address: the page follows.
  const [shownQuery, setShownQuery] = useState(query);
  if (query !== shownQuery) {
    setShownQuery(query);
    setView(viewOf(query));
  }

  // A review or a result that isn't in memory (a reload, a bookmark) starts
  // again at the details.
  const isMissing = (view.step === TransferStep.Review && request?.kind !== view.kind) || (view.step === TransferStep.Done && done?.kind !== view.kind);
  const step = isMissing ? TransferStep.Details : view.step;

  // With another bank the form needs the linked accounts too; to pay a bill,
  // the payees.
  const isExternal = view.kind === MoveKind.External;
  const isPayment = view.kind === MoveKind.BillPay;
  const loadLinked = useCallback(
    () => askLinked({ requestConfig: { url: LINKED_ACCOUNT_API.LIST, method: "GET" }, successRes: (res) => setLinkedAccounts((res.data.data as { linkedAccounts: LinkedAccount[] }).linkedAccounts) }),
    [askLinked],
  );
  const loadPayees = useCallback(
    () => askPayees({ requestConfig: { url: PAYEE_API.LIST, method: "GET" }, successRes: (res) => setPayees((res.data.data as { payees: Payee[] }).payees) }),
    [askPayees],
  );
  useEffect(() => {
    if (isExternal) loadLinked();
  }, [isExternal, loadLinked]);
  useEffect(() => {
    if (isPayment) loadPayees();
  }, [isPayment, loadPayees]);

  const go = (next: TransferView, how: "pushState" | "replaceState" = "pushState") => {
    window.history[how](null, "", hrefOf(next));
    setView(next);
  };

  useEffect(() => {
    if (!isMissing) return;
    // The address only; the view follows it. Not before every effect of this
    // load has run: Next.js takes over the history in one of its own, and
    // ignores Back to an entry that was replaced before that.
    const timer = setTimeout(() => {
      if (hrefOf(viewOf(window.location.search)) === hrefOf(view)) window.history.replaceState(null, "", hrefOf({ kind: view.kind, step: TransferStep.Details }));
    });
    return () => clearTimeout(timer);
  }, [isMissing, view]);

  const once = async (task: () => Promise<void>) => {
    if (isBusy.current) return;
    isBusy.current = true;
    try {
      await task();
    } finally {
      isBusy.current = false;
    }
  };

  const change = (values: Partial<TransferForm>) => setForm((before) => ({ ...before, ...values }));

  const backToDetails = (kind: MoveKind) => {
    const at = viewOf(window.location.search);
    // Already there when Back was pressed while the answer was on its way.
    if (at.kind === kind && at.step === TransferStep.Review) window.history.back();
    setView({ kind, step: TransferStep.Details });
  };

  // The dates and today's limits with other banks and billers: for a
  // transfer sent now, or for one a schedule makes on its first date.
  const datesFor = async (date: string | null) => {
    let found: TransferSchedule | null = null;
    await sendHttpRequest({
      requestConfig: { url: TRANSFER_API.SCHEDULE, method: "GET", ...(date && { params: { date } }) },
      successRes: (res) => {
        found = res.data.data as TransferSchedule;
      },
    });
    return found as TransferSchedule | null;
  };

  const review = (kind: MoveKind) =>
    once(async () => {
      if (!accounts) return;
      const values = withDefaults(form, accounts, linkedAccounts, payees, kind);
      const { direction } = values;
      const isOut = direction === TransferKind.ExternalOut;
      const found = { ...checkForm(kind, values), ...checkWhen(values, today) };
      setErrors(found);
      setError(null);
      if (Object.keys(found).length) return;
      const amountCents = parseDollarsToCents(values.amount)!;
      const note = (kind === MoveKind.P2p && values.note.trim()) || null;
      const typed = values.recipient.trim();
      // Set up as a schedule (D54): nothing is held or counted now.
      const rule = values.when === MoveWhen.Now ? null : ruleOf(values);
      const other = { [MoveKind.Internal]: values.toId, [MoveKind.P2p]: typed, [MoveKind.External]: `${direction} ${values.linkedId}`, [MoveKind.BillPay]: values.payeeId }[kind];
      const details = JSON.stringify([kind, values.fromId, other, amountCents, note, rule]);
      const same = request?.details === details ? request : null;

      // The balances of this moment, not of when the page was opened.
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
      const open = openAccounts(fresh);
      const from = open.find(({ id }) => id === values.fromId);
      const to = kind === MoveKind.Internal ? (open.find(({ id }) => id === values.toId) ?? null) : null;
      if (!from) return setErrors(checkForm(kind, { ...values, fromId: "" }));
      // Bringing money in needs nothing in the account, and a schedule is
      // checked on each date.
      const needsMoney = !rule && !(kind === MoveKind.External && !isOut);
      const { overdraftCents, error: notEnough } = needsMoney ? coverFor(kind, from, amountCents, fresh) : { overdraftCents: 0, error: null };
      // A lost answer may be why there isn't enough now: the same details
      // can always be tried again.
      if (notEnough && !same?.isUnknown) return setErrors({ amount: notEnough });

      let recipient = same?.recipient ?? null;
      if (kind === MoveKind.P2p && !recipient) {
        await sendHttpRequest({
          requestConfig: { url: TRANSFER_API.RECIPIENT, method: "POST", body: { recipient: typed } },
          successRes: (res) => {
            recipient = res.data.data as Recipient;
          },
          errorRes: ({ status, data }) => {
            const next = status === 404 ? { recipient: data.description } : errorsFrom(status, data.description, data.data, false);
            if (!next) return;
            setErrors(next);
            return false;
          },
        });
        if (!recipient || !isOpen.current) return;
        const overLimit = rule ? null : checkRecipientLimits(amountCents, recipient);
        if (overLimit) return setErrors({ amount: overLimit });
      }

      // The dates: now, or the first date's when it is set up.
      const transferKind = transferKindOf(kind, direction);
      let dates: TransferSchedule | null = null;
      if (isStepped(transferKind)) {
        dates = await datesFor(rule?.startDate ?? null);
        if (!dates || !isOpen.current) return;
      }
      let external: TransferRequest["external"] = null;
      if (kind === MoveKind.External) {
        const account = linkedAccounts?.find(({ id }) => id === values.linkedId);
        if (!account) return;
        const overLimit = rule ? null : checkDayLeft(amountCents, direction, dates!);
        if (overLimit && !same?.isUnknown) return setErrors({ amount: overLimit });
        external = { direction, linked: account, schedule: dates! };
      }
      let payment: TransferRequest["payment"] = null;
      if (kind === MoveKind.BillPay) {
        const payee = payees?.find(({ id }) => id === values.payeeId);
        if (!payee) return;
        const overLimit = rule ? null : checkPaymentDayLeft(amountCents, dates!);
        if (overLimit && !same?.isUnknown) return setErrors({ amount: overLimit });
        payment = { payee, schedule: rule ? null : dates };
      }
      const timing: ScheduleTiming | null = rule && dates ? { businessDate: dates.businessDate, settlesOn: dates.settlesOn, availableOn: dates.availableOn, delay: dates.delay } : null;

      const fields = {
        [MoveKind.Internal]: { fromAccountId: from.id, toAccountId: values.toId },
        [MoveKind.P2p]: { fromAccountId: from.id, confirmation: recipient?.confirmation, ...(note && { note }) },
        [MoveKind.External]: { accountId: from.id, linkedAccountId: values.linkedId },
        [MoveKind.BillPay]: { accountId: from.id, payeeId: values.payeeId },
      }[kind];
      const body = rule ? { kind: transferKind, ...fields, amountCents, ...ruleBody(rule) } : { ...(kind === MoveKind.External && { kind: direction }), ...fields, amountCents };
      setRequest({
        kind, details, key: same?.key ?? crypto.randomUUID(), body, from, to, recipient, external, payment,
        repeat: rule && { rule, timing }, amountCents, overdraftCents, note, isUnknown: same?.isUnknown ?? false,
      });
      go({ kind, step: TransferStep.Review });
    });

  const send = () =>
    once(async () => {
      if (!request) return;
      const { kind, repeat } = request;
      const isOnce = repeat?.rule.frequency === "once";
      setErrors({});
      const unknown = () => {
        setRequest((before) => before && { ...before, isUnknown: true });
        dispatch(accountsActions.forgetAccounts());
        load();
        return false;
      };
      await sendHttpRequest({
        requestConfig: { url: repeat ? SCHEDULE_API.LIST : TRANSFER_API[kind], method: "POST", headers: { [IDEMPOTENCY_HEADER]: request.key }, body: request.body },
        successRes: (res) => {
          dispatch(accountsActions.forgetAccounts());
          load();
          if (!isOpen.current) return;
          const data = res.data.data as { transfer?: Transfer; schedule?: Schedule };
          if (data.schedule) setDone({ kind, schedule: data.schedule });
          else
            setDone({
              kind,
              transfer: data.transfer!,
              reviewedOverdraftCents: request.overdraftCents,
              reviewedBusinessDate: (request.external?.schedule ?? request.payment?.schedule)?.businessDate ?? null,
            });
          setForm(EMPTY_FORM);
          setRequest(null);
          // In place of the review, so Back can't send it again.
          go({ kind, step: TransferStep.Done }, "replaceState");
        },
        noAnswer: unknown,
        errorRes: ({ status, data }) => {
          if (status >= 500) return unknown();
          if (SAYS_NOTHING.includes(status)) return;
          // A clear no: nothing moved, under this key either.
          const refused = errorsFrom(status, data.description, data.data, isOnce);
          const isConfirmationOver = (data.data as TransferRefusal | null)?.reason === CONFIRMATION_INVALID;
          setRequest(isConfirmationOver ? null : { ...request, isUnknown: false });
          if (!isOpen.current) return false;
          // It may have been removed in another tab.
          if (request.external) loadLinked();
          if (request.payment) loadPayees();
          if (refused) setErrors(refused);
          else setError(data.description);
          backToDetails(kind);
          return false;
        },
      });
    });

  return {
    kind: view.kind,
    step,
    accounts,
    today,
    balancesHidden,
    loadError,
    load,
    linkedAccounts,
    linkedError: linked.error,
    loadLinked,
    payees,
    payeesError: payeeList.error,
    loadPayees,
    form: accounts ? withDefaults(form, accounts, linkedAccounts, payees, view.kind) : form,
    errors,
    error,
    isLoading,
    request,
    done,
    change,
    review,
    send,
    changeDetails: () => view.kind && backToDetails(view.kind),
    choose: (kind: MoveKind) => {
      setErrors({});
      setError(null);
      // The page may have been open for a while.
      load();
      go({ kind, step: TransferStep.Details });
    },
  };
}
