"use client";

import Alert from "@mui/material/Alert";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import FormControlLabel from "@mui/material/FormControlLabel";
import Stack from "@mui/material/Stack";
import Switch from "@mui/material/Switch";
import Typography from "@mui/material/Typography";
import { useState } from "react";
import { ACCOUNT_API } from "@/constants/account";
import { useHttp } from "@/hooks/useHttp";
import { accountsContent as t } from "@/resources/accounts";
import { Account } from "@/types/account";
import { OverdraftProtectionProps } from "@/types/transfer";

// Off until the member turns it on (MOV-006).
export default function OverdraftProtection({ accountId, isOn }: OverdraftProtectionProps) {
  const { isLoading, error, sendHttpRequest } = useHttp();
  const [enabled, setEnabled] = useState(isOn);
  const [notice, setNotice] = useState<string | null>(null);

  const change = (next: boolean) => {
    if (isLoading) return;
    setNotice(null);
    sendHttpRequest({
      requestConfig: { url: ACCOUNT_API.OVERDRAFT_PROTECTION(accountId), method: "PUT", body: { enabled: next } },
      successRes: (res) => {
        const now = Boolean((res.data.data as Account).overdraftProtection);
        setEnabled(now);
        setNotice(now ? t.overdraftOn : t.overdraftOff);
      },
    });
  };

  return (
    <Card component="section" aria-labelledby="overdraft-title">
      <CardContent sx={{ p: { xs: 2, sm: 3 }, "&:last-child": { pb: { xs: 2, sm: 3 } } }}>
        <Stack spacing={1}>
          <Typography id="overdraft-title" variant="h2" sx={{ fontSize: "1.375rem" }}>{t.overdraftTitle}</Typography>
          <Typography id="overdraft-body" color="textSecondary">{t.overdraftBody}</Typography>
          <FormControlLabel
            control={<Switch checked={enabled} onChange={(event) => change(event.target.checked)} slotProps={{ input: { role: "switch", "aria-describedby": "overdraft-body" } }} />}
            label={t.overdraftSwitch}
            sx={{ minHeight: 48, alignSelf: "flex-start", mr: 0 }}
          />
          {error && <Alert severity="error" role="alert" data-testid="overdraft-error">{error}</Alert>}
          {notice && <Alert severity="success" role="status" data-testid="overdraft-notice">{notice}</Alert>}
        </Stack>
      </CardContent>
    </Card>
  );
}
