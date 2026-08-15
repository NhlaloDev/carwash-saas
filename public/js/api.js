const TOKEN_KEY = 'sparkbay.token';

export const session = {
  get token() { return localStorage.getItem(TOKEN_KEY); },
  set token(value) {
    if (value) localStorage.setItem(TOKEN_KEY, value);
    else localStorage.removeItem(TOKEN_KEY);
  },
  user: null,
  branch: null,
  settings: { currency: 'R', locale: 'en-ZA' }
};

let onUnauthorised = () => {};
export function handleUnauthorised(fn) { onUnauthorised = fn; }

async function request(method, path, { body, query } = {}) {
  const url = new URL(`/api${path}`, location.origin);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, value);
    }
  }

  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (session.token) headers.Authorization = `Bearer ${session.token}`;

  const response = await fetch(url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });

  if (response.status === 401) {
    session.token = null;
    onUnauthorised();
    throw new Error('Your session has expired. Sign in again.');
  }

  const type = response.headers.get('content-type') || '';
  if (!type.includes('application/json')) {
    if (!response.ok) throw new Error(`Request failed (${response.status})`);
    return response.text();
  }

  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Something went wrong.');
  return data;
}

export const api = {
  get: (path, query) => request('GET', path, { query }),
  post: (path, body) => request('POST', path, { body }),
  patch: (path, body) => request('PATCH', path, { body }),
  del: (path) => request('DELETE', path),

  /** CSV downloads need the token on the request, so fetch then save a blob. */
  async download(path, query, filename) {
    const url = new URL(`/api${path}`, location.origin);
    for (const [key, value] of Object.entries(query || {})) {
      if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, value);
    }
    const response = await fetch(url, { headers: { Authorization: `Bearer ${session.token}` } });
    if (!response.ok) throw new Error('Could not build that export.');
    const blob = await response.blob();
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 4000);
  }
};

export default api;
