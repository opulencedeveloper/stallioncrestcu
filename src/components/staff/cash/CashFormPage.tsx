"use client";

import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Checkbox from "@mui/material/Checkbox";
import Container from "@mui/material/Container";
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
import { useSearchParams } from "next/navigation";
import { FormEvent, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import Amount from "@/components/shared/Amount";
import BackLink from "@/components/shared/BackLink";
import NoteField from "@/components/shared/NoteField";
import TransferSummary from "@/components/transfers/TransferSummary";
import { STAFF_CASH_API } from "@/components/staff/cash/api";
import StaffNotFound from "@/components/staff/members/StaffNotFound";
import StaffLoadError from "@/components/staff/StaffLoadError";
import { ROUTES } from "@/constants/routes";
import { IDEMPOTENCY_HEADER } from "@/constants/transfers";
import { useHttp } from "@/hooks/useHttp";
import { accountNames } from "@/resources/accounts";
import { cashDirectionNames, cashFormContent as t } from "@/resources/cash";
import { CashFormPageProps, CashQuote, CashQuoteAccount, CashRequest } from "@/types/cash";
import { CashDirection, CashStatus, MemberStatus } from "@/utils/enum";
import { formatCents, parseDollarsToCents } from "@/utils/money";

// Matches config.staff.cash.maxNoteLength.
const MAX_NOTE_LENGTH = 500;

type Field = "account" | "amount" | "again" | "idCheck";
type Review = { account: CashQuoteAccount; direction: CashDirection; amountCents: number; note: string; needsManager: boolean };
type Done = { request: CashRequest; availableCents: number | null };

const directionOf = (value: string | null) => (value === CashDirection.Withdrawal ? CashDirection.Withdrawal : CashDirection.Deposit);
const accountLabel = (account: { type: CashQuoteAccount["type"]; masked: string }) => `${accountNames[account.type]} ${account.masked}`;

// Deposit or withdraw cash at the counter (D104-D108; design.md §16): the
// member's open checking or savings, the amount typed twice, an optional
// note, for a withdrawal the ID check; then a review that says whether it
// posts now or waits for a Manager, and one press that sends it once. One
// key per set of details: kept after a lost answer, so trying again can't
// post twice; a new one after a clear no.
export default function CashFormPage({ memberId }: CashFormPageProps) {
  const loading = useHttp();
  const { sendHttpRequest: ask } = loading;
  const { isLoading, error, setError, sendHttpRequest } = useHttp();
  const [quote, setQuote] = useState<CashQuote | null>(null);
  const [isMissing, setIsMissing] = useState(false);
  const [direction, setDirection] = useState<CashDirection>(directionOf(useSearchParams().get("direction")));
  const [accountId, setAccountId] = useState("");
  const [amount, setAmount] = useState("");
  const [again, setAgain] = useState("");
  const [note, setNote] = useState("");
  const [idChecked, setIdChecked] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [review, setReview] = useState<Review | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const refusalRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const key = useRef(crypto.randomUUID());
  const sent = useRef<string | null>(null);
  const isBusy = useRef(false);

  const load = useCallback(
    () =>
      ask({
        requestConfig: { url: STAFF_CASH_API.QUOTE(memberId), method: "GET" },
        successRes: (res) => setQuote(res.data.data as CashQuote),
        errorRes: ({ status }) => {
          if (status !== 404 && status !== 400) return;
          setIsMissing(true);
          return false;
        },
      }),
    [ask, memberId],
  );

  useEffect(() => {
    load();
  }, [load]);

  // A refusal takes the focus, once it is on the page: in a layout effect,
  // so it never comes late (tests/unit/form/focus.test.ts).
  useLayoutEffect(() => {
    if (refusal) refusalRef.current?.focus();
  }, [refusal]);

  // Each step starts at its heading.
  useLayoutEffect(() => {
    if (review || done) headingRef.current?.focus();
  }, [review, done]);

  if (isMissing) return <StaffNotFound />;

  const account = quote?.accounts.find(({ id }) => id === accountId) ?? null;
  const blocked =
    quote && (quote.member.status === MemberStatus.Locked ? (direction === CashDirection.Withdrawal ? t.lockedWithdrawal : null) : quote.member.status !== MemberStatus.Active ? t.notActive : null);
  const focus = (field: Field) => document.getElementById(`cash-${field}`)?.focus();

  const check = (event: FormEvent) => {
    event.preventDefault();
    if (!quote) return;
    setError(null);
    setRefusal(null);
    const cents = parseDollarsToCents(amount);
    const found: Partial<Record<Field, string>> = {};
    if (!account) found.account = t.chooseAccount;
    const limits = quote.limits[direction];
    if (cents === null || cents < 1 || cents > limits.perRequestCents) found.amount = direction === CashDirection.Deposit ? t.amountErrorDeposit : t.amountError;
    else if (parseDollarsToCents(again) !== cents) found.again = t.mismatch;
    if (direction === CashDirection.Withdrawal && !idChecked) found.idCheck = t.idNeeded;
    setErrors(found);
    const firstWrong = (["account", "amount", "again", "idCheck"] as Field[]).find((field) => found[field]);
    if (firstWrong) {
      focus(firstWrong);
      return;
    }
    const today = direction === CashDirection.Deposit ? quote.today.depositedCents : quote.today.withdrawnCents;
    setReview({ account: account!, direction, amountCents: cents!, note: note.trim(), needsManager: limits.secondApproverFromCents !== null && today + cents! >= limits.secondApproverFromCents });
  };

  const send = async () => {
    if (!review || isBusy.current) return;
    isBusy.current = true;
    const body = {
      member: memberId,
      accountId: review.account.id,
      direction: review.direction,
      amountCents: review.amountCents,
      ...(review.note && { note: review.note }),
      ...(review.direction === CashDirection.Withdrawal && { idChecked: true }),
    };
    if (sent.current !== null && sent.current !== JSON.stringify(body)) key.current = crypto.randomUUID();
    sent.current = JSON.stringify(body);
    try {
      await sendHttpRequest({
        requestConfig: { url: STAFF_CASH_API.POST, method: "POST", headers: { [IDEMPOTENCY_HEADER]: key.current }, body },
        successRes: (res) => {
          const data = res.data.data as { request: CashRequest; availableCents?: number };
          setDone({ request: data.request, availableCents: data.availableCents ?? null });
          setReview(null);
          key.current = crypto.randomUUID();
          sent.current = null;
        },
        noAnswer: () => {
          setError(t.unknown);
          return false;
        },
        errorRes: ({ status, data }) => {
          if (status >= 500) {
            setError(t.unknown);
            return false;
          }
          if (status === 401 || status === 429) return;
          // A clear no: nothing moved. The next try is a new request, and
          // the page reads the balances again.
          key.current = crypto.randomUUID();
          sent.current = null;
          setReview(null);
          setError(null);
          setRefusal(data.description);
          load();
          return false;
        },
      });
    } finally {
      isBusy.current = false;
    }
  };

  const title = t.title[done?.request.direction ?? review?.direction ?? direction];

  return (
    <Box component="main" id="main" tabIndex={-1} sx={{ py: { xs: 3, md: 5 } }}>
      <Container maxWidth="sm">
        <Stack spacing={3}>
          {loading.errorStatus !== 403 && <BackLink href={ROUTES.STAFF_MEMBER(memberId)} label={quote?.member.name ?? t.toMember} />}
          <Stack spacing={1}>
            <Typography variant="h1" ref={headingRef} tabIndex={-1} data-testid="cash-title" sx={{ overflowWrap: "anywhere", "&:focus": { outline: "none" } }}>
              {done ? (done.request.status === CashStatus.Posted ? t.donePosted[done.request.direction] : done.request.isMine && quote?.approver ? t.waitingOther : t.waitingManager) : review ? t.reviewTitle : title}
            </Typography>
            {quote && !done && (
              <Typography variant="h2" sx={{ fontSize: "1.25rem", overflowWrap: "anywhere" }} data-testid="cash-member">
                {quote.member.name}
              </Typography>
            )}
            {!review && !done && <Typography color="textSecondary">{t.intro}</Typography>}
          </Stack>
          {refusal && (
            <Alert severity="error" role="alert" ref={refusalRef} tabIndex={-1} data-testid="cash-refused">
              {refusal}
            </Alert>
          )}
          {loading.error && !quote && <StaffLoadError message={loading.error} status={loading.errorStatus} onRetry={load} />}
          {!quote && !loading.error && <Skeleton variant="rounded" height={360} role="status" aria-label={t.loading} />}

          {done && (
            <Card data-testid="cash-done">
              <CardContent sx={{ p: { xs: 2, sm: 3 }, "&:last-child": { pb: { xs: 2, sm: 3 } } }}>
                <Stack spacing={2}>
                  {done.request.status === CashStatus.Posted ? (
                    <TransferSummary
                      rows={[
                        [t.rows.member, done.request.member.name],
                        [t.rows.account, accountLabel(done.request.account)],
                        [t.rows.amount, <Amount key="amount" cents={done.request.amountCents} />],
                        [t.reference, <span key="reference" className="tabular" data-testid="cash-reference">{done.request.reference}</span>],
                        [t.availableNow, done.availableCents === null ? null : <Box component="span" key="available" data-testid="cash-available"><Amount cents={done.availableCents} /></Box>],
                      ]}
                    />
                  ) : (
                    <Typography data-testid="cash-waiting">{t.nothingMoves}</Typography>
                  )}
                  <Stack direction="row" useFlexGap sx={{ flexWrap: "wrap", gap: 1 }}>
                    {done.request.status !== CashStatus.Posted && (
                      <Button variant="contained" href={ROUTES.STAFF_CASH_REQUEST(done.request.id)} data-testid="cash-see-request">{t.seeRequest}</Button>
                    )}
                    <Button variant="outlined" href={ROUTES.STAFF_MEMBER(memberId)}>{t.toMember}</Button>
                    <Button variant="text" href={ROUTES.STAFF_CASH}>{t.toCash}</Button>
                  </Stack>
                </Stack>
              </CardContent>
            </Card>
          )}

          {quote && review && !done && (
            <Card data-testid="cash-review">
              <CardContent sx={{ p: { xs: 2, sm: 3 }, "&:last-child": { pb: { xs: 2, sm: 3 } } }}>
                <Stack spacing={3}>
                  <TransferSummary
                    rows={[
                      [t.rows.member, quote.member.name],
                      [t.rows.account, accountLabel(review.account)],
                      [t.rows.direction, cashDirectionNames[review.direction]],
                      [t.rows.amount, <Box component="span" key="amount" data-testid="cash-review-amount"><Amount cents={review.amountCents} /></Box>],
                      [t.rows.available, <Amount key="available" cents={review.account.availableCents} />],
                      [t.rows.idCheck, review.direction === CashDirection.Withdrawal ? t.yes : null],
                      [t.rows.note, review.note || null],
                    ]}
                  />
                  {review.needsManager ? (
                    <Alert severity="warning" role="status" data-testid="cash-approver">{quote.approver ? t.needsOtherManager : t.needsManager}</Alert>
                  ) : (
                    <Alert severity="info" role="status" data-testid="cash-approver">{t.postsNow}</Alert>
                  )}
                  {error && <Alert severity="error" role="alert" data-testid="cash-error">{error}</Alert>}
                  <Stack direction="row" useFlexGap sx={{ flexWrap: "wrap", gap: 1 }}>
                    <Button variant="contained" onClick={send} disabled={isLoading} data-testid="cash-confirm">
                      {isLoading ? t.sending : t.confirm(review.direction, formatCents(review.amountCents))}
                    </Button>
                    <Button variant="text" onClick={() => setReview(null)} disabled={isLoading} data-testid="cash-back">{t.back}</Button>
                  </Stack>
                </Stack>
              </CardContent>
            </Card>
          )}

          {quote && !review && !done && quote.accounts.length === 0 && <Alert severity="info" role="status">{t.noAccounts}</Alert>}
          {quote && !review && !done && quote.accounts.length > 0 && (
            <Card>
              <CardContent sx={{ p: { xs: 2, sm: 3 }, "&:last-child": { pb: { xs: 2, sm: 3 } } }}>
                <Box component="form" method="post" noValidate onSubmit={check} aria-label={title}>
                  <Stack spacing={3}>
                    <FormControl>
                      <FormLabel id="cash-direction-label">{t.direction}</FormLabel>
                      <RadioGroup row aria-labelledby="cash-direction-label" name="direction" value={direction} onChange={(event) => setDirection(directionOf(event.target.value))}>
                        {Object.values(CashDirection).map((each) => (
                          <FormControlLabel key={each} value={each} control={<Radio />} label={cashDirectionNames[each]} sx={{ minHeight: 48 }} data-testid={`cash-direction-${each}`} />
                        ))}
                      </RadioGroup>
                    </FormControl>
                    {blocked && (
                      <Alert severity="warning" role="status" data-testid="cash-blocked">
                        <AlertTitle>{title}</AlertTitle>
                        {blocked}
                      </Alert>
                    )}
                    {!blocked && (
                      <>
                        <FormControl error={Boolean(errors.account)} required>
                          <FormLabel id="cash-account-label">{t.account}</FormLabel>
                          <RadioGroup aria-labelledby="cash-account-label" name="account" value={accountId} onChange={(event) => setAccountId(event.target.value)}>
                            {quote.accounts.map((each, index) => (
                              <FormControlLabel
                                key={each.id}
                                value={each.id}
                                control={<Radio id={index === 0 ? "cash-account" : undefined} />}
                                label={t.accountLine(accountLabel(each), formatCents(each.availableCents))}
                                sx={{ minHeight: 48, mr: 0, overflowWrap: "anywhere" }}
                                data-testid="cash-account-option"
                              />
                            ))}
                          </RadioGroup>
                          {errors.account && <FormHelperText>{errors.account}</FormHelperText>}
                        </FormControl>
                        <TextField
                          id="cash-amount"
                          label={t.amount}
                          value={amount}
                          onChange={(event) => setAmount(event.target.value)}
                          error={Boolean(errors.amount)}
                          helperText={errors.amount ?? (direction === CashDirection.Deposit ? t.amountHelpDeposit : t.amountHelp)}
                          required
                          slotProps={{ htmlInput: { inputMode: "decimal", autoComplete: "off", maxLength: 20, "data-testid": "cash-amount" } }}
                        />
                        <TextField
                          id="cash-again"
                          label={t.amountAgain}
                          value={again}
                          onChange={(event) => setAgain(event.target.value)}
                          error={Boolean(errors.again)}
                          helperText={errors.again ?? " "}
                          required
                          slotProps={{ htmlInput: { inputMode: "decimal", autoComplete: "off", maxLength: 20, "data-testid": "cash-again" } }}
                        />
                        <NoteField id="cash-note" label={t.note} value={note} onChange={(event) => setNote(event.target.value)} helperText={t.noteHelp} maxLength={MAX_NOTE_LENGTH} testId="cash-note" />
                        {direction === CashDirection.Withdrawal && (
                          <FormControl error={Boolean(errors.idCheck)} required>
                            <FormControlLabel
                              control={<Checkbox id="cash-idCheck" checked={idChecked} onChange={(event) => setIdChecked(event.target.checked)} slotProps={{ input: { "aria-describedby": errors.idCheck ? "cash-idCheck-error" : undefined } }} />}
                              label={t.idCheck}
                              sx={{ minHeight: 48, mr: 0 }}
                              data-testid="cash-id-check"
                            />
                            {errors.idCheck && <FormHelperText id="cash-idCheck-error">{errors.idCheck}</FormHelperText>}
                          </FormControl>
                        )}
                        <Stack direction="row" useFlexGap sx={{ flexWrap: "wrap", gap: 1 }}>
                          <Button type="submit" variant="contained" data-testid="cash-continue">{t.continue}</Button>
                          <Button href={ROUTES.STAFF_MEMBER(memberId)} variant="text">{t.cancel}</Button>
                        </Stack>
                      </>
                    )}
                  </Stack>
                </Box>
              </CardContent>
            </Card>
          )}
        </Stack>
      </Container>
    </Box>
  );
}
