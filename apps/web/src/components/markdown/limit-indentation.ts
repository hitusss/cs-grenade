// Lexical renders nested lists recursively, so thousands of levels overflow the call stack:
// https://github.com/facebook/lexical/blob/v0.54.0/packages/lexical/src/LexicalReconciler.ts
const excessIndentation = /^([^\S\n]{40})[^\S\n]+/gm;

export const limitIndentation = (markdown: string) => markdown.replace(excessIndentation, "$1");
