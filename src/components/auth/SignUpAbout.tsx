import Grid from "@mui/material/Grid";
import TextField from "@mui/material/TextField";
import { signUpField } from "@/components/auth/sign-up-field";
import IdentityNumberFields from "@/components/membership/IdentityNumberFields";
import { signUpContent as t } from "@/resources/auth";
import { SignUpStepProps } from "@/types/member";

export default function SignUpAbout(props: SignUpStepProps) {
  const field = signUpField(props);
  return (
    <>
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, sm: 6 }}>
          <TextField {...field("firstName", t.firstName)} autoComplete="off" />
        </Grid>
        <Grid size={{ xs: 12, sm: 6 }}>
          <TextField {...field("lastName", t.lastName)} autoComplete="off" />
        </Grid>
        <Grid size={12}>
          <TextField {...field("dateOfBirth", t.dateOfBirth, t.dateOfBirthHelp)} type="date" slotProps={{ inputLabel: { shrink: true } }} />
        </Grid>
      </Grid>
      <IdentityNumberFields idPrefix="sign-up" {...props} />
    </>
  );
}
