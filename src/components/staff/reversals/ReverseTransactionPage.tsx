"use client";

import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Container from "@mui/material/Container";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import Link from "@mui/material/Link";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import BackLink from "@/components/shared/BackLink";
import NoteField from "@/components/shared/NoteField";
import StaffNotFound from "@/components/staff/members/StaffNotFound";
import { EntryList, JournalSummary, effectLines, membersOf } from "@/components/staff/reversals/JournalEntries";
import { DONE_PARAM, STAFF_REVERSAL_API } from "@/components/staff/reversals/api";
import StaffLoadError from "@/components/staff/StaffLoadError";
import { ROUTES } from "@/constants/routes";
import { IDEMPOTENCY_HEADER } from "@/constants/transfers";
import { useHttp } from "@/hooks/useHttp";
import { reverseContent as t, reversalReasonNames } from "@/resources/reversals";
import { staffMemberContent } from "@/resources/staff-members";
import { ReversalQuote, ReversalRequest, ReverseTransactionPageProps } from "@/types/reversal";
import { ReversalReason, ReversalStatus } from "@/utils/enum";

// Matches config.staff.reversals.maxNoteLength.
const MAX_NOTE_LENGTH = 500;

// Reverse a posted transaction (D75; design.md, Phase 6B): the journal and
// its entries, a reason and a note, then a dialog that says what happens
// to each account. The whole journal, never an amount: staff type nothing
// but the reason and the note. One key per request: kept after a lost
// answer, so trying again can't reverse twice; a double press sends once.
export default function ReverseTransactionPage({ memberId }: ReverseTransactionPageProps) {
  const router = useRouter();
  const reference = useSearchParams().get("reference") ?? "";
  const loading = useHttp();
  const { sendHttpRequest: ask } = loading;
  const { isLoading, error, setError, sendHttpRequest } = useHttp();
  const [quote, setQuote] = useState<ReversalQuote | null>(null);
  const [isMissing, setIsMissing] = useState(false);
  const [reason, setReason] = useState<ReversalReason | "">("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<{ reason?: string; note?: string }>({});
  const [isReviewing, setIsReviewing] = useState(false);
  // A refusal, shown under the heading after the dialog closes.
  const [refusal, setRefusal] = useState<string | null>(null);
  const key = useRef(crypto.randomUUID());
  const sent = useRef<string | null>(null);
  const isBusy = useRef(false);

  const load = useCallback(() => {
    // No reference: nothing to ask for; the page says not found.
    if (!reference) return;
    ask({
      requestConfig: { url: STAFF_REVERSAL_API.QUOTE(reference), method: "GET" },
      successRes: (res) => setQuote(res.data.data as ReversalQuote),
      errorRes: ({ status }) => {
        if (status !== 404 && status !== 400) return;
        setIsMissing(true);
        return false;
      },
    });
  }, [ask, reference]);

  useEffect(() => {
    load();
  }, [load]);

  if (isMissing || !reference) return <StaffNotFound />;

  const check = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const found: typeof errors = {};
    if (!reason) found.reason = t.chooseReason;
    if (reason === ReversalReason.Other && !note.trim()) found.note = t.noteNeeded;
    setErrors(found);
    if (found.reason || found.note) {
      document.getElementById(found.reason ? "reverse-reason" : "reverse-note")?.focus();
      return;
    }
    setIsReviewing(true);
  };

  const send = async () => {
    if (!quote || isBusy.current) return;
    isBusy.current = true;
    const body = { reference: quote.journal.reference, reason, note: note.trim() || null };
    if (sent.current !== null && sent.current !== JSON.stringify(body)) key.current = crypto.randomUUID();
    sent.current = JSON.stringify(body);
    try {
      await sendHttpRequest({
        requestConfig: { url: STAFF_REVERSAL_API.REQUEST, method: "POST", headers: { [IDEMPOTENCY_HEADER]: key.current }, body },
        successRes: (res) => {
          const request = (res.data.data as { request: ReversalRequest }).request;
          const done = request.status === ReversalStatus.Posted ? "posted" : "pending";
          router.push(`${ROUTES.STAFF_REVERSAL(request.id)}?${new URLSearchParams({ [DONE_PARAM]: done })}`);
        },
        noAnswer: () => {
          setError(staffMemberContent.unknown);
          return false;
        },
        errorRes: ({ status, data }) => {
          if (status >= 500) {
            setError(staffMemberContent.unknown);
            return false;
          }
          if (status === 401 || status === 429) return;
          // A clear no: nothing moved. The next try is a new request, and
          // the page reads the transaction again (its balances, its state).
          key.current = crypto.randomUUID();
          sent.current = null;
          setIsReviewing(false);
          setRefusal(data.description);
          setError(null);
          load();
          return false;
        },
      });
    } finally {
      isBusy.current = false;
    }
  };

  const members = quote ? membersOf(quote.effect) : 0;
  const lines = quote ? effectLines(quote.effect) : [];

  return (
    <Box component="main" id="main" tabIndex={-1} sx={{ py: { xs: 3, md: 5 } }}>
      <Container maxWidth="sm">
        <Stack spacing={3}>
          {loading.errorStatus !== 403 && <BackLink href={ROUTES.STAFF_MEMBER(memberId)} label={t.back} />}
          <Stack spacing={1}>
            <Typography variant="h1">{t.title}</Typography>
            <Typography color="textSecondary">{t.intro}</Typography>
          </Stack>
          {refusal && (
            <Alert severity="error" role="alert" data-testid="reverse-refused">
              {refusal}
            </Alert>
          )}
          {loading.error && !quote && <StaffLoadError message={loading.error} status={loading.errorStatus} onRetry={load} />}
          {!quote && !loading.error && <Skeleton variant="rounded" height={360} role="status" aria-label={t.loading} />}
          {quote && (
            <>
              <Box component="section" aria-labelledby="reverse-journal-title">
                <Typography id="reverse-journal-title" variant="h2" sx={{ fontSize: "1.25rem", mb: 1.5 }}>
                  {t.transaction}
                </Typography>
                <JournalSummary journal={quote.journal} />
              </Box>
              <Box component="section" aria-labelledby="reverse-entries-title">
                <Typography id="reverse-entries-title" variant="h2" sx={{ fontSize: "1.25rem", mb: 1.5 }}>
                  {t.entries}
                </Typography>
                <EntryList entries={quote.entries} label={t.entries} testId="reverse-entries" />
              </Box>
              {!quote.reversible && (
                <Alert severity="warning" role="status" data-testid="reverse-not-possible">
                  <AlertTitle>{t.cantTitle}</AlertTitle>
                  <Stack spacing={1}>
                    <span data-testid="reverse-why">{quote.why}</span>
                    {quote.request && (
                      <Link href={ROUTES.STAFF_REVERSAL(quote.request.id)} sx={{ display: "inline-flex", alignItems: "center", minHeight: 48 }}>
                        {t.viewRequest}
                      </Link>
                    )}
                  </Stack>
                </Alert>
              )}
              {quote.reversible && (
                <Card>
                  <CardContent sx={{ p: { xs: 2, sm: 3 }, "&:last-child": { pb: { xs: 2, sm: 3 } } }}>
                    <Box component="form" method="post" noValidate onSubmit={check} aria-label={t.title}>
                      <Stack spacing={3}>
                        {quote.needsSecondApprover ? (
                          <Alert severity="warning" role="status" data-testid="reverse-approver">{t.needsSecond}</Alert>
                        ) : (
                          <Alert severity="info" role="status" data-testid="reverse-approver">{t.postsAtOnce}</Alert>
                        )}
                        <TextField
                          id="reverse-reason"
                          label={t.reason}
                          value={reason}
                          onChange={(event) => setReason(event.target.value as ReversalReason)}
                          error={Boolean(errors.reason)}
                          helperText={errors.reason}
                          select
                          required
                          slotProps={{ inputLabel: { shrink: true }, select: { native: true }, htmlInput: { "data-testid": "reverse-reason" } }}
                        >
                          <option value="" disabled>{t.chooseReason}</option>
                          {Object.values(ReversalReason).map((each) => (
                            <option key={each} value={each}>{reversalReasonNames[each]}</option>
                          ))}
                        </TextField>
                        <NoteField
                          id="reverse-note"
                          label={t.note}
                          value={note}
                          onChange={(event) => setNote(event.target.value)}
                          error={Boolean(errors.note)}
                          helperText={errors.note ?? t.noteHelp}
                          required={reason === ReversalReason.Other}
                          maxLength={MAX_NOTE_LENGTH}
                          testId="reverse-note"
                        />
                        <Stack direction="row" useFlexGap sx={{ flexWrap: "wrap", gap: 1 }}>
                          <Button type="submit" variant="contained" data-testid="reverse-review">{t.review}</Button>
                          <Button href={ROUTES.STAFF_MEMBER(memberId)} variant="text">{t.cancel}</Button>
                        </Stack>
                      </Stack>
                    </Box>
                  </CardContent>
                </Card>
              )}
            </>
          )}
        </Stack>
      </Container>
      <Dialog
        open={isReviewing && Boolean(quote)}
        onClose={isLoading ? undefined : () => setIsReviewing(false)}
        slotProps={{ paper: { sx: { m: 2, width: "100%", maxWidth: 560 } } }}
        aria-labelledby="reverse-confirm-title"
        aria-describedby="reverse-confirm-body"
      >
        <DialogTitle id="reverse-confirm-title">{t.confirmTitle}</DialogTitle>
        <DialogContent>
          <Stack spacing={2}>
            <DialogContentText id="reverse-confirm-body" component="div" data-testid="reverse-sentence" sx={{ color: "text.primary", overflowWrap: "anywhere" }}>
              <p style={{ margin: 0 }}>{quote && t.confirmIntro(quote.journal.reference)}</p>
              <Box component="ul" sx={{ m: 0, mt: 1, pl: 2.5 }}>
                {lines.map((line) => (
                  <li key={line} data-testid="reverse-line">{line}</li>
                ))}
              </Box>
              <p style={{ marginBottom: 0 }} data-testid="reverse-when">{quote?.needsSecondApprover ? t.waits : t.postsNow(members)}</p>
            </DialogContentText>
            {error && <Alert severity="error" role="alert" data-testid="reverse-error">{error}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2, gap: 1, flexWrap: "wrap" }}>
          <Button variant="text" onClick={() => setIsReviewing(false)} disabled={isLoading} autoFocus>{t.cancel}</Button>
          <Button variant="contained" color="error" onClick={send} disabled={isLoading} data-testid="reverse-confirm">
            {isLoading ? t.sending : quote?.needsSecondApprover ? t.confirmLater : t.confirmNow}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
