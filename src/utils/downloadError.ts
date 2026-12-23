/** For AI tools, which are downloaded when they are first used. `tool` starts the sentence. */
export function downloadError(tool: string, cause: unknown): Error {
  const message = navigator.onLine === false
    ? `${tool} needs an internet connection the first time you use it. You are offline now.`
    // After an update, files of the version in an old tab can be gone
    : `${tool} could not be downloaded. Check your connection and try again. If that doesn’t help, reload the page.`
  return new Error(message, { cause })
}
