"use client";

import AddLinkRounded from "@mui/icons-material/AddLinkRounded";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useRef, useState } from "react";
import RowsSkeleton from "@/components/accounts/RowsSkeleton";
import MemberPage from "@/components/dashboard/MemberPage";
import BackLink from "@/components/shared/BackLink";
import EmptyState from "@/components/shared/EmptyState";
import LoadError from "@/components/shared/LoadError";
import LinkedAccountRow from "@/components/transfers/LinkedAccountRow";
import { ROUTES } from "@/constants/routes";
import { LINKED_ACCOUNT_API } from "@/constants/transfers";
import { useAccountData } from "@/hooks/useAccountData";
import { useFocusAfterDialog } from "@/hooks/useFocusAfterDialog";
import { linkedAccountsContent as t, transfersContent } from "@/resources/external-transfers";
import { LinkedAccount } from "@/types/transfer";

export default function LinkedAccountsPage() {
  const { data, error, load } = useAccountData<{ linkedAccounts: LinkedAccount[]; max: number }>(LINKED_ACCOUNT_API.LIST);
  const [notice, setNotice] = useState<{ text: string } | null>(null);
  const shown = useRef<HTMLDivElement>(null);

  // What was pressed is gone or closed: the answer takes the focus.
  useFocusAfterDialog(shown, notice);

  const onChanged = (text: string) => {
    setNotice({ text });
    load();
  };
  const count = data?.linkedAccounts.length ?? 0;

  return (
    <MemberPage>
      <Stack spacing={1}>
        <BackLink href={ROUTES.MOVE_MONEY} label={transfersContent.moveMoney} />
        <Typography variant="h1">{t.title}</Typography>
        <Typography color="textSecondary">{t.intro}</Typography>
      </Stack>
      {notice && <Alert ref={shown} tabIndex={-1} severity="success" role="status" data-testid="linked-notice">{notice.text}</Alert>}
      <Card>
        <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
          <Stack spacing={2}>
            {error && <LoadError message={error} onRetry={load} />}
            {!data && !error && <RowsSkeleton label={t.loading} rows={2} />}
            {data && count === 0 && (
              <EmptyState testId="linked-empty" icon={<AddLinkRounded />} text={t.empty} action={<Button variant="contained" href={ROUTES.LINK_ACCOUNT}>{t.link}</Button>} />
            )}
            {data && count > 0 && (
              <>
                <Box component="ul" aria-label={t.title} data-testid="linked-list" sx={{ listStyle: "none", m: 0, p: 0 }}>
                  {data.linkedAccounts.map((linked) => <LinkedAccountRow key={linked.id} linked={linked} onChanged={onChanged} />)}
                </Box>
                {count < data.max ? (
                  <Button variant="contained" startIcon={<AddLinkRounded />} href={ROUTES.LINK_ACCOUNT} sx={{ alignSelf: { sm: "flex-start" } }}>{t.link}</Button>
                ) : (
                  <Typography color="textSecondary">{t.full(data.max)}</Typography>
                )}
              </>
            )}
          </Stack>
        </CardContent>
      </Card>
    </MemberPage>
  );
}
