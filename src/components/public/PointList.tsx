import CheckCircleRounded from "@mui/icons-material/CheckCircleRounded";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { colorTokens as c } from "@/theme/tokens";
import { display } from "./styles";

// A plain list with check marks: navy on light bands, gold on dark ones
// (marks only, never text on gold).
export default function PointList({
  points,
  onDark = false,
}: {
  points: readonly string[];
  onDark?: boolean;
}) {
  return (
    <Stack component="ul" spacing={2.5} sx={{ listStyle: "none", p: 0, m: 0 }}>
      {points.map((point) => (
        <Stack
          component="li"
          key={point}
          direction="row"
          spacing={2}
          sx={{ alignItems: "flex-start" }}
        >
          <CheckCircleRounded
            aria-hidden="true"
            sx={{
              color: onDark ? c.tertiary : c.primary,
              mt: 0.25,
              flex: "none",
            }}
          />
          <Typography
            sx={{
              ...display.prose,
              color: "inherit",
              minWidth: 0,
              overflowWrap: "break-word",
            }}
          >
            {point}
          </Typography>
        </Stack>
      ))}
    </Stack>
  );
}
