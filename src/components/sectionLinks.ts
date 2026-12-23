/** Moves the keyboard to the links above the tools */
export function focusSectionLinks(): void {
  document.querySelector<HTMLElement>('#section-links [tabindex="0"]')?.focus()
}
