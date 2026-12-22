export const invalidOf = (meta: { isTouched: boolean; isValid: boolean }) =>
  meta.isTouched && !meta.isValid;
