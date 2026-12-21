// Moves the focus to the first field with an error, so a keyboard user does not search for it.
export function focusField(form: HTMLFormElement, name: string) {
  const field = form.elements.namedItem(name);
  if (field instanceof HTMLElement) field.focus();
}
