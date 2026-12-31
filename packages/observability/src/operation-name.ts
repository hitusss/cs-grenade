export type OperationName = `${Capitalize<string>}.${Uncapitalize<string>}`;

const operationName = /^[A-Z][A-Za-z]*\.[a-z][A-Za-z]*$/;

export const isOperationName = (name: string) => operationName.test(name);
