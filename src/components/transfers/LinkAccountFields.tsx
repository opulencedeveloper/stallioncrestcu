import TextField from "@mui/material/TextField";
import ChoiceField from "@/components/membership/ChoiceField";
import { MAX_BANK_NAME_LENGTH, MAX_NICKNAME_LENGTH } from "@/constants/transfers";
import { linkedAccountsContent as t } from "@/resources/external-transfers";
import { LinkAccountFieldsProps, LinkValues } from "@/types/transfer";
import { LinkedAccountType } from "@/utils/enum";

type TextName = Exclude<keyof LinkValues, "type">;

// The bank by its name and routing number, typed by the member (owner,
// 2026-12-25). Then the account there (design.md §14.3).
export default function LinkAccountFields({ values, errors, onChange }: LinkAccountFieldsProps) {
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
      <TextField {...field("bankName", t.bankName, t.bankNameHint)} slotProps={{ inputLabel, htmlInput: { maxLength: MAX_BANK_NAME_LENGTH, autoComplete: "organization" } }} />
      <TextField {...field("routingNumber", t.routingNumber, t.routingHint)} slotProps={digits} />
      <ChoiceField id="link-type" label={t.type} value={values.type} options={t.types} error={errors.type} onChange={(type) => onChange({ type: type as LinkedAccountType })} />
      <TextField {...field("accountNumber", t.accountNumber, t.accountNumberHint)} slotProps={digits} />
      <TextField {...field("accountNumberAgain", t.accountNumberAgain, undefined)} slotProps={digits} />
      <TextField {...field("nickname", t.nicknameOptional, t.nicknameHint, false)} slotProps={{ inputLabel, htmlInput: { maxLength: MAX_NICKNAME_LENGTH, autoComplete: "off" } }} />
    </>
  );
}
