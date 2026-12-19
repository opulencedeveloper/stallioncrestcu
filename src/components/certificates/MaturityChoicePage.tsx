"use client";

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import FormControl from "@mui/material/FormControl";
import FormControlLabel from "@mui/material/FormControlLabel";
import FormLabel from "@mui/material/FormLabel";
import Radio from "@mui/material/Radio";
import RadioGroup from "@mui/material/RadioGroup";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { FormEvent, useRef, useState } from "react";
import MemberPage from "@/components/dashboard/MemberPage";
import NotFoundMessage from "@/components/layout/NotFoundMessage";
import BackLink from "@/components/shared/BackLink";
import LoadError from "@/components/shared/LoadError";
import { CERTIFICATE_API } from "@/constants/certificate";
import { ROUTES } from "@/constants/routes";
import { useAccountData } from "@/hooks/useAccountData";
import { useAccounts } from "@/hooks/useAccounts";
import { useHttp } from "@/hooks/useHttp";
import { accountNames } from "@/resources/accounts";
import { certificateContent as t } from "@/resources/certificates";
import { AccountIdProps } from "@/types/account";
import { Certificate } from "@/types/certificate";
import { formatLongDate } from "@/utils/date";
import { CertificateAction } from "@/utils/enum";
import { openAccounts } from "@/utils/transfers";

// What happens at maturity, changeable until the day before (D61). Moves
// no money.
export default function MaturityChoicePage({ accountId }: AccountIdProps) {
  const { data, isMissing, error: loadError, load } = useAccountData<{ certificate: Certificate }>(CERTIFICATE_API.DETAIL(accountId));
  const { accounts } = useAccounts();
  const { isLoading, error, sendHttpRequest } = useHttp();
  const [action, setAction] = useState<CertificateAction | null>(null);
  const [toId, setToId] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const isBusy = useRef(false);
  if (isMissing) return <NotFoundMessage />;
  const certificate = data?.certificate;
  const open = accounts ? openAccounts(accounts) : [];
  const chosenAction = action ?? certificate?.choice.action ?? CertificateAction.Renew;
  const chosenTo = toId || certificate?.choice.toAccount?.id || open[0]?.id || "";

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (isBusy.current) return;
    isBusy.current = true;
    setSaved(false);
    setFieldError(null);
    try {
      await sendHttpRequest({
        requestConfig: { url: CERTIFICATE_API.MATURITY(accountId), method: "PUT", body: { action: chosenAction, ...(chosenAction === CertificateAction.Move && { toAccountId: chosenTo }) } },
        successRes: () => {
          setSaved(true);
          load();
        },
        errorRes: ({ data: body }) => {
          if ((body.data as { field?: string } | null)?.field !== "toAccountId") return;
          setFieldError(body.description);
          document.getElementById("maturity-to")?.focus();
          return false;
        },
      });
    } finally {
      isBusy.current = false;
    }
  };

  return (
    <MemberPage>
      <Stack spacing={2} sx={{ maxWidth: 560 }}>
        <BackLink href={ROUTES.ACCOUNT(accountId)} label={t.back} />
        <Typography variant="h1" id="maturity-title">{t.maturityTitle}</Typography>
        {loadError && <LoadError message={loadError} onRetry={load} />}
        {!certificate && !loadError && <Skeleton variant="rounded" height={240} role="status" aria-label={t.loading} />}
        {certificate && (
          <>
            <Typography color="textSecondary">{t.maturityIntro(formatLongDate(certificate.maturesOn))}</Typography>
            {saved && <Alert severity="success" role="status" data-testid="maturity-saved">{t.saved}</Alert>}
            {error && <Alert severity="error" role="alert">{error}</Alert>}
            {!certificate.canChangeChoice ? (
              <Alert severity="info" role="status">{t.choiceLocked}</Alert>
            ) : (
              <Box component="form" method="post" noValidate onSubmit={onSubmit} aria-labelledby="maturity-title">
                <Stack spacing={3}>
                  <FormControl component="fieldset">
                    <FormLabel component="legend">{t.atMaturity}</FormLabel>
                    <RadioGroup value={chosenAction} onChange={(event) => setAction(event.target.value as CertificateAction)}>
                      <FormControlLabel value={CertificateAction.Renew} label={t.renew} control={<Radio />} />
                      <FormControlLabel value={CertificateAction.Move} label={t.move} control={<Radio />} />
                    </RadioGroup>
                  </FormControl>
                  {chosenAction === CertificateAction.Move && (
                    <TextField
                      id="maturity-to"
                      label={t.moveTo}
                      value={chosenTo}
                      onChange={(event) => setToId(event.target.value)}
                      error={Boolean(fieldError)}
                      helperText={fieldError}
                      select
                      required
                      slotProps={{ inputLabel: { shrink: true }, select: { native: true } }}
                    >
                      {open.map((account) => (
                        <option key={account.id} value={account.id}>{`${accountNames[account.type]} ${account.maskedNumber}`}</option>
                      ))}
                    </TextField>
                  )}
                  <Button type="submit" variant="contained" size="large" disabled={isLoading} data-testid="maturity-save">
                    {isLoading ? t.saving : t.save}
                  </Button>
                </Stack>
              </Box>
            )}
          </>
        )}
      </Stack>
    </MemberPage>
  );
}
