import { waitUntil } from "@vercel/functions";

export const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms).unref());

// Work that outlives the request that caused it. Serverless instances are
// suspended once idle, so there it has to be announced to finish reliably.
export const background = (promise, label = "Background task") => {
  const settled = promise.catch((err) => console.error(`${label}:`, err.message));
  if (process.env.VERCEL) waitUntil(settled);
  return settled;
};
