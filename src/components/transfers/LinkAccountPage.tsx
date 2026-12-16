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
import { LINK_FOR_TRANSFER, LINK_FOR_TRANSFER_PARAM, LINKED_ACCOUNT_API, MAX_NICKNAME_LENGTH } from "@/constants/transfers";
import { useAccountData } from "@/hooks/useAccountData";
import { useHttp } from "@/hooks/useHttp";
import { linkedAccountsContent as t } from "@/resources/external-transfers";
import { SampleBank } from "@/types/transfer";
import { MoveKind, TransferStep } from "@/utils/enum";
import { hrefOf } from "@/utils/transfers";

type Choice = "bankId" | "accountId";

// A bank, one of its accounts, and a name for it. Nobody types a number
// here, so nobody can enter a real one (D51).
export default function LinkAccountPage() {
  const router = useRouter();
  const isForTransfer = useSearchParams().get(LINK_FOR_TRANSFER_PARAM) === LINK_FOR_TRANSFER;
  const back = isForTransfer ? hrefOf({ kind: MoveKind.External, step: TransferStep.Details }) : ROUTES.LINKED_ACCOUNTS;
  const { data, error: loadError, load } = useAccountData<{ banks: SampleBank[] }>(LINKED_ACCOUNT_API.BANKS);
  const { isLoading, error, sendHttpRequest } = useHttp();
  const [form, setForm] = useState({ bankId: "", accountId: "", nickname: "" });
  const [errors, setErrors] = useState<Partial<Record<Choice, string>>>({});
  const isBusy = useRef(false);
  const bank = data?.banks.find(({ id }) => id === form.bankId);

  useLayoutEffect(() => {
    const first = (["bankId", "accountId"] as const).find((name) => errors[name]);
    if (first) document.querySelector<HTMLInputElement>(`input[name="${first}"]:not(:disabled)`)?.focus();
  }, [errors]);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (isBusy.current) return;
    const found = { ...(!form.bankId && { bankId: t.errors.bankId }), ...(form.bankId && !form.accountId && { accountId: t.errors.accountId }) };
    setErrors(found);
    if (Object.keys(found).length) return;
    isBusy.current = true;
    const nickname = form.nickname.trim();
    await sendHttpRequest({
      requestConfig: { url: LINKED_ACCOUNT_API.LIST, method: "POST", body: { bankId: form.bankId, accountId: form.accountId, ...(nickname && { nickname }) } },
      // In place of this form, so Back doesn't return to it.
      successRes: () => router.replace(back),
    });
    isBusy.current = false;
  };

  const choice = (name: Choice, label: string, options: { id: string; text: string; isDisabled?: boolean }[]) => (
    <FormControl component="fieldset" error={Boolean(errors[name])}>
      <FormLabel component="legend">{label}</FormLabel>
      <RadioGroup
        name={name}
        value={form[name]}
        aria-describedby={errors[name] ? `${name}-error` : undefined}
        onChange={({ target }) => setForm((before) => ({ ...before, [name]: target.value, ...(name === "bankId" && { accountId: "" }) }))}
      >
        {options.map(({ id, text, isDisabled }) => <FormControlLabel key={id} value={id} label={text} disabled={isDisabled} control={<Radio />} />)}
      </RadioGroup>
      {errors[name] && <FormHelperText id={`${name}-error`} sx={{ mx: 0 }}>{errors[name]}</FormHelperText>}
    </FormControl>
  );

  return (
    <MemberPage>
      <Stack spacing={1}>
        <BackLink href={back} label={isForTransfer ? t.backToTransfer : t.back} />
        <Typography variant="h1">{t.newTitle}</Typography>
        <Typography color="textSecondary">{t.newIntro}</Typography>
      </Stack>
      {loadError && <LoadError message={loadError} onRetry={load} />}
      {!data && !loadError && <RowsSkeleton label={t.banksLoading} />}
      {data && (
        <Box component="form" method="post" noValidate onSubmit={onSubmit} sx={{ maxWidth: 560 }}>
          <Stack spacing={3}>
            {error && <Alert severity="error" role="alert" data-testid="link-error">{error}</Alert>}
            {choice("bankId", t.bank, data.banks.map(({ id, name }) => ({ id, text: name })))}
            {bank &&
              choice(
                "accountId",
                t.account,
                bank.accounts.map(({ id, name, maskedNumber, isLinked }) => ({ id, text: `${name} ${maskedNumber}${isLinked ? ` (${t.isLinked})` : ""}`, isDisabled: isLinked })),
              )}
            <TextField
              id="link-nickname"
              label={t.nicknameOptional}
              value={form.nickname}
              onChange={({ target }) => setForm((before) => ({ ...before, nickname: target.value }))}
              helperText={t.nicknameHint}
              slotProps={{ htmlInput: { maxLength: MAX_NICKNAME_LENGTH, autoComplete: "off" } }}
            />
            <Button type="submit" variant="contained" size="large" disabled={isLoading}>{isLoading ? t.submitting : t.submit}</Button>
          </Stack>
        </Box>
      )}
    </MemberPage>
  );
}
