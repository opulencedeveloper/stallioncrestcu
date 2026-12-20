import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Typography from "@mui/material/Typography";
import { ReactNode } from "react";

// One section of the page: a card with its h2.
export function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <Card component="section" aria-labelledby={`${id}-title`} data-testid={`member-${id}`}>
      <CardContent sx={{ p: { xs: 2, sm: 3 }, "&:last-child": { pb: { xs: 2, sm: 3 } } }}>
        <Typography id={`${id}-title`} variant="h2" sx={{ fontSize: "1.25rem", mb: 1.5 }}>
          {title}
        </Typography>
        {children}
      </CardContent>
    </Card>
  );
}

// A list whose rows are split by a line.
export function Rows({ label, testId, children }: { label: string; testId: string; children: ReactNode }) {
  return (
    <Box component="ul" aria-label={label} data-testid={testId} sx={{ listStyle: "none", m: 0, p: 0, "& > li": { py: 1.5, borderTop: 1, borderColor: "outlineVariant", overflowWrap: "anywhere" }, "& > li:first-of-type": { borderTop: 0, pt: 0 } }}>
      {children}
    </Box>
  );
}

