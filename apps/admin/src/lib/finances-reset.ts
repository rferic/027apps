/** Shared confirmation rule for clearing a group's imported data. */
export function resetConfirmationMatches(groupName: string, typed: string): boolean {
  const expected = groupName.trim();
  return expected !== "" && typed.trim() === expected;
}

/** Replaces the count placeholders of the localized reset success notice. */
export function resetSuccessNotice(
  template: string,
  deleted: { movements: number; imports: number },
): string {
  return template
    .replace("{movements}", String(deleted.movements))
    .replace("{imports}", String(deleted.imports));
}
