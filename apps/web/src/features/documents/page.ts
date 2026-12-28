import type { DocumentSummary } from '@cadence/contracts';

/** Reads another document of the same folder. */
export type ReadSibling = (document: DocumentSummary) => Promise<string>;

export interface ConsoleLine {
  level: 'log' | 'warn' | 'error';
  text: string;
}

export const maxConsoleLines = 200;

/** The document of the same folder that an address in a page means, such as "style.css" or "./style.css?v=2". */
export function siblingFor(address: string | null, siblings: readonly DocumentSummary[]): DocumentSummary | undefined {
  const path = (address ?? '').trim().replace(/[?#].*$/, '').replace(/^\.\//, '');
  if (!path || /[/\\]|^[a-z][a-z\d+.-]*:/i.test(path)) return undefined;
  let name = path;
  try {
    name = decodeURIComponent(path);
  } catch {
    // A stray % is part of the name.
  }
  return siblings.find((sibling) => sibling.name.toLowerCase() === name.toLowerCase());
}

/** Runs inside the page, before its own scripts. Sends what they log, up to a limit, to the preview around it. */
const reporter = `(() => {
  let left = ${maxConsoleLines};
  const send = (level, values) => {
    if (left-- <= 0) return;
    const text = values.map((value) => {
      if (typeof value === 'string') return value;
      if (value instanceof Error) return String(value);
      try { return JSON.stringify(value) ?? String(value); } catch { return String(value); }
    }).join(' ');
    parent.postMessage({ cadencePreview: true, level, text: text.slice(0, 5000) }, '*');
  };
  for (const [name, level] of [['log', 'log'], ['info', 'log'], ['debug', 'log'], ['warn', 'warn'], ['error', 'error']]) {
    const original = console[name];
    console[name] = (...values) => { send(level, values); original.apply(console, values); };
  }
  addEventListener('error', (event) => event.message && send('error', [event.message]));
  addEventListener('unhandledrejection', (event) => send('error', ['Unhandled rejection:', event.reason]));
})();`;

// Text inside these tags would end at the first closing tag, also one inside a string.
const insideScript = (code: string) => code.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
const insideStyle = (code: string) => code.replace(/<\/(style)/gi, '<\\/$1');

/** One page with the CSS and JavaScript files of its folder put inside, because a sandboxed page can't load them. */
export async function buildPage(html: string, siblings: readonly DocumentSummary[], read: ReadSibling): Promise<string> {
  const page = new DOMParser().parseFromString(html, 'text/html');
  await Promise.all([
    ...[...page.querySelectorAll('link[rel~=stylesheet i]')].map(async (link) => {
      const file = siblingFor(link.getAttribute('href'), siblings);
      if (!file) return;
      const style = page.createElement('style');
      const media = link.getAttribute('media');
      if (media) style.setAttribute('media', media);
      style.textContent = insideStyle(await read(file));
      link.replaceWith(style);
    }),
    ...[...page.querySelectorAll('script[src]')].map(async (script) => {
      const file = siblingFor(script.getAttribute('src'), siblings);
      if (!file) return;
      script.textContent = insideScript(await read(file));
      script.removeAttribute('src');
      script.removeAttribute('integrity');
    }),
  ]);
  // Only scripts with an address can wait for the page. Those that did go to its end instead, in the same order.
  for (const script of page.querySelectorAll('script[defer]:not([src])')) page.body.append(script);

  const first = page.createElement('script');
  first.textContent = reporter;
  page.head.prepend(first);
  return `<!doctype html>\n${page.documentElement.outerHTML}`;
}

/** Whether a page uses the file, so that the file can be previewed in it. */
export function usesFile(html: string, file: DocumentSummary): boolean {
  const page = new DOMParser().parseFromString(html, 'text/html');
  return [...page.querySelectorAll('link[rel~=stylesheet i], script[src]')].some((element) =>
    siblingFor(element.getAttribute('href') ?? element.getAttribute('src'), [file]),
  );
}

/** For a CSS or JavaScript file that no page uses. */
export const samplePage = (file: DocumentSummary) =>
  file.type === 'css'
    ? `<link rel="stylesheet" href="${encodeURIComponent(file.name)}">
<h1>Heading one</h1><h2>Heading two</h2>
<p>A paragraph with <strong>strong</strong> and <em>emphasised</em> text, and <a href="#">a link</a>.</p>
<ul><li>First item</li><li>Second item</li></ul>
<p><button>Button</button> <input placeholder="Text field"></p>
<table><tr><th>Name</th><th>Value</th></tr><tr><td>One</td><td>1</td></tr></table>`
    : `<body><script src="${encodeURIComponent(file.name)}"></script></body>`;
