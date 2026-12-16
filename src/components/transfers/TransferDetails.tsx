import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { FormEvent, useLayoutEffect } from "react";
import Amount from "@/components/shared/Amount";
import { MAX_NOTE_LENGTH, MAX_RECIPIENT_LENGTH } from "@/constants/transfers";
import { accountNames } from "@/resources/accounts";
import { moveMoneyContent as t } from "@/resources/transfers";
import { TransferDetailsProps, TransferForm } from "@/types/transfer";
import { TransferKind } from "@/utils/enum";
import { openAccounts } from "@/utils/transfers";

const ORDER: (keyof TransferForm)[] = ["fromId", "toId", "recipient", "amount", "note"];
const labelAbove = { inputLabel: { shrink: true } };

export default function TransferDetails({ heading, kind, accounts, balancesHidden, form, errors, isLoading, onChange, onReview }: TransferDetailsProps) {
  const open = openAccounts(accounts);
  const isOwn = kind === TransferKind.Internal;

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

  const field = (name: keyof TransferForm, label: string, hint?: string) => ({
    id: `transfer-${name}`,
    label,
    value: form[name],
    onChange: (event: { target: { value: string } }) => onChange({ [name]: event.target.value }),
    error: Boolean(errors[name]),
    helperText: errors[name] ?? hint,
  });
  const select = { select: true, required: true, slotProps: { ...labelAbove, select: { native: true } } };
  const options = open.map(({ id, type, maskedNumber }) => (
    <option key={id} value={id}>{`${accountNames[type]} ${maskedNumber}`}</option>
  ));
  const from = open.find(({ id }) => id === form.fromId);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    onReview();
  };

  return (
    <Stack spacing={3} sx={{ maxWidth: 560 }}>
      {heading}
      <Box component="form" method="post" noValidate onSubmit={onSubmit} aria-labelledby="move-money-title">
        <Stack spacing={3}>
          <div>
            <TextField {...field("fromId", t.from)} {...select}>{options}</TextField>
            {from && (
              <Typography variant="body2" color="textSecondary" data-testid="from-available" sx={{ mt: 1, px: 1.75 }}>
                {t.available}: <Amount cents={from.availableCents} hidden={balancesHidden} />
              </Typography>
            )}
          </div>
          {isOwn ? (
            <TextField {...field("toId", t.to)} {...select}>{options}</TextField>
          ) : (
            <TextField {...field("recipient", t.recipient, t.recipientHint)} required slotProps={{ htmlInput: { maxLength: MAX_RECIPIENT_LENGTH, autoComplete: "off", autoCapitalize: "none", spellCheck: false } }} />
          )}
          <TextField {...field("amount", t.amount, t.limits[kind])} required slotProps={{ htmlInput: { inputMode: "decimal", autoComplete: "off", maxLength: 20 } }} />
          {!isOwn && <TextField {...field("note", t.note, t.noteHint)} slotProps={{ htmlInput: { maxLength: MAX_NOTE_LENGTH, autoComplete: "off" } }} />}
          <Button type="submit" variant="contained" size="large" disabled={isLoading}>
            {t.review}
          </Button>
        </Stack>
      </Box>
    </Stack>
  );
}
