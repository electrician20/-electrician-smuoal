import { useRef, type TextareaHTMLAttributes } from 'react';
import { DictationButton } from './DictationButton';

/** מחליף את ערך השדה כך ש-onChange הרגיל של React יופעל (כאילו המשתמש הקליד) */
function setNativeValue(el: HTMLTextAreaElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
  setter?.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

/** textarea רגיל עם כפתור הכתבה קולית. הטקסט המתומלל מתווסף בסוף התוכן הקיים */
export function VoiceTextarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const ref = useRef<HTMLTextAreaElement>(null);

  const append = (text: string) => {
    const el = ref.current;
    if (!el) return;
    const current = el.value.trimEnd();
    setNativeValue(el, current ? `${current} ${text}` : text);
    el.focus();
  };

  return (
    <span className="block">
      <textarea ref={ref} {...props} />
      <span className="mt-1 flex justify-end">
        <DictationButton onText={append} disabled={props.disabled || props.readOnly} />
      </span>
    </span>
  );
}
