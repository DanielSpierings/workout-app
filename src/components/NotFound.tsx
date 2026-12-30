import { go } from '../router';

/** Voor een link naar iets dat niet (meer) bestaat. */
export function NotFound({ what, to }: { what: string; to: string }) {
  return (
    <>
      <header className="page"><button className="btn ghost" onClick={() => go(to)}>‹ Terug</button></header>
      <div className="empty">{what} niet gevonden.</div>
    </>
  );
}
