import { useEffect, useState } from 'react';

interface ToastAction {
  label: string;
  onClick: () => void;
}

interface Message {
  text: string;
  action?: ToastAction;
}

let push: ((m: Message) => void) | null = null;

/** Korte melding bovenin; optioneel met een actie zoals "Ongedaan maken". */
export function toast(text: string, action?: ToastAction): void {
  push?.({ text, action });
}

export function ToastHost() {
  const [msg, setMsg] = useState<(Message & { id: number }) | null>(null);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    let n = 0;
    push = (m) => {
      setMsg({ ...m, id: ++n });
      setLeaving(false);
      clearTimeout(t);
      t = setTimeout(() => setLeaving(true), m.action ? 5000 : 3500);
    };
    return () => { push = null; clearTimeout(t); };
  }, []);
  if (!msg) return null;
  const dismiss = () => setLeaving(true);
  return (
    <div
      key={msg.id}
      className={`toast ${leaving ? 'leaving' : ''}`}
      role="status"
      onClick={dismiss}
      onAnimationEnd={(e) => { if (leaving && e.animationName === 'toast-out') setMsg(null); }}
    >
      <span className="grow">{msg.text}</span>
      {msg.action && (
        <button
          className="btn ghost small"
          onClick={(e) => {
            e.stopPropagation();
            msg.action!.onClick();
            dismiss();
          }}
        >
          {msg.action.label}
        </button>
      )}
    </div>
  );
}
