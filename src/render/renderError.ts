/** Why a photo could not be rendered. The message is meant for the user. */
export class RenderError extends Error {
  /** True when the same photo may work at a smaller size */
  readonly smallerHelps: boolean

  constructor(message: string, smallerHelps: boolean) {
    super(message)
    this.smallerHelps = smallerHelps
  }
}
