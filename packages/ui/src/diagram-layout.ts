/**
 * Diagrams are written as text, one arrow per line: "client -> api -> store".
 * A leading * marks a key step. This turns that text into positions for drawing.
 */
export interface ParsedDiagram {
  nodes: string[];
  edges: [from: string, to: string][];
  highlighted: Set<string>;
}

export function parseDiagram(source: string): ParsedDiagram {
  const nodes = new Set<string>();
  const highlighted = new Set<string>();
  const edges: [string, string][] = [];

  for (const line of source.split('\n')) {
    const names = line
      .split('->')
      .map((part) => {
        const isKey = part.trim().startsWith('*');
        const name = part.trim().replace(/^\*/, '').trim();
        if (isKey && name) highlighted.add(name);
        return name;
      })
      .filter(Boolean);
    names.forEach((name) => nodes.add(name));
    for (let i = 1; i < names.length; i++) edges.push([names[i - 1]!, names[i]!]);
  }
  return { nodes: [...nodes], edges, highlighted };
}

/** Each step's column: how many arrows it is from a starting point. */
function assignColumns({ nodes, edges }: ParsedDiagram): Map<string, number> {
  const columns = new Map<string, number>();
  const targets = new Set(edges.map(([, to]) => to));
  const visitFrom = (start: string) => {
    columns.set(start, 0);
    const queue = [start];
    for (let name = queue.shift(); name !== undefined; name = queue.shift()) {
      for (const [from, to] of edges) {
        if (from !== name || columns.has(to)) continue;
        columns.set(to, columns.get(name)! + 1);
        queue.push(to);
      }
    }
  };
  for (const name of nodes) if (!targets.has(name) && !columns.has(name)) visitFrom(name);
  for (const name of nodes) if (!columns.has(name)) visitFrom(name); // steps that only appear in loops
  return columns;
}

const boxHeight = 30;
const gapX = 46;
const gapY = 14;

export function layoutDiagram(diagram: ParsedDiagram) {
  const columnOf = assignColumns(diagram);
  const columns: string[][] = [];
  for (const name of diagram.nodes) (columns[columnOf.get(name)!] ??= []).push(name);

  const longest = Math.max(...diagram.nodes.map((name) => name.length));
  const boxWidth = Math.min(170, Math.max(92, longest * 7 + 22));
  const maxLetters = Math.floor((boxWidth - 14) / 6.6);
  const rows = Math.max(...columns.map((column) => column.length));
  const gridHeight = rows * (boxHeight + gapY) - gapY + 4;

  const boxes = new Map(
    columns.flatMap((column, x) =>
      column.map((name, y) => [
        name,
        {
          name,
          label: name.length > maxLetters ? `${name.slice(0, maxLetters - 1)}…` : name,
          x: 4 + x * (boxWidth + gapX),
          y: 4 + y * (boxHeight + gapY) + ((rows - column.length) * (boxHeight + gapY)) / 2,
        },
      ]),
    ),
  );

  let hasReturnArrow = false;
  const arrows = diagram.edges.map(([from, to]) => {
    const a = boxes.get(from)!;
    const b = boxes.get(to)!;
    if (columnOf.get(to)! > columnOf.get(from)!) {
      const [x1, y1, x2, y2] = [a.x + boxWidth, a.y + boxHeight / 2, b.x - 2, b.y + boxHeight / 2];
      const middle = (x1 + x2) / 2;
      return `M${x1} ${y1} C${middle} ${y1} ${middle} ${y2} ${x2} ${y2}`;
    }
    hasReturnArrow = true;
    const [x1, y1, x2, y2] = [a.x + boxWidth / 2, a.y + boxHeight, b.x + boxWidth / 2, b.y + boxHeight + 2];
    return `M${x1} ${y1} C${x1} ${gridHeight + 22} ${x2} ${gridHeight + 22} ${x2} ${y2}`;
  });

  return {
    boxes: [...boxes.values()],
    arrows,
    boxWidth,
    boxHeight,
    width: columns.length * (boxWidth + gapX) - gapX + 8,
    height: gridHeight + (hasReturnArrow ? 30 : 4),
  };
}
