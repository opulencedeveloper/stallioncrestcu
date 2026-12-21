import TextField from "@mui/material/TextField";
import ChoiceField from "@/components/membership/ChoiceField";
import { eligibilityNames, employmentNames, identityContent as t } from "@/resources/membership";
import { IdentityFieldsProps } from "@/types/member";
import { Eligibility, EmploymentStatus } from "@/utils/enum";
import { isWorking } from "@/utils/membership";

export default function WorkFields({ idPrefix, values, errors, onChange }: IdentityFieldsProps) {
  return (
    <>
      <ChoiceField
        id={`${idPrefix}-employmentStatus`}
        label={t.employmentStatus}
        value={values.employmentStatus}
        options={employmentNames}
        error={errors.employmentStatus}
        onChange={(status) => onChange({ employmentStatus: status as EmploymentStatus })}
      />
      {isWorking(values.employmentStatus) && (
        <TextField
          id={`${idPrefix}-occupation`}
          label={t.occupation}
          value={values.occupation}
          onChange={({ target }) => onChange({ occupation: target.value })}
          error={Boolean(errors.occupation)}
          helperText={errors.occupation}
          autoComplete="off"
          required
          fullWidth
        />
      )}
      <ChoiceField
        id={`${idPrefix}-eligibility`}
        label={t.eligibility}
        value={values.eligibility}
        options={eligibilityNames}
        error={errors.eligibility}
        onChange={(reason) => onChange({ eligibility: reason as Eligibility })}
      />
    </>
  );
}
