"use client";

import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import FormControlLabel from "@mui/material/FormControlLabel";
import FormHelperText from "@mui/material/FormHelperText";
import Grid from "@mui/material/Grid";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import PasswordField from "@/components/auth/PasswordField";
import FocusedError from "@/components/shared/FocusedError";
import { AUTH_API, AUTH_RULES } from "@/constants/auth";
import { US_STATE_CODES } from "@/constants/member";
import { ROUTES } from "@/constants/routes";
import { useFocusFirstError } from "@/hooks/useFocusFirstError";
import { useHttp } from "@/hooks/useHttp";
import { signUpContent as t } from "@/resources/auth";
import { rememberPendingEmail } from "@/utils/email";
import { fieldErrorsFrom, isAtLeastYearsOld } from "@/utils/form";

const empty = {
  firstName: "",
  lastName: "",
  email: "",
  password: "",
  dateOfBirth: "",
  phone: "",
  "address.line1": "",
  "address.city": "",
  "address.state": "",
  "address.zip": "",
};
type Field = keyof typeof empty;

// Checks the browser can do before sending; the API checks everything again.
function validate(values: typeof empty, acceptTerms: boolean) {
  const errors: Partial<Record<Field | "acceptTerms", string>> = {};
  if (!values.firstName.trim()) errors.firstName = "First name is required";
  if (!values.lastName.trim()) errors.lastName = "Last name is required";
  if (!AUTH_RULES.EMAIL_PATTERN.test(values.email.trim())) errors.email = "Enter a valid email address";
  if (values.password.length < AUTH_RULES.PASSWORD_MIN_LENGTH)
    errors.password = `Password must be at least ${AUTH_RULES.PASSWORD_MIN_LENGTH} characters`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(values.dateOfBirth)) errors.dateOfBirth = "Enter your date of birth";
  else if (!isAtLeastYearsOld(values.dateOfBirth, AUTH_RULES.MIN_AGE_YEARS))
    errors.dateOfBirth = `You must be at least ${AUTH_RULES.MIN_AGE_YEARS}`;
  if (!AUTH_RULES.PHONE_PATTERN.test(values.phone.trim()))
    errors.phone = "Enter a valid phone number";
  if (!values["address.line1"].trim()) errors["address.line1"] = "Street address is required";
  if (!values["address.city"].trim()) errors["address.city"] = "City is required";
  if (!values["address.state"]) errors["address.state"] = "Choose a US state";
  if (!AUTH_RULES.ZIP_PATTERN.test(values["address.zip"].trim())) errors["address.zip"] = "ZIP code must be 5 digits";
  if (!acceptTerms) errors.acceptTerms = "Confirm that your details are correct";
  return errors;
}

export default function SignUpForm() {
  const router = useRouter();
  const { isLoading, error, sendHttpRequest } = useHttp();
  const [values, setValues] = useState(empty);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<Field | "acceptTerms", string>>>({});
  const form = useFocusFirstError(errors);

  const set = (field: Field) => (event: { target: { value: string } }) =>
    setValues((current) => ({ ...current, [field]: event.target.value }));

  const fieldProps = (field: Field, label: string, helper?: string) => ({
    id: `sign-up-${field.replace(".", "-")}`,
    name: field,
    label,
    value: values[field],
    onChange: set(field),
    error: Boolean(errors[field]),
    helperText: errors[field] ?? helper,
    required: true,
  });

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const found = validate(values, acceptTerms);
    setErrors(found);
    if (Object.keys(found).length) return;

    const email = values.email.trim().toLowerCase();
    sendHttpRequest({
      requestConfig: {
        url: AUTH_API.SIGN_UP,
        method: "POST",
        body: {
          firstName: values.firstName.trim(),
          lastName: values.lastName.trim(),
          email,
          password: values.password,
          dateOfBirth: values.dateOfBirth,
          phone: values.phone.trim(),
          address: {
            line1: values["address.line1"].trim(),
            city: values["address.city"].trim(),
            state: values["address.state"],
            zip: values["address.zip"].trim(),
          },
          acceptTerms,
        },
      },
      successRes: (res) => {
        rememberPendingEmail(email, res.data.data as { isEmailSent?: boolean });
        router.push(ROUTES.VERIFY_EMAIL);
      },
      errorRes: (res) => {
        const fieldErrors = fieldErrorsFrom(res);
        if (Object.keys(fieldErrors).length) {
          setErrors(fieldErrors);
          return false;
        }
      },
    });
  };

  // method="post": a submit before this script has loaded (slow phones) must
  // never put the fields, password included, in the address bar.
  return (
    <Box ref={form} component="form" method="post" noValidate onSubmit={onSubmit} aria-labelledby="sign-up-title">
      <Stack spacing={1} sx={{ mb: 3 }}>
        <Typography id="sign-up-title" variant="h1">
          {t.title}
        </Typography>
        <Typography color="textSecondary">{t.subtitle}</Typography>
      </Stack>

      {error && (
        <FocusedError testId="sign-up-error">{error}</FocusedError>
      )}

      <Stack spacing={3}>
        <Box component="fieldset" sx={{ border: 0, p: 0, m: 0 }}>
          <Typography component="legend" variant="h5" sx={{ mb: 2 }}>
            {t.sectionDetails}
          </Typography>
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField {...fieldProps("firstName", t.firstName)} autoComplete="off" />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField {...fieldProps("lastName", t.lastName)} autoComplete="off" />
            </Grid>
            <Grid size={12}>
              <TextField
                {...fieldProps("dateOfBirth", t.dateOfBirth, t.dateOfBirthHelp)}
                type="date"
                slotProps={{ inputLabel: { shrink: true } }}
              />
            </Grid>
          </Grid>
        </Box>

        <Box component="fieldset" sx={{ border: 0, p: 0, m: 0 }}>
          <Typography component="legend" variant="h5" sx={{ mb: 2 }}>
            {t.sectionContact}
          </Typography>
          <Grid container spacing={2}>
            <Grid size={12}>
              <TextField {...fieldProps("email", t.email, t.emailHelp)} type="email" autoComplete="email" inputMode="email" />
            </Grid>
            <Grid size={12}>
              <TextField {...fieldProps("phone", t.phone, t.phoneHelp)} type="tel" autoComplete="off" inputMode="tel" />
            </Grid>
            <Grid size={12}>
              <TextField {...fieldProps("address.line1", t.addressLine1)} autoComplete="off" />
            </Grid>
            <Grid size={{ xs: 12, sm: 6 }}>
              <TextField {...fieldProps("address.city", t.city)} autoComplete="off" />
            </Grid>
            <Grid size={{ xs: 6, sm: 3 }}>
              <TextField {...fieldProps("address.state", t.state)} select slotProps={{ select: { native: true }, inputLabel: { shrink: true } }}>
                <option value="" disabled>
                  —
                </option>
                {US_STATE_CODES.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </TextField>
            </Grid>
            <Grid size={{ xs: 6, sm: 3 }}>
              <TextField {...fieldProps("address.zip", t.zip)} autoComplete="off" inputMode="numeric" />
            </Grid>
          </Grid>
        </Box>

        <Box component="fieldset" sx={{ border: 0, p: 0, m: 0 }}>
          <Typography component="legend" variant="h5" sx={{ mb: 2 }}>
            {t.sectionPassword}
          </Typography>
          <PasswordField {...fieldProps("password", t.password, t.passwordHelp)} autoComplete="new-password" fullWidth />
        </Box>

        <Box>
          <FormControlLabel
            control={
              <Checkbox
                id="sign-up-accept"
                checked={acceptTerms}
                onChange={(event) => setAcceptTerms(event.target.checked)}
                slotProps={{ input: { "aria-invalid": Boolean(errors.acceptTerms), "aria-describedby": errors.acceptTerms ? "sign-up-accept-error" : undefined } }}
              />
            }
            label={t.acceptTerms}
            sx={{ alignItems: "flex-start", "& .MuiFormControlLabel-label": { pt: 1.25 } }}
          />
          {errors.acceptTerms && (
            <FormHelperText id="sign-up-accept-error" error>
              {errors.acceptTerms}
            </FormHelperText>
          )}
        </Box>

        <Button type="submit" variant="contained" size="large" fullWidth disabled={isLoading}>
          {t.submit}
        </Button>

        <Typography sx={{ textAlign: "center" }}>
          {t.haveAccount}{" "}
          <Link href={ROUTES.SIGN_IN} sx={{ display: "inline-flex", alignItems: "center", minHeight: 48, px: 0.5 }}>
            {t.signIn}
          </Link>
        </Typography>
      </Stack>
    </Box>
  );
}
