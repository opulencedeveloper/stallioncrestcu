// Characters that aren't text: control characters and line breaks, marks
// that turn the reading direction around (they could make one amount look
// like another), and invisible ones.
export const NOT_PLAIN_TEXT = /[\p{Cc}\p{Zl}\p{Zp}\p{Cs}؜​‎‏‪-‮⁠-⁩﻿]/u;
