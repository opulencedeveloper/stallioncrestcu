"use client";

import ExpandLessRounded from "@mui/icons-material/ExpandLessRounded";
import ExpandMoreRounded from "@mui/icons-material/ExpandMoreRounded";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import FormControlLabel from "@mui/material/FormControlLabel";
import FormHelperText from "@mui/material/FormHelperText";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useState } from "react";
import { identityContent as t } from "@/resources/membership";
import { IdentityFieldsProps } from "@/types/member";

export default function ConsentFields({ idPrefix, values, errors, onChange }: IdentityFieldsProps) {
  const [isOpen, setIsOpen] = useState(false);
  const consent = (field: "acceptTerms" | "acceptElectronicDocuments") => {
    const id = `${idPrefix}-${field}`;
    const error = errors[field];
    return (
      <Box>
        <FormControlLabel
          control={
            <Checkbox
              id={id}
              checked={values[field]}
              onChange={({ target }) => onChange({ [field]: target.checked })}
              slotProps={{ input: { "aria-invalid": Boolean(error), "aria-describedby": error ? `${id}-error` : undefined } }}
            />
          }
          label={t[field]}
          sx={{ alignItems: "flex-start", "& .MuiFormControlLabel-label": { pt: 1.25 } }}
        />
        {error && (
          <FormHelperText id={`${id}-error`} error>
            {error}
          </FormHelperText>
        )}
      </Box>
    );
  };
  return (
    <Stack spacing={1}>
      {consent("acceptTerms")}
      {consent("acceptElectronicDocuments")}
      <Button
        variant="text"
        onClick={() => setIsOpen((open) => !open)}
        aria-expanded={isOpen}
        aria-controls={`${idPrefix}-consent-text`}
        endIcon={isOpen ? <ExpandLessRounded /> : <ExpandMoreRounded />}
        sx={{ alignSelf: "flex-start" }}
      >
        {t.consentToggle}
      </Button>
      <Stack id={`${idPrefix}-consent-text`} spacing={1} hidden={!isOpen} sx={{ display: isOpen ? "flex" : "none", pl: 1 }}>
        {t.consent.map((paragraph) => (
          <Typography key={paragraph} color="textSecondary">{paragraph}</Typography>
        ))}
      </Stack>
    </Stack>
  );
}
