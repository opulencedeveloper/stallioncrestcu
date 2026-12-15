import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { SectionProps } from "@/types/security";

// One titled card of the Security page.
export default function SecuritySection({ id, title, intro, children }: SectionProps) {
  return (
    <Card component="section" aria-labelledby={`${id}-title`} id={id}>
      <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
        <Stack spacing={2}>
          <Stack spacing={0.5}>
            <Typography id={`${id}-title`} variant="h2" sx={{ fontSize: "1.375rem" }}>
              {title}
            </Typography>
            {intro && <Typography color="text.secondary">{intro}</Typography>}
          </Stack>
          {children}
        </Stack>
      </CardContent>
    </Card>
  );
}
