import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import Typography from "@mui/material/Typography";
import Amount from "@/components/shared/Amount";
import StatusChip from "@/components/transfers/StatusChip";
import { ROUTES } from "@/constants/routes";
import { transferContent, transferKindNames, transfersContent as t } from "@/resources/external-transfers";
import { Transfer, TransferRowsProps } from "@/types/transfer";
import { formatDate } from "@/utils/date";
import { TransferKind, TransferStatus } from "@/utils/enum";
import { titleOf } from "@/utils/external-transfers";

// Why the available balance is different, next to the amount.
function holdWords({ kind, status, external }: Transfer) {
  if (external?.onHoldCents) return t.onHold;
  return kind === TransferKind.ExternalIn && status === TransferStatus.Pending ? t.notYet : null;
}

// A list at every width. Each row opens its transfer.
export default function TransferRows({ transfers, label }: TransferRowsProps) {
  return (
    <Box component="ul" aria-label={label} data-testid="transfer-list" sx={{ listStyle: "none", m: 0, p: 0 }}>
      {transfers.map((transfer) => (
        <Box component="li" key={transfer.reference} data-testid="transfer-row" data-reference={transfer.reference} sx={{ borderTop: 1, borderColor: "outlineVariant" }}>
          <ButtonBase
            href={ROUTES.TRANSFER(transfer.reference)}
            sx={{
              width: "100%", minHeight: 56, py: 1.5, px: 1, borderRadius: 1, display: "flex", flexWrap: "wrap", alignItems: "flex-start", justifyContent: "space-between", columnGap: 2, rowGap: 0.5, textAlign: "left",
              "&:hover": { bgcolor: "surfaceContainer" },
              "&:focus-visible": { outline: "3px solid", outlineColor: "secondary.main", outlineOffset: -3 },
            }}
          >
            <Box component="span" sx={{ flex: "1 1 180px", minWidth: 0 }}>
              <Typography component="span" sx={{ display: "block", fontWeight: 500, overflowWrap: "anywhere" }}>{titleOf(transfer)}</Typography>
              <Typography component="span" variant="body2" color="textSecondary" sx={{ display: "block" }}>
                {formatDate(transfer.effectiveDate)} · {transferKindNames[transfer.kind]}
                {transfer.schedule && <span data-testid="row-scheduled"> · {transferContent.madeBy}</span>}
              </Typography>
            </Box>
            <Box component="span" sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "flex-end", columnGap: 1.5, rowGap: 0.5, ml: "auto" }}>
              <Typography component="span" sx={{ fontWeight: 600 }}>
                <Amount cents={transfer.amountCents} />
                {holdWords(transfer) && <Typography component="span" variant="body2" sx={{ color: "warning.main", fontWeight: 600 }}> {holdWords(transfer)}</Typography>}
              </Typography>
              <StatusChip status={transfer.status} />
            </Box>
          </ButtonBase>
        </Box>
      ))}
    </Box>
  );
}
