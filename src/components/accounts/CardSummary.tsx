"use client";

import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import CardStatusChip from "@/components/cards/CardStatusChip";
import { CARD_API } from "@/constants/cards";
import { ROUTES } from "@/constants/routes";
import { useAccountData } from "@/hooks/useAccountData";
import { accountsContent as t } from "@/resources/accounts";
import { CardList } from "@/types/card";
import { cardExpiry } from "@/utils/cards";

// The checking account's card in one line, with a link to Cards (D56).
// Says nothing while it loads or when it can't be read: Cards has the
// details and the errors.
export default function CardSummary({ accountId }: { accountId: string }) {
  const { data } = useAccountData<CardList>(CARD_API.LIST);
  if (!data) return null;
  const card = data.current?.accountId === accountId ? data.current : null;
  return (
    <Card>
      <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
        <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ justifyContent: "space-between", alignItems: { sm: "center" } }} data-testid="card-summary">
          <Stack spacing={0.5} sx={{ minWidth: 0 }}>
            <Typography variant="h2" sx={{ fontSize: "1.375rem" }}>{t.cardTitle}</Typography>
            {card ? (
              <Stack direction="row" useFlexGap sx={{ alignItems: "center", flexWrap: "wrap", gap: 1 }}>
                <Typography className="tabular">{t.cardLine(card.maskedNumber, cardExpiry(card))}</Typography>
                <CardStatusChip status={card.status} />
              </Stack>
            ) : (
              <Typography>{t.cardWaiting}</Typography>
            )}
          </Stack>
          {card && (
            <Button variant="outlined" href={ROUTES.CARDS} sx={{ flex: "none" }}>
              {t.cardManage}
            </Button>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}
