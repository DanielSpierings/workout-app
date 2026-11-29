import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';

/**
 * Paneel dat van onderen inschuift. Sluiten speelt eerst de animatie af.
 * Net als in iOS veeg je het paneel omlaag (aan de greep of de kop) om het te sluiten.
 */
export function Sheet({ title, onClose, children, actions }: { title: string; onClose: () => void; children: ReactNode; actions?: ReactNode }) {
  const [closing, setClosing] = useState(false);
  const sheet = useRef<HTMLDivElement>(null);
  const overlay = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; t: number; dy: number; v: number } | null>(null);

  const close = () => {
    if (closing) return;
    setClosing(true);
    setTimeout(onClose, 220);
  };
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      removeEventListener('keydown', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setOffset = (dy: number) => {
    const el = sheet.current;
    if (!el) return;
    el.style.transform = dy ? `translateY(${dy}px)` : '';
    // De achtergrond wordt lichter naarmate je verder veegt.
    overlay.current?.style.setProperty('--dim', String(Math.max(0, Math.min(1, 1 - dy / el.offsetHeight))));
  };

  const onDown = (e: ReactPointerEvent) => {
    if ((e.target as HTMLElement).closest('button, a, input, select, textarea')) return;
    drag.current = { y: e.clientY, t: e.timeStamp, dy: 0, v: 0 };
    sheet.current?.classList.add('dragging');
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onMove = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const raw = e.clientY - d.y;
    // Omhoog trekken geeft weerstand, zoals een elastiek.
    const dy = raw > 0 ? raw : raw / 4;
    const dt = Math.max(1, e.timeStamp - d.t);
    d.v = (dy - d.dy) / dt;
    d.dy = dy;
    d.t = e.timeStamp;
    setOffset(dy);
  };
  const onUp = () => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    sheet.current?.classList.remove('dragging');
    const height = sheet.current?.offsetHeight ?? 600;
    if (d.dy > Math.min(140, height * 0.3) || (d.v > 0.6 && d.dy > 20)) close();
    else setOffset(0);
  };

  return (
    <div ref={overlay} className={`overlay ${closing ? 'closing' : ''}`} onClick={close}>
      <div ref={sheet} className="sheet" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-drag" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
          <div className="sheet-grip" />
          <div className="sheet-head">
            <button className="btn ghost" onClick={close}>Sluiten</button>
            <h3 className="truncate">{title}</h3>
            <div className="sheet-actions">{actions}</div>
          </div>
        </div>
        <div className="body">{children}</div>
      </div>
    </div>
  );
}
