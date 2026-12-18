"use client";

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import FormControl from "@mui/material/FormControl";
import FormControlLabel from "@mui/material/FormControlLabel";
import FormHelperText from "@mui/material/FormHelperText";
import FormLabel from "@mui/material/FormLabel";
import Radio from "@mui/material/Radio";
import RadioGroup from "@mui/material/RadioGroup";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useLayoutEffect, useRef, useState } from "react";
import RowsSkeleton from "@/components/accounts/RowsSkeleton";
import MemberPage from "@/components/dashboard/MemberPage";
import BackLink from "@/components/shared/BackLink";
import LoadError from "@/components/shared/LoadError";
import { ROUTES } from "@/constants/routes";
import { LINK_FOR_TRANSFER, LINK_FOR_TRANSFER_PARAM, MAX_PAYEE_NICKNAME_LENGTH, PAYEE_API } from "@/constants/transfers";
import { useAccountData } from "@/hooks/useAccountData";
import { useHttp } from "@/hooks/useHttp";
import { billerCategoryNames, payeesContent as t } from "@/resources/payees";
import { Biller } from "@/types/payee";
import { BillerCategory, MoveKind, TransferStep } from "@/utils/enum";
import { hrefOf } from "@/utils/transfers";

type Choice = "category" | "billerId" | "accountId";
const CHOICES: Choice[] = ["category", "billerId", "accountId"];

// A kind of bill, a biller, one of its accounts, and a name for it. Nobody
// types a name, an address or a number here, so nobody can enter real
// ones (D52).
export default function AddPayeePage() {
  const router = useRouter();
  const isForPayment = useSearchParams().get(LINK_FOR_TRANSFER_PARAM) === LINK_FOR_TRANSFER;
  const back = isForPayment ? hrefOf({ kind: MoveKind.BillPay, step: TransferStep.Details }) : ROUTES.PAYEES;
  const { data, error: loadError, load } = useAccountData<{ billers: Biller[] }>(PAYEE_API.BILLERS);
  const { isLoading, error, sendHttpRequest } = useHttp();
  const [form, setForm] = useState({ category: "", billerId: "", accountId: "", nickname: "" });
  const [errors, setErrors] = useState<Partial<Record<Choice, string>>>({});
  const isBusy = useRef(false);
  const categories = Object.values(BillerCategory).filter((category) => data?.billers.some((biller) => biller.category === category));
  const billers = data?.billers.filter(({ category }) => category === form.category) ?? [];
  const biller = billers.find(({ id }) => id === form.billerId);

  useLayoutEffect(() => {
    const first = CHOICES.find((name) => errors[name]);
    if (first) document.querySelector<HTMLInputElement>(`input[name="${first}"]:not(:disabled)`)?.focus();
  }, [errors]);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (isBusy.current) return;
    const missing = CHOICES.find((name) => !form[name]);
    const found = missing ? { [missing]: t.errors[missing] } : {};
    setErrors(found);
    if (missing) return;
    isBusy.current = true;
    const nickname = form.nickname.trim();
    await sendHttpRequest({
      requestConfig: { url: PAYEE_API.LIST, method: "POST", body: { billerId: form.billerId, accountId: form.accountId, ...(nickname && { nickname }) } },
      // In place of this form, so Back doesn't return to it.
      successRes: () => router.replace(back),
    });
    isBusy.current = false;
  };

  // A new choice clears the ones after it.
  const choose = (name: Choice, value: string) =>
    setForm((before) => ({ ...before, [name]: value, ...(name === "category" && { billerId: "", accountId: "" }), ...(name === "billerId" && { accountId: "" }) }));

  const choice = (name: Choice, label: string, options: { id: string; text: string; isDisabled?: boolean }[]) => (
    <FormControl component="fieldset" error={Boolean(errors[name])}>
      <FormLabel component="legend">{label}</FormLabel>
      <RadioGroup name={name} value={form[name]} aria-describedby={errors[name] ? `${name}-error` : undefined} onChange={({ target }) => choose(name, target.value)}>
        {options.map(({ id, text, isDisabled }) => <FormControlLabel key={id} value={id} label={text} disabled={isDisabled} control={<Radio />} />)}
      </RadioGroup>
      {errors[name] && <FormHelperText id={`${name}-error`} sx={{ mx: 0 }}>{errors[name]}</FormHelperText>}
    </FormControl>
  );

  return (
    <MemberPage>
      <Stack spacing={1}>
        <BackLink href={back} label={isForPayment ? t.backToPayment : t.back} />
        <Typography variant="h1">{t.newTitle}</Typography>
        <Typography color="textSecondary">{t.newIntro}</Typography>
      </Stack>
      {loadError && <LoadError message={loadError} onRetry={load} />}
      {!data && !loadError && <RowsSkeleton label={t.billersLoading} />}
      {data && (
        <Box component="form" method="post" noValidate onSubmit={onSubmit} sx={{ maxWidth: 560 }}>
          <Stack spacing={3}>
            {error && <Alert severity="error" role="alert" data-testid="payee-error">{error}</Alert>}
            {choice("category", t.category, categories.map((category) => ({ id: category, text: billerCategoryNames[category] })))}
            {form.category && choice("billerId", t.biller, billers.map(({ id, name }) => ({ id, text: name })))}
            {biller &&
              choice(
                "accountId",
                t.billerAccount,
                biller.accounts.map(({ id, maskedNumber, isAdded }) => ({ id, text: `${t.account(maskedNumber)}${isAdded ? ` (${t.isAdded})` : ""}`, isDisabled: isAdded })),
              )}
            <TextField
              id="payee-nickname"
              label={t.nicknameOptional}
              value={form.nickname}
              onChange={({ target }) => setForm((before) => ({ ...before, nickname: target.value }))}
              helperText={t.nicknameHint}
              slotProps={{ htmlInput: { maxLength: MAX_PAYEE_NICKNAME_LENGTH, autoComplete: "off" } }}
            />
            <Button type="submit" variant="contained" size="large" disabled={isLoading}>{isLoading ? t.submitting : t.submit}</Button>
          </Stack>
        </Box>
      )}
    </MemberPage>
  );
}
