import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { visuallyHidden } from "@mui/utils";
import ConsentFields from "@/components/membership/ConsentFields";
import DetailList from "@/components/membership/DetailList";
import { numberRows, workRows } from "@/components/membership/identity-rows";
import { signUpContent as t } from "@/resources/auth";
import { DetailRow, SignUpReviewProps } from "@/types/member";
import { Citizenship, Eligibility, EmploymentStatus } from "@/utils/enum";
import { formatDate } from "@/utils/date";
import { addressLines, isWorking } from "@/utils/membership";
import { addressOf, REVIEW_STEP } from "@/utils/sign-up";

export default function SignUpReview({ onEdit, ...props }: SignUpReviewProps) {
  const { values } = props;
  // An answer can be missing here only after an edit left with Back; it is
  // asked for again when this is sent.
  const rows: DetailRow[][] = [
    [
      { label: t.name, value: `${values.firstName.trim()} ${values.lastName.trim()}` },
      { label: t.dateOfBirth, value: values.dateOfBirth && formatDate(values.dateOfBirth) },
      ...numberRows({ ssnLast4: values.ssn.slice(-4), citizenship: values.citizenship as Citizenship }),
    ],
    [
      { label: t.email, value: values.email.trim() },
      { label: t.phone, value: values.phone.trim() },
      { label: t.address, value: addressLines(addressOf(values)).map((line) => <Box component="span" key={line} sx={{ display: "block" }}>{line}</Box>) },
    ],
    workRows({
      employmentStatus: values.employmentStatus as EmploymentStatus,
      occupation: isWorking(values.employmentStatus) ? values.occupation.trim() : null,
      eligibility: values.eligibility as Eligibility,
    }),
    [{ label: t.password, value: t.passwordSet }],
  ];
  return (
    <>
      {t.steps.slice(0, REVIEW_STEP).map((title, step) => (
        <Box component="section" key={title} aria-labelledby={`sign-up-review-${step}`} data-testid={`review-${step + 1}`}>
          <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", gap: 1, mb: 1 }}>
            <Typography component="h3" variant="h6" id={`sign-up-review-${step}`} sx={{ minWidth: 0 }}>
              {title}
            </Typography>
            <Button variant="text" onClick={() => onEdit(step)}>
              {t.edit}
              <Box component="span" sx={visuallyHidden}>{` ${title.toLowerCase()}`}</Box>
            </Button>
          </Stack>
          <DetailList rows={rows[step]} />
        </Box>
      ))}
      <ConsentFields idPrefix="sign-up" {...props} />
    </>
  );
}
