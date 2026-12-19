"use client";

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import { useEffect, useRef, useState } from "react";
import Amount from "@/components/shared/Amount";
import { CERTIFICATE_API } from "@/constants/certificate";
import { IDEMPOTENCY_HEADER } from "@/constants/transfers";
import { useAccounts } from "@/hooks/useAccounts";
import { useHttp } from "@/hooks/useHttp";
import { accountNames } from "@/resources/accounts";
import { certificateContent as t } from "@/resources/certificates";
import { Certificate, CloseQuote } from "@/types/certificate";
import { formatDate } from "@/utils/date";
import { AccountType } from "@/utils/enum";
import { openAccounts } from "@/utils/transfers";

// Close early (D62): the exact figures of this moment, the destination,
// then one press. A lost answer is sent again with the same key.
export default function CloseCertificateDialog({ certificate, onClose, onClosed }: { certificate: Certificate; onClose: () => void; onClosed: () => void }) {
  const { accounts } = useAccounts();
  const figures = useHttp();
  const { sendHttpRequest: askFigures } = figures;
  const { isLoading, error, setError, sendHttpRequest } = useHttp();
  const [quote, setQuote] = useState<CloseQuote | null>(null);
  const [toId, setToId] = useState("");
  const key = useRef(crypto.randomUUID());
  const isBusy = useRef(false);
  const open = accounts ? openAccounts(accounts) : [];
  const chosen = toId || open.find(({ type }) => type === AccountType.Savings)?.id || open[0]?.id || "";
  const to = open.find(({ id }) => id === chosen);

  useEffect(() => {
    askFigures({ requestConfig: { url: CERTIFICATE_API.CLOSE_QUOTE(certificate.id), method: "GET" }, successRes: (res) => setQuote((res.data.data as { quote: CloseQuote }).quote) });
  }, [askFigures, certificate.id]);

  const confirm = async () => {
    if (isBusy.current || !to) return;
    isBusy.current = true;
    try {
      await sendHttpRequest({
        requestConfig: { url: CERTIFICATE_API.CLOSE(certificate.id), method: "POST", headers: { [IDEMPOTENCY_HEADER]: key.current }, body: { toAccountId: to.id } },
        successRes: onClosed,
        noAnswer: () => {
          setError(t.closeUnknown);
          return false;
        },
        errorRes: ({ status }) => {
          if (status < 500) {
            // A clear no: a new key for the next try.
            key.current = crypto.randomUUID();
            return;
          }
          setError(t.closeUnknown);
          return false;
        },
      });
    } finally {
      isBusy.current = false;
    }
  };

  const penalty = quote && (quote.penaltyCents > 0 ? <Amount cents={quote.penaltyCents} /> : null);
  const rows = quote
    ? [
        [t.interestToDate, <Amount key="interest" cents={quote.interestCents} />, "close-interest"],
        [t.rows.penalty, penalty ?? (quote.hasMatured ? t.noPenaltyMatured : t.noPenalty(formatDate(quote.graceEndsOn ?? certificate.maturesOn))), "close-penalty"],
        [t.arrivesIn(to ? `${accountNames[to.type].toLowerCase()} ${to.maskedNumber}` : ""), <Amount key="payout" cents={quote.payoutCents} />, "close-payout"],
      ]
    : [];

  return (
    <Dialog open onClose={isLoading ? undefined : onClose} aria-labelledby="close-title" aria-describedby="close-body" slotProps={{ paper: { sx: { m: 2, width: "100%", maxWidth: 520 } } }}>
      <DialogTitle id="close-title">{t.closeTitle}</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          <DialogContentText id="close-body">{t.closeBody}</DialogContentText>
          {figures.error && <Alert severity="error" role="alert">{figures.error}</Alert>}
          {!quote && !figures.error && <Skeleton variant="rounded" height={140} role="status" aria-label={t.loadingFigures} />}
          {quote && (
            <>
              <TextField
                id="close-to"
                label={t.closeTo}
                value={chosen}
                onChange={(event) => setToId(event.target.value)}
                select
                required
                slotProps={{ inputLabel: { shrink: true }, select: { native: true } }}
                sx={{ mt: 1 }}
              >
                {open.map((account) => (
                  <option key={account.id} value={account.id}>{`${accountNames[account.type]} ${account.maskedNumber}`}</option>
                ))}
              </TextField>
              <Box component="dl" data-testid="close-figures" sx={{ m: 0, "& > div": { display: "flex", flexWrap: "wrap", justifyContent: "space-between", columnGap: 2, py: 1, borderTop: 1, borderColor: "outlineVariant" }, "& dd": { m: 0, ml: "auto", fontWeight: 600 } }}>
                {rows.map(([label, value, id]) => (
                  <div key={id as string}>
                    <dt>{label}</dt>
                    <dd data-testid={id as string}>{value}</dd>
                  </div>
                ))}
              </Box>
            </>
          )}
          {error && <Alert severity="error" role="alert" data-testid="close-error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ p: 2, gap: 1, flexWrap: "wrap" }}>
        <Button variant="text" onClick={onClose} disabled={isLoading} autoFocus>{t.keep}</Button>
        <Button variant="contained" color="error" onClick={confirm} disabled={isLoading || !quote || !to} data-testid="confirm">
          {isLoading ? t.closing : t.confirmClose}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
