import FormControl from "@mui/material/FormControl";
import FormControlLabel from "@mui/material/FormControlLabel";
import FormHelperText from "@mui/material/FormHelperText";
import FormLabel from "@mui/material/FormLabel";
import Radio from "@mui/material/Radio";
import RadioGroup from "@mui/material/RadioGroup";
import { ChoiceFieldProps } from "@/types/member";

// One question with a few answers. A radio button can't be marked invalid
// itself, so the group is (data-invalid, useFocusFirstError), and each button
// is described by the error.
export default function ChoiceField({ id, label, value, options, error, onChange }: ChoiceFieldProps) {
  const errorId = `${id}-error`;
  return (
    <FormControl component="fieldset" error={Boolean(error)} data-invalid={error ? "true" : undefined} id={id}>
      <FormLabel component="legend">{label}</FormLabel>
      <RadioGroup name={id} value={value} onChange={({ target }) => onChange(target.value)}>
        {Object.entries(options).map(([choice, text]) => (
          <FormControlLabel
            key={choice}
            value={choice}
            label={text}
            control={<Radio slotProps={{ input: { "aria-describedby": error ? errorId : undefined } }} />}
          />
        ))}
      </RadioGroup>
      {error && <FormHelperText id={errorId} sx={{ mx: 0 }}>{error}</FormHelperText>}
    </FormControl>
  );
}
