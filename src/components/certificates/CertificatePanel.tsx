"use client";

import DescriptionRounded from "@mui/icons-material/DescriptionRounded";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Link from "@mui/material/Link";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { ReactNode, useState } from "react";
import CloseCertificateDialog from "@/components/certificates/CloseCertificateDialog";
import Amount from "@/components/shared/Amount";
import LoadError from "@/components/shared/LoadError";
import { CERTIFICATE_API } from "@/constants/certificate";
import { ROUTES } from "@/constants/routes";
import { useAccountData } from "@/hooks/useAccountData";
import { accountNames, accountsContent } from "@/resources/accounts";
import { certificateContent as t } from "@/resources/certificates";
import { Certificate } from "@/types/certificate";
import { formatDate } from "@/utils/date";
import { AccountStatus } from "@/utils/enum";
import { formatRate } from "@/utils/money";

// A certificate's own figures (D60-D62; design.md, Phase 5B). No transfer
// button: money leaves only by closing the whole certificate.
export default function CertificatePanel({ accountId, onChanged }: { accountId: string; onChanged: () => void }) {
  const { data: certificate, error, load } = useAccountData<{ certificate: Certificate }>(CERTIFICATE_API.DETAIL(accountId));
  const [isClosing, setIsClosing] = useState(false);
  const [closedNow, setClosedNow] = useState(false);
  if (error) return <LoadError message={error} onRetry={load} />;
  if (!certificate) {
    return (
      <Stack role="status" aria-label={accountsContent.loading} aria-busy="true">
        <Skeleton variant="rounded" height={360} />
      </Stack>
    );
  }
  const c = certificate.certificate;
  const isOpen = c.status === AccountStatus.Open;
  const toName = c.choice.toAccount && `${accountNames[c.choice.toAccount.type]} ${c.choice.toAccount.maskedNumber}`;
  const rows: [string, ReactNode, string][] = [
    [t.startingBalance, <Amount key="start" cents={c.startingBalanceCents} />, "starting-balance"],
    [t.rows.rate, formatRate(c.rateBps), "certificate-rate"],
    [t.rows.apy, formatRate(c.apyBps), "certificate-apy"],
    [t.opened, formatDate(c.openedOn), "certificate-opened"],
    [t.maturesLabel, isOpen ? `${formatDate(c.maturesOn)} · ${t.daysLeft(c.daysLeft)}` : formatDate(c.maturesOn), "certificate-matures"],
    [t.earnedThisMonth, <Amount key="earned" cents={c.interest.earnedThisMonthCents} />, "interest-earned"],
    [t.paidSoFar, <Amount key="paid" cents={c.interest.paidSoFarCents} />, "interest-paid"],
  ];

  const closed = () => {
    setIsClosing(false);
    setClosedNow(true);
    load();
    onChanged();
  };

  return (
    <>
      {closedNow && <Alert severity="success" role="status" data-testid="certificate-closed">{t.closed}</Alert>}
      <Card>
        <CardContent sx={{ p: { xs: 2, sm: 3 }, "&:last-child": { pb: { xs: 2, sm: 3 } } }}>
          <Stack spacing={2}>
            <Stack direction={{ xs: "column", md: "row" }} spacing={2} sx={{ justifyContent: "space-between", alignItems: { md: "flex-end" } }}>
              <div>
                <Typography color="textSecondary">{t.balance}</Typography>
                <Typography component="div" data-testid="current" sx={{ fontSize: "clamp(1.5rem, 8vw, 2.25rem)", lineHeight: 1.25, fontWeight: 600 }}>
                  <Amount cents={c.balanceCents} />
                </Typography>
              </div>
              <Button href={ROUTES.STATEMENTS(accountId)} variant="outlined" startIcon={<DescriptionRounded />} sx={{ flex: "none", alignSelf: { xs: "flex-start", md: "auto" } }}>
                {accountsContent.statements}
              </Button>
            </Stack>
            {!isOpen && <Typography color="textSecondary">{t.closedNote}</Typography>}
            {c.isInGrace && c.graceEndsOn && isOpen && <Alert severity="info" role="status" data-testid="certificate-grace">{t.grace(formatDate(c.graceEndsOn))}</Alert>}
            <Box
              component="dl"
              data-testid="certificate-details"
              sx={{ m: 0, maxWidth: 640, "& > div": { display: "flex", flexWrap: "wrap", justifyContent: "space-between", columnGap: 2, py: 1, borderTop: 1, borderColor: "outlineVariant" }, "& dt": { color: "text.secondary" }, "& dd": { m: 0, ml: "auto", fontWeight: 600, overflowWrap: "anywhere" } }}
            >
              {rows.map(([label, value, id]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd data-testid={id}>{value}</dd>
                </div>
              ))}
              {isOpen && (
                <Box sx={{ alignItems: "center" }}>
                  <dt>{t.rows.atMaturity}</dt>
                  <Box component="dd" data-testid="certificate-choice" sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 1 }}>
                    {t.choiceWords(c.choice.action, toName)}
                    {c.canChangeChoice && (
                      <Link href={ROUTES.CERTIFICATE_MATURITY(accountId)} sx={{ display: "inline-flex", alignItems: "center", minHeight: 48, minWidth: 48 }} aria-label={`${t.changeChoice} ${t.rows.atMaturity.toLowerCase()}`}>
                        {t.changeChoice}
                      </Link>
                    )}
                  </Box>
                </Box>
              )}
            </Box>
            {isOpen && !c.canChangeChoice && <Typography variant="body2" color="textSecondary">{t.choiceLocked}</Typography>}
            {isOpen && (
              <Button variant="outlined" color="error" onClick={() => setIsClosing(true)} sx={{ alignSelf: "flex-start" }} data-testid="certificate-close">
                {t.closeEarly}
              </Button>
            )}
          </Stack>
        </CardContent>
      </Card>
      {c.terms.length > 1 && (
        <Card component="section" aria-labelledby="certificate-terms-title">
          <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
            <Typography id="certificate-terms-title" variant="h2" sx={{ fontSize: "1.375rem", mb: 1 }}>{t.history}</Typography>
            <Box component="ul" sx={{ m: 0, pl: 3 }}>
              {c.terms.map((term) => (
                <li key={term.term}>
                  <Typography>
                    {t.termLine(term.term, formatDate(term.startedOn), formatDate(term.maturesOn))} · {formatRate(term.rateBps)}
                    {term.result && ` · ${t.results[term.result]}`}
                  </Typography>
                  {term.note && <Typography variant="body2" color="textSecondary">{term.note}</Typography>}
                </li>
              ))}
            </Box>
          </CardContent>
        </Card>
      )}
      {isClosing && <CloseCertificateDialog certificate={c} onClose={() => setIsClosing(false)} onClosed={closed} />}
    </>
  );
}
