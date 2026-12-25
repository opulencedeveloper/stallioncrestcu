import AccountBalanceRounded from "@mui/icons-material/AccountBalanceRounded";
import GroupRounded from "@mui/icons-material/GroupRounded";
import PublicRounded from "@mui/icons-material/PublicRounded";
import RequestQuoteRounded from "@mui/icons-material/RequestQuoteRounded";
import ReceiptLongRounded from "@mui/icons-material/ReceiptLongRounded";
import SwapHorizRounded from "@mui/icons-material/SwapHorizRounded";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import ButtonBase from "@mui/material/ButtonBase";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { ROUTES } from "@/constants/routes";
import { depositContent as d } from "@/resources/check-deposits";
import { internationalContent as abroad } from "@/resources/international";
import { moveMoneyContent as t } from "@/resources/transfers";
import { TransferStepProps } from "@/types/transfer";
import { MoveKind } from "@/utils/enum";

const choiceSx = {
  width: "100%", p: { xs: 2, sm: 3 }, gap: 2, justifyContent: "flex-start", alignItems: "flex-start", textAlign: "left",
  border: 1, borderColor: "outline", borderRadius: 1.5,
  "&:hover": { bgcolor: "surfaceContainer" },
  "&:focus-visible": { outline: "3px solid", outlineColor: "secondary.main", outlineOffset: 2 },
} as const;
const iconSx = { display: "grid", placeItems: "center", width: 48, height: 48, flex: "none", borderRadius: 2, bgcolor: "primary.light", color: "primary.dark" } as const;

const ICONS = { [MoveKind.Internal]: SwapHorizRounded, [MoveKind.P2p]: GroupRounded, [MoveKind.External]: AccountBalanceRounded, [MoveKind.BillPay]: ReceiptLongRounded };

export default function ChooseTransfer({ heading, onChoose }: TransferStepProps & { onChoose: (kind: MoveKind) => void }) {
  return (
    <Stack spacing={3}>
      <Stack spacing={1}>
        {heading}
        <Typography color="textSecondary">{t.intro}</Typography>
      </Stack>
      <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0, display: "grid", gap: 2, gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "repeat(2, minmax(0, 1fr))" } }}>
        {Object.values(MoveKind).map((kind) => {
          const Icon = ICONS[kind];
          return (
            <Box component="li" key={kind} sx={{ display: "flex" }}>
              <ButtonBase onClick={() => onChoose(kind)} sx={choiceSx}>
                <Box component="span" aria-hidden="true" sx={iconSx}>
                  <Icon />
                </Box>
                <Box component="span" sx={{ minWidth: 0 }}>
                  <Typography component="span" sx={{ display: "block", fontWeight: 600 }}>{t.kinds[kind].title}</Typography>
                  <Typography component="span" variant="body2" color="textSecondary" sx={{ display: "block" }}>{t.kinds[kind].body}</Typography>
                </Box>
              </ButtonBase>
            </Box>
          );
        })}
        {/* Abroad (owner, 2026-12-25): a page of its own. */}
        <Box component="li" sx={{ display: "flex" }}>
          <ButtonBase href={ROUTES.SEND_ABROAD} data-testid="choose-send-abroad" sx={choiceSx}>
            <Box component="span" aria-hidden="true" sx={iconSx}>
              <PublicRounded />
            </Box>
            <Box component="span" sx={{ minWidth: 0 }}>
              <Typography component="span" sx={{ display: "block", fontWeight: 600 }}>{abroad.title}</Typography>
              <Typography component="span" variant="body2" color="textSecondary" sx={{ display: "block" }}>{abroad.menuBody}</Typography>
            </Box>
          </ButtonBase>
        </Box>
        {/* Not a sixth navigation item: a choice here (design.md, Phase 5B). */}
        <Box component="li" sx={{ display: "flex" }}>
          <ButtonBase href={ROUTES.DEPOSIT_CHECK} data-testid="choose-deposit-check" sx={choiceSx}>
            <Box component="span" aria-hidden="true" sx={iconSx}>
              <RequestQuoteRounded />
            </Box>
            <Box component="span" sx={{ minWidth: 0 }}>
              <Typography component="span" sx={{ display: "block", fontWeight: 600 }}>{d.menuTitle}</Typography>
              <Typography component="span" variant="body2" color="textSecondary" sx={{ display: "block" }}>{d.menuBody}</Typography>
            </Box>
          </ButtonBase>
        </Box>
      </Box>
      <Stack direction={{ xs: "column", sm: "row" }} useFlexGap spacing={2} sx={{ flexWrap: "wrap" }}>
        <Button variant="outlined" href={ROUTES.TRANSFERS}>{t.yourTransfers}</Button>
        <Button variant="outlined" href={ROUTES.SCHEDULES}>{t.schedules}</Button>
        <Button variant="outlined" href={ROUTES.PAYEES}>{t.payees}</Button>
        <Button variant="outlined" href={ROUTES.LINKED_ACCOUNTS}>{t.linkedAccounts}</Button>
        <Button variant="outlined" href={ROUTES.CHECK_DEPOSITS}>{d.yourDeposits}</Button>
      </Stack>
    </Stack>
  );
}
