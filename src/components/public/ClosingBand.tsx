import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { ROUTES } from "@/constants/routes";
import Band from "./Band";
import PillButton from "./PillButton";
import { display } from "./styles";

// The closing dark band with the two actions.
export default function ClosingBand({
  id,
  title,
  primary,
  secondary,
}: {
  id: string;
  title: string;
  primary: string;
  secondary: string;
}) {
  return (
    <Band tone="dark" labelledBy={id}>
      <Typography
        id={id}
        component="h2"
        sx={{ ...display.section, mb: 4, maxWidth: 900 }}
      >
        {title}
      </Typography>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
        <PillButton href={ROUTES.SIGN_UP} tone="onDark" large>
          {primary}
        </PillButton>
        <PillButton href={ROUTES.SIGN_IN} tone="onDarkOutlined" large>
          {secondary}
        </PillButton>
      </Stack>
    </Band>
  );
}
