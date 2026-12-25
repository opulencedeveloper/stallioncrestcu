"use client";

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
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
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import BackLink from "@/components/shared/BackLink";
import StaffNotFound from "@/components/staff/members/StaffNotFound";
import { STAFF_MEMBER_API } from "@/components/staff/members/api";
import StaffLoadError from "@/components/staff/StaffLoadError";
import { ROUTES } from "@/constants/routes";
import { IDEMPOTENCY_HEADER } from "@/constants/transfers";
import { useHttp } from "@/hooks/useHttp";
import { accountNames } from "@/resources/accounts";
import { pastActivityDirectionNames, pastActivityContent as t } from "@/resources/past-activity";
import { staffMemberContent } from "@/resources/staff-members";
import { PastActivityAccount, PastActivityEntry, PastActivityForm, StaffMemberIdProps } from "@/types/staff";
import { formatLongDate } from "@/utils/date";
import { PastActivityDirection } from "@/utils/enum";
import { formatCents, parseDollarsToCents } from "@/utils/money";

type Field = "account" | "direction" | "amount" | "date" | "description";
const FIELDS: Field[] = ["account", "direction", "amount", "date", "description"];
const SERVER_FIELDS: Record<string, Field> = { accountId: "account", amountCents: "amount", date: "date", description: "description", direction: "direction" };

// Past activity (owner, 2026-12-25): a Manager adds credits and debits to
// a member's checking or savings on dates they pick, oldest first. Each is
// a real entry, so the history and the balance agree. One key per entry:
// kept after a lost answer, so trying again adds one; a double press sends
// once.
export default function PastActivityPage({ memberId }: StaffMemberIdProps) {
  const chosen = useSearchParams().get("account");
  const loading = useHttp();
  const { sendHttpRequest: ask } = loading;
  const { isLoading, error, setError, sendHttpRequest } = useHttp();
  const finishing = useHttp();
  const [view, setView] = useState<PastActivityForm | null>(null);
  const [isMissing, setIsMissing] = useState(false);
  const [accountId, setAccountId] = useState(chosen ?? "");
  const [direction, setDirection] = useState<PastActivityDirection | "">("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState("");
  const [description, setDescription] = useState("");
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [added, setAdded] = useState<(PastActivityEntry & { account: string })[]>([]);
  const [finished, setFinished] = useState<string | null>(null);
  const key = useRef(crypto.randomUUID());
  // What was last sent with the key: a changed entry gets a new key.
  const sent = useRef<string | null>(null);
  const isBusy = useRef(false);

  const load = useCallback(
    () =>
      ask({
        requestConfig: { url: STAFF_MEMBER_API.PAST_ACTIVITY(memberId), method: "GET" },
        successRes: (res) => setView(res.data.data as PastActivityForm),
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

  const accounts = view?.accounts ?? [];
  const account = accounts.find(({ id }) => id === accountId) ?? null;
  const memberName = view ? `${view.member.firstName} ${view.member.lastName}` : null;
  const first = account?.earliestDate ?? null;
  const last = view?.today ?? "";

  const replace = (next: PastActivityAccount) => setView((current) => (current ? { ...current, accounts: current.accounts.map((each) => (each.id === next.id ? next : each)) } : current));
  const focus = (field: Field) => document.getElementById(`past-${field}`)?.focus();

  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (isBusy.current) return;
    setError(null);
    setFinished(null);
    const cents = parseDollarsToCents(amount);
    const found: Partial<Record<Field, string>> = {};
    if (!account) found.account = t.chooseAccount;
    if (!direction) found.direction = t.chooseDirection;
    if (cents === null || cents <= 0) found.amount = t.amountError;
    else if (view && cents > view.maxAmountCents) found.amount = t.amountMax(formatCents(view.maxAmountCents));
    else if (account && direction === PastActivityDirection.Debit && cents > account.availableCents) found.amount = t.upTo(formatCents(account.availableCents));
    if (account && (!first || !date || date < first || date > last)) found.date = first ? t.dateError(formatLongDate(first), formatLongDate(last)) : t.noDate;
    if (!description.trim()) found.description = t.descriptionError;
    setErrors(found);
    const firstWrong = FIELDS.find((field) => found[field]);
    if (firstWrong) {
      focus(firstWrong);
      return;
    }

    const body = { accountId: account!.id, direction, amountCents: cents!, date, description: description.trim() };
    if (sent.current !== null && sent.current !== JSON.stringify(body)) key.current = crypto.randomUUID();
    sent.current = JSON.stringify(body);
    isBusy.current = true;
    try {
      await sendHttpRequest({
        requestConfig: { url: STAFF_MEMBER_API.PAST_ACTIVITY(memberId), method: "POST", headers: { [IDEMPOTENCY_HEADER]: key.current }, body },
        successRes: (res) => {
          const data = res.data.data as { entry: PastActivityEntry; account: PastActivityAccount };
          replace(data.account);
          setAdded((current) => [{ ...data.entry, account: `${accountNames[data.account.type]} ${data.account.maskedNumber}` }, ...current]);
          // The next entry: a new key, the same account, direction and date.
          key.current = crypto.randomUUID();
          sent.current = null;
          setAmount("");
          setDescription("");
          focus("amount");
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
          // A definite refusal: the next try is a new entry.
          key.current = crypto.randomUUID();
          sent.current = null;
          const field = SERVER_FIELDS[(data.data as { field?: string } | null)?.field ?? ""];
          if (!field) return;
          setErrors({ [field]: data.description });
          focus(field);
          // The balance or the first date may have changed: read them again.
          load();
          return false;
        },
      });
    } finally {
      isBusy.current = false;
    }
  };

  const finish = (target: PastActivityAccount) =>
    finishing.sendHttpRequest({
      requestConfig: { url: STAFF_MEMBER_API.PAST_ACTIVITY_FINISH(memberId), method: "POST", body: { accountId: target.id } },
      successRes: (res) => {
        replace((res.data.data as { account: PastActivityAccount }).account);
        setFinished(t.finished);
      },
    });

  return (
    <Box component="main" id="main" tabIndex={-1} sx={{ py: { xs: 3, md: 5 } }}>
      <Container maxWidth="sm">
        <Stack spacing={3}>
          {loading.errorStatus !== 403 && <BackLink href={ROUTES.STAFF_MEMBER(memberId)} label={memberName ?? staffMemberContent.back} />}
          <Stack spacing={1}>
            <Typography variant="h1">{t.title}</Typography>
            <Typography color="textSecondary">{t.intro}</Typography>
            <Typography color="textSecondary">{t.order}</Typography>
          </Stack>
          {loading.error && !view && <StaffLoadError message={loading.error} status={loading.errorStatus} onRetry={load} />}
          {!view && !loading.error && <Skeleton variant="rounded" height={420} role="status" aria-label={t.loading} />}
          {view && accounts.length === 0 && <Alert severity="info" role="status">{t.noAccounts}</Alert>}
          {view && accounts.length > 0 && (
            <Card>
              <CardContent sx={{ p: { xs: 2, sm: 3 }, "&:last-child": { pb: { xs: 2, sm: 3 } } }}>
                <Box component="form" method="post" noValidate onSubmit={add} aria-labelledby="past-title">
                  <Stack spacing={3}>
                    <Typography id="past-title" variant="h2" sx={{ fontSize: "1.25rem" }}>
                      {memberName}
                    </Typography>
                    <FormControl error={Boolean(errors.account)} required>
                      <FormLabel id="past-account-label">{t.account}</FormLabel>
                      <RadioGroup aria-labelledby="past-account-label" name="account" value={accountId} onChange={(event) => setAccountId(event.target.value)}>
                        {accounts.map((each, index) => (
                          <FormControlLabel
                            key={each.id}
                            value={each.id}
                            control={<Radio id={index === 0 ? "past-account" : undefined} />}
                            label={t.accountLine(`${accountNames[each.type]} ${each.maskedNumber}`, formatCents(each.balanceCents))}
                            sx={{ minHeight: 48, mr: 0, overflowWrap: "anywhere" }}
                            data-testid="past-account-option"
                          />
                        ))}
                      </RadioGroup>
                      {errors.account && <FormHelperText>{errors.account}</FormHelperText>}
                    </FormControl>
                    {account?.buildingHistory && (
                      <Alert
                        severity="info"
                        role="status"
                        action={
                          <Button color="inherit" size="small" onClick={() => finish(account)} disabled={finishing.isLoading} data-testid="past-finish" sx={{ minHeight: 48 }}>
                            {finishing.isLoading ? t.finishing : t.finish}
                          </Button>
                        }
                      >
                        {t.building} {t.finishHelp}
                      </Alert>
                    )}
                    {finished && <Alert severity="success" role="status">{finished}</Alert>}
                    {finishing.error && <Alert severity="error" role="alert">{finishing.error}</Alert>}
                    <FormControl error={Boolean(errors.direction)} required>
                      <FormLabel id="past-direction-label">{t.direction}</FormLabel>
                      <RadioGroup row aria-labelledby="past-direction-label" name="direction" value={direction} onChange={(event) => setDirection(event.target.value as PastActivityDirection)}>
                        {Object.values(PastActivityDirection).map((each, index) => (
                          <FormControlLabel key={each} value={each} control={<Radio id={index === 0 ? "past-direction" : undefined} />} label={pastActivityDirectionNames[each]} sx={{ minHeight: 48 }} data-testid="past-direction-option" />
                        ))}
                      </RadioGroup>
                      {errors.direction && <FormHelperText>{errors.direction}</FormHelperText>}
                    </FormControl>
                    <TextField
                      id="past-amount"
                      label={t.amount}
                      value={amount}
                      onChange={(event) => setAmount(event.target.value)}
                      error={Boolean(errors.amount)}
                      helperText={errors.amount ?? (account && direction === PastActivityDirection.Debit ? t.upTo(formatCents(account.availableCents)) : view ? t.amountMax(formatCents(view.maxAmountCents)) : " ")}
                      required
                      slotProps={{ htmlInput: { inputMode: "decimal", autoComplete: "off", maxLength: 20, "data-testid": "past-amount" } }}
                    />
                    <TextField
                      id="past-date"
                      type="date"
                      label={t.date}
                      value={date}
                      onChange={(event) => setDate(event.target.value)}
                      error={Boolean(errors.date)}
                      helperText={errors.date ?? (account ? (first ? t.dateHelp(formatLongDate(first), formatLongDate(last)) : t.noDate) : " ")}
                      required
                      slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: first ?? undefined, max: last || undefined, "data-testid": "past-date" } }}
                    />
                    <TextField
                      id="past-description"
                      label={t.description}
                      value={description}
                      onChange={(event) => setDescription(event.target.value)}
                      error={Boolean(errors.description)}
                      helperText={errors.description ?? t.descriptionHelp}
                      required
                      slotProps={{ htmlInput: { maxLength: view?.maxDescriptionLength ?? 100, autoComplete: "off", "data-testid": "past-description" } }}
                    />
                    {error && <Alert severity="error" role="alert">{error}</Alert>}
                    <Stack direction="row" useFlexGap sx={{ flexWrap: "wrap", gap: 1 }}>
                      <Button type="submit" variant="contained" disabled={isLoading} data-testid="past-add">
                        {isLoading ? t.adding : t.add}
                      </Button>
                      <Button href={ROUTES.STAFF_MEMBER(memberId)} variant="text">{t.cancel}</Button>
                    </Stack>
                  </Stack>
                </Box>
              </CardContent>
            </Card>
          )}
          {added.length > 0 && (
            <Card>
              <CardContent sx={{ p: { xs: 2, sm: 3 }, "&:last-child": { pb: { xs: 2, sm: 3 } } }}>
                <Typography variant="h2" sx={{ fontSize: "1.25rem", mb: 1.5 }}>{t.added}</Typography>
                <Stack component="ul" spacing={1} sx={{ listStyle: "none", m: 0, p: 0 }} data-testid="past-added">
                  {added.map((entry) => (
                    <Stack component="li" key={entry.reference} direction="row" sx={{ justifyContent: "space-between", gap: 2 }}>
                      <Box sx={{ minWidth: 0 }}>
                        <Typography sx={{ overflowWrap: "anywhere" }}>{t.addedLine(formatLongDate(entry.date), entry.description)}</Typography>
                        <Typography variant="body2" color="textSecondary">{entry.account}</Typography>
                      </Box>
                      <Typography className="tabular" sx={{ fontWeight: 600, whiteSpace: "nowrap" }}>
                        {entry.direction === PastActivityDirection.Debit ? "−" : "+"}
                        {formatCents(entry.amountCents)}
                      </Typography>
                    </Stack>
                  ))}
                </Stack>
              </CardContent>
            </Card>
          )}
        </Stack>
      </Container>
    </Box>
  );
}
