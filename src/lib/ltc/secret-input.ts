// Attributes for fields and blocks that hold a recovery phrase or private key.

/** Tells browser password managers not to offer to save or fill this field. */
export const NO_PASSWORD_MANAGER = {
  "data-1p-ignore": "true",
  "data-lpignore": "true",
  "data-bwignore": "true",
  "data-form-type": "other",
} as const;

/** Keeps a block out of the published site's visit recordings and click capture. */
export const NEVER_RECORD = {
  "data-private": "true",
  "data-lov-no-capture": "true",
} as const;
