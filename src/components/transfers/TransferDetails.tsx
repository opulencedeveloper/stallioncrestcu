import AddLinkRounded from "@mui/icons-material/AddLinkRounded";
import ReceiptLongRounded from "@mui/icons-material/ReceiptLongRounded";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import FormControl from "@mui/material/FormControl";
import FormControlLabel from "@mui/material/FormControlLabel";
import FormLabel from "@mui/material/FormLabel";
import Link from "@mui/material/Link";
import Radio from "@mui/material/Radio";
import RadioGroup from "@mui/material/RadioGroup";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { FormEvent, useLayoutEffect } from "react";
import Amount from "@/components/shared/Amount";
import EmptyState from "@/components/shared/EmptyState";
import WhenFields from "@/components/transfers/WhenFields";
import { ROUTES } from "@/constants/routes";
import { LINK_FOR_TRANSFER, LINK_FOR_TRANSFER_PARAM, MAX_NOTE_LENGTH, MAX_RECIPIENT_LENGTH } from "@/constants/transfers";
import { accountNames } from "@/resources/accounts";
import { externalContent as e } from "@/resources/external-transfers";
import { billPayContent as b } from "@/resources/payees";
import { moveMoneyContent as t } from "@/resources/transfers";
import { ExternalKind, TransferDetailsProps, TransferForm } from "@/types/transfer";
import { MoveKind } from "@/utils/enum";
import { EXTERNAL_KINDS, linkedName, payeeName } from "@/utils/external-transfers";
import { fromAccounts, openAccounts } from "@/utils/transfers";

const ORDER: (keyof TransferForm)[] = ["direction", "fromId", "toId", "linkedId", "payeeId", "recipient", "amount", "note", "date", "monthDay", "startDate", "endCount", "endDate"];
const FOR_TRANSFER = new URLSearchParams({ [LINK_FOR_TRANSFER_PARAM]: LINK_FOR_TRANSFER });
const LINK_HREF = `${ROUTES.LINK_ACCOUNT}?${FOR_TRANSFER}`;
const ADD_PAYEE_HREF = `${ROUTES.ADD_PAYEE}?${FOR_TRANSFER}`;
const labelAbove = { inputLabel: { shrink: true } };

export default function TransferDetails({ heading, kind, accounts, linkedAccounts, payees, today, balancesHidden, form, errors, isLoading, onChange, onReview }: TransferDetailsProps) {
  const open = openAccounts(accounts);
  const isOwn = kind === MoveKind.Internal;
  const isExternal = kind === MoveKind.External;
  const isPayment = kind === MoveKind.BillPay;
  const from = fromAccounts(kind, accounts);

  // To the first field that needs another look, as its message appears.
  useLayoutEffect(() => {
    const first = ORDER.find((name) => errors[name]);
    if (first) document.getElementById(`transfer-${first}`)?.focus();
  }, [errors]);

  if (open.length < (isOwn ? 2 : 1)) {
    return (
      <Stack spacing={2}>
        {heading}
        <Alert severity="info" role="status">{isOwn && open.length ? t.needsTwo : t.noAccounts}</Alert>
      </Stack>
    );
  }

  if (isPayment && !from.length) {
    return (
      <Stack spacing={2}>
        {heading}
        <Alert severity="info" role="status">{b.noChecking}</Alert>
      </Stack>
    );
  }

  if (isPayment && !payees?.length) {
    return (
      <Stack spacing={3} sx={{ maxWidth: 560 }}>
        {heading}
        <EmptyState
          testId="none-payees"
          icon={<ReceiptLongRounded />}
          text={b.nonePayees}
          action={<Button variant="contained" href={ADD_PAYEE_HREF}>{b.addPayee}</Button>}
        />
      </Stack>
    );
  }

  if (isExternal && !linkedAccounts?.length) {
    return (
      <Stack spacing={3} sx={{ maxWidth: 560 }}>
        {heading}
        <EmptyState
          testId="none-linked"
          icon={<AddLinkRounded />}
          text={e.noneLinked}
          action={<Button variant="contained" href={LINK_HREF}>{e.link}</Button>}
        />
      </Stack>
    );
  }

  const { direction } = form;
  const field = (name: keyof TransferForm, label: string, hint?: string) => ({
    id: `transfer-${name}`,
    label,
    value: form[name],
    onChange: (event: { target: { value: string } }) => onChange({ [name]: event.target.value }),
    error: Boolean(errors[name]),
    helperText: errors[name] ?? hint,
  });
  const select = { select: true, required: true, slotProps: { ...labelAbove, select: { native: true } } };
  const optionsOf = (list: typeof open) => list.map(({ id, type, maskedNumber }) => (
    <option key={id} value={id}>{`${accountNames[type]} ${maskedNumber}`}</option>
  ));
  const options = optionsOf(open);
  const chosen = from.find(({ id }) => id === form.fromId);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    onReview();
  };

  return (
    <Stack spacing={3} sx={{ maxWidth: 560 }}>
      {heading}
      <Box component="form" method="post" noValidate onSubmit={onSubmit} aria-labelledby="move-money-title">
        <Stack spacing={3}>
          {isExternal && (
            <FormControl component="fieldset">
              <FormLabel component="legend">{e.direction}</FormLabel>
              <RadioGroup value={direction} onChange={(event) => onChange({ direction: event.target.value as ExternalKind })}>
                {EXTERNAL_KINDS.map((value, index) => (
                  <FormControlLabel key={value} value={value} label={e.directions[value]} control={<Radio slotProps={{ input: { id: index ? undefined : "transfer-direction" } }} />} />
                ))}
              </RadioGroup>
            </FormControl>
          )}
          <div>
            <TextField {...field("fromId", isExternal ? e.from[direction] : t.from, isPayment ? b.fromHint : undefined)} {...select}>{optionsOf(from)}</TextField>
            {chosen && (
              <Typography variant="body2" color="textSecondary" data-testid="from-available" sx={{ mt: 1, px: 1.75 }}>
                {t.available}: <Amount cents={chosen.availableCents} hidden={balancesHidden} />
              </Typography>
            )}
          </div>
          {isOwn && <TextField {...field("toId", t.to)} {...select}>{options}</TextField>}
          {isExternal && (
            <div>
              <TextField {...field("linkedId", e.linked[direction])} {...select}>
                {linkedAccounts!.map((linked) => (
                  <option key={linked.id} value={linked.id}>{linkedName(linked)}</option>
                ))}
              </TextField>
              <Link href={LINK_HREF} sx={{ display: "inline-flex", alignItems: "center", minHeight: 48, px: 1.75 }}>{e.linkAnother}</Link>
            </div>
          )}
          {isPayment && (
            <div>
              <TextField {...field("payeeId", b.payee)} {...select}>
                {payees!.map((payee) => (
                  <option key={payee.id} value={payee.id}>{payeeName(payee)}</option>
                ))}
              </TextField>
              <Link href={ADD_PAYEE_HREF} sx={{ display: "inline-flex", alignItems: "center", minHeight: 48, px: 1.75 }}>{b.addAnother}</Link>
            </div>
          )}
          {kind === MoveKind.P2p && (
            <TextField {...field("recipient", t.recipient, t.recipientHint)} required slotProps={{ htmlInput: { maxLength: MAX_RECIPIENT_LENGTH, autoComplete: "off", autoCapitalize: "none", spellCheck: false } }} />
          )}
          <TextField {...field("amount", t.amount, t.limits[kind])} required slotProps={{ htmlInput: { inputMode: "decimal", autoComplete: "off", maxLength: 20 } }} />
          {kind === MoveKind.P2p && <TextField {...field("note", t.note, t.noteHint)} slotProps={{ htmlInput: { maxLength: MAX_NOTE_LENGTH, autoComplete: "off" } }} />}
          <WhenFields idPrefix="transfer" values={form} errors={errors} today={today} onChange={onChange} />
          <Button type="submit" variant="contained" size="large" disabled={isLoading}>
            {t.review}
          </Button>
        </Stack>
      </Box>
    </Stack>
  );
}
