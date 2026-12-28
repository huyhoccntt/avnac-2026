import React, { useCallback, useEffect, useState } from 'react';
import {
  Cloud,
  Download,
  FileJson,
  FolderOpen,
  Image as ImageIcon,
  RefreshCw,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  deleteDriveFile,
  DriveAuthExpiredError,
  DriveFileSummary,
  fetchDriveImageAsDataUrl,
  listDriveImages,
  listSavedLessons,
  loadLessonFromDrive,
  saveLessonToDrive,
} from '../services/googleDrive';
import { BoardDocument } from '../types/board';
import { parseBoardDocument } from '../utils/boardSerializer';
import { ConfirmDialog } from './ConfirmDialog';

interface DriveDrawerProps {
  open: boolean;
  accessToken: string | null;
  userEmail: string | null;
  lessonTitle: string;
  activeDriveFileId: string | null;
  buildCurrentDocument: () => BoardDocument;
  onExportPngSnapshot: () => void;
  onLoadDocument: (doc: BoardDocument, driveFileId: string | null) => void;
  onInsertImageDataUrl: (dataUrl: string, name: string) => void;
  onSignInGoogle: () => void;
  onAuthExpired: () => void;
  onClose: () => void;
}

export const DriveDrawer: React.FC<DriveDrawerProps> = ({
  open,
  accessToken,
  userEmail,
  lessonTitle,
  activeDriveFileId,
  buildCurrentDocument,
  onExportPngSnapshot,
  onLoadDocument,
  onInsertImageDataUrl,
  onSignInGoogle,
  onAuthExpired,
  onClose,
}) => {
  const [tab, setTab] = useState<'lessons' | 'images' | 'local'>('lessons');
  const [lessons, setLessons] = useState<DriveFileSummary[]>([]);
  const [images, setImages] = useState<DriveFileSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyFileId, setBusyFileId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [pendingConfirm, setPendingConfirm] = useState<
    | { type: 'overwrite'; file: DriveFileSummary }
    | { type: 'delete'; file: DriveFileSummary }
    | null
  >(null);

  const fetchDriveData = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const [lessonList, imageList] = await Promise.all([
        listSavedLessons(accessToken),
        listDriveImages(accessToken),
      ]);
      setLessons(lessonList);
      setImages(imageList);
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        onAuthExpired();
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Không thể tải danh sách Google Drive.');
      }
    } finally {
      setLoading(false);
    }
  }, [accessToken, onAuthExpired]);

  useEffect(() => {
    if (open && accessToken) {
      fetchDriveData();
    }
  }, [open, accessToken, fetchDriveData]);

  if (!open) return null;

  const handleSaveNewToDrive = async () => {
    if (!accessToken) return;
    setSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const doc = buildCurrentDocument();
      const created = await saveLessonToDrive(accessToken, doc.title, doc);
      setLessons((prev) => [created, ...prev.filter((f) => f.id !== created.id)]);
      onLoadDocument(doc, created.id);
      setStatusMsg(`Đã lưu bài giảng "${created.name}" lên Google Drive.`);
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        onAuthExpired();
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Lưu bài giảng thất bại.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmedDriveMutation = async () => {
    if (!accessToken || !pendingConfirm) return;
    setBusyFileId(pendingConfirm.file.id);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      if (pendingConfirm.type === 'overwrite') {
        const doc = buildCurrentDocument();
        const updated = await saveLessonToDrive(
          accessToken,
          doc.title,
          doc,
          pendingConfirm.file.id
        );
        setLessons((prev) =>
          [updated, ...prev.filter((f) => f.id !== updated.id)]
        );
        onLoadDocument(doc, updated.id);
        setStatusMsg(`Đã cập nhật bài giảng "${updated.name}" trên Google Drive.`);
      } else if (pendingConfirm.type === 'delete') {
        await deleteDriveFile(accessToken, pendingConfirm.file.id);
        setLessons((prev) => prev.filter((f) => f.id !== pendingConfirm.file.id));
        setStatusMsg(`Đã xóa tệp "${pendingConfirm.file.name}" khỏi Google Drive.`);
      }
      setPendingConfirm(null);
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        onAuthExpired();
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Thao tác Google Drive thất bại.');
      }
    } finally {
      setBusyFileId(null);
    }
  };

  const handleOpenDriveLesson = async (file: DriveFileSummary) => {
    if (!accessToken) return;
    setBusyFileId(file.id);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const doc = await loadLessonFromDrive(accessToken, file.id);
      onLoadDocument(doc, file.id);
      setStatusMsg(`Đã mở lại bài giảng "${doc.title}" lên bảng trắng.`);
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        onAuthExpired();
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Không thể mở tệp bài giảng này.');
      }
    } finally {
      setBusyFileId(null);
    }
  };

  const handleInsertDriveImage = async (file: DriveFileSummary) => {
    if (!accessToken) return;
    setBusyFileId(file.id);
    setErrorMsg(null);
    try {
      const dataUrl = await fetchDriveImageAsDataUrl(accessToken, file.id);
      onInsertImageDataUrl(dataUrl, file.name);
      setStatusMsg(`Đã chèn ảnh "${file.name}" lên bảng trắng.`);
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        onAuthExpired();
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Không thể tải hình ảnh từ Drive.');
      }
    } finally {
      setBusyFileId(null);
    }
  };

  const handleDownloadLocalJson = () => {
    const doc = buildCurrentDocument();
    const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${doc.title.replace(/[\\/:*?"<>|]/g, '-')}.anva.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg('Đã xuất tệp bài giảng .anva.json về máy.');
  };

  const handleImportLocalJson = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = parseBoardDocument(JSON.parse(text));
      onLoadDocument(parsed, null);
      setStatusMsg(`Đã mở phiên bài giảng "${parsed.title}" từ máy tính.`);
    } catch {
      setErrorMsg('Tệp JSON không đúng định dạng bài giảng ANCAV World.');
    }
  };

  const activeFile = lessons.find((f) => f.id === activeDriveFileId) ?? null;

  return (
    <>
      <div
        className="fixed inset-y-0 right-0 z-40 w-full max-w-md bg-white border-l border-slate-200 shadow-2xl flex flex-col"
        role="dialog"
        aria-label="Kho bài giảng Google Drive"
      >
        <div className="h-1.5 w-full bg-[#111827] flex shrink-0">
          <div className="w-24 bg-[#FACC15]" />
          <div className="w-12 bg-[#2563EB]" />
        </div>

        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[#111827] flex items-center gap-2">
              <Cloud className="h-4 w-4 text-[#2563EB]" />
              <span>Kho bài giảng & Google Drive</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {userEmail ? `Đang kết nối: ${userEmail}` : 'Chưa kết nối tài khoản Google Drive'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng bảng Google Drive"
            className="p-1.5 text-slate-400 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-5 pt-3 flex items-center gap-1 border-b border-slate-200">
          {(
            [
              { id: 'lessons', label: 'Bài giảng Drive' },
              { id: 'images', label: 'Ảnh trên Drive' },
              { id: 'local', label: 'Tệp cục bộ' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
                tab === item.id
                  ? 'border-[#2563EB] text-[#111827]'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Feedback Banners */}
        {errorMsg && (
          <div role="alert" className="mx-5 mt-3 p-3 bg-red-50 border border-red-200 text-xs text-red-700">
            {errorMsg}
          </div>
        )}
        {statusMsg && (
          <div className="mx-5 mt-3 p-3 bg-blue-50 border border-blue-200 text-xs text-blue-900">
            {statusMsg}
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-5">
          {tab === 'local' ? (
            <div className="space-y-4">
              <div className="border border-slate-200 p-4 bg-slate-50">
                <h3 className="font-display text-sm font-bold text-[#111827]">
                  Xuất & Nhập phiên học cục bộ
                </h3>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  Lưu bài giảng hiện tại dưới dạng tệp <span className="font-mono-tech">.anva.json</span> để mở lại bất kỳ lúc nào, hoặc xuất ảnh PNG độ phân giải cao.
                </p>
                <div className="mt-4 flex flex-col gap-2.5">
                  <button
                    type="button"
                    onClick={handleDownloadLocalJson}
                    className="w-full h-10 px-4 flex items-center justify-center gap-2 text-xs font-semibold bg-[#111827] text-white hover:bg-slate-800"
                  >
                    <FileJson className="h-4 w-4 text-[#FACC15]" />
                    <span>Tải xuống tệp bài giảng (.anva.json)</span>
                  </button>
                  <button
                    type="button"
                    onClick={onExportPngSnapshot}
                    className="w-full h-10 px-4 flex items-center justify-center gap-2 text-xs font-semibold bg-white border border-slate-300 text-[#111827] hover:bg-slate-100"
                  >
                    <Download className="h-4 w-4 text-[#2563EB]" />
                    <span>Xuất ảnh chụp bảng trắng (PNG)</span>
                  </button>
                  <label className="w-full h-10 px-4 flex items-center justify-center gap-2 text-xs font-semibold bg-[#2563EB] text-white hover:bg-blue-700 cursor-pointer">
                    <Upload className="h-4 w-4" />
                    <span>Mở tệp bài giảng (.anva.json) từ máy</span>
                    <input
                      type="file"
                      accept=".json,application/json"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          handleImportLocalJson(f);
                          e.target.value = '';
                        }
                      }}
                    />
                  </label>
                </div>
              </div>
            </div>
          ) : !accessToken ? (
            <div className="border border-slate-200 p-5 bg-slate-50 text-center">
              <Cloud className="h-8 w-8 text-[#2563EB] mx-auto" />
              <h3 className="mt-3 font-display text-sm font-bold text-[#111827]">
                Kết nối Google Drive để đồng bộ bài giảng
              </h3>
              <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                Đăng nhập Google để lưu trực tiếp bảng trắng lên Drive, mở tiếp các buổi học trước và chèn hình ảnh có sẵn từ Drive của bạn.
              </p>
              <div className="mt-5 flex justify-center">
                <button
                  type="button"
                  onClick={onSignInGoogle}
                  className="gsi-material-button"
                  aria-label="Sign in with Google"
                >
                  <div className="gsi-material-button-content-wrapper">
                    <div className="gsi-material-button-icon">
                      <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" className="block w-full h-full">
                        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                        <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                      </svg>
                    </div>
                    <span className="gsi-material-button-contents">Sign in with Google</span>
                  </div>
                </button>
              </div>
            </div>
          ) : tab === 'lessons' ? (
            <div className="space-y-4">
              {/* Save Controls */}
              <div className="bg-slate-50 border border-slate-200 p-4">
                <p className="text-xs font-semibold text-slate-700">
                  Bài giảng hiện tại: <span className="text-[#111827]">{lessonTitle}</span>
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleSaveNewToDrive}
                    disabled={saving}
                    className="flex-1 h-9 px-3 flex items-center justify-center gap-1.5 text-xs font-semibold bg-[#2563EB] text-white hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>{saving ? 'Đang lưu...' : 'Lưu mới lên Drive'}</span>
                  </button>
                  {activeFile && (
                    <button
                      type="button"
                      onClick={() => setPendingConfirm({ type: 'overwrite', file: activeFile })}
                      disabled={saving}
                      className="h-9 px-3 flex items-center justify-center gap-1.5 text-xs font-semibold bg-[#111827] text-[#FACC15] hover:bg-slate-800 whitespace-nowrap"
                    >
                      <span>Ghi đè bản đang mở</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-600">
                  Bài giảng đã lưu trên Drive ({lessons.length})
                </span>
                <button
                  type="button"
                  onClick={fetchDriveData}
                  disabled={loading}
                  aria-label="Làm mới danh sách Drive"
                  className="inline-flex items-center gap-1 text-xs text-[#2563EB] hover:underline"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                  <span>Làm mới</span>
                </button>
              </div>

              {loading ? (
                <div className="space-y-2.5" aria-label="Đang tải danh sách bài giảng">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="h-16 bg-slate-100 animate-pulse border border-slate-200" />
                  ))}
                </div>
              ) : lessons.length === 0 ? (
                <div className="border border-dashed border-slate-300 p-6 text-center">
                  <FolderOpen className="h-7 w-7 text-slate-400 mx-auto" />
                  <p className="mt-2 text-xs font-semibold text-slate-700">
                    Chưa có bài giảng nào trên Google Drive
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Nhấn "Lưu mới lên Drive" ở trên để lưu phiên bảng trắng đầu tiên của bạn.
                  </p>
                </div>
              ) : (
                <ul className="space-y-2">
                  {lessons.map((file) => {
                    const isCurrent = file.id === activeDriveFileId;
                    const busy = busyFileId === file.id;
                    return (
                      <li
                        key={file.id}
                        className={`p-3 border flex items-center justify-between gap-2 ${
                          isCurrent ? 'border-[#2563EB] bg-blue-50/40' : 'border-slate-200 bg-white'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#111827] truncate">
                            {file.name.replace(/\.(anva|avnac|savnac)\.json$/i, '')}
                          </p>
                          <p className="text-[11px] text-slate-500 font-mono-tech mt-0.5">
                            {file.modifiedTime
                              ? new Date(file.modifiedTime).toLocaleString('vi-VN')
                              : 'Google Drive'}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleOpenDriveLesson(file)}
                            disabled={busy}
                            className="px-2.5 py-1.5 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-[#111827]"
                          >
                            {busy ? '...' : 'Mở lại'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingConfirm({ type: 'overwrite', file })}
                            disabled={busy}
                            title="Ghi đè bài hiện tại vào tệp này"
                            aria-label={`Ghi đè tệp ${file.name}`}
                            className="p-1.5 text-slate-500 hover:text-[#2563EB]"
                          >
                            <Save className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingConfirm({ type: 'delete', file })}
                            disabled={busy}
                            title="Xóa khỏi Google Drive"
                            aria-label={`Xóa tệp ${file.name}`}
                            className="p-1.5 text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-600">
                  Hình ảnh trên Google Drive ({images.length})
                </span>
                <button
                  type="button"
                  onClick={fetchDriveData}
                  disabled={loading}
                  className="inline-flex items-center gap-1 text-xs text-[#2563EB] hover:underline"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                  <span>Làm mới</span>
                </button>
              </div>

              {loading ? (
                <div className="grid grid-cols-2 gap-2.5">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="h-28 bg-slate-100 animate-pulse border border-slate-200" />
                  ))}
                </div>
              ) : images.length === 0 ? (
                <div className="border border-dashed border-slate-300 p-6 text-center">
                  <ImageIcon className="h-7 w-7 text-slate-400 mx-auto" />
                  <p className="mt-2 text-xs font-semibold text-slate-700">
                    Không tìm thấy tệp hình ảnh nào trên Drive
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Bạn có thể tải hình ảnh lên Google Drive hoặc dùng nút nhập ảnh từ máy tính ở thanh công cụ trái.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5">
                  {images.map((imgFile) => {
                    const busy = busyFileId === imgFile.id;
                    return (
                      <button
                        key={imgFile.id}
                        type="button"
                        onClick={() => handleInsertDriveImage(imgFile)}
                        disabled={busy}
                        className="group border border-slate-200 bg-white hover:border-[#2563EB] p-2 text-left transition-colors"
                      >
                        <div className="h-24 w-full bg-slate-100 flex items-center justify-center overflow-hidden">
                          {imgFile.thumbnailLink ? (
                            <img
                              src={imgFile.thumbnailLink}
                              alt={imgFile.name}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <ImageIcon className="h-6 w-6 text-slate-400" />
                          )}
                        </div>
                        <p className="mt-1.5 text-[11px] font-semibold text-[#111827] truncate">
                          {busy ? 'Đang chèn...' : imgFile.name}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Mandatory User Confirmation Dialog for Destructive / Mutating Google Drive Operations */}
      <ConfirmDialog
        open={pendingConfirm !== null}
        title={
          pendingConfirm?.type === 'delete'
            ? 'Xóa bài giảng khỏi Google Drive?'
            : 'Ghi đè bài giảng trên Google Drive?'
        }
        description={
          pendingConfirm?.type === 'delete'
            ? `Bạn có chắc muốn xóa vĩnh viễn tệp "${pendingConfirm.file.name}" khỏi Google Drive? Thao tác này không thể hoàn tác.`
            : `Nội dung bảng trắng hiện tại sẽ thay thế toàn bộ dữ liệu cũ trong tệp "${pendingConfirm?.file.name}" trên Google Drive.`
        }
        confirmLabel={pendingConfirm?.type === 'delete' ? 'Xác nhận xóa' : 'Xác nhận ghi đè'}
        variant={pendingConfirm?.type === 'delete' ? 'danger' : 'primary'}
        isLoading={busyFileId !== null}
        onConfirm={handleConfirmedDriveMutation}
        onCancel={() => setPendingConfirm(null)}
      />
    </>
  );
};
