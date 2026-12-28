const encoder = new TextEncoder();

const crcTable = Uint32Array.from({ length: 256 }, (_, byte) => {
  let value = byte;
  for (let bit = 0; bit < 8; bit++) {
    value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
  }
  return value;
});

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}

// Archive paths are fixed by the exporter, never derived from project names.
function zip(entries) {
  const files = [];
  const directory = [];
  let offset = 0;
  let directorySize = 0;
  for (const [path, content] of entries) {
    const name = encoder.encode(path);
    const page = encoder.encode(content);
    const local = new DataView(new ArrayBuffer(30));
    const central = new DataView(new ArrayBuffer(46));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // UTF-8
    local.setUint16(12, 0x0021, true); // 1980-01-01, deterministic DOS date
    local.setUint32(14, crc32(page), true);
    local.setUint32(18, page.length, true);
    local.setUint32(22, page.length, true);
    local.setUint16(26, name.length, true);

    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    // Version needed through extra-field length are identical in both headers.
    new Uint8Array(central.buffer).set(new Uint8Array(local.buffer, 4), 6);
    central.setUint32(42, offset, true);
    files.push(local, name, page);
    directory.push(central, name);
    offset += local.byteLength + name.length + page.length;
    directorySize += central.byteLength + name.length;
    if (offset + directorySize >= 0xffffffff)
      throw new RangeError('Archive exceeds the ZIP32 size limit');
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, directorySize, true);
  end.setUint32(16, offset, true);
  return new Blob([...files, ...directory, end], { type: 'application/zip' });
}

function pageEntry(html) {
  if (typeof html !== 'string' || !html.trim())
    throw new TypeError('Expected a nonempty HTML string');
  return ['index.html', html];
}

export function zipSite(html) {
  return zip([pageEntry(html)]);
}

const assets = [
  'index.html',
  'app.js',
  'state.js',
  'publish.js',
  'render.js',
  'sync.js',
  'style.css',
];

// The caller must supply only public content. Never read the local draft for this archive.
export async function zipEditable(html, publicModel) {
  const page = pageEntry(html);
  if (!publicModel || typeof publicModel !== 'object' || Array.isArray(publicModel))
    throw new TypeError('Expected a public portfolio object');
  const model = JSON.stringify(publicModel);
  const editor = await Promise.all(
    assets.map(async (path) => {
      const response = await fetch(new URL(path, import.meta.url), {
        mode: 'same-origin',
        redirect: 'error',
      });
      if (!response.ok) throw new Error('Could not fetch designer/' + path);
      let source = await response.text();
      if (path === 'index.html')
        source = source.replace(' data-cloud="true"', '').replace(' data-local-studio="true"', '');
      if (path === 'index.html' && !/<html [^>]*data-published=/.test(source))
        source = source.replace('<html ', '<html data-published="true" ');
      if (path === 'style.css')
        source = source.replace(/@font-face\s*\{[^}]*\.\.\/fonts\/[^}]*\}/gi, '');
      if (!source.trim() || (path !== 'index.html' && /^\s*</.test(source)))
        throw new Error('Missing designer/' + path);
      return ['designer/' + path, source];
    }),
  );
  return zip([page, ...editor, ['designer/published.json', model]]);
}

export function backup(data) {
  return new Blob([JSON.stringify(data)], { type: 'application/json' });
}

export function download(blob, filename) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  try {
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    // Give browsers time to start reading the URL after the synthetic click.
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
}
