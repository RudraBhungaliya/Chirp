export const API = import.meta.env.VITE_API_URL || "";

export class ApiError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.status = status; // 0: the server could not be reached
  }
}

const session = { token: null, onExpired: null };
export const setSession = (next) => Object.assign(session, next);

const parse = (raw) => {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

const fail = (status, body) => {
  if (status === 401 && session.token) session.onExpired?.();
  throw new ApiError(body?.msg || "Something went wrong", status);
};

export const api = async (method, path, body) => {
  const isForm = body instanceof FormData;
  let res;
  try {
    res = await fetch(`${API}/api${path}`, {
      method,
      headers: {
        ...(session.token && { Authorization: `Bearer ${session.token}` }),
        ...(body && !isForm && { "Content-Type": "application/json" }),
      },
      body: isForm ? body : body && JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Can't reach Chirp. Check your connection.");
  }
  const data = parse(await res.text());
  if (!res.ok) fail(res.status, data);
  return data;
};

// fetch() cannot report upload progress, so uploads go through XHR
const transfer = (method, path, body, { onLoaded, signal, type } = {}) =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new ApiError("Cancelled", -1));
    const xhr = new XMLHttpRequest();
    xhr.open(method, `${API}/api${path}`);
    xhr.setRequestHeader("Authorization", `Bearer ${session.token}`);
    if (type) xhr.setRequestHeader("Content-Type", type);
    xhr.upload.onprogress = (e) => onLoaded?.(e.loaded, e.total);
    xhr.onload = () => {
      const data = parse(xhr.responseText);
      if (xhr.status >= 200 && xhr.status < 300) return resolve(data);
      try {
        fail(xhr.status, data);
      } catch (err) {
        reject(err);
      }
    };
    xhr.onerror = () => reject(new ApiError("Can't reach Chirp. Check your connection."));
    xhr.onabort = () => reject(new ApiError("Cancelled", -1));
    signal?.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.send(body);
  });

const SINGLE_REQUEST_MAX = 4_000_000; // the server's host refuses larger requests
const PARALLEL_PARTS = 3;

// Sends a file along with some fields. Large files go in parts; `resume` is an
// object that remembers what already arrived, so a retry only sends the rest.
export const upload = async (path, file, fields, { onProgress, signal, resume = {} } = {}) => {
  const body = Object.fromEntries(Object.entries(fields).filter(([, value]) => value));
  if (file.size <= SINGLE_REQUEST_MAX) {
    const form = new FormData();
    for (const [key, value] of Object.entries(body)) form.append(key, value);
    form.append("file", file, body.name || "upload");
    return transfer("POST", path, form, { signal, onLoaded: (loaded, total) => onProgress?.(loaded / total) });
  }

  if (!resume.uploadId) {
    const begun = await api("POST", "/upload", { name: file.name, mime: file.type, size: file.size });
    Object.assign(resume, begun, { done: new Set() });
  }
  const { uploadId, partSize, done } = resume;
  const loaded = new Map([...done].map((i) => [i, Math.min(partSize, file.size - i * partSize)]));
  const report = () => onProgress?.([...loaded.values()].reduce((a, b) => a + b, 0) / file.size);
  const waiting = Array.from({ length: Math.ceil(file.size / partSize) }, (_, i) => i).filter((i) => !done.has(i));

  const failed = new AbortController();
  const stop = signal ? AbortSignal.any([signal, failed.signal]) : failed.signal;
  const worker = async () => {
    for (let i; (i = waiting.shift()) !== undefined; ) {
      await transfer("PUT", `/upload/${uploadId}/${i}`, file.slice(i * partSize, (i + 1) * partSize), {
        signal: stop,
        type: "application/octet-stream",
        onLoaded: (n) => {
          loaded.set(i, n);
          report();
        },
      });
      done.add(i);
    }
  };
  try {
    await Promise.all(Array.from({ length: PARALLEL_PARTS }, worker));
    return await api("POST", path, { ...body, uploadId });
  } catch (err) {
    failed.abort();
    // The server no longer has the parts: begin again next time
    if ([404, 409].includes(err.status)) {
      delete resume.uploadId;
      throw new ApiError(err.message);
    }
    throw err;
  }
};

export const mediaUrl = (url) => (url?.startsWith("/") ? API + url : url || "");

export const downloadUrl = (file) =>
  `${mediaUrl(file.url)}&download=1&name=${encodeURIComponent(file.name || "file")}`;
