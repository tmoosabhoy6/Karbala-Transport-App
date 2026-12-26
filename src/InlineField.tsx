import { useEffect, useRef, type InputHTMLAttributes } from 'react';

/** Keep partial time entries and text intact through refreshes and late save replies. */
export function InlineField({ value, save, ...props }: InputHTMLAttributes<HTMLInputElement> & {
  value: string; save: (value: string) => Promise<boolean>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const dirty = useRef(false);
  useEffect(() => {
    const field = input.current;
    if (field && !dirty.current && field !== document.activeElement) field.value = value;
  }, [value]);
  return <input {...props} ref={input} defaultValue={value}
    onChange={() => { dirty.current = true; }}
    onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
    onBlur={async e => {
      const field = e.currentTarget;
      if (!dirty.current) { field.value = value; return; }
      const sent = field.value;
      if (sent.trim() !== value && !await save(sent.trim())) return;
      if (field.value === sent && field !== document.activeElement) {
        dirty.current = false;
        field.value = sent.trim();
      }
    }} />;
}
