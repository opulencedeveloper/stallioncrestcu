import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useDispatch } from "react-redux";
import { ACCOUNT_API } from "@/constants/account";
import { IDEMPOTENCY_HEADER, LINKED_ACCOUNT_API, TRANSFER_API } from "@/constants/transfers";
import { useAccounts } from "@/hooks/useAccounts";
import { useHttp } from "@/hooks/useHttp";
import { AppDispatch } from "@/store/redux";
import { accountsActions } from "@/store/redux/accounts-slice";
import { Account, AccountList } from "@/types/account";
import { LinkedAccount, Recipient, Transfer, TransferErrors, TransferForm, TransferRefusal, TransferRequest, TransferSchedule, TransferView } from "@/types/transfer";
import { MoveKind, TransferKind, TransferStep } from "@/utils/enum";
import { parseDollarsToCents } from "@/utils/money";
import { checkDayLeft, checkForm, checkRecipientLimits, coverFor, EMPTY_FORM, hrefOf, openAccounts, viewOf, withDefaults } from "@/utils/transfers";

// The API's field names, as the form calls them.
const FIELDS: Record<string, keyof TransferForm> = { fromAccountId: "fromId", toAccountId: "toId", recipient: "recipient", confirmation: "recipient", amountCents: "amount", note: "note", accountId: "fromId", linkedAccountId: "linkedId", kind: "direction" };
const CONFIRMATION_INVALID = "confirmation_invalid";
// Stopped before the server looked at the key: says nothing about an
// earlier try.
const SAYS_NOTHING = [401, 403, 429];

// Next to its field, when the answer names one.
function errorsFrom(status: number, description: string, data: unknown): TransferErrors | null {
  const errors: TransferErrors = {};
  const list = Array.isArray(data) ? (data as { field: string; message: string }[]) : [{ field: (data as TransferRefusal | null)?.field ?? "", message: description }];
  for (const { field, message } of list) if (FIELDS[field]) errors[FIELDS[field]] ??= message;
  return status < 500 && Object.keys(errors).length ? errors : null;
}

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
  const [done, setDone] = useState<{ kind: MoveKind; transfer: Transfer; reviewedOverdraftCents: number; reviewedBusinessDate: string | null } | null>(null);
  const [linkedAccounts, setLinkedAccounts] = useState<LinkedAccount[] | null>(null);
  const linked = useHttp();
  const { sendHttpRequest: askLinked } = linked;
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

  // With another bank the form needs the linked accounts too.
  const isExternal = view.kind === MoveKind.External;
  const loadLinked = useCallback(
    () => askLinked({ requestConfig: { url: LINKED_ACCOUNT_API.LIST, method: "GET" }, successRes: (res) => setLinkedAccounts((res.data.data as { linkedAccounts: LinkedAccount[] }).linkedAccounts) }),
    [askLinked],
  );
  useEffect(() => {
    if (isExternal) loadLinked();
  }, [isExternal, loadLinked]);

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

  const review = (kind: MoveKind) =>
    once(async () => {
      if (!accounts) return;
      const values = withDefaults(form, accounts, linkedAccounts);
      const { direction } = values;
      const isOut = direction === TransferKind.ExternalOut;
      const found = checkForm(kind, values);
      setErrors(found);
      setError(null);
      if (Object.keys(found).length) return;
      const amountCents = parseDollarsToCents(values.amount)!;
      const note = (kind === MoveKind.P2p && values.note.trim()) || null;
      const typed = values.recipient.trim();
      const details = JSON.stringify([kind, values.fromId, { [MoveKind.Internal]: values.toId, [MoveKind.P2p]: typed, [MoveKind.External]: `${direction} ${values.linkedId}` }[kind], amountCents, note]);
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
      // Bringing money in needs nothing in the account.
      const { overdraftCents, error: notEnough } = kind === MoveKind.External && !isOut ? { overdraftCents: 0, error: null } : coverFor(kind, from, amountCents, fresh);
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
            const next = status === 404 ? { recipient: data.description } : errorsFrom(status, data.description, data.data);
            if (!next) return;
            setErrors(next);
            return false;
          },
        });
        if (!recipient || !isOpen.current) return;
        const overLimit = checkRecipientLimits(amountCents, recipient);
        if (overLimit) return setErrors({ amount: overLimit });
      }

      let external: TransferRequest["external"] = null;
      if (kind === MoveKind.External) {
        const account = linkedAccounts?.find(({ id }) => id === values.linkedId);
        let schedule: TransferSchedule | null = null;
        await sendHttpRequest({
          requestConfig: { url: TRANSFER_API.SCHEDULE, method: "GET" },
          successRes: (res) => {
            schedule = res.data.data as TransferSchedule;
          },
        });
        if (!schedule || !account || !isOpen.current) return;
        const overLimit = checkDayLeft(amountCents, direction, schedule);
        if (overLimit && !same?.isUnknown) return setErrors({ amount: overLimit });
        external = { direction, linked: account, schedule };
      }

      const body = external
        ? { kind: direction, accountId: from.id, linkedAccountId: external.linked.id, amountCents }
        : kind === MoveKind.Internal
          ? { fromAccountId: from.id, toAccountId: values.toId, amountCents }
          : { fromAccountId: from.id, confirmation: recipient!.confirmation, amountCents, ...(note && { note }) };
      setRequest({ kind, details, key: same?.key ?? crypto.randomUUID(), body, from, to, recipient, external, amountCents, overdraftCents, note, isUnknown: same?.isUnknown ?? false });
      go({ kind, step: TransferStep.Review });
    });

  const send = () =>
    once(async () => {
      if (!request) return;
      const { kind } = request;
      setErrors({});
      const unknown = () => {
        setRequest((before) => before && { ...before, isUnknown: true });
        dispatch(accountsActions.forgetAccounts());
        load();
        return false;
      };
      await sendHttpRequest({
        requestConfig: { url: TRANSFER_API[kind], method: "POST", headers: { [IDEMPOTENCY_HEADER]: request.key }, body: request.body },
        successRes: (res) => {
          dispatch(accountsActions.forgetAccounts());
          load();
          if (!isOpen.current) return;
          setDone({
            kind,
            transfer: (res.data.data as { transfer: Transfer }).transfer,
            reviewedOverdraftCents: request.overdraftCents,
            reviewedBusinessDate: request.external?.schedule.businessDate ?? null,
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
          const refused = errorsFrom(status, data.description, data.data);
          const isConfirmationOver = (data.data as TransferRefusal | null)?.reason === CONFIRMATION_INVALID;
          setRequest(isConfirmationOver ? null : { ...request, isUnknown: false });
          if (!isOpen.current) return false;
          // It may have been removed in another tab.
          if (request.external) loadLinked();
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
    form: accounts ? withDefaults(form, accounts, linkedAccounts) : form,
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
