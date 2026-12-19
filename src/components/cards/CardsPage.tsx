"use client";

import CreditCardRounded from "@mui/icons-material/CreditCardRounded";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useRef, useState } from "react";
import RowsSkeleton from "@/components/accounts/RowsSkeleton";
import CardFace from "@/components/cards/CardFace";
import CardStatusChip from "@/components/cards/CardStatusChip";
import MemberPage from "@/components/dashboard/MemberPage";
import ConfirmDialog from "@/components/shared/ConfirmDialog";
import EmptyState from "@/components/shared/EmptyState";
import LoadError from "@/components/shared/LoadError";
import { CARD_API } from "@/constants/cards";
import { ROUTES } from "@/constants/routes";
import { useAccountData } from "@/hooks/useAccountData";
import { useCardAction } from "@/hooks/useCardAction";
import { useFocusAfterDialog } from "@/hooks/useFocusAfterDialog";
import { cardsContent as t } from "@/resources/cards";
import { CardChange, CardList } from "@/types/card";
import { cardNotice } from "@/utils/cards";
import { formatDate } from "@/utils/date";
import { CardStatus } from "@/utils/enum";

// The debit card (D56): its face, its status, freeze or unfreeze, the PIN,
// report lost; lost cards below.
export default function CardsPage() {
  const { data, error, load } = useAccountData<CardList>(CARD_API.LIST);
  // The PIN page's answer, when it brought the member back here.
  const [notice, setNotice] = useState<{ text: string; isError: boolean } | null>(() => {
    const text = typeof window === "undefined" ? null : cardNotice.take();
    return text ? { text, isError: false } : null;
  });
  const [isReporting, setIsReporting] = useState(false);
  const shown = useRef<HTMLDivElement>(null);
  // The notice comes with the card as it now is: "Your new card is ready"
  // never shows next to the lost card's number (5B final set, 5A step).
  const onDone = (_: CardChange | null, text: string, isError: boolean) => {
    setIsReporting(false);
    void load().finally(() => setNotice({ text, isError }));
  };
  const toggle = useCardAction(onDone);
  const report = useCardAction(onDone);

  useFocusAfterDialog(shown, notice);

  const card = data?.current ?? null;
  const isFrozen = card?.status === CardStatus.Frozen;

  return (
    <MemberPage>
      <Stack spacing={1}>
        <Typography variant="h1">{t.title}</Typography>
        <Typography color="textSecondary">{t.intro}</Typography>
      </Stack>
      {notice && (
        <Alert ref={shown} tabIndex={-1} severity={notice.isError ? "error" : "success"} role={notice.isError ? "alert" : "status"} data-testid="card-notice">
          {notice.text}
        </Alert>
      )}
      {toggle.isUnknown && (
        <Alert severity="warning" role="alert">
          {t.unknown}
        </Alert>
      )}
      {toggle.error && (
        <Alert severity="error" role="alert">
          {toggle.error}
        </Alert>
      )}
      {error && <LoadError message={error} onRetry={load} />}
      {!data && !error && <RowsSkeleton label={t.loading} rows={3} />}
      {data && !card && <EmptyState icon={<CreditCardRounded />} text={t.none} testId="card-none" />}
      {card && (
        <Card>
          <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
            <Box sx={{ display: "grid", gap: 3, gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "minmax(0, 400px) minmax(0, 1fr)" }, alignItems: "start" }}>
              <CardFace card={card} />
              <Stack spacing={2} sx={{ minWidth: 0 }}>
                <Stack direction="row" useFlexGap sx={{ alignItems: "center", flexWrap: "wrap", gap: 1 }}>
                  <CardStatusChip status={card.status} />
                  <Typography color="textSecondary" data-testid="card-pin-state">{card.hasPin ? t.pinSet : t.noPin}</Typography>
                </Stack>
                <Typography color="textSecondary">{t.forAccount(card.accountMaskedNumber)}</Typography>
                {isFrozen && <Typography>{t.frozenNote}</Typography>}
                <Stack direction={{ xs: "column", sm: "row" }} useFlexGap spacing={1} sx={{ flexWrap: "wrap" }}>
                  <Button
                    variant={isFrozen ? "contained" : "outlined"}
                    disabled={toggle.isLoading}
                    data-testid="card-freeze"
                    onClick={() => {
                      setNotice(null);
                      toggle.run(isFrozen ? CARD_API.UNFREEZE(card.id) : CARD_API.FREEZE(card.id));
                    }}
                  >
                    {toggle.isLoading ? (isFrozen ? t.unfreezing : t.freezing) : isFrozen ? t.unfreeze : t.freeze}
                  </Button>
                  <Button variant="outlined" href={ROUTES.CARD_PIN(card.id)} data-testid="card-pin">
                    {card.hasPin ? t.changePin : t.setPin}
                  </Button>
                  <Button
                    variant="outlined"
                    color="error"
                    data-testid="card-report-lost"
                    onClick={() => {
                      setNotice(null);
                      report.reset();
                      setIsReporting(true);
                    }}
                  >
                    {t.reportLost}
                  </Button>
                </Stack>
              </Stack>
            </Box>
          </CardContent>
        </Card>
      )}
      {data && data.lost.length > 0 && (
        <Stack spacing={1}>
          <Typography variant="h2" sx={{ fontSize: "1.375rem" }}>{t.lostTitle}</Typography>
          <Box component="ul" data-testid="lost-cards" sx={{ listStyle: "none", m: 0, p: 0 }}>
            {data.lost.map((lost) => (
              <Box component="li" key={lost.id} sx={{ py: 1.5, borderTop: 1, borderColor: "outlineVariant", display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1 }}>
                <Typography className="tabular">{t.lostRow(lost.last4, lost.lostOn ? formatDate(lost.lostOn) : "")}</Typography>
                <CardStatusChip status={lost.status} />
              </Box>
            ))}
          </Box>
        </Stack>
      )}
      {card && (
        <ConfirmDialog
          isOpen={isReporting}
          title={t.reportTitle}
          body={t.reportBody(card.last4)}
          warning={report.isUnknown ? t.unknown : null}
          error={report.error}
          keep={t.keep}
          confirm={report.isLoading ? t.reporting : report.isUnknown ? t.tryAgain : t.reportConfirm}
          isLoading={report.isLoading}
          onClose={() => setIsReporting(false)}
          onConfirm={() => report.run(CARD_API.REPORT_LOST(card.id))}
        />
      )}
    </MemberPage>
  );
}
