import AccountBalanceRounded from "@mui/icons-material/AccountBalanceRounded";
import CreditCardRounded from "@mui/icons-material/CreditCardRounded";
import ExpandMoreRounded from "@mui/icons-material/ExpandMoreRounded";
import SavingsRounded from "@mui/icons-material/SavingsRounded";
import SwapHorizRounded from "@mui/icons-material/SwapHorizRounded";
import WorkspacePremiumRounded from "@mui/icons-material/WorkspacePremiumRounded";
import Accordion from "@mui/material/Accordion";
import AccordionDetails from "@mui/material/AccordionDetails";
import AccordionSummary from "@mui/material/AccordionSummary";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Container from "@mui/material/Container";
import Grid from "@mui/material/Grid";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";
import { ROUTES } from "@/constants/routes";
import { ctaContent, faqContent, heroContent, howItWorksContent, productsContent, statsContent } from "@/resources/landing";

const productIcons: Record<string, ReactNode> = {
  checking: <AccountBalanceRounded />,
  savings: <SavingsRounded />,
  certificate: <WorkspacePremiumRounded />,
  transfers: <SwapHorizRounded />,
  cards: <CreditCardRounded />,
};

// Abstract crest pattern for the hero (our own drawing; no photos).
function CrestPattern() {
  return (
    <Box
      component="svg"
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 400 400"
      sx={{ position: "absolute", right: { xs: -120, md: -40 }, top: "50%", transform: "translateY(-50%)", width: { xs: 360, md: 520 }, opacity: 0.12, pointerEvents: "none" }}
    >
      <path d="M200 20 L360 80 V200 C360 290 290 355 200 380 C110 355 40 290 40 200 V80 Z" fill="none" stroke="#FFFFFF" strokeWidth="14" />
      <path d="M200 70 L310 112 V200 C310 265 262 312 200 330 C138 312 90 265 90 200 V112 Z" fill="none" stroke="#D9A92B" strokeWidth="10" />
    </Box>
  );
}

export default function Landing() {
  return (
    <Box component="main" id="main" tabIndex={-1}>
      <Box
        component="section"
        aria-labelledby="hero-title"
        sx={{
          position: "relative",
          overflow: "hidden",
          color: "#FFFFFF",
          background: "linear-gradient(135deg, #1B3A6B 0%, #23458A 55%, #3A55C4 100%)",
          py: { xs: 7, md: 12 },
        }}
      >
        <CrestPattern />
        <Container maxWidth="lg" sx={{ position: "relative" }}>
          <Stack spacing={3} sx={{ maxWidth: 680 }}>
            <Typography variant="overline" sx={{ color: "#FFF0C7" }}>
              {heroContent.eyebrow}
            </Typography>
            <Typography
              id="hero-title"
              variant="h1"
              sx={{ fontSize: { xs: "2.25rem", md: "2.8125rem" }, lineHeight: { xs: 1.22, md: 1.16 }, fontWeight: 500 }}
            >
              {heroContent.title}
            </Typography>
            <Typography sx={{ fontSize: "1.125rem", color: "#E8EDF8" }}>{heroContent.body}</Typography>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <Button href={ROUTES.SIGN_UP} variant="contained" color="tertiary" size="large">
                {heroContent.primaryCta}
              </Button>
              <Button
               
                href={ROUTES.SIGN_IN}
                variant="outlined"
                size="large"
                sx={{ color: "#FFFFFF", borderColor: "#FFFFFF", "&:hover": { borderColor: "#FFFFFF", bgcolor: "rgba(255,255,255,0.08)" } }}
              >
                {heroContent.secondaryCta}
              </Button>
            </Stack>
            <Typography variant="body2" sx={{ color: "#E8EDF8" }}>
              {heroContent.note}
            </Typography>
          </Stack>
        </Container>
      </Box>

      <Box component="section" aria-label={statsContent.label} sx={{ bgcolor: "tertiary.light", color: "tertiary.dark", py: 4 }}>
        <Container maxWidth="lg">
          <Grid container spacing={3}>
            {statsContent.items.map((item) => (
              <Grid key={item.label} size={{ xs: 6, md: 3 }}>
                <Typography
                  component="p"
                  variant="h3"
                  className="tabular"
                  {...(item.isAmount && { "data-amount": "" })}
                  sx={{ color: "inherit" }}
                >
                  {item.value}
                </Typography>
                <Typography variant="body2" sx={{ color: "inherit" }}>
                  {item.label}
                </Typography>
              </Grid>
            ))}
          </Grid>
        </Container>
      </Box>

      <Container component="section" id="products" aria-labelledby="products-title" maxWidth="lg" sx={{ py: { xs: 6, md: 8 }, scrollMarginTop: 120 }}>
        <Typography id="products-title" variant="h2" sx={{ mb: 1 }}>
          {productsContent.title}
        </Typography>
        <Typography color="text.secondary" sx={{ mb: 4 }}>
          {productsContent.intro}
        </Typography>
        <Grid container spacing={3}>
          {productsContent.items.map((item) => (
            <Grid key={item.key} size={{ xs: 12, sm: 6, lg: 4 }}>
              <Card sx={{ height: "100%" }}>
                <CardContent sx={{ p: 3 }}>
                  <Box
                    sx={{ width: 48, height: 48, borderRadius: 2, display: "grid", placeItems: "center", bgcolor: "primary.light", color: "primary.dark", mb: 2 }}
                  >
                    {productIcons[item.key]}
                  </Box>
                  <Typography variant="h3" component="h3" sx={{ fontSize: "1.25rem", mb: 1 }}>
                    {item.title}
                  </Typography>
                  <Typography color="text.secondary">{item.body}</Typography>
                </CardContent>
              </Card>
            </Grid>
          ))}
        </Grid>
      </Container>

      <Box component="section" id="how-it-works" aria-labelledby="how-title" sx={{ bgcolor: "surfaceContainer", py: { xs: 6, md: 8 }, scrollMarginTop: 120 }}>
        <Container maxWidth="lg">
          <Typography id="how-title" variant="h2" sx={{ mb: 4 }}>
            {howItWorksContent.title}
          </Typography>
          <Grid container spacing={3} component="ol" sx={{ listStyle: "none", p: 0, m: 0 }}>
            {howItWorksContent.steps.map((step, index) => (
              <Grid key={step.title} size={{ xs: 12, md: 4 }} component="li">
                <Stack spacing={1}>
                  <Box
                    aria-hidden="true"
                    sx={{ width: 40, height: 40, borderRadius: "50%", bgcolor: "primary.main", color: "primary.contrastText", display: "grid", placeItems: "center", fontWeight: 600 }}
                  >
                    {index + 1}
                  </Box>
                  <Typography variant="h3" component="h3" sx={{ fontSize: "1.25rem" }}>
                    {step.title}
                  </Typography>
                  <Typography color="text.secondary">{step.body}</Typography>
                </Stack>
              </Grid>
            ))}
          </Grid>
        </Container>
      </Box>

      <Container component="section" id="faq" aria-labelledby="faq-title" maxWidth="md" sx={{ py: { xs: 6, md: 8 }, scrollMarginTop: 120 }}>
        <Typography id="faq-title" variant="h2" sx={{ mb: 3 }}>
          {faqContent.title}
        </Typography>
        {faqContent.items.map((item, index) => (
          <Accordion key={item.q} disableGutters variant="outlined" sx={{ "&:not(:last-of-type)": { borderBottom: 0 } }}>
            <AccordionSummary expandIcon={<ExpandMoreRounded />} id={`faq-${index}-header`} aria-controls={`faq-${index}-content`}>
              <Typography component="h3" variant="h5">
                {item.q}
              </Typography>
            </AccordionSummary>
            <AccordionDetails id={`faq-${index}-content`}>
              <Typography color="text.secondary">{item.a}</Typography>
            </AccordionDetails>
          </Accordion>
        ))}
      </Container>

      <Box component="section" aria-labelledby="cta-title" sx={{ bgcolor: "primary.main", color: "primary.contrastText", py: { xs: 6, md: 8 } }}>
        <Container maxWidth="md" sx={{ textAlign: "center" }}>
          <Typography id="cta-title" variant="h2" sx={{ color: "inherit", mb: 1 }}>
            {ctaContent.title}
          </Typography>
          <Typography sx={{ color: "inherit", mb: 3 }}>{ctaContent.body}</Typography>
          <Button href={ROUTES.SIGN_UP} variant="contained" color="tertiary" size="large">
            {ctaContent.action}
          </Button>
        </Container>
      </Box>
    </Box>
  );
}
