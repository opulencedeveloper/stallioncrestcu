import GroupRounded from "@mui/icons-material/GroupRounded";
import SwapHorizRounded from "@mui/icons-material/SwapHorizRounded";
import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { moveMoneyContent as t } from "@/resources/transfers";
import { TransferStepProps } from "@/types/transfer";
import { TransferKind } from "@/utils/enum";

const ICONS = { [TransferKind.Internal]: SwapHorizRounded, [TransferKind.P2p]: GroupRounded };

export default function ChooseTransfer({ heading, onChoose }: TransferStepProps & { onChoose: (kind: TransferKind) => void }) {
  return (
    <Stack spacing={3}>
      <Stack spacing={1}>
        {heading}
        <Typography color="textSecondary">{t.intro}</Typography>
      </Stack>
      <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0, display: "grid", gap: 2, gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "repeat(2, minmax(0, 1fr))" } }}>
        {Object.values(TransferKind).map((kind) => {
          const Icon = ICONS[kind];
          return (
            <Box component="li" key={kind} sx={{ display: "flex" }}>
              <ButtonBase
                onClick={() => onChoose(kind)}
                sx={{
                  width: "100%", p: { xs: 2, sm: 3 }, gap: 2, justifyContent: "flex-start", alignItems: "flex-start", textAlign: "left",
                  border: 1, borderColor: "outline", borderRadius: 1.5,
                  "&:hover": { bgcolor: "surfaceContainer" },
                  "&:focus-visible": { outline: "3px solid", outlineColor: "secondary.main", outlineOffset: 2 },
                }}
              >
                <Box component="span" aria-hidden="true" sx={{ display: "grid", placeItems: "center", width: 48, height: 48, flex: "none", borderRadius: 2, bgcolor: "primary.light", color: "primary.dark" }}>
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
      </Box>
    </Stack>
  );
}
