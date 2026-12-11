import symbolURL from '../assets/symbol.svg';

interface TopBarProps {
  /** The schema the API exposes, which Studio edits. */
  readonly schema: string;
}

/** The top bar of the self-hosted image. */
export function TopBar({ schema }: TopBarProps) {
  return (
    <header className="studio-top-bar">
      <span className="studio-brand">
        <img src={symbolURL} alt="" width="28" height="28" />
        Baseveo Studio
      </span>
      <span className="studio-project">
        <span className="studio-muted">schema</span>
        <code>{schema}</code>
      </span>
      <span className="studio-badge">Self-hosted</span>
    </header>
  );
}
