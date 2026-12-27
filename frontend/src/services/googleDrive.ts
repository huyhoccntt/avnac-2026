import { BoardDocument } from '../types/board';
import { parseBoardDocument } from '../utils/boardSerializer';

export interface DriveFileSummary {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  size?: string;
  thumbnailLink?: string;
  webViewLink?: string;
}

export class DriveAuthExpiredError extends Error {
  constructor() {
    super('Phiên đăng nhập Google Drive đã hết hạn. Vui lòng đăng nhập lại.');
    this.name = 'DriveAuthExpiredError';
  }
}

async function driveFetch(url: string, accessToken: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init?.headers ?? {}),
    },
  });
  if (res.status === 401) {
    throw new DriveAuthExpiredError();
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Google Drive trả về lỗi (${res.status}): ${errText.slice(0, 140) || res.statusText}`);
  }
  return res;
}

/**
 * Lists saved Anva World lesson board files (.anva.json and legacy exports) on Google Drive.
 */
export async function listSavedLessons(accessToken: string): Promise<DriveFileSummary[]> {
  const q = encodeURIComponent(
    "(name contains '.anva.json' or name contains '.json') and trashed = false"
  );
  const fields = encodeURIComponent('files(id,name,mimeType,modifiedTime,size,webViewLink)');
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime desc&pageSize=30&fields=${fields}`;
  const res = await driveFetch(url, accessToken);
  const data = (await res.json()) as { files?: DriveFileSummary[] };
  return data.files ?? [];
}

/**
 * Lists existing images on the user's Google Drive to import onto the whiteboard.
 */
export async function listDriveImages(accessToken: string): Promise<DriveFileSummary[]> {
  const q = encodeURIComponent(
    "mimeType contains 'image/' and trashed = false"
  );
  const fields = encodeURIComponent('files(id,name,mimeType,modifiedTime,size,thumbnailLink)');
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime desc&pageSize=24&fields=${fields}`;
  const res = await driveFetch(url, accessToken);
  const data = (await res.json()) as { files?: DriveFileSummary[] };
  return data.files ?? [];
}

/**
 * Creates or updates a lesson file (.anva.json) in Google Drive using multipart upload.
 */
export async function saveLessonToDrive(
  accessToken: string,
  title: string,
  doc: BoardDocument,
  existingFileId?: string
): Promise<DriveFileSummary> {
  const safeBase = (title || 'Bai-giang-Anva').replace(/[\\/:*?"<>|]/g, '-').trim();
  const fileName = safeBase.endsWith('.anva.json') ? safeBase : `${safeBase}.anva.json`;

  const metadata = {
    name: fileName,
    mimeType: 'application/json',
    description: 'Anva World Collaborative Whiteboard Lesson Session',
  };

  const boundary = 'anva_boundary_' + Math.random().toString(36).slice(2);
  const body = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(doc),
    `--${boundary}--`,
  ].join('\r\n');

  const endpoint = existingFileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${existingFileId}?uploadType=multipart&fields=id,name,mimeType,modifiedTime,webViewLink`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,webViewLink';

  const res = await driveFetch(endpoint, accessToken, {
    method: existingFileId ? 'PATCH' : 'POST',
    headers: {
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });

  return (await res.json()) as DriveFileSummary;
}

/**
 * Loads and parses a previously saved lesson file from Google Drive.
 */
export async function loadLessonFromDrive(
  accessToken: string,
  fileId: string
): Promise<BoardDocument> {
  const url = `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`;
  const res = await driveFetch(url, accessToken);
  const raw = await res.json();
  return parseBoardDocument(raw);
}

/**
 * Fetches an image file from Google Drive and returns a data URL ready for the whiteboard.
 */
export async function fetchDriveImageAsDataUrl(
  accessToken: string,
  fileId: string
): Promise<string> {
  const url = `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`;
  const res = await driveFetch(url, accessToken);
  const blob = await res.blob();
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Không thể đọc dữ liệu ảnh từ Google Drive.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Permanently deletes a saved lesson file from Google Drive (must be gated behind user confirmation).
 */
export async function deleteDriveFile(accessToken: string, fileId: string): Promise<void> {
  const url = `https://www.googleapis.com/drive/v3/files/${fileId}`;
  await driveFetch(url, accessToken, { method: 'DELETE' });
}
