// The name a control gets from aria-label or the elements aria-labelledby
// points at; enough of the accessible-name rules for the app's controls.
export const accessibleName = (element: Element | null | undefined): string | null => {
  if (!element) return null;
  const label = element.getAttribute("aria-label");
  if (label !== null) return label;
  const ids = element.getAttribute("aria-labelledby");
  if (!ids) return null;
  return ids
    .split(/\s+/)
    .map((id) => element.ownerDocument.getElementById(id)?.textContent ?? "")
    .join(" ");
};
