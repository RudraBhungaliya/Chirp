const AVATAR_SIZE = 640;

export const kindOf = (file) => {
  const kind = file.type.split("/")[0];
  if (kind === "image" && /svg|heic|heif|tiff/.test(file.type)) return "document";
  return ["image", "video", "audio"].includes(kind) ? kind : "document";
};

const loadImage = (url) =>
  new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("That image can't be read"));
    image.src = url;
  });

// Dimensions let the bubble reserve space, so the chat does not jump as media loads
export const probe = async (file, kind) => {
  if (kind === "document") return {};
  const url = URL.createObjectURL(file);
  try {
    if (kind === "image") {
      const image = await loadImage(url);
      return { width: image.naturalWidth, height: image.naturalHeight };
    }
    return await new Promise((resolve) => {
      const media = document.createElement(kind);
      const timer = setTimeout(() => resolve({}), 4000);
      media.preload = "metadata";
      media.onloadedmetadata = () => {
        clearTimeout(timer);
        resolve({
          width: media.videoWidth || undefined,
          height: media.videoHeight || undefined,
          duration: Number.isFinite(media.duration) ? media.duration : undefined,
        });
      };
      media.onerror = () => {
        clearTimeout(timer);
        resolve({});
      };
      media.src = url;
    });
  } catch {
    return {};
  } finally {
    URL.revokeObjectURL(url);
  }
};

const toBlob = (canvas, type, quality) =>
  new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("That image can't be read"))), type, quality)
  );

// Crops to a centred square and shrinks it, so any photo can be an avatar
export const makeAvatar = async (file) => {
  const url = URL.createObjectURL(file);
  try {
    const image = await loadImage(url);
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    const size = Math.min(side, AVATAR_SIZE);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    canvas
      .getContext("2d")
      .drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, size, size);
    return await toBlob(canvas, "image/jpeg", 0.88);
  } finally {
    URL.revokeObjectURL(url);
  }
};

export const snapshot = async (video) => {
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  canvas.getContext("2d").drawImage(video, 0, 0);
  const blob = await toBlob(canvas, "image/jpeg", 0.92);
  return new File([blob], `photo-${Date.now()}.jpg`, { type: "image/jpeg" });
};

export const pickFiles = ({ accept, multiple = false }) =>
  new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept || "";
    input.multiple = multiple;
    input.onchange = () => resolve([...input.files]);
    input.oncancel = () => resolve([]);
    input.click();
  });

export const mediaError = (err, device) =>
  err?.name === "NotAllowedError"
    ? `Allow ${device} access in your browser to use this`
    : err?.name === "NotFoundError"
      ? `No ${device} was found`
      : `Your ${device} could not be started`;
