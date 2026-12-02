export interface OutgoingAttachmentPayload {
  type: "image" | "video" | "audio" | "file";
  url?: string;
  publicUrl?: string;
  storedFileName?: string;
  dataBase64?: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  forceDocument?: boolean;
  width?: number;
  height?: number;
  jpegThumbnail?: string;
  previewUrl?: string;
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb < 10 ? 1 : 0)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(1)} MB`;
}

