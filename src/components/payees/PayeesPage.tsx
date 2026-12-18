"use client";

import ReceiptLongRounded from "@mui/icons-material/ReceiptLongRounded";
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
import PayeeRow from "@/components/payees/PayeeRow";
import { ROUTES } from "@/constants/routes";
import { PAYEE_API } from "@/constants/transfers";
import { useAccountData } from "@/hooks/useAccountData";
import { useFocusAfterDialog } from "@/hooks/useFocusAfterDialog";
import { transfersContent } from "@/resources/external-transfers";
import { payeesContent as t } from "@/resources/payees";
import { Payee } from "@/types/payee";

// The member's payees at invented billers (D52).
export default function PayeesPage() {
  const { data, error, load } = useAccountData<{ payees: Payee[]; max: number }>(PAYEE_API.LIST);
  const [notice, setNotice] = useState<{ text: string } | null>(null);
  const shown = useRef<HTMLDivElement>(null);

  // What was pressed is gone or closed: the answer takes the focus.
  useFocusAfterDialog(shown, notice);

  const onChanged = (text: string) => {
    setNotice({ text });
    load();
  };
  const count = data?.payees.length ?? 0;

  return (
    <MemberPage>
      <Stack spacing={1}>
        <BackLink href={ROUTES.MOVE_MONEY} label={transfersContent.moveMoney} />
        <Typography variant="h1">{t.title}</Typography>
        <Typography color="textSecondary">{t.intro}</Typography>
      </Stack>
      {notice && <Alert ref={shown} tabIndex={-1} severity="success" role="status" data-testid="payees-notice">{notice.text}</Alert>}
      <Card>
        <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
          <Stack spacing={2}>
            {error && <LoadError message={error} onRetry={load} />}
            {!data && !error && <RowsSkeleton label={t.loading} rows={2} />}
            {data && count === 0 && (
              <EmptyState testId="payees-empty" icon={<ReceiptLongRounded />} text={t.empty} action={<Button variant="contained" href={ROUTES.ADD_PAYEE}>{t.add}</Button>} />
            )}
            {data && count > 0 && (
              <>
                <Box component="ul" aria-label={t.title} data-testid="payee-list" sx={{ listStyle: "none", m: 0, p: 0 }}>
                  {data.payees.map((payee) => <PayeeRow key={payee.id} payee={payee} onChanged={onChanged} />)}
                </Box>
                {count < data.max ? (
                  <Button variant="contained" startIcon={<ReceiptLongRounded />} href={ROUTES.ADD_PAYEE} sx={{ alignSelf: { sm: "flex-start" } }}>{t.add}</Button>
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
