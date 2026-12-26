// A one-letter shortcut must not fire while the person types, nor under an open dialog or menu
// (the focus stays inside those), nor take a browser shortcut such as Ctrl and L.
export function isPlainKey(event: KeyboardEvent) {
  if (event.metaKey || event.ctrlKey || event.altKey) return false;
  const target = event.target;
  if (!(target instanceof HTMLElement)) return true;
  return !(
    target.isContentEditable ||
    target.closest('input, textarea, select, dialog, [role="dialog"], [role="menu"]')
  );
}
