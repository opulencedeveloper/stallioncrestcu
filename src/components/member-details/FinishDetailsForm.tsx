"use client";

import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import { FormEvent, useRef, useState } from "react";
import ConsentFields from "@/components/membership/ConsentFields";
import IdentityNumberFields from "@/components/membership/IdentityNumberFields";
import WorkFields from "@/components/membership/WorkFields";
import FocusedError from "@/components/shared/FocusedError";
import { MEMBER_API } from "@/constants/auth";
import { useFocusFirstError } from "@/hooks/useFocusFirstError";
import { useHttp } from "@/hooks/useHttp";
import { memberDetailsContent as t } from "@/resources/membership";
import { FinishDetailsFormProps, IdentityErrors, IdentityValues, MemberDetails } from "@/types/member";
import { fieldErrorsFrom } from "@/utils/form";
import { emptyIdentity, identityBody, identityErrors } from "@/utils/membership";

// The rest of the application for a member from before Phase 7B (D98): the
// same fields, rules and consents as the sign-up, in memory only.
export default function FinishDetailsForm({ onSaved }: FinishDetailsFormProps) {
  const { isLoading, error, sendHttpRequest } = useHttp();
  const [values, setValues] = useState(emptyIdentity);
  const [errors, setErrors] = useState<IdentityErrors>({});
  const form = useFocusFirstError(errors);
  const isBusy = useRef(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (isBusy.current) return;
    const found = identityErrors(values);
    setErrors(found);
    if (Object.keys(found).length) return;
    isBusy.current = true;
    await sendHttpRequest({
      requestConfig: { url: MEMBER_API.DETAILS, method: "POST", body: identityBody(values) },
      successRes: (res) => onSaved((res.data.data as { details: MemberDetails }).details),
      errorRes: (res) => {
        const refused = fieldErrorsFrom(res);
        if (!Object.keys(refused).length) return;
        setErrors(refused);
        return false;
      },
    });
    isBusy.current = false;
  };

  const props = { idPrefix: "details", values, errors, onChange: (change: Partial<IdentityValues>) => setValues((current) => ({ ...current, ...change })) };

  return (
    <Box ref={form} component="form" method="post" noValidate onSubmit={onSubmit} aria-labelledby="identity-title" sx={{ maxWidth: 560 }}>
      {error && <FocusedError testId="details-error">{error}</FocusedError>}
      <Stack spacing={3}>
        <IdentityNumberFields {...props} />
        <WorkFields {...props} />
        <ConsentFields {...props} />
        <Button type="submit" variant="contained" size="large" disabled={isLoading}>
          {isLoading ? t.saving : t.save}
        </Button>
      </Stack>
    </Box>
  );
}
