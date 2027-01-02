export const invalidOf = (meta: { readonly isTouched: boolean; readonly isValid: boolean }) =>
  meta.isTouched && !meta.isValid;
