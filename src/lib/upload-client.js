// Shared browser-side helper for POST /api/upload.
// Reads JSON errors from the route and also non-JSON responses (for example a
// 413 HTML page from nginx when the file exceeds client_max_body_size).
export const uploadImageFile = async (file, { folder, originalName } = {}) => {
  const formData = new FormData();
  formData.append("file", file, originalName || file.name || "image.jpg");
  if (folder) formData.append("folder", folder);
  formData.append("originalName", originalName || file.name || "image.jpg");

  let res;
  try {
    res = await fetch("/api/upload", { method: "POST", body: formData });
  } catch {
    throw new Error("ارتباط با سرور برقرار نشد. اتصال اینترنت را بررسی کنید.");
  }

  const data = await res.json().catch(() => null);

  if (!res.ok || !data?.url) {
    if (res.status === 413) throw new Error("حجم تصویر برای سرور زیاد است.");
    if (res.status === 401) throw new Error("برای آپلود تصویر ابتدا وارد حساب شوید.");
    throw new Error(data?.message || "آپلود تصویر انجام نشد.");
  }

  return data.url;
};
