import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { FormEvent, RefObject, useState } from "react";
import { CHECK_LIMITS } from "@/constants/check-deposit";
import { depositContent as t } from "@/resources/check-deposits";
import { DrawnCheck } from "@/types/check-deposit";
import { formatDate } from "@/utils/date";
import { formatCents, parseDollarsToCents } from "@/utils/money";

interface GetCheckProps {
  titleRef: RefObject<HTMLHeadingElement | null>;
  waiting: DrawnCheck[];
  isLoading: boolean;
  error: string | null;
  onGet: (amountCents: number) => void;
  onChoose: (check: DrawnCheck) => void;
}

// A new check for an amount, or one the member can still deposit (D101).
export default function GetCheck({ titleRef, waiting, isLoading, error, onGet, onChoose }: GetCheckProps) {
  const [amount, setAmount] = useState("125.00");
  const [amountError, setAmountError] = useState<string | null>(null);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const cents = parseDollarsToCents(amount);
    const problem = !cents ? t.amountError : cents > CHECK_LIMITS.perCheckCents ? t.overCheck(formatCents(CHECK_LIMITS.perCheckCents)) : null;
    setAmountError(problem);
    if (problem) return document.getElementById("check-amount")?.focus();
    onGet(cents!);
  };

  return (
    <Card component="section" aria-labelledby="get-check-title">
      <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
        <Stack spacing={3}>
          <Box component="form" method="post" noValidate onSubmit={onSubmit} aria-labelledby="get-check-title">
            <Stack spacing={2}>
              <Typography id="get-check-title" ref={titleRef} tabIndex={-1} variant="h2" sx={{ fontSize: "1.25rem", "&:focus": { outline: "none" } }}>{t.getTitle}</Typography>
              <Typography color="textSecondary">{t.getIntro}</Typography>
              {error && <Alert severity="error" role="alert" data-testid="check-error">{error}</Alert>}
              <TextField
                id="check-amount"
                label={t.getAmount}
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                error={Boolean(amountError)}
                helperText={amountError}
                required
                slotProps={{ htmlInput: { inputMode: "decimal", autoComplete: "off", maxLength: 20 } }}
                sx={{ maxWidth: 320 }}
              />
              <Button type="submit" variant="contained" size="large" disabled={isLoading} data-testid="get-check" sx={{ alignSelf: "flex-start" }}>{isLoading ? t.getting : t.get}</Button>
            </Stack>
          </Box>
          {waiting.length > 0 && (
            <Box>
              <Typography id="waiting-title" component="h3" sx={{ fontWeight: 600 }}>{t.waitingTitle}</Typography>
              <Box component="ul" aria-labelledby="waiting-title" data-testid="waiting-checks" sx={{ listStyle: "none", m: 0, p: 0 }}>
                {waiting.map((check) => (
                  <Box component="li" key={check.id} sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", columnGap: 2, py: 0.5 }}>
                    <Typography>{t.waitingCheck(formatCents(check.amountCents), check.number, formatDate(check.writtenOn))}</Typography>
                    <Button variant="text" onClick={() => onChoose(check)} disabled={isLoading} aria-label={t.useNamed(formatCents(check.amountCents), check.number)}>{t.use}</Button>
                  </Box>
                ))}
              </Box>
            </Box>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}
