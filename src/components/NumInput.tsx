import { useEffect, useRef, useState } from 'react';

/** Getalveld dat ook een komma accepteert en tijdens het typen niets wegpoetst. */
export function NumInput({ value, onChange, placeholder, decimal = true, ...rest }: {
  value: number | null | undefined;
  onChange: (v: number | null) => void;
  placeholder?: string;
  decimal?: boolean;
  'aria-label'?: string;
  className?: string;
}) {
  const show = (v: number | null | undefined) => (v == null ? '' : String(v).replace('.', ','));
  const [text, setText] = useState(show(value));
  // Past de pagina de waarde aan tijdens het typen (leeg → minimaal 1), dan blijft de tekst
  // staan tot je het veld verlaat. Anders wordt "3 wissen, 4 typen" ineens 14.
  const typing = useRef(false);
  useEffect(() => {
    if (typing.current) return;
    const parsed = text === '' ? null : Number(text.replace(',', '.'));
    if (parsed !== value) setText(show(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  useEffect(() => { typing.current = false; });
  return (
    <input
      {...rest}
      type="text"
      inputMode={decimal ? 'decimal' : 'numeric'}
      enterKeyHint="next"
      value={text}
      placeholder={placeholder}
      onFocus={(e) => e.target.select()}
      onBlur={() => setText(show(value))}
      onChange={(e) => {
        const t = e.target.value.replace(decimal ? /[^0-9.,]/g : /[^0-9]/g, '');
        typing.current = true;
        setText(t);
        if (t === '') return onChange(null);
        const n = Number(t.replace(',', '.'));
        if (Number.isFinite(n)) onChange(n);
      }}
    />
  );
}
