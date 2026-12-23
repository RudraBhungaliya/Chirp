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
export const upload = (path, form, { onProgress, signal } = {}) =>
  new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API}/api${path}`);
    xhr.setRequestHeader("Authorization", `Bearer ${session.token}`);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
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
    xhr.send(form);
  });

export const mediaUrl = (url) => (url?.startsWith("/") ? API + url : url || "");

export const downloadUrl = (file) =>
  `${mediaUrl(file.url)}&download=1&name=${encodeURIComponent(file.name || "file")}`;
