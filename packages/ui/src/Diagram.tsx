import { useId } from 'react';
import { layoutDiagram, parseDiagram } from './diagram-layout.ts';

export function Diagram({ source, caption }: { source: string; caption: string }) {
  const arrowId = useId();
  const diagram = parseDiagram(source);
  if (!diagram.nodes.length) {
    return (
      <p className="hint">
        Add a line such as <span className="pc-mono">client -&gt; api</span> to draw.
      </p>
    );
  }

  const { boxes, arrows, boxWidth, boxHeight, width, height } = layoutDiagram(diagram);
  const steps = diagram.edges.map(([from, to]) => `${from} to ${to}`).join(', ') || diagram.nodes.join(', ');
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      role="img"
      aria-label={caption ? `${caption}: ${steps}` : steps}
    >
      <defs>
        <marker id={arrowId} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path className="arrow" d="M0 0L10 5L0 10z" />
        </marker>
      </defs>
      {arrows.map((path, i) => (
        <path key={i} className="edge" markerEnd={`url(#${arrowId})`} d={path} />
      ))}
      {boxes.map((box) => (
        <g key={box.name}>
          <title>{box.name}</title>
          <rect
            className={diagram.highlighted.has(box.name) ? 'node node--hl' : 'node'}
            x={box.x}
            y={box.y}
            width={boxWidth}
            height={boxHeight}
            rx={6}
          />
          <text x={box.x + boxWidth / 2} y={box.y + 19} textAnchor="middle">
            {box.label}
          </text>
        </g>
      ))}
    </svg>
  );
}
