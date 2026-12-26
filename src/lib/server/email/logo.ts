// The logo's mark for the top of every email: the drawing of
// src/components/shared/Logo.tsx, white T and gold coin on the navy band, as
// a 144 × 144 PNG shown at 40 (mail apps don't show SVG). It travels inside
// the email (`cid:`), so opening one asks no server for anything. If the
// logo changes, draw this again.
export const EMAIL_LOGO_ID = "logo";

const PNG = [
  "iVBORw0KGgoAAAANSUhEUgAAAJAAAACQCAMAAADQmBKKAAABcVBMVEUbOmvUpi2Qf0SPfkTWpyzVpi3YqCv////ZqSsgPWnTpi1hY1QeO2tfYlTFnTEqQmbK",
  "oTAlQnGykjizkzhLZIocO2zGnjJZXlZwbE7RpC3v8fVCUV6xkTl4cExEUV1eYVTQpC7HnjFgY1RybU4nQWcpQ2bEnDLJoDAhPWk/T1+1lDdraVDz9fdOZow1",
  "UHzHztpBUF5ccpVSWlg9TmCSobiVpLsePGpIVFxRWVgyTnqYg0FYXVcfPm6UormZhEBme5wsRGYgP26ms8YfPW02S2GUgELJ0dxXXldEXoZUW1j+/v5JVFuN",
  "nLVeYlQ6TGEoRXM5TGGzkzeDlK6ImLKPnraSgEO/x9VGU10oQmYxTXpsgKArSHXSpS1talDW2+TPoy6hiD2WgUJtgaCir8OkizyiiT77+/zWqCukiT3y9PeX",
  "g0E+Tl8iQHCqtshaX1VDXYVoZ1Hr7vI3SmFKVlxqaFHOoy9eYVXh5eu+x9W6xNJSao8GFupmAAAACXBIWXMAAAsTAAALEwEAmpwYAAAB9ElEQVR42u3a6VPT",
  "QADG4bcXbEuh2KogUI4Ctnih3CACinJ5guJ9AJ6g3Jfw18MHhgFJNtuZ7Wax7+9zZvJMdjfJTgIwxhhjjDHG/utKjUcQQQQRRBBBBBFEEEEEEUQQQeca5NTz",
  "d6vDL/cWC32afBvdf3DDKtBhF2bW7QIdkrp+2AUCJj5bBsKfZctAwD3bQHhlGwhfbQMNtlsGQn+NZSAs2AbCWL6g1rJgqjIcrkwGM28LAbo4lRfo9lBEHBcY",
  "aCuA6HUeoJFHJeJUJbMJ7aA76qDNJnGmil7doEu7qqCViHAoUKVb1K0ImgwLx36O657WaqCNL8Klxmeax6xGBdRzTbg2Hdcr+qsC+iQkbekFPVEARS/LQE05",
  "raD3CqCMkNagFXRTAfRNDvquFXTLG5SLyUFXojpBH7xB9cKjWp2g+96gMi9QualP2EdHNHuBqg2D0l6gdLFfIevmkNlVpgCKfjR5H1IA4ZccNAfToHI5aMc4",
  "SP60vxo1DsJ1GWgN5kHxlLsnGfcBhIfbru/UL+AHCB0uu45wH/wBoSrg5IndhV8gPK5wWGBv4B8IieC/e/tQK/wEAb+XToxbbL4T8BkEtDSE6rKRSLYu9LQF",
  "sAAEf//CJIgggggiiCCCCCKIIIIIIogggggiqAhAjDHGGGOsCDoAjFfKd+N/KcwAAAAASUVORK5CYII=",
].join("");

export const emailLogo = { filename: "logo.png", content: PNG, content_type: "image/png", content_id: EMAIL_LOGO_ID } as const;
