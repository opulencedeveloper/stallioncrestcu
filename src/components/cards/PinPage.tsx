"use client";

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useRouter } from "next/navigation";
import { FormEvent, useRef, useState } from "react";
import PasswordField from "@/components/auth/PasswordField";
import RowsSkeleton from "@/components/accounts/RowsSkeleton";
import MemberPage from "@/components/dashboard/MemberPage";
import NotFoundMessage from "@/components/layout/NotFoundMessage";
import BackLink from "@/components/shared/BackLink";
import LoadError from "@/components/shared/LoadError";
import { AUTH_RULES } from "@/constants/auth";
import { CARD_API, PIN_PATTERN } from "@/constants/cards";
import { ROUTES } from "@/constants/routes";
import { useAccountData } from "@/hooks/useAccountData";
import { useHttp } from "@/hooks/useHttp";
import { cardsContent as t } from "@/resources/cards";
import { CardList } from "@/types/card";
import { cardNotice } from "@/utils/cards";
import { fieldErrorsFrom } from "@/utils/form";

type Field = "password" | "code" | "pin" | "pinAgain";

const pinInput = { htmlInput: { inputMode: "numeric" as const, pattern: "[0-9]*", maxLength: 4, autoComplete: "off", spellCheck: false } };

// Set or change the card's PIN (D56): the password, the code when two-step
// sign-in is on, and the PIN twice. The PIN is kept only in this form's
// state, sent once, and cleared after every answer.
export default function PinPage({ id }: { id: string }) {
  const router = useRouter();
  const { data, error: loadError, load } = useAccountData<CardList>(CARD_API.LIST);
  const { isLoading, error, setError, sendHttpRequest } = useHttp();
  const [values, setValues] = useState<Record<Field, string>>({ password: "", code: "", pin: "", pinAgain: "" });
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<Field, string>>>({});
  const isBusy = useRef(false);

  const card = data?.current?.id === id ? data.current : null;
  if (data && !card) return <NotFoundMessage />;
  const needsCode = Boolean(data?.needsCode);
  const set = (field: Field) => (event: { target: { value: string } }) => setValues((old) => ({ ...old, [field]: event.target.value }));
  const clearPins = () => setValues((old) => ({ ...old, password: "", code: "", pin: "", pinAgain: "" }));

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!card || isBusy.current) return;
    const code = values.code.replace(/\s/g, "");
    const found: Partial<Record<Field, string>> = {};
    if (!values.password) found.password = t.passwordError;
    if (needsCode && !AUTH_RULES.TOTP_PATTERN.test(code)) found.code = t.codeError;
    if (!PIN_PATTERN.test(values.pin)) found.pin = t.pinError;
    else if (values.pin !== values.pinAgain) found.pinAgain = t.pinAgainError;
    setFieldErrors(found);
    setError(null);
    if (Object.keys(found).length) return;
    isBusy.current = true;
    await sendHttpRequest({
      requestConfig: { url: CARD_API.PIN(card.id), method: "POST", body: { password: values.password, ...(needsCode && { code }), pin: values.pin, pinAgain: values.pinAgain } },
      successRes: (res) => {
        clearPins();
        cardNotice.set(res.data.description);
        router.push(ROUTES.CARDS);
      },
      errorRes: (res) => {
        clearPins();
        const fields = fieldErrorsFrom(res);
        if (Object.keys(fields).length) {
          setFieldErrors(fields);
          return false;
        }
      },
      noAnswer: () => {
        clearPins();
      },
    });
    isBusy.current = false;
  };

  return (
    <MemberPage>
      <Stack spacing={1}>
        <BackLink href={ROUTES.CARDS} label={t.backToCards} />
        {loadError && <LoadError message={loadError} onRetry={load} />}
        {!data && !loadError && <RowsSkeleton label={t.loading} rows={3} />}
        {card && <Typography variant="h1">{card.hasPin ? t.pinTitleChange : t.pinTitleSet}</Typography>}
      </Stack>
      {card && (
        <Card sx={{ maxWidth: 560 }}>
          <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
            <Box component="form" method="post" noValidate onSubmit={onSubmit} aria-label={card.hasPin ? t.pinTitleChange : t.pinTitleSet}>
              <Stack spacing={2}>
                <Typography>{t.pinIntro(card.last4)}</Typography>
                {error && (
                  <Alert severity="error" role="alert" data-testid="pin-error">
                    {error}
                  </Alert>
                )}
                <PasswordField
                  id="pin-password"
                  label={t.password}
                  autoComplete="current-password"
                  value={values.password}
                  onChange={set("password")}
                  error={Boolean(fieldErrors.password)}
                  helperText={fieldErrors.password}
                  required
                />
                {needsCode && (
                  <TextField
                    id="pin-code"
                    label={t.code}
                    value={values.code}
                    onChange={set("code")}
                    error={Boolean(fieldErrors.code)}
                    helperText={fieldErrors.code}
                    autoComplete="one-time-code"
                    required
                    slotProps={{ htmlInput: { inputMode: "numeric", spellCheck: false, maxLength: 7 } }}
                  />
                )}
                <TextField
                  id="pin-new"
                  label={t.pin}
                  type="password"
                  value={values.pin}
                  onChange={set("pin")}
                  error={Boolean(fieldErrors.pin)}
                  helperText={fieldErrors.pin ?? t.pinRules}
                  required
                  slotProps={pinInput}
                />
                <TextField
                  id="pin-again"
                  label={t.pinAgain}
                  type="password"
                  value={values.pinAgain}
                  onChange={set("pinAgain")}
                  error={Boolean(fieldErrors.pinAgain)}
                  helperText={fieldErrors.pinAgain}
                  required
                  slotProps={pinInput}
                />
                <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                  <Button type="submit" variant="contained" disabled={isLoading} data-testid="pin-save">
                    {isLoading ? t.saving : t.savePin}
                  </Button>
                  <Button variant="text" href={ROUTES.CARDS}>
                    {t.cancel}
                  </Button>
                </Stack>
              </Stack>
            </Box>
          </CardContent>
        </Card>
      )}
    </MemberPage>
  );
}
