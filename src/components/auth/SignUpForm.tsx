"use client";

import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useRouter } from "next/navigation";
import { FormEvent, useRef, useState } from "react";
import PasswordField from "@/components/auth/PasswordField";
import SignUpAbout from "@/components/auth/SignUpAbout";
import SignUpContact from "@/components/auth/SignUpContact";
import SignUpReview from "@/components/auth/SignUpReview";
import { signUpField } from "@/components/auth/sign-up-field";
import WorkFields from "@/components/membership/WorkFields";
import FocusedError from "@/components/shared/FocusedError";
import { AUTH_API } from "@/constants/auth";
import { ROUTES } from "@/constants/routes";
import { useFocusFirstError } from "@/hooks/useFocusFirstError";
import { useHttp } from "@/hooks/useHttp";
import { useSignUpSteps, useStepHeading } from "@/hooks/useSignUpSteps";
import { signUpContent as t } from "@/resources/auth";
import { SignUpErrors, SignUpValues } from "@/types/member";
import { rememberPendingEmail } from "@/utils/email";
import { fieldErrorsFrom } from "@/utils/form";
import { emptySignUp, firstWrongStep, REVIEW_STEP, signUpBody, stepErrors, stepOfErrors } from "@/utils/sign-up";

// The membership application: five steps on one address and one request at
// the end (D95). What is typed stays in this component's memory: never in
// the address, the history or the browser's storage, and gone on reload.
export default function SignUpForm() {
  const router = useRouter();
  const { isLoading, error, setError, sendHttpRequest } = useHttp();
  const [values, setValues] = useState(emptySignUp);
  const [errors, setErrors] = useState<SignUpErrors>({});
  // Opened from the review: "Continue" goes straight back to it.
  const isEditing = useRef(false);
  const { step, go } = useSignUpSteps(() => {
    setError(null);
    setErrors({});
    isEditing.current = false;
  });
  const heading = useStepHeading(step, Object.keys(errors).length > 0);
  const form = useFocusFirstError(errors);
  const isBusy = useRef(false);

  const onChange = (change: Partial<SignUpValues>) => setValues((current) => ({ ...current, ...change }));

  const open = (next: number, found: SignUpErrors = {}) => {
    setError(null);
    setErrors(found);
    go(next);
  };

  const send = async () => {
    if (isBusy.current) return;
    isBusy.current = true;
    const body = signUpBody(values);
    await sendHttpRequest({
      requestConfig: { url: AUTH_API.SIGN_UP, method: "POST", body },
      successRes: (res) => {
        rememberPendingEmail(body.email, res.data.data as { isEmailSent?: boolean });
        router.push(ROUTES.VERIFY_EMAIL);
      },
      errorRes: (res) => {
        const refused = fieldErrorsFrom(res);
        const wrong = stepOfErrors(refused);
        if (wrong === null) return;
        isEditing.current = wrong < REVIEW_STEP;
        open(wrong, refused);
        return false;
      },
    });
    isBusy.current = false;
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const found = stepErrors(values, step);
    if (Object.keys(found).length) return setErrors(found);
    // Something earlier, reached again with the browser's Back, may be wrong.
    const wrong = isEditing.current || step === REVIEW_STEP ? firstWrongStep(values) : null;
    if (wrong !== null && wrong < REVIEW_STEP) return open(wrong, stepErrors(values, wrong));
    if (step === REVIEW_STEP) {
      setErrors({});
      return void send();
    }
    open(isEditing.current ? REVIEW_STEP : step + 1);
    isEditing.current = false;
  };

  const props = { values, errors, onChange };

  // method="post": a submit before this script has loaded (slow phones) must
  // never put the fields in the address bar.
  return (
    <Box ref={form} component="form" method="post" noValidate onSubmit={onSubmit} aria-labelledby="sign-up-title">
      <Stack spacing={1} sx={{ mb: 3 }}>
        <Typography id="sign-up-title" variant="h1">
          {t.title}
        </Typography>
        {step === 0 && <Typography color="textSecondary">{t.subtitle}</Typography>}
      </Stack>

      {error && <FocusedError testId="sign-up-error">{error}</FocusedError>}

      <Stack spacing={3}>
        <Box>
          <Typography id="sign-up-step" color="textSecondary" data-testid="sign-up-step">
            {t.stepOf(step + 1, t.steps.length)}
          </Typography>
          <Typography ref={heading} component="h2" variant="h5" tabIndex={-1} aria-describedby="sign-up-step">
            {t.steps[step]}
          </Typography>
        </Box>

        {step === 0 && <SignUpAbout {...props} />}
        {step === 1 && <SignUpContact {...props} />}
        {step === 2 && <WorkFields idPrefix="sign-up" {...props} />}
        {step === 3 && <PasswordField {...signUpField(props)("password", t.password, t.passwordHelp)} autoComplete="new-password" fullWidth />}
        {step === REVIEW_STEP && (
          <SignUpReview
            {...props}
            onEdit={(wanted) => {
              isEditing.current = true;
              open(wanted);
            }}
          />
        )}

        <Stack direction={{ xs: "column-reverse", sm: "row" }} spacing={1.5}>
          {step > 0 && (
            <Button variant="text" size="large" onClick={() => window.history.back()} disabled={isLoading} sx={{ flex: { sm: 1 } }}>
              {t.back}
            </Button>
          )}
          <Button type="submit" variant="contained" size="large" disabled={isLoading} sx={{ flex: { sm: 2 } }}>
            {step < REVIEW_STEP ? t.next : isLoading ? t.submitting : t.submit}
          </Button>
        </Stack>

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
