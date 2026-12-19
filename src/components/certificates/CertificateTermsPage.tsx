"use client";

import PrintRounded from "@mui/icons-material/PrintRounded";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import MemberPage from "@/components/dashboard/MemberPage";
import BackLink from "@/components/shared/BackLink";
import LoadError from "@/components/shared/LoadError";
import { CERTIFICATE_API } from "@/constants/certificate";
import { ROUTES } from "@/constants/routes";
import { useAccountData } from "@/hooks/useAccountData";
import { certificateContent as t, certificateTerms } from "@/resources/certificates";
import { CertificateQuote } from "@/types/certificate";
import { formatCents, formatRate } from "@/utils/money";

// The certificate terms, printable: the same text the review names (D60).
export default function CertificateTermsPage() {
  const { data: quote, error, load } = useAccountData<CertificateQuote>(CERTIFICATE_API.QUOTE());
  return (
    <MemberPage>
      <Stack spacing={2} sx={{ maxWidth: 720 }}>
        <BackLink href={ROUTES.OPEN_CERTIFICATE} label={t.open} />
        <Stack direction="row" useFlexGap sx={{ justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 1 }}>
          <Typography variant="h1">{t.termsTitle}</Typography>
          <Button variant="outlined" startIcon={<PrintRounded />} onClick={() => window.print()} data-screen-only="">{t.print}</Button>
        </Stack>
        {error && <LoadError message={error} onRetry={load} />}
        {!quote && !error && (
          <Stack spacing={2} role="status" aria-label={t.termsLoading} aria-busy="true">
            <Skeleton variant="rounded" height={320} />
          </Stack>
        )}
        {quote && (
          <Box component="dl" data-testid="certificate-terms" sx={{ m: 0, "& dt": { fontWeight: 600, mt: 2 }, "& dd": { m: 0, mt: 0.5 } }}>
            {certificateTerms(formatRate(quote.rateBps), formatRate(quote.apyBps), formatCents(quote.minOpenCents), formatCents(quote.maxOpenCents), quote.maxOpen, quote.penaltyDays, quote.graceDays).map(([term, text]) => (
              <div key={term}>
                <Typography component="dt">{term}</Typography>
                <Typography component="dd">{text}</Typography>
              </div>
            ))}
          </Box>
        )}
      </Stack>
    </MemberPage>
  );
}
