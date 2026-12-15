import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Container from "@mui/material/Container";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { ROUTES } from "@/constants/routes";
import { aboutContent } from "@/resources/about";
import { DemoRouting } from "@/types/shared";

export default function AboutDemo(routing: DemoRouting) {
  const t = aboutContent(routing);
  return (
    <Box component="main" id="main" tabIndex={-1} sx={{ py: { xs: 4, md: 8 } }}>
      <Container maxWidth="md">
        <Stack spacing={4}>
          <Stack spacing={2}>
            <Typography variant="h1">{t.title}</Typography>
            <Typography sx={{ fontSize: "1.125rem" }}>{t.intro}</Typography>
          </Stack>
          {t.sections.map((section) => (
            <Box component="section" key={section.title}>
              <Typography variant="h2" sx={{ mb: 2 }}>
                {section.title}
              </Typography>
              <Box component="ul" sx={{ pl: 3, m: 0, display: "grid", gap: 1 }}>
                {section.items.map((item) => (
                  <Typography component="li" key={item}>
                    {item}
                  </Typography>
                ))}
              </Box>
            </Box>
          ))}
          <Box component="section">
            <Typography variant="h2" sx={{ mb: 2 }}>
              {t.stackTitle}
            </Typography>
            <Typography>{t.stack}</Typography>
          </Box>
          <Box>
            <Button href={ROUTES.HOME} variant="outlined">
              {t.back}
            </Button>
          </Box>
        </Stack>
      </Container>
    </Box>
  );
}
