const LINK = 'underline underline-offset-2 hover:text-zinc-200'

/** The AGPL asks a web app to offer its users the source code, so these links must stay visible. */
export function SourceLinks({ className = '' }: { className?: string }): React.JSX.Element {
  return (
    <p className={`text-xs text-zinc-400 ${className}`}>
      Free software (AGPL-3.0){' · '}
      <a className={LINK} href="https://github.com/mithhu/photo-editor" target="_blank" rel="noopener noreferrer">Source code</a>
      {' · '}
      <a className={LINK} href="/THIRD-PARTY-NOTICES.txt" target="_blank" rel="noopener noreferrer">Third-party licences</a>
    </p>
  )
}
