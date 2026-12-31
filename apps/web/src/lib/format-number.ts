import { locale } from "./locale";

const number = new Intl.NumberFormat(locale);

export const formatNumber = (value: number): string => number.format(value);
