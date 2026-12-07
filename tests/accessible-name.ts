// The name a control gets from the elements aria-labelledby points at, or else
// from aria-label (aria-labelledby wins, as in the accessible-name rules);
// enough of those rules for the app's controls.
export const accessibleName = (element: Element | null | undefined): string | null => {
  if (!element) return null;
  const ids = element.getAttribute("aria-labelledby");
  if (ids)
    return ids
      .split(/\s+/)
      .map((id) => element.ownerDocument.getElementById(id)?.textContent ?? "")
      .join(" ");
  return element.getAttribute("aria-label");
};
