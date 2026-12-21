import ChoiceField from "@/components/membership/ChoiceField";
import SsnField from "@/components/membership/SsnField";
import { citizenshipNames, identityContent as t } from "@/resources/membership";
import { IdentityFieldsProps } from "@/types/member";
import { Citizenship } from "@/utils/enum";

export default function IdentityNumberFields({ idPrefix, values, errors, onChange }: IdentityFieldsProps) {
  return (
    <>
      <SsnField id={`${idPrefix}-ssn`} value={values.ssn} error={errors.ssn} onChange={(ssn) => onChange({ ssn })} />
      <ChoiceField
        id={`${idPrefix}-citizenship`}
        label={t.citizenship}
        value={values.citizenship}
        options={citizenshipNames}
        error={errors.citizenship}
        onChange={(citizenship) => onChange({ citizenship: citizenship as Citizenship })}
      />
    </>
  );
}
