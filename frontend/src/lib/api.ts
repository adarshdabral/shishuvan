import { validateApiBaseUrl } from './apiConfig.mjs';

export const API_URL = validateApiBaseUrl(process.env.NEXT_PUBLIC_API_URL);
export const API_ORIGIN = API_URL.startsWith('http') ? API_URL.replace(/\/api\/?$/, '') : '';

type Options = RequestInit & { json?: any; _retry?: boolean };

let refreshPromise: Promise<boolean> | null = null;

async function refreshSession(): Promise<boolean> {
  if (!refreshPromise) {
    refreshPromise = fetch(`${API_URL}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
    })
      .then((res) => res.ok)
      .catch(() => false)
      .finally(() => { refreshPromise = null; });
  }
  return refreshPromise;
}

function shouldAttemptRefresh(path: string) {
  // /auth/me is the session-restore probe: if the access token expired but the
  // refresh token is still valid, allow one refresh+retry so sessions persist.
  // Never refresh the refresh/login/register/logout endpoints themselves.
  if (path === '/auth/me') return true;
  return !path.startsWith('/auth/');
}

export async function api<T = any>(path: string, options: Options = {}): Promise<T> {
  const { json, headers, _retry, ...rest } = options;
  const res = await fetch(`${API_URL}${path}`, {
    ...rest,
    credentials: 'include',
    headers: {
      ...(json !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(headers || {}),
    },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && !_retry && shouldAttemptRefresh(path)) {
      const refreshed = await refreshSession();
      if (refreshed) return api<T>(path, { ...options, _retry: true });
    }
    const err: any = new Error(data?.message || 'Request failed');
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data as T;
}

async function uploadFormData<T>(path: string, formData: FormData): Promise<T> {
  const request = () => fetch(`${API_URL}${path}`, {
    method: 'POST',
    credentials: 'include',
    body: formData,
  });
  let res = await request();
  if (res.status === 401 && shouldAttemptRefresh(path)) {
    const refreshed = await refreshSession();
    if (refreshed) res = await request();
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err: any = new Error(data?.message || 'Upload failed');
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data as T;
}

export async function uploadFile<T = any>(path: string, file: File, fieldName = 'file'): Promise<T> {
  const formData = new FormData();
  formData.append(fieldName, file);
  return uploadFormData<T>(path, formData);
}

export async function uploadFiles<T = any>(path: string, files: File[], fieldName = 'files'): Promise<T> {
  const formData = new FormData();
  files.forEach(file => formData.append(fieldName, file));
  return uploadFormData<T>(path, formData);
}

// XHR variant exposes real upload progress for admin quick-upload controls.
export function uploadFilesWithProgress<T = any>(
  path: string,
  files: File[],
  onProgress?: (percent: number) => void,
  fieldName = 'files',
): Promise<T> {
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    files.forEach(file => formData.append(fieldName, file));
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_URL}${path}`);
    xhr.withCredentials = true;
    if (xhr.upload && onProgress) {
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
      };
    }
    xhr.onload = () => {
      let data: any = {};
      try { data = JSON.parse(xhr.responseText); } catch { /* non-JSON response */ }
      if (xhr.status === 401 && shouldAttemptRefresh(path)) {
        refreshSession().then(() => uploadFiles<T>(path, files, fieldName)).then(resolve, reject);
        return;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        resolve(data as T);
      } else {
        const err: any = new Error(data?.message || 'Upload failed');
        err.status = xhr.status;
        err.data = data;
        reject(err);
      }
    };
    xhr.onerror = () => reject(new Error('Upload failed. Check your connection and try again.'));
    xhr.send(formData);
  });
}

export function formatINR(value: number) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(value || 0);
}
