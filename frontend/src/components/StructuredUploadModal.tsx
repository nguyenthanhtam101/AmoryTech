import React, { useState, useRef, useMemo } from 'react';
import {
  FolderUp,
  X,
  AlertTriangle,
  CheckCircle2,
  FolderTree,
  Archive,
  FolderOpen,
  FileText,
  Upload,
} from 'lucide-react';
import type { ProjectItem, PdfDocumentItem } from '../types/amory';

type UploadMode = 'UPLOAD_FOND' | 'UPLOAD_BOX' | 'UPLOAD_EXISTING_FOND';

interface StructuredUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  projects: ProjectItem[];
  defaultProjectId?: string;
  currentUserId: string;
  onSuccess: (updatedProject: ProjectItem, newDocs: PdfDocumentItem[]) => void;
}

interface ParsedEntry {
  relativePath: string;
  file: File;
  fondName?: string;
  boxName?: string;
  caseName?: string;
  fileName: string;
}

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000';
const IGNORED_FILES = new Set(['.ds_store', 'thumbs.db', 'desktop.ini']);

const getAuthToken = () =>
  localStorage.getItem('amory_token') ||
  localStorage.getItem('access_token') ||
  localStorage.getItem('token') ||
  '';

const isValidFondSegment = (seg: string) => {
  const t = seg.trim();
  return t.toUpperCase().startsWith('P') && t.length >= 2;
};

const isValidBoxSegment = (seg: string) => {
  const t = seg.trim();
  const u = t.toUpperCase();
  return u.startsWith('H') && !u.startsWith('HS') && t.length >= 2;
};

const isValidCaseSegment = (seg: string) => {
  const t = seg.trim();
  return t.toUpperCase().startsWith('HS') && t.length >= 3;
};

export const StructuredUploadModal: React.FC<StructuredUploadModalProps> = ({
  isOpen,
  onClose,
  projects,
  defaultProjectId,
  currentUserId,
  onSuccess,
}) => {
  const [mode, setMode] = useState<UploadMode>('UPLOAD_FOND');
  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    defaultProjectId || projects[0]?.id || ''
  );
  const [fondCodeInput, setFondCodeInput] = useState<string>('');
  const [selectedFondId, setSelectedFondId] = useState<string>('');
  const [selectedBoxId, setSelectedBoxId] = useState<string>('');
  const [selectedCaseId, setSelectedCaseId] = useState<string>('');
  const [rawFiles, setRawFiles] = useState<File[]>([]);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [serverError, setServerError] = useState<string>('');

  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const flatFileInputRef = useRef<HTMLInputElement | null>(null);

  const activeProject =
    projects.find((p) => p.id === selectedProjectId) || projects[0];
  const activeFond = activeProject?.fonds.find((f) => f.id === selectedFondId);
  const activeBox = activeFond?.boxes.find((b) => b.id === selectedBoxId);

  const resetSelection = () => {
    setRawFiles([]);
    setServerError('');
    if (folderInputRef.current) folderInputRef.current.value = '';
    if (flatFileInputRef.current) flatFileInputRef.current.value = '';
  };

  // Kiểm tra cấu trúc cây thư mục Phông > H01 > HS001 > .pdf
  const validation = useMemo(() => {
    if (rawFiles.length === 0) {
      return { isValid: false, errors: [] as string[], entries: [] as ParsedEntry[] };
    }

    const errors: string[] = [];
    const entries: ParsedEntry[] = [];

    for (const file of rawFiles) {
      const rel = (file.webkitRelativePath || file.name)
        .replace(/\\/g, '/')
        .replace(/^\/+|\/+$/g, '');
      const parts = rel
        .split('/')
        .map((s) => s.trim())
        .filter(Boolean);
      if (parts.length === 0) continue;
      if (IGNORED_FILES.has(parts[parts.length - 1].toLowerCase())) continue;

      if (mode === 'UPLOAD_FOND') {
        if (parts.length !== 4) {
          errors.push(
            `Sai cấu trúc 4 cấp (Phông > H01 > HS001 > .pdf): "${rel}"`
          );
          continue;
        }
        if (!isValidFondSegment(parts[0])) {
          errors.push(`Thư mục gốc "${parts[0]}" phải bắt đầu bằng "P" hoặc "Phông"`);
        }
        if (!isValidBoxSegment(parts[1])) {
          errors.push(`Thư mục hộp "${parts[1]}" phải bắt đầu bằng "H" kèm mã/tên (VD: H01)`);
        }
        if (!isValidCaseSegment(parts[2])) {
          errors.push(`Thư mục hồ sơ "${parts[2]}" phải bắt đầu bằng "HS" kèm mã/tên (VD: HS001)`);
        }
        if (!parts[3].toLowerCase().endsWith('.pdf')) {
          errors.push(`Tệp "${parts[3]}" không phải định dạng .pdf`);
        }
        entries.push({
          relativePath: rel,
          file,
          fondName: parts[0],
          boxName: parts[1].toUpperCase(),
          caseName: parts[2].toUpperCase(),
          fileName: parts[3],
        });
      } else if (mode === 'UPLOAD_BOX') {
        if (parts.length !== 3) {
          errors.push(
            `Sai cấu trúc 3 cấp (H01 > HS001 > .pdf): "${rel}"`
          );
          continue;
        }
        if (!isValidBoxSegment(parts[0])) {
          errors.push(`Thư mục gốc "${parts[0]}" phải bắt đầu bằng "H" kèm mã/tên (VD: H01)`);
        }
        if (!isValidCaseSegment(parts[1])) {
          errors.push(`Thư mục hồ sơ "${parts[1]}" phải bắt đầu bằng "HS" kèm mã/tên (VD: HS001)`);
        }
        if (!parts[2].toLowerCase().endsWith('.pdf')) {
          errors.push(`Tệp "${parts[2]}" không phải định dạng .pdf`);
        }
        entries.push({
          relativePath: rel,
          file,
          boxName: parts[0].toUpperCase(),
          caseName: parts[1].toUpperCase(),
          fileName: parts[2],
        });
      } else {
        // UPLOAD_EXISTING_FOND
        if (!selectedCaseId) {
          if (parts.length !== 2) {
            errors.push(
              `Sai cấu trúc 2 cấp (HS001 > .pdf) khi up vào Hộp có sẵn: "${rel}"`
            );
            continue;
          }
          if (!isValidCaseSegment(parts[0])) {
            errors.push(`Thư mục "${parts[0]}" phải bắt đầu bằng "HS" kèm mã/tên (VD: HS001)`);
          }
          if (!parts[1].toLowerCase().endsWith('.pdf')) {
            errors.push(`Tệp "${parts[1]}" không phải định dạng .pdf`);
          }
          entries.push({
            relativePath: rel,
            file,
            caseName: parts[0].toUpperCase(),
            fileName: parts[1],
          });
        } else {
          if (parts.length !== 1 || !parts[0].toLowerCase().endsWith('.pdf')) {
            errors.push(`Chỉ chấp nhận file .pdf khi nạp trực tiếp vào Hồ sơ: "${rel}"`);
            continue;
          }
          entries.push({
            relativePath: parts[0],
            file,
            fileName: parts[0],
          });
        }
      }
    }

    if (mode === 'UPLOAD_FOND' && entries.length > 0) {
      const uniqueFonds = new Set(entries.map((e) => e.fondName));
      if (uniqueFonds.size > 1) {
        errors.push(
          `Chỉ được chọn đúng 1 thư mục gốc Phông mỗi lần (đang có ${uniqueFonds.size} phông).`
        );
      }
    }

    return {
      isValid: errors.length === 0 && entries.length > 0,
      errors: Array.from(new Set(errors)),
      entries,
    };
  }, [rawFiles, mode, selectedCaseId]);

  if (!isOpen) return null;

  const handleConfirmUpload = async () => {
    if (!activeProject || !validation.isValid) return;

    if (mode === 'UPLOAD_FOND' && !fondCodeInput.trim()) {
      setServerError('Vui lòng điền Mã Phông vào ô bên cạnh Dự án đích.');
      return;
    }
    if ((mode === 'UPLOAD_BOX' || mode === 'UPLOAD_EXISTING_FOND') && !selectedFondId) {
      setServerError('Vui lòng chọn Phông lưu trữ đích.');
      return;
    }
    if (mode === 'UPLOAD_EXISTING_FOND' && !selectedBoxId) {
      setServerError('Vui lòng chọn Hộp lưu trữ đích.');
      return;
    }

    setIsSubmitting(true);
    setServerError('');
    try {
      const formData = new FormData();
      formData.append('mode', mode);
      formData.append('projectId', activeProject.id);
      formData.append('fondCode', fondCodeInput.trim().toUpperCase());
      formData.append('fondId', selectedFondId);
      formData.append('boxId', selectedBoxId);
      formData.append('caseFileId', selectedCaseId);
      formData.append('assignedUserId', currentUserId);

      for (const item of validation.entries) {
        formData.append('relativePaths', item.relativePath);
        formData.append('files', item.file);
      }

      const token = getAuthToken();
      const response = await fetch(`${API_BASE}/api/documents/upload-structured`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: formData,
      });

      const data = await response.json();
      if (!response.ok) {
        const detail = data?.detail;
        if (typeof detail === 'object' && detail !== null) {
          const msg = detail.message || 'Cấu trúc không hợp lệ';
          const sub = Array.isArray(detail.errors) ? `\n• ${detail.errors.join('\n• ')}` : '';
          throw new Error(`${msg}${sub}`);
        }
        throw new Error(typeof detail === 'string' ? detail : 'Lỗi upload dữ liệu PDF');
      }

      onSuccess(data.project, data.documents);
      setFondCodeInput('');
      resetSelection();
      onClose();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Lỗi upload dữ liệu PDF');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-2xs flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-2xl rounded-2xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center">
              <FolderUp className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Upload Dữ liệu PDF theo Cấu trúc Lưu trữ
              </h3>
              <p className="text-xs text-slate-500">
                Tự động kiểm tra cây thư mục P01 &gt; H01 &gt; HS001 và khởi tạo dữ liệu đồng bộ
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-4">
          {/* 3 Chế độ Upload */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => {
                setMode('UPLOAD_FOND');
                resetSelection();
              }}
              className={`p-3 rounded-xl border text-left transition-all ${
                mode === 'UPLOAD_FOND'
                  ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600'
                  : 'border-slate-200 hover:bg-slate-50'
              }`}
            >
              <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <FolderTree className="w-4 h-4 text-blue-700" /> Up Phông lên Dự án
              </p>
              <p className="text-[11px] text-slate-500 mt-1 font-mono">
                P01 &gt; H01 &gt; HS001 &gt; .pdf
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setMode('UPLOAD_BOX');
                resetSelection();
              }}
              className={`p-3 rounded-xl border text-left transition-all ${
                mode === 'UPLOAD_BOX'
                  ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600'
                  : 'border-slate-200 hover:bg-slate-50'
              }`}
            >
              <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <Archive className="w-4 h-4 text-amber-600" /> Up Hộp lên Phông
              </p>
              <p className="text-[11px] text-slate-500 mt-1 font-mono">
                H01 &gt; HS001 &gt; .pdf
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setMode('UPLOAD_EXISTING_FOND');
                resetSelection();
              }}
              className={`p-3 rounded-xl border text-left transition-all ${
                mode === 'UPLOAD_EXISTING_FOND'
                  ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600'
                  : 'border-slate-200 hover:bg-slate-50'
              }`}
            >
              <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <FolderOpen className="w-4 h-4 text-emerald-600" /> Up theo Phông có sẵn
              </p>
              <p className="text-[11px] text-slate-500 mt-1 font-mono">
                HS001 &gt; .pdf hoặc file .pdf
              </p>
            </button>
          </div>

          {/* Chọn Dự án / Mã Phông / Phông / Hộp / Hồ sơ đích */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                Dự án đích *
              </label>
              <select
                value={activeProject?.id || ''}
                onChange={(e) => {
                  setSelectedProjectId(e.target.value);
                  setSelectedFondId('');
                  setSelectedBoxId('');
                  setSelectedCaseId('');
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold bg-white"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    [{p.projectCode}] {p.projectName}
                  </option>
                ))}
              </select>
            </div>

            {mode === 'UPLOAD_FOND' && (
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                  Mã Phông *
                </label>
                <input
                  type="text"
                  required
                  value={fondCodeInput}
                  onChange={(e) => {
                    setFondCodeInput(e.target.value);
                    setServerError('');
                  }}
                  placeholder="VD: PHONG-01 hoặc P01"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold uppercase bg-white focus:border-blue-600 focus:outline-none"
                />
              </div>
            )}

            {(mode === 'UPLOAD_BOX' || mode === 'UPLOAD_EXISTING_FOND') && (
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                  Phông lưu trữ có sẵn *
                </label>
                <select
                  value={selectedFondId}
                  onChange={(e) => {
                    setSelectedFondId(e.target.value);
                    setSelectedBoxId('');
                    setSelectedCaseId('');
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold bg-white"
                >
                  <option value="">-- Chọn Phông --</option>
                  {(activeProject?.fonds || []).map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.fondCode} - {f.fondName}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {mode === 'UPLOAD_EXISTING_FOND' && (
              <>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                    Hộp lưu trữ có sẵn *
                  </label>
                  <select
                    value={selectedBoxId}
                    onChange={(e) => {
                      setSelectedBoxId(e.target.value);
                      setSelectedCaseId('');
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold bg-white"
                  >
                    <option value="">-- Chọn Hộp --</option>
                    {(activeFond?.boxes || []).map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.boxCode} - {b.boxName}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                    Hồ sơ đích (Tùy chọn)
                  </label>
                  <select
                    value={selectedCaseId}
                    onChange={(e) => {
                      setSelectedCaseId(e.target.value);
                      resetSelection();
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold bg-white"
                  >
                    <option value="">Tạo Hồ sơ mới từ thư mục HS001</option>
                    {(activeBox?.caseFiles || []).map((cf) => (
                      <option key={cf.id} value={cf.id}>
                        Nạp trực tiếp PDF vào: {cf.caseCode} - {cf.caseTitle}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}
          </div>

          {/* Khu vực chọn thư mục / file */}
          <div className="border-2 border-dashed border-slate-300 rounded-xl p-5 text-center space-y-2.5 bg-white">
            <p className="text-xs font-bold text-slate-800">
              {mode === 'UPLOAD_FOND' &&
                'Chọn thư mục gốc có dạng: Phông (hoặc P01) > H01 > HS001 > .pdf'}
              {mode === 'UPLOAD_BOX' &&
                'Chọn thư mục gốc có dạng: H01 > HS001 > .pdf'}
              {mode === 'UPLOAD_EXISTING_FOND' &&
                (!selectedCaseId
                  ? 'Chọn thư mục hồ sơ có dạng: HS001 > .pdf'
                  : 'Chọn các tệp .pdf cần nạp vào Hồ sơ đã chọn')}
            </p>

            {mode === 'UPLOAD_EXISTING_FOND' && selectedCaseId ? (
              <>
                <button
                  type="button"
                  onClick={() => flatFileInputRef.current?.click()}
                  className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Upload className="w-4 h-4" /> Chọn các file PDF
                </button>
                <input
                  ref={flatFileInputRef}
                  type="file"
                  accept="application/pdf"
                  multiple
                  onChange={(e) => {
                    setServerError('');
                    setRawFiles(Array.from(e.target.files || []));
                  }}
                  className="hidden"
                />
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => folderInputRef.current?.click()}
                  className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <FolderUp className="w-4 h-4" /> Chọn Thư mục từ máy tính
                </button>
                <input
                  ref={folderInputRef}
                  type="file"
                  multiple
                  {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
                  onChange={(e) => {
                    setServerError('');
                    setRawFiles(Array.from(e.target.files || []));
                  }}
                  className="hidden"
                />
              </>
            )}
          </div>

          {/* Thông báo lỗi cấu trúc */}
          {validation.errors.length > 0 && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 space-y-1.5">
              <p className="text-xs font-bold text-red-800 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                Cấu trúc thư mục không hợp lệ — Không thể upload ({validation.errors.length} lỗi):
              </p>
              <ul className="text-[11px] text-red-700 list-disc pl-5 space-y-0.5 max-h-32 overflow-y-auto">
                {validation.errors.slice(0, 10).map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          {serverError && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 whitespace-pre-line font-medium">
              {serverError}
            </div>
          )}

          {/* Xem trước cấu trúc hợp lệ */}
          {validation.isValid && (
            <div className="p-4 rounded-xl bg-emerald-50/80 border border-emerald-200 space-y-1.5">
              <p className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                Cấu trúc hợp lệ: {validation.entries.length} tệp PDF sẵn sàng khởi tạo
                {mode === 'UPLOAD_FOND' && fondCodeInput.trim() && (
                  <span className="ml-1 px-2 py-0.5 rounded bg-emerald-200/80 text-emerald-950 font-mono">
                    Mã Phông: {fondCodeInput.trim().toUpperCase()}
                  </span>
                )}
              </p>
              <div className="text-[11px] text-emerald-800 space-y-0.5 max-h-28 overflow-y-auto font-mono">
                {validation.entries.slice(0, 8).map((item, idx) => (
                  <div key={idx} className="flex items-center gap-1.5 truncate">
                    <FileText className="w-3 h-3 shrink-0" /> {item.relativePath}
                  </div>
                ))}
                {validation.entries.length > 8 && (
                  <p className="italic">...và {validation.entries.length - 8} tệp khác</p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700 hover:bg-slate-100"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={!validation.isValid || isSubmitting}
            onClick={handleConfirmUpload}
            className="px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-40 text-white text-xs font-bold shadow-xs"
          >
            {isSubmitting ? 'Đang tạo cây thư mục & lưu PDF...' : 'Xác nhận Upload'}
          </button>
        </div>
      </div>
    </div>
  );
};