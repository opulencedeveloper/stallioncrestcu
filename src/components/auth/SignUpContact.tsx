import Grid from "@mui/material/Grid";
import TextField from "@mui/material/TextField";
import { signUpField } from "@/components/auth/sign-up-field";
import { US_STATE_CODES } from "@/constants/member";
import { signUpContent as t } from "@/resources/auth";
import { SignUpStepProps } from "@/types/member";

export default function SignUpContact(props: SignUpStepProps) {
  const field = signUpField(props);
  return (
    <Grid container spacing={2}>
      <Grid size={12}>
        <TextField {...field("email", t.email, t.emailHelp)} type="email" autoComplete="email" inputMode="email" />
      </Grid>
      <Grid size={12}>
        <TextField {...field("phone", t.phone, t.phoneHelp)} type="tel" autoComplete="off" inputMode="tel" />
      </Grid>
      <Grid size={12}>
        <TextField {...field("address.line1", t.addressLine1)} autoComplete="off" />
      </Grid>
      <Grid size={12}>
        <TextField {...field("address.line2", t.addressLine2, t.addressLine2Help)} required={false} autoComplete="off" />
      </Grid>
      <Grid size={{ xs: 12, sm: 6 }}>
        <TextField {...field("address.city", t.city)} autoComplete="off" />
      </Grid>
      <Grid size={{ xs: 6, sm: 3 }}>
        <TextField {...field("address.state", t.state)} select slotProps={{ select: { native: true }, inputLabel: { shrink: true } }}>
          <option value="" disabled>
            —
          </option>
          {US_STATE_CODES.map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </TextField>
      </Grid>
      <Grid size={{ xs: 6, sm: 3 }}>
        <TextField {...field("address.zip", t.zip)} autoComplete="off" inputMode="numeric" />
      </Grid>
    </Grid>
  );
}
