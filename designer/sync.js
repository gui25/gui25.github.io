// Reconcile only complete, normalized snapshots. Never replace divergent local work.
export function reconcile(base, local, remote) {
  if (local === remote) return 'equal';
  if (local === base) return 'pull';
  if (remote === base) return 'local';
  return 'conflict';
}
export async function fingerprint(value) {
  if (!value) return null;
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(JSON.stringify(value)),
  );
  return Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join('');
}

export function watchPublished(url, accept, failure) {
  let busy = false,
    etag;
  async function check() {
    if (busy || document.hidden || !navigator.onLine || document.querySelector('dialog[open]'))
      return;
    busy = true;
    try {
      const response = await fetch(url, {
        cache: 'no-store',
        mode: 'same-origin',
        redirect: 'error',
        headers: etag ? { 'If-None-Match': etag } : {},
        signal: AbortSignal.timeout(15000),
      });
      if (response.status === 304) return;
      if (!response.ok) throw Error();
      if (await accept(await response.json())) etag = response.headers.get('etag');
    } catch {
      failure();
    } finally {
      busy = false;
    }
  }
  window.addEventListener('online', check);
  window.addEventListener('focus', check);
  document.addEventListener('visibilitychange', check);
  setInterval(check, 60000);
  return check;
}

// Only the protected Studio build opts in. Requests cannot target a third-party origin.
export async function studioRequest(action, revision, data) {
  const write = action !== 'read';
  const headers = { 'x-profolio': 'studio' };
  const options = {
    headers,
    cache: 'no-store',
    mode: 'same-origin',
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
  };
  if (write) {
    options.method = 'POST';
    headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify({ action, revision, data });
    if (new Blob([options.body]).size > 4000000) throw Error('413');
  } else if (revision) headers['x-revision'] = revision;
  const response = await fetch('/api/studio', options);
  if (!response.ok) {
    const error = Error(String(response.status));
    error.code = (await response.json().catch(() => null))?.error;
    throw error;
  }
  return response.json();
}
