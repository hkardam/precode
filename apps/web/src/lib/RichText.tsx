import { mentionPattern } from '@cadence/contracts';

const special = new RegExp(`(\`[^\`]+\`|${mentionPattern})`);

/** Plain text with paragraphs, `code` and @mentions. Never treats what people type as HTML. */
export function RichText({ text }: { text: string }) {
  const paragraphs = text.trim().split(/\n{2,}/);
  return (
    <>
      {paragraphs.map((paragraph, i) => (
        <p key={i} className="rich">
          {paragraph.split(special).map((part, j) => {
            if (part.length > 2 && part.startsWith('`') && part.endsWith('`')) {
              return (
                <code key={j} className="pc-mono">
                  {part.slice(1, -1)}
                </code>
              );
            }
            if (/^@\w+$/.test(part)) {
              return (
                <span key={j} className="mention">
                  {part}
                </span>
              );
            }
            return part;
          })}
        </p>
      ))}
    </>
  );
}
