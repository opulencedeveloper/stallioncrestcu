import PhotoCameraRounded from "@mui/icons-material/PhotoCameraRounded";
import UploadFileRounded from "@mui/icons-material/UploadFileRounded";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import FormHelperText from "@mui/material/FormHelperText";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { ChangeEvent, useSyncExternalStore } from "react";
import { depositContent as t } from "@/resources/check-deposits";
import { CheckImageSide } from "@/utils/enum";

const COARSE = "(pointer: coarse)";
// Strings: in sx a number 1 means 100%.
const VISUALLY_HIDDEN = { position: "absolute", width: "1px", height: "1px", overflow: "hidden", clip: "rect(0 0 0 0)", clipPath: "inset(50%)", whiteSpace: "nowrap", bottom: 0, left: 0 } as const;
const subscribe = (onChange: () => void) => {
  const query = window.matchMedia(COARSE);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};

interface PhotoFieldProps {
  side: CheckImageSide;
  preview: string | undefined;
  hasImage: boolean;
  error: string | undefined;
  isUploading: boolean;
  isDisabled: boolean;
  onChoose: (side: CheckImageSide, file: File | undefined) => void;
}

// One side of the check: "Take a photo" on phones, "Choose a file"
// elsewhere, then a preview with its accessible name (design.md, Phase 5B).
export default function PhotoField({ side, preview, hasImage, error, isUploading, isDisabled, onChoose }: PhotoFieldProps) {
  const isPhone = useSyncExternalStore(subscribe, () => window.matchMedia(COARSE).matches, () => false);
  const id = `deposit-${side === CheckImageSide.Front ? "frontImageId" : "backImageId"}`;
  const label = t.sides[side];
  return (
    <Stack spacing={1} component="fieldset" sx={{ border: 0, m: 0, p: 0, minWidth: 0 }}>
      <Typography component="legend" sx={{ fontWeight: 600, p: 0 }}>{label}</Typography>
      {hasImage && preview && (
        <Box component="img" src={preview} alt={t.preview(label)} data-testid={`${side}-preview`} sx={{ display: "block", width: "100%", maxWidth: 360, height: "auto", border: 1, borderColor: "outlineVariant", borderRadius: 1 }} />
      )}
      <Button
        component="label"
        // The input inside takes the focus: one stop, read with its name.
        // The label is only what is pressed, not a second control.
        tabIndex={-1}
        role={undefined}
        variant={hasImage ? "text" : "outlined"}
        startIcon={isPhone ? <PhotoCameraRounded /> : <UploadFileRounded />}
        disabled={isDisabled}
        sx={{ alignSelf: "flex-start", "&:focus-within": { outline: "3px solid", outlineColor: "secondary.main", outlineOffset: 2 } }}
        data-testid={`${side}-choose`}
      >
        {isUploading ? t.uploading : hasImage ? t.replace : isPhone ? t.takePhoto : t.chooseFile}
        <Box
          component="input"
          type="file"
          id={id}
          sx={VISUALLY_HIDDEN}
          {...{ accept: "image/jpeg,image/png", capture: "environment" }}
          aria-label={`${label}: ${isPhone ? t.takePhoto : t.chooseFile}`}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          data-testid={`${side}-input`}
          onChange={(event: ChangeEvent<HTMLInputElement>) => {
            onChoose(side, event.target.files?.[0]);
            // The same file can be chosen again after an error.
            event.target.value = "";
          }}
        />
      </Button>
      {error && <FormHelperText id={`${id}-error`} error>{error}</FormHelperText>}
    </Stack>
  );
}
