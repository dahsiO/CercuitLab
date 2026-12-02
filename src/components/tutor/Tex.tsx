/** Rendu KaTeX (formules) et texte mêlé de formules entre « $…$ ». */

import katex from 'katex';
import 'katex/dist/katex.min.css';
import { useMemo } from 'react';

export function Tex({ src, display = false, className }: { src: string; display?: boolean; className?: string }) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(src, { throwOnError: false, displayMode: display, strict: false });
    } catch {
      return src;
    }
  }, [src, display]);
  return <span className={className} dangerouslySetInnerHTML={{ __html: html }} />;
}

/** Texte avec des passages « $…$ » rendus en KaTeX. */
export function Mixed({ text }: { text: string }) {
  const parts = text.split('$');
  return (
    <>
      {parts.map((p, i) => (i % 2 === 1 ? <Tex key={i} src={p} /> : <span key={i}>{p}</span>))}
    </>
  );
}
