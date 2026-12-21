import { SignUpStepProps, SignUpValues } from "@/types/member";

type TextName = Exclude<keyof SignUpValues, "acceptTerms" | "acceptElectronicDocuments">;

// The props every text field of the application shares.
export const signUpField =
  ({ values, errors, onChange }: SignUpStepProps) =>
  (field: TextName, label: string, helper?: string) => ({
    id: `sign-up-${field.replace(".", "-")}`,
    name: field,
    label,
    value: values[field],
    onChange: ({ target }: { target: { value: string } }) => onChange({ [field]: target.value }),
    error: Boolean(errors[field]),
    helperText: errors[field] ?? helper,
    required: true,
  });
