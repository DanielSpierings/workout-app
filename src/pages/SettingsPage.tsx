import { useEffect, useRef, useState } from 'react';
import { db, requestPersistentStorage } from '../db';
import type { Settings, SoundKind, Theme } from '../types';
import { confirmDialog } from '../components/Confirm';
import { ProgramImport } from '../components/ProgramImport';
import { toast } from '../components/Toast';
import { daysSinceBackup, download, exportCsv, importStrong, restoreBackup, saveBackup, type Backup } from '../lib/backup';
import { analyzeProgram, type ProgramAnalysis } from '../lib/programImport';
import { BUILT_IN_PROGRAMS } from '../data/programs';
import { REFERENCES } from '../lib/progression';
import { formatClock, formatDate } from '../lib/format';
import { dayKey } from '../lib/nutrition';
import { playSound, SOUND_LABELS } from '../lib/sound';

export function SettingsPage({ settings }: { settings: Settings }) {
  const strongInput = useRef<HTMLInputElement>(null);
  const backupInput = useRef<HTMLInputElement>(null);
  const programInput = useRef<HTMLInputElement>(null);
  const [analysis, setAnalysis] = useState<ProgramAnalysis | null>(null);
  const [builtIn, setBuiltIn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const set = (p: Partial<Settings>) => db.settings.put({ ...settings, ...p });

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null));
  }, []);

  const onStrong = async (file: File) => {
    setBusy(true);
    try {
      const r = await importStrong(await file.text());
      toast(`${r.added} workouts geïmporteerd${r.duplicates ? `, ${r.duplicates} al aanwezig` : ''}${r.newExercises ? `, ${r.newExercises} nieuwe oefeningen` : ''}.`);
    } catch (e) {
      toast(`Import mislukt: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const onBuiltIn = async (index: number) => {
    setBuiltIn(true);
    setAnalysis(analyzeProgram(BUILT_IN_PROGRAMS[index], await db.exercises.toArray()));
  };

  const onProgram = async (file: File) => {
    try {
      setBuiltIn(false);
      setAnalysis(analyzeProgram(JSON.parse(await file.text()), await db.exercises.toArray()));
    } catch (e) {
      toast(`Programma niet ingelezen: ${e instanceof SyntaxError ? 'geen geldig JSON-bestand' : (e as Error).message}`);
    }
  };

  const onBackup = async (file: File) => {
    try {
      const b = JSON.parse(await file.text()) as Backup;
      if ('schema_version' in b && 'workouts' in b && 'program' in b) {
        setBuiltIn(false);
        setAnalysis(analyzeProgram(b, await db.exercises.toArray()));
        return;
      }
      if (!(await confirmDialog({ title: 'Back-up terugzetten?', message: `Back-up van ${b.exportedAt ? formatDate(Date.parse(b.exportedAt)) : 'onbekende datum'}. Workouts, templates, metingen en instellingen uit de back-up vervangen dezelfde gegevens op dit toestel.`, confirmLabel: 'Terugzetten' }))) return;
      await restoreBackup(b);
      toast('Back-up teruggezet.');
    } catch (e) {
      toast(`Terugzetten mislukt: ${(e as Error).message}`);
    }
  };

  const stamp = dayKey();
  const backupDays = daysSinceBackup(settings.lastBackupAt);

  return (
    <>
      <header className="page"><h1>Instellingen</h1></header>

      <h2>Rust en geluid</h2>
      <div className="card stack">
        <div>
          <label className="lbl">Standaard rust bij compound-oefeningen (squat, bench, rows…)</label>
          <RestChips value={settings.restSeconds} onChange={(v) => set({ restSeconds: v })} />
        </div>
        <div>
          <label className="lbl">Standaard rust bij isolatie-oefeningen (curls, raises…)</label>
          <RestChips value={settings.restIsolationSeconds} onChange={(v) => set({ restIsolationSeconds: v })} />
        </div>
        <p className="small muted" style={{ margin: 0 }}>Een template of je keuze tijdens de workout gaat hier altijd voor.</p>
        <div className="spread">
          <span>Geluid aan het einde van de rust</span>
          <input type="checkbox" checked={settings.sound} onChange={(e) => set({ sound: e.target.checked })} />
        </div>
        <div className="spread">
          <span>Scherm aan tijdens een workout</span>
          <input type="checkbox" checked={settings.keepAwake} onChange={(e) => set({ keepAwake: e.target.checked })} />
        </div>
        {settings.sound && (
          <div>
            <label className="lbl">Geluid (tik om te beluisteren)</label>
            <div className="chips wrap">
              {(Object.keys(SOUND_LABELS) as SoundKind[]).map((k) => (
                <button key={k} className={`chip ${settings.soundKind === k ? 'on' : ''}`} onClick={() => { set({ soundKind: k }); playSound(k); }}>
                  {SOUND_LABELS[k]}
                </button>
              ))}
            </div>
            <p className="small muted" style={{ marginBottom: 0 }}>Je muziek gaat tijdens het geluid even zachter. Met het scherm vergrendeld of de app op de achtergrond speelt iOS geen geluid af; daarom blijft het scherm tijdens een workout standaard aan.</p>
          </div>
        )}
      </div>

      <h2>Weergave</h2>
      <div className="card">
        <div className="chips">
          {([['auto', 'Zoals iPhone'], ['light', 'Licht'], ['dark', 'Donker']] as [Theme, string][]).map(([k, l]) => (
            <button key={k} className={`chip ${settings.theme === k ? 'on' : ''}`} onClick={() => set({ theme: k })}>{l}</button>
          ))}
        </div>
      </div>

      <h2>Progressive overload</h2>
      <div className="card stack">
        <div className="spread">
          <span>Automatisch voorstel bij nieuwe workout</span>
          <input type="checkbox" checked={settings.progressionEnabled} onChange={(e) => set({ progressionEnabled: e.target.checked })} />
        </div>
        <div>
          <label className="lbl">Herhalingen in reserve (RIR) op werksets</label>
          <div className="chips">
            {[0, 1, 2, 3, 4].map((r) => (
              <button key={r} className={`chip ${settings.targetRir === r ? 'on' : ''}`} onClick={() => set({ targetRir: r })}>
                {r} RIR (RPE {10 - r})
              </button>
            ))}
          </div>
        </div>
        <details>
          <summary>Hoe werkt het?</summary>
          <div className="small" style={{ marginTop: 8 }}>
            <p><b>Dubbele progressie.</b> Elke oefening heeft een herhalingsbereik (bv. 8–12). Je houdt hetzelfde gewicht en probeert elke keer één herhaling meer per set. Progressie in herhalingen geeft vergelijkbare winst in spiermassa en kracht als progressie in gewicht (Plotkin et al., 2022).</p>
            <p><b>Gewicht omhoog.</b> Haal je op alle werksets de bovengrens, dan gaat het gewicht ~2,5% (bovenlichaam) of ~5% (onderlichaam) omhoog, minimaal één gewichtsstap. Het doel voor herhalingen op het nieuwe gewicht schat de app via je 1RM (ACSM, 2009: +2–10% zodra je boven het doel uitkomt). Ging het veel makkelijker, dan rekent de app via je geschatte 1RM terug (max. +10%).</p>
            <p><b>Inspanning.</b> Vul optioneel RPE in (10 = niets meer in de tank, 8 = nog 2 herhalingen over). Werksets rond 1–3 RIR geven een goede prikkel met beperkte vermoeidheid (Zourdos et al., 2016; Helms et al., 2016). Was de vorige keer RPE 9,5–10, dan verhoogt de app niet.</p>
            <p><b>Deload.</b> Drie sessies zonder vooruitgang op hetzelfde gewicht, of twee keer onder de ondergrens: ~10% lichter en opnieuw opbouwen. Na meer dan 4 weken pauze start je op ~90%.</p>
            <p><b>Volume.</b> Bij Geschiedenis zie je je werksets per spiergroep per week; ~10 of meer per week geeft meer spiergroei dan minder (Schoenfeld et al., 2017).</p>
            <p><b>Bronnen</b></p>
            <ul>
              {REFERENCES.map((r) => (
                <li key={r.url}><a href={r.url} target="_blank" rel="noreferrer">{r.short}</a>: {r.title}. <i>{r.source}</i>.</li>
              ))}
            </ul>
          </div>
        </details>
      </div>

      <h2>Gegevens</h2>
      <div className="card stack">
        <div>
          <b>Back-up</b>
          <p className="small muted" style={{ margin: '4px 0 8px' }}>
            {backupDays == null ? 'Nog geen back-up bekend.' : `Laatste back-up: ${backupDays === 0 ? 'vandaag' : backupDays === 1 ? 'gisteren' : `${backupDays} dagen geleden`}.`}{' '}
            Bewaar hem buiten de app, bijvoorbeeld via het deelmenu in iCloud.
          </p>
          <div className="row">
            <button className="btn primary grow" onClick={async () => { if (await saveBackup()) toast('Back-up gemaakt.'); }}>Back-up maken</button>
            <button className="btn grow" onClick={() => backupInput.current?.click()}>Terugzetten</button>
            <input ref={backupInput} type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void onBackup(f); }} />
          </div>
        </div>
        <div>
          <b>Importeren uit Strong</b>
          <p className="small muted" style={{ margin: '4px 0 8px' }}>
            In Strong: Profiel → tandwiel → <i>Export Strong Data</i>. Bewaar het CSV-bestand in Bestanden en kies het hier. Opnieuw importeren is veilig: dubbele workouts worden overgeslagen.
          </p>
          <button className="btn block" disabled={busy} onClick={() => strongInput.current?.click()}>{busy ? 'Bezig…' : 'Strong CSV kiezen'}</button>
          <input ref={strongInput} type="file" accept=".csv,text/csv,text/comma-separated-values" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void onStrong(f); }} />
        </div>
        <div>
          <b>Programma importeren</b>
          <p className="small muted" style={{ margin: '4px 0 8px' }}>
            Een trainingsprogramma als JSON-bestand (schema_version 1), bijvoorbeeld gemaakt in Cowork. Elke workout wordt een template, met sets, herhalingen, RPE, rust, opwarmsets en supersets.
          </p>
          {BUILT_IN_PROGRAMS.map((p, i) => (
            <button key={p.program.name} className="btn block" style={{ marginBottom: 8 }} onClick={() => void onBuiltIn(i)}>
              {p.program.name} laden
            </button>
          ))}
          <p className="small muted" style={{ margin: '0 0 8px' }}>
            Ingebouwd programma: bestaande templates met dezelfde naam (bv. Full Body #1) worden bijgewerkt met sets, herhalingen, RPE (vroege en laatste set), rust en alternatieven.
          </p>
          <button className="btn block" onClick={() => programInput.current?.click()}>Programma (JSON) kiezen</button>
          <input ref={programInput} type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void onProgram(f); }} />
        </div>
        <button className="btn block" onClick={async () => download(`workouts-${stamp}.csv`, await exportCsv(), 'text/csv')}>Exporteren als CSV</button>
        <p className="small muted" style={{ margin: 0 }}>
          Alle gegevens staan alleen op dit toestel.{' '}
          {persisted ? 'Permanente opslag is actief.' : (
            <>Maak regelmatig een back-up. <button className="btn ghost small" onClick={async () => setPersisted(await requestPersistentStorage())}>Permanente opslag aanvragen</button></>
          )}
        </p>
      </div>
      <p className="small muted" style={{ textAlign: 'center', marginTop: 24 }}>Workout · versie {__APP_VERSION__}</p>
      {analysis && <ProgramImport analysis={analysis} matchByName={builtIn} onClose={() => setAnalysis(null)} />}
    </>
  );
}

const REST_OPTIONS = [60, 90, 120, 150, 180];

function RestChips({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="chips">
      {REST_OPTIONS.map((s) => (
        <button key={s} className={`chip ${value === s ? 'on' : ''}`} onClick={() => onChange(s)}>{formatClock(s)}</button>
      ))}
    </div>
  );
}
