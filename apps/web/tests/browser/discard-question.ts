import { page } from "vite-plus/test/browser";

export const discardQuestion = page.getByRole("alertdialog", { name: "Discard changes?" });
