"use client";

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Container from "@mui/material/Container";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import FinishDetailsForm from "@/components/member-details/FinishDetailsForm";
import DetailList from "@/components/membership/DetailList";
import { numberRows, workRows } from "@/components/membership/identity-rows";
import SecuritySection from "@/components/security/SecuritySection";
import BackLink from "@/components/shared/BackLink";
import LoadError from "@/components/shared/LoadError";
import { MEMBER_API } from "@/constants/auth";
import { ROUTES } from "@/constants/routes";
import { useHttp } from "@/hooks/useHttp";
import { useMemberProfile } from "@/hooks/useMemberProfile";
import { memberDetailsContent as t } from "@/resources/membership";
import { MemberDetails } from "@/types/member";
import { addressLines } from "@/utils/membership";

// The member's own details, read only (D99). Only the last 4 of the identity
// number ever comes from the API. While some are missing it asks for them
// (D98).
export default function YourDetailsPage() {
  const { error, sendHttpRequest } = useHttp();
  const { load: loadProfile } = useMemberProfile();
  const [details, setDetails] = useState<MemberDetails | null>(null);
  const [isSaved, setIsSaved] = useState(false);
  const saved = useRef<HTMLDivElement>(null);

  const load = useCallback(
    () => sendHttpRequest({ requestConfig: { url: MEMBER_API.DETAILS, method: "GET" }, successRes: (res) => setDetails((res.data.data as { details: MemberDetails }).details) }),
    [sendHttpRequest],
  );

  useEffect(() => {
    load();
  }, [load]);

  useLayoutEffect(() => {
    if (isSaved) saved.current?.focus();
  }, [isSaved]);

  const onSaved = (next: MemberDetails) => {
    setDetails(next);
    setIsSaved(true);
    // Home's card goes.
    loadProfile();
  };

  return (
    <Box component="main" id="main" tabIndex={-1} sx={{ py: { xs: 3, md: 5 } }}>
      <Container maxWidth="md">
        <Stack spacing={3}>
          <Stack spacing={1}>
            <BackLink href={ROUTES.SECURITY} label={t.back} />
            <Typography variant="h1">{t.title}</Typography>
            <Typography color="textSecondary">{t.intro}</Typography>
          </Stack>
          {isSaved && (
            <Alert ref={saved} severity="success" role="group" aria-label={t.saved} tabIndex={-1} data-testid="details-saved">
              {t.saved}
            </Alert>
          )}
          {error && <LoadError message={error} onRetry={load} />}
          {!details && !error && (
            <Stack spacing={2} role="status" aria-label={t.loading} aria-busy="true">
              <Skeleton variant="rounded" height={200} />
              <Skeleton variant="rounded" height={240} />
            </Stack>
          )}
          {details && (
            <>
              <SecuritySection id="contact" title={t.contactTitle}>
                <DetailList
                  rows={[
                    { label: t.name, value: `${details.firstName} ${details.lastName}` },
                    { label: t.email, value: details.email },
                    { label: t.phone, value: details.phone },
                    { label: t.address, value: addressLines(details.address).map((line) => <Box component="span" key={line} sx={{ display: "block" }}>{line}</Box>) },
                  ]}
                />
              </SecuritySection>
              {details.identity ? (
                <SecuritySection id="identity" title={t.identityTitle}>
                  <DetailList rows={[...numberRows(details.identity), ...workRows(details.identity)]} />
                </SecuritySection>
              ) : (
                <SecuritySection id="identity" title={t.finishTitle} intro={t.finishIntro}>
                  <FinishDetailsForm onSaved={onSaved} />
                </SecuritySection>
              )}
            </>
          )}
        </Stack>
      </Container>
    </Box>
  );
}
