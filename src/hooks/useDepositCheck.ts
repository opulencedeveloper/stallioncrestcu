import { useCallback, useEffect, useRef, useState } from "react";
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
import { CheckDeposit, CheckDepositPage, CheckImage, DepositErrors, DepositForm } from "@/types/check-deposit";
import { CheckImageSide, FlowStep } from "@/utils/enum";
import { formatCents, parseDollarsToCents } from "@/utils/money";
import { openAccounts } from "@/utils/transfers";

const EMPTY: DepositForm = { accountId: "", amount: "", front: null, back: null };
const SAYS_NOTHING = [401, 403, 429];
const FIELD: Record<CheckImageSide, "frontImageId" | "backImageId"> = { [CheckImageSide.Front]: "frontImageId", [CheckImageSide.Back]: "backImageId" };

export interface DepositRequest {
  details: string;
  key: string;
  account: Account;
  amountCents: number;
  front: CheckImage;
  back: CheckImage;
  isUnknown: boolean;
}

// What the browser can tell before it sends anything; the server checks the
// bytes again (D63).
async function checkFile(file: File): Promise<string | null> {
  if (!["image/jpeg", "image/png"].includes(file.type)) return t.notImage;
  if (file.size > CHECK_LIMITS.maxImageBytes) return t.tooBig;
  try {
    const bitmap = await createImageBitmap(file);
    const isTooWide = bitmap.width > CHECK_LIMITS.maxImageSide || bitmap.height > CHECK_LIMITS.maxImageSide;
    bitmap.close();
    return isTooWide ? t.tooWide : null;
  } catch {
    // The server decides about a file the browser can't read.
    return null;
  }
}

// Deposit a check: details (with the two photos, each sent as it is
// chosen), review, done. Submitting moves no money (D63).
export function useDepositCheck() {
  const dispatch = useDispatch<AppDispatch>();
  const { accounts, error: loadError, load } = useAccounts();
  const { isLoading, error, setError, sendHttpRequest } = useHttp();
  const page = useHttp();
  const { sendHttpRequest: askPage } = page;
  const photo = useHttp();
  const { sendHttpRequest: sendPhoto } = photo;
  const [limits, setLimits] = useState<CheckDepositPage | null>(null);
  const [form, setForm] = useState<DepositForm>(EMPTY);
  const [previews, setPreviews] = useState<Partial<Record<CheckImageSide, string>>>({});
  const [uploading, setUploading] = useState<CheckImageSide | null>(null);
  const [errors, setErrors] = useState<DepositErrors>({});
  const [request, setRequest] = useState<DepositRequest | null>(null);
  const [done, setDone] = useState<CheckDeposit | null>(null);
  const flow = useFlowSteps(Boolean(request), Boolean(done));
  const { once, go, isOpen } = flow;

  const loadLimits = useCallback(() => askPage({ requestConfig: { url: CHECK_DEPOSIT_API.LIST, method: "GET" }, successRes: (res) => setLimits(res.data.data as CheckDepositPage) }), [askPage]);
  useEffect(() => {
    loadLimits();
  }, [loadLimits]);

  // The pictures shown are the member's own files, never sent back; let go
  // of when the page closes.
  const made = useRef<string[]>([]);
  useEffect(() => () => made.current.forEach((url) => URL.revokeObjectURL(url)), []);

  const open = accounts ? openAccounts(accounts) : [];
  const values: DepositForm = { ...form, accountId: form.accountId || open[0]?.id || "" };
  const change = (next: Partial<DepositForm>) => setForm((before) => ({ ...before, ...next }));

  const choose = async (side: CheckImageSide, file: File | undefined) => {
    if (!file || uploading) return;
    const field = FIELD[side];
    const problem = await checkFile(file);
    if (problem) {
      setErrors((before) => ({ ...before, [field]: problem }));
      return;
    }
    setErrors((before) => ({ ...before, [field]: undefined }));
    setUploading(side);
    await sendPhoto({
      requestConfig: { url: CHECK_DEPOSIT_API.UPLOAD(side), method: "POST", body: file },
      successRes: (res) => {
        const image = (res.data.data as { image: CheckImage }).image;
        change({ [side]: image });
        const url = URL.createObjectURL(file);
        made.current.push(url);
        setPreviews((before) => ({ ...before, [side]: url }));
      },
      errorRes: ({ data }) => {
        setErrors((before) => ({ ...before, [field]: data.description }));
        return false;
      },
    });
    setUploading(null);
  };

  const review = () =>
    once(async () => {
      setError(null);
      const amountCents = parseDollarsToCents(values.amount);
      const left = limits?.leftTodayCents ?? CHECK_LIMITS.perDayCents;
      const account = open.find(({ id }) => id === values.accountId);
      const found: DepositErrors = {};
      if (!account) found.accountId = t.chooseAccount;
      if (amountCents === null) found.amountCents = t.amountError;
      else if (amountCents > CHECK_LIMITS.perCheckCents) found.amountCents = t.overCheck(formatCents(CHECK_LIMITS.perCheckCents));
      if (!values.front) found.frontImageId = errors.frontImageId ?? t.addPhoto(t.sides[CheckImageSide.Front]);
      if (!values.back) found.backImageId = errors.backImageId ?? t.addPhoto(t.sides[CheckImageSide.Back]);
      const details = JSON.stringify([values.accountId, amountCents, values.front?.id, values.back?.id]);
      const same = request?.details === details ? request : null;
      if (!found.amountCents && amountCents !== null && amountCents > left && !same?.isUnknown) found.amountCents = t.overDay(formatCents(left));
      setErrors(found);
      if (Object.keys(found).length) return;
      setRequest({ details, key: same?.key ?? crypto.randomUUID(), account: account!, amountCents: amountCents!, front: values.front!, back: values.back!, isUnknown: same?.isUnknown ?? false });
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
          body: { accountId: request.account.id, amountCents: request.amountCents, frontImageId: request.front.id, backImageId: request.back.id },
        },
        successRes: (res) => {
          dispatch(accountsActions.forgetAccounts());
          load();
          loadLimits();
          if (!isOpen.current) return;
          setDone((res.data.data as { deposit: CheckDeposit }).deposit);
          setForm(EMPTY);
          setPreviews({});
          setRequest(null);
          go(FlowStep.Done, "replaceState");
        },
        noAnswer: unknown,
        errorRes: ({ status, data }) => {
          if (status >= 500) return unknown();
          if (SAYS_NOTHING.includes(status)) return;
          setRequest({ ...request, isUnknown: false });
          if (!isOpen.current) return false;
          const field = (data.data as { field?: string } | null)?.field as keyof DepositErrors | undefined;
          const list = Array.isArray(data.data) ? (data.data as { field: keyof DepositErrors; message: string }[]) : [{ field: field ?? "form", message: data.description }];
          const refused: DepositErrors = {};
          for (const each of list) refused[["accountId", "amountCents", "frontImageId", "backImageId"].includes(each.field) ? each.field : "form"] ??= each.message;
          // A photo already used or gone: choose it again.
          if (refused.frontImageId) change({ front: null });
          if (refused.backImageId) change({ back: null });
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
    previews,
    uploading,
    errors,
    error,
    isLoading,
    request,
    done,
    change,
    choose,
    review,
    send,
    changeDetails: flow.backToDetails,
  };
}
