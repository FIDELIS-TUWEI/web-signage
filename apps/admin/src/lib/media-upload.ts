"use client";

import type { MediaDTO, MediaKind, SignedUploadDTO } from "@pulse/shared";
import { api } from "./api";

export interface UploadProgress {
  name: string;
  progress: number;
  status: "uploading" | "verifying" | "done" | "error";
  error?: string;
}

function kindOf(file: File): MediaKind | null {
  if (file.type.startsWith("image/")) return "image";
  if (file.type.startsWith("video/")) return "video";
  return null;
}

function postWithProgress(
  url: string,
  form: FormData,
  onProgress: (p: number) => void,
): Promise<{ public_id: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      try {
        const body = JSON.parse(xhr.responseText) as {
          public_id?: string;
          error?: { message?: string };
        };
        if (xhr.status >= 200 && xhr.status < 300 && body.public_id)
          resolve({ public_id: body.public_id });
        else reject(new Error(body.error?.message ?? `Upload failed (${xhr.status})`));
      } catch {
        reject(new Error(`Upload failed (${xhr.status})`));
      }
    };
    xhr.onerror = () => reject(new Error("Network error during upload"));
    xhr.send(form);
  });
}

/**
 * Browser → storage direct upload with a server signature, then server-side
 * verification/registration. Large videos never pass through our API.
 */
export async function uploadFile(
  propertyId: string,
  file: File,
  onUpdate: (p: UploadProgress) => void,
): Promise<MediaDTO> {
  const name = file.name;
  const kind = kindOf(file);
  if (!kind) throw new Error(`${name}: only images and videos are supported`);
  onUpdate({ name, progress: 0, status: "uploading" });

  const sig = await api.post<SignedUploadDTO>(`/api/properties/${propertyId}/media/sign`, { kind });
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (!sig.formats.includes(ext)) throw new Error(`${name}: use ${sig.formats.join(", ")}`);
  if (file.size > sig.maxBytes)
    throw new Error(`${name}: larger than ${Math.round(sig.maxBytes / 1024 / 1024)} MB`);

  const form = new FormData();
  for (const [k, v] of Object.entries(sig.fields)) form.append(k, v);
  form.append("file", file);
  const uploaded = await postWithProgress(sig.uploadUrl, form, (p) =>
    onUpdate({ name, progress: p, status: "uploading" }),
  );

  onUpdate({ name, progress: 1, status: "verifying" });
  const title =
    name
      .replace(/\.[^.]+$/, "")
      .replace(/[_-]+/g, " ")
      .trim()
      .slice(0, 150) || "Untitled";
  const media = await api.post<MediaDTO>(`/api/properties/${propertyId}/media`, {
    kind,
    title,
    publicId: uploaded.public_id,
  });
  onUpdate({ name, progress: 1, status: "done" });
  return media;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
