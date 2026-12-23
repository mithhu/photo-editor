/**
 * Tell screen readers about something that happened, without moving focus.
 * The region is in index.html, outside #root, so it still works while a dialog
 * makes the rest of the page inert.
 */
export function announce(message: string): void {
  const region = document.getElementById('announcements')
  if (!region) return
  // The same words twice in a row are only read again if the text changes
  region.textContent = region.textContent === message ? `${message}\u00a0` : message
}
