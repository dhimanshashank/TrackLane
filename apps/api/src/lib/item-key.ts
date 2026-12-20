// TL-42: the workspace prefix and the item's number inside that workspace.
export const toKey = (prefix: string, number: number) => `${prefix}-${number}`;
