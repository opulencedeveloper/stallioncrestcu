"use client";

import Alert from "@mui/material/Alert";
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
import FormControl from "@mui/material/FormControl";
import FormControlLabel from "@mui/material/FormControlLabel";
import FormHelperText from "@mui/material/FormHelperText";
import FormLabel from "@mui/material/FormLabel";
import Radio from "@mui/material/Radio";
import RadioGroup from "@mui/material/RadioGroup";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useRouter, useSearchParams } from "next/navigation";
import { FocusEvent, FormEvent, useCallback, useEffect, useRef, useState } from "react";
import BackLink from "@/components/shared/BackLink";
import StaffNotFound from "@/components/staff/members/StaffNotFound";
import { DONE_PARAM, HOLD_PLACED, STAFF_MEMBER_API } from "@/components/staff/members/api";
import { accountWords } from "@/components/staff/members/staff-member-helpers";
import StaffLoadError from "@/components/staff/StaffLoadError";
import { ROUTES } from "@/constants/routes";
import { IDEMPOTENCY_HEADER } from "@/constants/transfers";
import { useHttp } from "@/hooks/useHttp";
import { accountNames, staffHoldReasonText } from "@/resources/accounts";
import { placeHoldContent as t, staffHoldReasonNames, staffMemberContent } from "@/resources/staff-members";
import { StaffAccount, StaffMember, StaffMemberIdProps } from "@/types/staff";
import { formatLongDate } from "@/utils/date";
import { AccountStatus, AccountType, StaffHoldReason } from "@/utils/enum";
import { formatCents, parseDollarsToCents } from "@/utils/money";
import { addDays } from "@/utils/schedules";

// Matches config.staff.holds: maxUntilDays and maxNoteLength.
const MAX_UNTIL_DAYS = 90;
const MAX_NOTE_LENGTH = 500;
const HOLDABLE = [AccountType.Checking, AccountType.Savings];

type Field = "account" | "amount" | "reason" | "note" | "until";

// Place a staff hold (D69; design.md §7, Phase 6A): a short form, then a
// dialog that says exactly what will happen. One key for the hold: kept
// after a lost answer, so trying again places one; a double press sends
// once.
// Focus on a multi-line field shows only its cursor line (Chromium): the
// rest of its frame could stay under the footer line. Show the whole frame
// (scroll-padding on html keeps it clear of the sticky bars).
function showWholeField(event: FocusEvent<HTMLTextAreaElement>) {
  const frame = event.currentTarget.closest(".MuiOutlinedInput-root");
  requestAnimationFrame(() => frame?.scrollIntoView({ block: "nearest" }));
}

export default function PlaceHoldPage({ memberId }: StaffMemberIdProps) {
  const router = useRouter();
  const chosen = useSearchParams().get("account");
  const loading = useHttp();
  const { sendHttpRequest: ask } = loading;
  const { isLoading, error, setError, sendHttpRequest } = useHttp();
  const [view, setView] = useState<StaffMember | null>(null);
  const [isMissing, setIsMissing] = useState(false);
  const [accountId, setAccountId] = useState(chosen ?? "");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState<StaffHoldReason | "">("");
  const [note, setNote] = useState("");
  const [until, setUntil] = useState("");
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [review, setReview] = useState<{ amountCents: number; account: StaffAccount } | null>(null);
  // A refusal for one field closes the dialog and focuses that field once
  // the dialog is gone (it would otherwise give the focus back to Review).
  const [focusAfter, setFocusAfter] = useState<Field | null>(null);
  const key = useRef(crypto.randomUUID());
  // What was last sent with the key: a changed hold gets a new key.
  const sent = useRef<string | null>(null);
  const isBusy = useRef(false);

  const load = useCallback(
    () =>
      ask({
        requestConfig: { url: STAFF_MEMBER_API.DETAIL(memberId), method: "GET" },
        successRes: (res) => setView(res.data.data as StaffMember),
        errorRes: ({ status }) => {
          if (status !== 404) return;
          setIsMissing(true);
          return false;
        },
      }),
    [ask, memberId],
  );

  useEffect(() => {
    load();
  }, [load]);

  if (isMissing) return <StaffNotFound />;

  const accounts = view?.accounts.filter((account) => account.status === AccountStatus.Open && HOLDABLE.includes(account.type)) ?? [];
  const account = accounts.find(({ id }) => id === accountId) ?? null;
  const first = view ? addDays(view.today, 1) : "";
  const last = view ? addDays(view.today, MAX_UNTIL_DAYS) : "";
  const memberName = view ? `${view.member.firstName} ${view.member.lastName}` : null;

  const focus = (field: Field) => document.getElementById(`hold-${field}`)?.focus();

  const check = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const cents = parseDollarsToCents(amount);
    const found: Partial<Record<Field, string>> = {};
    if (!account) found.account = t.chooseAccount;
    if (cents === null || cents <= 0) found.amount = t.amountError;
    if (!reason) found.reason = t.chooseReason;
    if (reason === StaffHoldReason.Other && !note.trim()) found.note = t.noteNeeded;
    if (until && (until < first || until > last)) found.until = t.untilError(formatLongDate(first), formatLongDate(last));
    setErrors(found);
    const firstWrong = (["account", "amount", "reason", "note", "until"] as Field[]).find((field) => found[field]);
    if (firstWrong) {
      focus(firstWrong);
      return;
    }
    setReview({ amountCents: cents!, account: account! });
  };

  const bodyOf = (current: NonNullable<typeof review>) => ({ accountId: current.account.id, amountCents: current.amountCents, reason, note: note.trim() || null, until: until || null });

  const place = async () => {
    if (!review || isBusy.current) return;
    isBusy.current = true;
    const body = bodyOf(review);
    if (sent.current !== null && sent.current !== JSON.stringify(body)) key.current = crypto.randomUUID();
    sent.current = JSON.stringify(body);
    try {
      await sendHttpRequest({
        requestConfig: {
          url: STAFF_MEMBER_API.HOLDS(memberId),
          method: "POST",
          headers: { [IDEMPOTENCY_HEADER]: key.current },
          body,
        },
        successRes: () => router.push(`${ROUTES.STAFF_MEMBER(memberId)}?${new URLSearchParams({ [DONE_PARAM]: HOLD_PLACED })}`),
        noAnswer: () => {
          setError(staffMemberContent.unknown);
          return false;
        },
        errorRes: ({ status, data }) => {
          if (status >= 500) {
            setError(staffMemberContent.unknown);
            return false;
          }
          // A definite refusal: the next try is a new hold.
          key.current = crypto.randomUUID();
          sent.current = null;
          const field = (data.data as { field?: string } | null)?.field;
          const mapped: Field | null = field === "amountCents" ? "amount" : field === "until" ? "until" : field === "accountId" ? "account" : null;
          if (!mapped) return;
          setFocusAfter(mapped);
          setReview(null);
          setErrors({ [mapped]: data.description });
          // The available balance may have changed: read it again.
          load();
          return false;
        },
      });
    } finally {
      isBusy.current = false;
    }
  };

  const told = reason ? staffHoldReasonText[reason] : "";
  const sentence =
    review &&
    t.confirmBody(
      formatCents(review.amountCents),
      accountWords(review.account),
      until ? t.untilDate(formatLongDate(until)) : t.untilReleased,
      formatCents(review.account.availableCents),
      formatCents(review.account.availableCents - review.amountCents),
      told,
    );

  return (
    <Box component="main" id="main" tabIndex={-1} sx={{ py: { xs: 3, md: 5 } }}>
      <Container maxWidth="sm">
        <Stack spacing={3}>
          {loading.errorStatus !== 403 && <BackLink href={ROUTES.STAFF_MEMBER(memberId)} label={memberName ?? staffMemberContent.back} />}
          <Stack spacing={1}>
            <Typography variant="h1">{t.title}</Typography>
            <Typography color="textSecondary">{t.intro}</Typography>
          </Stack>
          {loading.error && !view && <StaffLoadError message={loading.error} status={loading.errorStatus} onRetry={load} />}
          {!view && !loading.error && <Skeleton variant="rounded" height={360} role="status" aria-label={t.loading} />}
          {view && accounts.length === 0 && <Alert severity="info" role="status">{t.noAccounts}</Alert>}
          {view && accounts.length > 0 && (
            <Card>
              <CardContent sx={{ p: { xs: 2, sm: 3 }, "&:last-child": { pb: { xs: 2, sm: 3 } } }}>
                <Box component="form" method="post" noValidate onSubmit={check} aria-labelledby="place-hold-title">
                  <Stack spacing={3}>
                    <Typography id="place-hold-title" variant="h2" sx={{ fontSize: "1.25rem" }}>
                      {memberName}
                    </Typography>
                    <FormControl error={Boolean(errors.account)} required>
                      <FormLabel id="hold-account-label">{t.account}</FormLabel>
                      <RadioGroup aria-labelledby="hold-account-label" name="account" value={accountId} onChange={(event) => setAccountId(event.target.value)}>
                        {accounts.map((each, index) => (
                          <FormControlLabel
                            key={each.id}
                            value={each.id}
                            control={<Radio id={index === 0 ? "hold-account" : undefined} />}
                            label={t.accountLine(`${accountNames[each.type]} ${each.maskedNumber}`, formatCents(each.availableCents))}
                            sx={{ minHeight: 48, mr: 0, overflowWrap: "anywhere" }}
                            data-testid="hold-account-option"
                          />
                        ))}
                      </RadioGroup>
                      {errors.account && <FormHelperText>{errors.account}</FormHelperText>}
                    </FormControl>
                    <TextField
                      id="hold-amount"
                      label={t.amount}
                      value={amount}
                      onChange={(event) => setAmount(event.target.value)}
                      error={Boolean(errors.amount)}
                      helperText={errors.amount ?? (account ? t.upTo(formatCents(account.availableCents)) : " ")}
                      required
                      slotProps={{ htmlInput: { inputMode: "decimal", autoComplete: "off", maxLength: 20, "data-testid": "hold-amount" } }}
                    />
                    <TextField
                      id="hold-reason"
                      label={t.reason}
                      value={reason}
                      onChange={(event) => setReason(event.target.value as StaffHoldReason)}
                      error={Boolean(errors.reason)}
                      helperText={errors.reason}
                      select
                      required
                      slotProps={{ inputLabel: { shrink: true }, select: { native: true }, htmlInput: { "data-testid": "hold-reason" } }}
                    >
                      <option value="" disabled>{t.chooseReason}</option>
                      {Object.values(StaffHoldReason).map((each) => (
                        <option key={each} value={each}>{staffHoldReasonNames[each]}</option>
                      ))}
                    </TextField>
                    <TextField
                      id="hold-note"
                      label={t.note}
                      value={note}
                      onChange={(event) => setNote(event.target.value)}
                      error={Boolean(errors.note)}
                      helperText={errors.note ?? t.noteHelp}
                      required={reason === StaffHoldReason.Other}
                      multiline
                      minRows={2}
                      slotProps={{ htmlInput: { maxLength: MAX_NOTE_LENGTH, "data-testid": "hold-note", onFocus: showWholeField } }}
                    />
                    <TextField
                      id="hold-until"
                      type="date"
                      label={t.until}
                      value={until}
                      onChange={(event) => setUntil(event.target.value)}
                      error={Boolean(errors.until)}
                      helperText={errors.until ?? t.untilHelp(formatLongDate(first), formatLongDate(last))}
                      slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: first, max: last, "data-testid": "hold-until" } }}
                    />
                    {error && !review && <Alert severity="error" role="alert">{error}</Alert>}
                    <Stack direction="row" useFlexGap sx={{ flexWrap: "wrap", gap: 1 }}>
                      <Button type="submit" variant="contained" data-testid="hold-review">{t.review}</Button>
                      <Button href={ROUTES.STAFF_MEMBER(memberId)} variant="text">{t.cancel}</Button>
                    </Stack>
                  </Stack>
                </Box>
              </CardContent>
            </Card>
          )}
        </Stack>
      </Container>
      <Dialog
        open={Boolean(review)}
        onClose={isLoading ? undefined : () => setReview(null)}
        disableRestoreFocus={Boolean(focusAfter)}
        slotProps={{
          paper: { sx: { m: 2, width: "100%", maxWidth: 520 } },
          transition: {
            onExited: () => {
              if (focusAfter) focus(focusAfter);
              setFocusAfter(null);
            },
          },
        }}
        aria-labelledby="hold-confirm-title"
        aria-describedby="hold-confirm-body"
      >
        <DialogTitle id="hold-confirm-title">{t.confirmTitle}</DialogTitle>
        <DialogContent>
          <Stack spacing={2}>
            <DialogContentText id="hold-confirm-body" data-testid="hold-sentence" sx={{ color: "text.primary", overflowWrap: "anywhere" }}>
              {sentence}
            </DialogContentText>
            {error && <Alert severity="error" role="alert" data-testid="hold-error">{error}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2, gap: 1, flexWrap: "wrap" }}>
          <Button variant="text" onClick={() => setReview(null)} disabled={isLoading} autoFocus>{t.cancel}</Button>
          <Button variant="contained" color="error" onClick={place} disabled={isLoading} data-testid="hold-confirm">
            {isLoading ? t.placing : t.confirm}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
