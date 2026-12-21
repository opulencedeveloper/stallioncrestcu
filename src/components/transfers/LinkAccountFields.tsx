import Box from "@mui/material/Box";
import TextField from "@mui/material/TextField";
import ChoiceField from "@/components/membership/ChoiceField";
import { MAX_NICKNAME_LENGTH } from "@/constants/transfers";
import { linkedAccountsContent as t } from "@/resources/external-transfers";
import { LinkAccountFieldsProps, LinkValues } from "@/types/transfer";
import { LinkedAccountType } from "@/utils/enum";
import { bankOf } from "@/utils/external-transfers";

type TextName = Exclude<keyof LinkValues, "type">;

// The bank by its name or its routing number, whichever the member knows;
// each fills in the other. Then the account there (design.md §14.3).
export default function LinkAccountFields({ banks, values, errors, onChange }: LinkAccountFieldsProps) {
  const bank = bankOf(banks, values.routingNumber);
  const field = (name: TextName, label: string, hint: string | undefined, isRequired = true) => ({
    id: `link-${name}`,
    label,
    value: values[name],
    onChange: ({ target }: { target: { value: string } }) => onChange({ [name]: target.value }),
    error: Boolean(errors[name]),
    helperText: errors[name] ?? hint,
    required: isRequired,
  });
  // Labels stay above the fields: inside one, a long label is cut off on a
  // phone with large text.
  const inputLabel = { shrink: true };
  const digits = { inputLabel, htmlInput: { inputMode: "numeric" as const, autoComplete: "off" } };
  return (
    <>
      <TextField
        id="link-bank"
        label={t.bank}
        select
        value={bank?.id ?? ""}
        onChange={({ target }) => onChange({ routingNumber: banks.find(({ id }) => id === target.value)?.routingNumber ?? "" })}
        slotProps={{ select: { native: true }, inputLabel }}
      >
        <option value="">{t.anyBank}</option>
        {banks.map(({ id, name }) => (
          <option key={id} value={id}>{name}</option>
        ))}
      </TextField>
      <Box>
        <TextField {...field("routingNumber", t.routingNumber, t.routingHint)} fullWidth slotProps={digits} />
        <Box role="status" data-testid="bank-found" sx={{ px: 1.75, pt: 0.5, fontWeight: 500 }}>{bank ? t.bankFound(bank.name) : ""}</Box>
      </Box>
      <ChoiceField id="link-type" label={t.type} value={values.type} options={t.types} error={errors.type} onChange={(type) => onChange({ type: type as LinkedAccountType })} />
      <TextField {...field("accountNumber", t.accountNumber, t.accountNumberHint)} slotProps={digits} />
      <TextField {...field("accountNumberAgain", t.accountNumberAgain, undefined)} slotProps={digits} />
      <TextField {...field("nickname", t.nicknameOptional, t.nicknameHint, false)} slotProps={{ inputLabel, htmlInput: { maxLength: MAX_NICKNAME_LENGTH, autoComplete: "off" } }} />
    </>
  );
}
