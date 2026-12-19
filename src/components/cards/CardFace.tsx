import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import Logo from "@/components/shared/Logo";
import { cardsContent as t } from "@/resources/cards";
import { MemberCard } from "@/types/card";
import { CardStatus } from "@/utils/enum";
import { cardExpiry } from "@/utils/cards";

// Our own card design (design.md, Phase 5A): no network name or logo, no
// number beyond the last 4, no CVV. Greyed while frozen or lost.
export default function CardFace({ card }: { card: MemberCard }) {
  const isDimmed = card.status !== CardStatus.Active;
  return (
    <Box
      component="figure"
      aria-label={t.faceLabel(card.last4)}
      data-testid="card-face"
      sx={{
        m: 0,
        width: "100%",
        maxWidth: 400,
        aspectRatio: "1.586",
        borderRadius: 3,
        p: { xs: 2, sm: 2.5 },
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        color: "#FFFFFF",
        background: isDimmed ? "linear-gradient(135deg, #3D4350 0%, #5B6170 100%)" : "linear-gradient(135deg, #1B3A6B 0%, #2B5797 100%)",
        boxShadow: 2,
        overflow: "hidden",
      }}
    >
      <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 1 }}>
        <Logo inverse size="small" />
        <Typography component="span" sx={{ fontWeight: 600 }}>{t.debit}</Typography>
      </Box>
      <Typography component="span" className="tabular" data-testid="card-number" sx={{ fontSize: { xs: "1.25rem", sm: "1.5rem" }, letterSpacing: "0.08em", whiteSpace: "nowrap" }}>
        {card.maskedNumber}
      </Typography>
      <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 1, minWidth: 0 }}>
        <Typography component="span" sx={{ fontWeight: 600, overflowWrap: "anywhere", textTransform: "uppercase", fontSize: "0.875rem" }}>
          {card.nameOnCard}
        </Typography>
        <Typography component="span" className="tabular" sx={{ flex: "none", fontSize: "0.875rem" }}>
          {t.expires(cardExpiry(card))}
        </Typography>
      </Box>
    </Box>
  );
}
