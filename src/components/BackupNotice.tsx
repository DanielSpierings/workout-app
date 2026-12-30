import { useState } from 'react';
import type { Settings } from '../types';
import { BACKUP_DAYS, daysSinceBackup, saveBackup } from '../lib/backup';
import { toast } from './Toast';

const KEY = 'backup-later';
const LATER_MS = 3 * 86_400_000;

function snoozed(): boolean {
  try {
    return Number(localStorage.getItem(KEY) ?? 0) > Date.now();
  } catch {
    return false;
  }
}

/** Vraagt na twee weken om een nieuwe back-up; "Later" verbergt de vraag drie dagen. */
export function BackupNotice({ settings, hasData }: { settings: Settings; hasData: boolean }) {
  const [hidden, setHidden] = useState(snoozed);
  const days = daysSinceBackup(settings.lastBackupAt);
  if (hidden || !hasData || (days != null && days < BACKUP_DAYS)) return null;
  const later = () => {
    try { localStorage.setItem(KEY, String(Date.now() + LATER_MS)); } catch { /* opslag niet beschikbaar */ }
    setHidden(true);
  };
  return (
    <div className="card" style={{ marginBottom: 8 }}>
      <h3>{days == null ? 'Maak een eerste back-up' : `Laatste back-up is ${days} dagen oud`}</h3>
      <p className="small muted" style={{ margin: '4px 0 12px' }}>Je gegevens staan alleen op dit toestel. Bewaar een kopie, bijvoorbeeld in iCloud.</p>
      <div className="row">
        <button className="btn grow" onClick={later}>Later</button>
        <button className="btn grow" onClick={async () => { if (await saveBackup()) toast('Back-up gemaakt.'); }}>Back-up maken</button>
      </div>
    </div>
  );
}
