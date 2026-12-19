import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Chip from "@mui/material/Chip";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import HoldAmount from "@/components/accounts/HoldAmount";
import Amount from "@/components/shared/Amount";
import { ROUTES } from "@/constants/routes";
import { accountNames, accountsContent as t, statusNames } from "@/resources/accounts";
import { certificateContent as c } from "@/resources/certificates";
import { AccountCardProps } from "@/types/account";
import { formatDate } from "@/utils/date";
import { AccountStatus } from "@/utils/enum";
import { formatRate } from "@/utils/money";

export default function AccountCard({ account, balancesHidden }: AccountCardProps) {
  return (
    <Card component="li" data-testid={account.certificate ? "account-certificate" : `account-${account.type}`} sx={{ minWidth: 0 }}>
      <CardContent sx={{ p: { xs: 2, sm: 3 }, "&:last-child": { pb: { xs: 2, sm: 3 } } }}>
        <Stack spacing={1.5}>
          <Stack direction="row" useFlexGap sx={{ alignItems: "center", flexWrap: "wrap", columnGap: 1 }}>
            <Typography variant="h3" sx={{ fontSize: "1rem" }}>
              <Link href={ROUTES.ACCOUNT(account.id)} sx={{ display: "inline-flex", alignItems: "center", minHeight: 48, minWidth: 48, gap: 1 }}>
                {accountNames[account.type]} <span className="tabular">{account.maskedNumber}</span>
              </Link>
            </Typography>
            {account.status !== AccountStatus.Open && <Chip size="small" label={statusNames[account.status]} />}
          </Stack>
          {account.certificate ? (
            <>
              <div>
                <Typography variant="body2" color="textSecondary">{c.balance}</Typography>
                <Typography component="div" data-testid="current" sx={{ fontSize: "clamp(1.25rem, 6vw, 1.75rem)", lineHeight: 1.3, fontWeight: 600 }}>
                  <Amount cents={account.balanceCents} hidden={balancesHidden} />
                </Typography>
              </div>
              <Typography variant="body2" color="textSecondary" data-testid="certificate-matures">
                {account.certificate.closedOn ? c.closedOn(formatDate(account.certificate.closedOn)) : c.matures(formatDate(account.certificate.maturesOn))}
              </Typography>
              {account.interestRateBps !== null && <Typography variant="body2" color="textSecondary">{t.interestRate(formatRate(account.interestRateBps))}</Typography>}
            </>
          ) : (
          <>
          <div>
            <Typography variant="body2" color="textSecondary">{t.available}</Typography>
            <Typography component="div" data-testid="available" sx={{ fontSize: "clamp(1.25rem, 6vw, 1.75rem)", lineHeight: 1.3, fontWeight: 600 }}>
              <Amount cents={account.availableCents} hidden={balancesHidden} />
            </Typography>
          </div>
          <div>
            <Typography variant="body2" color="textSecondary">{t.current}</Typography>
            <Typography component="div" data-testid="current">
              <Amount cents={account.balanceCents} hidden={balancesHidden} />
            </Typography>
          </div>
          {account.holdsCents > 0 && <HoldAmount cents={account.holdsCents} hidden={balancesHidden} />}
          {account.interestRateBps !== null && <Typography variant="body2" color="textSecondary">{t.interestRate(formatRate(account.interestRateBps))}</Typography>}
          </>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}
