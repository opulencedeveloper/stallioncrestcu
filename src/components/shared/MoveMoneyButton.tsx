import SwapHorizRounded from "@mui/icons-material/SwapHorizRounded";
import Fab from "@mui/material/Fab";
import { ROUTES } from "@/constants/routes";
import { moveMoneyContent as t } from "@/resources/transfers";

// Home and the accounts pages (D44). In the heading row, part of the page,
// so it never covers an amount, a button or the footer line.
export default function MoveMoneyButton() {
  return (
    <Fab variant="extended" color="primary" href={ROUTES.MOVE_MONEY} data-fab="" sx={{ flex: "none", gap: 1, textTransform: "none", boxShadow: 1 }}>
      <SwapHorizRounded aria-hidden="true" />
      {t.button}
    </Fab>
  );
}
