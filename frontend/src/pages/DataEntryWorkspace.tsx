import React, { useState, useEffect, useRef } from 'react';
import {
  Briefcase,
  Filter,
  CheckCircle2,
  Clock,
  ArrowRight,
  ArrowLeft,
  ZoomIn,
  ZoomOut,
  RotateCw,
  FileText,
  ChevronLeft,
  ChevronRight,
  PanelLeft,
  Lock,
  Unlock,
  FolderOpen,
  Archive,
  Upload,
  AlertTriangle,
  StickyNote,
  X,
} from 'lucide-react';
import type {
  ProjectItem,
  PdfDocumentItem,
  UserAccount,
  FondItem,
} from '../types/amory';
import { api } from '../services/api';
import { getPermissions, canEditDocumentData } from '../utils/permissions';

interface DataEntryWorkspaceProps {
  projects: ProjectItem[];
  documents: PdfDocumentItem[];
  currentUser: UserAccount;
  onSaveDocumentEntry: (
    docId: string,
    values: Record<string, string>,
    startedAt: string,
    completedAt: string,
    durationSeconds: number
  ) => Promise<boolean>;
  onAddDocumentsToCase: (newDocs: PdfDocumentItem[]) => void;
  onReportDocumentError: (docId: string, errorNote: string | null) => void;
  onReviewDocument: (
    docId: string,
    decision: 'APPROVE' | 'RETURN',
    reviewNote?: string
  ) => void;
}

interface BatchEntryCard {
  fond: FondItem;
  project: ProjectItem;
  batchCode: string;
  totalDocs: number;
  needEntryCount: number;
  submittedCount: number;
  approvedCount: number;
  errorDocs: PdfDocumentItem[];
  statusLabel: string;
  statusType: 'PARTIAL' | 'APPROVED' | 'NEED_ENTRY';
}

export const DataEntryWorkspace: React.FC<DataEntryWorkspaceProps> = ({
  projects,
  documents,
  currentUser,
  onSaveDocumentEntry,
  onAddDocumentsToCase,
  onReportDocumentError,
  onReviewDocument,
}) => {
  const perms = getPermissions(currentUser.role);
  const canUploadPdfInWorkspace = perms.uploadFolder !== 'NONE';
  const canReviewDocuments =
    currentUser.role === 'ADMIN' ||
    currentUser.role === 'MANAGER' ||
    currentUser.role === 'PM';

  const [selectedBatch, setSelectedBatch] = useState<{
    projectId: string;
    fondId: string;
  } | null>(null);

  // Bộ lọc ở Giao diện Tổng quan Nhập liệu (Màn hình 1)
  const [filterProjectId, setFilterProjectId] = useState<string>('ALL');
  const [searchBatchQuery, setSearchBatchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | 'NEED_ENTRY' | 'DONE' | 'HAS_ERROR'
  >('ALL');

  // Bộ lọc Hộp & Hồ sơ ở Màn hình 2
  const [selectedBoxId, setSelectedBoxId] = useState<string>('ALL');
  const [selectedCaseFileId, setSelectedCaseFileId] = useState<string>('ALL');
  const [selectedDocId, setSelectedDocId] = useState<string>('');
  const [showDocListPanel, setShowDocListPanel] = useState<boolean>(true);
  const [allowEditApproved, setAllowEditApproved] = useState<boolean>(false);
  const [isUploading, setIsUploading] = useState<boolean>(false);

  // State Nút Note báo lỗi file
  const [showErrorNoteBox, setShowErrorNoteBox] = useState<boolean>(false);
  const [draftErrorNote, setDraftErrorNote] = useState<string>('');

  // State Trình xem PDF giữa
  const [zoomPercent, setZoomPercent] = useState<number>(100);
  const [rotationDeg, setRotationDeg] = useState<number>(0);

  // State Form nhập liệu động bên phải
  const [formState, setFormState] = useState<Record<string, string>>({});
  const [docStartTime, setDocStartTime] = useState<number>(Date.now());
  const [pdfPreview, setPdfPreview] = useState<{ docId: string; url: string } | null>(
    null
  );
  const [pdfLoadError, setPdfLoadError] = useState<{
    docId: string;
    message: string;
  } | null>(null);
  const fileUploadRef = useRef<HTMLInputElement | null>(null);

  // Xây dựng danh sách Batch tương ứng với từng Phông trong Dự án được phân quyền
  const allBatches: BatchEntryCard[] = projects.flatMap((prj, pIdx) =>
    prj.fonds.map((fond, fIdx) => {
      const fondDocs = documents.filter(
        (d) => d.projectId === prj.id && d.fondId === fond.id
      );
      const needEntry = fondDocs.filter((d) => d.status === 'PENDING').length;
      const submitted = fondDocs.filter((d) => d.status === 'SUBMITTED').length;
      const approved = fondDocs.filter((d) => d.status === 'COMPLETED').length;
      const errorDocs = fondDocs.filter((d) => d.hasError);
      const total = fondDocs.length;

      let statusLabel = 'Cần nhập liệu';
      let statusType: 'PARTIAL' | 'APPROVED' | 'NEED_ENTRY' = 'NEED_ENTRY';
      if (total > 0 && needEntry === 0 && submitted === 0) {
        statusLabel = 'Đã duyệt';
        statusType = 'APPROVED';
      } else if (approved > 0 || submitted > 0) {
        statusLabel = 'Duyệt một phần';
        statusType = 'PARTIAL';
      }

      return {
        fond,
        project: prj,
        batchCode: fond.batchCode || `BATCH-2026120${pIdx + 1}-0${850 + fIdx}`,
        totalDocs: total,
        needEntryCount: needEntry,
        submittedCount: submitted,
        approvedCount: approved,
        errorDocs,
        statusLabel,
        statusType,
      };
    })
  );

  // Lọc danh sách Batch
  const filteredBatches = allBatches.filter((b) => {
    if (filterProjectId !== 'ALL' && b.project.id !== filterProjectId) return false;
    if (statusFilter === 'NEED_ENTRY' && b.needEntryCount === 0) return false;
    if (statusFilter === 'DONE' && b.needEntryCount > 0) return false;
    if (statusFilter === 'HAS_ERROR' && b.errorDocs.length === 0) return false;
    if (searchBatchQuery.trim()) {
      const q = searchBatchQuery.toLowerCase();
      const hit =
        b.batchCode.toLowerCase().includes(q) ||
        b.fond.fondName.toLowerCase().includes(q) ||
        b.fond.fondCode.toLowerCase().includes(q) ||
        b.project.projectName.toLowerCase().includes(q) ||
        b.project.projectCode.toLowerCase().includes(q);
      if (!hit) return false;
    }
    return true;
  });

  // Thống kê KPI trên Giao diện Tổng quan Nhập liệu
  const totalDisplayedBatches = filteredBatches.length;
  const totalAllDocs = filteredBatches.reduce((s, b) => s + b.totalDocs, 0);
  const totalNeedEntryDocs = filteredBatches.reduce((s, b) => s + b.needEntryCount, 0);
  const totalWaitingReviewDocs = filteredBatches.reduce((s, b) => s + b.submittedCount, 0);
  const totalErrorFiles = filteredBatches.reduce((s, b) => s + b.errorDocs.length, 0);

  // Dữ liệu cho Màn hình 2
  const activeProject = projects.find((p) => p.id === selectedBatch?.projectId);
  const activeFond = activeProject?.fonds.find((f) => f.id === selectedBatch?.fondId);
  const availableBoxes = activeFond?.boxes || [];
  const activeBox = availableBoxes.find((b) => b.id === selectedBoxId);
  const availableCaseFiles =
    selectedBoxId === 'ALL'
      ? availableBoxes.flatMap((b) => b.caseFiles)
      : activeBox?.caseFiles || [];

  const workspaceDocs = documents.filter((d) => {
    if (!selectedBatch) return false;
    if (d.projectId !== selectedBatch.projectId || d.fondId !== selectedBatch.fondId) {
      return false;
    }
    if (selectedBoxId !== 'ALL' && d.boxId !== selectedBoxId) return false;
    if (selectedCaseFileId !== 'ALL' && d.caseFileId !== selectedCaseFileId) return false;
    return true;
  });

  const activeDoc =
    workspaceDocs.find((d) => d.id === selectedDocId) || workspaceDocs[0] || null;
  const activeDocIndex = activeDoc
    ? workspaceDocs.findIndex((d) => d.id === activeDoc.id)
    : -1;

  const projectVisibleFields = (activeProject?.formFields || [])
    .filter((f) => f.isVisible !== false)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const handleOpenBatchEntry = (
    projectId: string,
    fondId: string,
    focusDocId?: string
  ) => {
    setSelectedBatch({ projectId, fondId });
    setSelectedBoxId('ALL');
    setSelectedCaseFileId('ALL');
    setAllowEditApproved(false);
    setFormState({});
    if (focusDocId) {
      setSelectedDocId(focusDocId);
    } else {
      const firstDoc = documents.find(
        (d) => d.projectId === projectId && d.fondId === fondId
      );
      setSelectedDocId(firstDoc?.id || '');
    }
  };

  useEffect(() => {
    if (!activeDoc || !activeProject) return;
    setAllowEditApproved(false);
    setDocStartTime(Date.now());
    setShowErrorNoteBox(!!activeDoc.hasError);
    setDraftErrorNote(activeDoc.errorNote || '');

    const baseName = activeDoc.fileName.replace(/\.pdf$/i, '');
    const last7DigitsMatch = baseName.match(/(\d{7})$/);

    setFormState((prevForm) => {
      const nextValues: Record<string, string> = {};

      projectVisibleFields.forEach((field) => {
        const existing = activeDoc.formValues?.[field.fieldKey];
        if (existing !== undefined && existing !== '') {
          nextValues[field.fieldKey] = existing;
        } else if (field.isSticky && prevForm[field.fieldKey]) {
          nextValues[field.fieldKey] = prevForm[field.fieldKey];
        } else if (field.fieldKey === 'ma_dinh_danh' || field.fieldKey === 'ma_luu_tru') {
          nextValues[field.fieldKey] = field.defaultValue || baseName;
        } else if (field.fieldKey === 'ten_tai_lieu') {
          nextValues[field.fieldKey] = field.defaultValue || activeDoc.fileName;
        } else if (field.fieldKey === 'so_thu_tu') {
          nextValues[field.fieldKey] =
            field.defaultValue || (last7DigitsMatch ? last7DigitsMatch[1] : '0000001');
        } else {
          nextValues[field.fieldKey] = field.defaultValue || '';
        }
      });

      return nextValues;
    });
  }, [activeDoc?.id, activeProject?.id]);

  useEffect(() => {
    let cancelled = false;
    let objectUrl = '';

    if (activeDoc?.pdfUrl) {
      api
        .getDocumentFile(activeDoc.id)
        .then((file) => {
          objectUrl = URL.createObjectURL(file);
          if (cancelled) {
            URL.revokeObjectURL(objectUrl);
          } else {
            setPdfPreview({ docId: activeDoc.id, url: objectUrl });
          }
        })
        .catch((err: unknown) => {
          if (!cancelled) {
            setPdfLoadError({
              docId: activeDoc.id,
              message: err instanceof Error ? err.message : 'Không tải được file PDF',
            });
          }
        });
    }

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [activeDoc?.id, activeDoc?.pdfUrl]);

  const handleUploadPdfsIntoCurrentCase = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = e.target.files;
    if (!files || files.length === 0 || !activeProject || !activeFond) return;

    const targetBox =
      activeFond.boxes.find((b) => b.id === selectedBoxId) || activeFond.boxes[0];
    const targetCase =
      targetBox?.caseFiles.find((c) => c.id === selectedCaseFileId) ||
      targetBox?.caseFiles[0];

    if (!targetBox || !targetCase) {
      alert(
        'Phông này chưa có Hộp/Hồ sơ. Vui lòng tạo Hộp và Hồ sơ bên tab Dự án & Phông trước.'
      );
      e.target.value = '';
      return;
    }

    setIsUploading(true);
    try {
      const added = await api.uploadDocuments(
        activeProject.id,
        activeFond.id,
        targetBox.id,
        targetCase.id,
        currentUser.id,
        Array.from(files)
      );
      onAddDocumentsToCase(added);
      setSelectedBoxId(targetBox.id);
      setSelectedCaseFileId(targetCase.id);
      if (added[0]) {
        setSelectedDocId(added[0].id);
      }
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Lỗi khi tải file PDF lên server');
    } finally {
      setIsUploading(false);
      e.target.value = '';
    }
  };

  const handleSaveCurrentDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDoc) return;

    const now = Date.now();
    const durationSec = Math.max(1, Math.round((now - docStartTime) / 1000));
    const startStr = new Date(docStartTime).toTimeString().slice(0, 8);
    const endStr = new Date(now).toTimeString().slice(0, 8);

    const saved = await onSaveDocumentEntry(
      activeDoc.id,
      formState,
      startStr,
      endStr,
      durationSec
    );
    if (!saved) return;

    if (activeDocIndex >= 0 && activeDocIndex + 1 < workspaceDocs.length) {
      setSelectedDocId(workspaceDocs[activeDocIndex + 1].id);
    }
  };

  const handleSaveErrorNote = () => {
    if (!activeDoc) return;
    if (!draftErrorNote.trim()) {
      alert('Vui lòng nhập nội dung lỗi của file trước khi lưu Note.');
      return;
    }
    onReportDocumentError(activeDoc.id, draftErrorNote.trim());
  };

  // ============================================================================
  // MÀN HÌNH 1: TỔNG QUAN NHẬP LIỆU CHUNG (DANH SÁCH GÓI BATCH & BÁO LỖI FILE)
  // ============================================================================
  if (!selectedBatch) {
    return (
      <div className="space-y-5">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
            <div className="lg:col-span-4">
              <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1.5">
                DỰ ÁN
              </label>
              <select
                value={filterProjectId}
                onChange={(e) => setFilterProjectId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-medium text-slate-800 bg-white focus:border-blue-600 outline-hidden"
              >
                <option value="ALL">Tất cả dự án được phân quyền</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    [{p.projectCode}] {p.projectName}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-8">
              <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1.5">
                TÌM KIẾM GÓI
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[180px]">
                  <input
                    type="text"
                    value={searchBatchQuery}
                    onChange={(e) => setSearchBatchQuery(e.target.value)}
                    placeholder="Mã batch, tên phông, dự án..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:border-blue-600 outline-hidden"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setStatusFilter('NEED_ENTRY')}
                  className={`px-3.5 py-2.5 rounded-xl text-xs font-bold border transition-colors ${
                    statusFilter === 'NEED_ENTRY'
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  Cần nhập liệu
                </button>

                <button
                  type="button"
                  onClick={() => setStatusFilter('HAS_ERROR')}
                  className={`px-3.5 py-2.5 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition-colors ${
                    statusFilter === 'HAS_ERROR'
                      ? 'bg-red-600 text-white border-red-600'
                      : 'bg-red-50/70 text-red-700 border-red-200 hover:bg-red-100'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5" /> Có báo lỗi file
                </button>

                <button
                  type="button"
                  onClick={() => setStatusFilter('DONE')}
                  className={`px-3.5 py-2.5 rounded-xl text-xs font-bold border transition-colors ${
                    statusFilter === 'DONE'
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  Đã gửi/hoàn tất
                </button>

                <button
                  type="button"
                  onClick={() => setStatusFilter('ALL')}
                  className={`px-3.5 py-2.5 rounded-xl text-xs font-bold border transition-colors ${
                    statusFilter === 'ALL'
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  Tất cả
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* 5 Thẻ Thống kê Tổng hợp */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[11px] font-bold text-slate-500 uppercase">DỰ ÁN ĐANG HIỂN THỊ</p>
              <p className="text-2xl font-bold text-slate-900 mt-0.5">{totalDisplayedBatches}</p>
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[11px] font-bold text-slate-500 uppercase">TỔNG TÀI LIỆU</p>
              <p className="text-2xl font-bold text-slate-900 mt-0.5">
                {totalAllDocs.toLocaleString('vi-VN')}
              </p>
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[11px] font-bold text-slate-500 uppercase">CẦN NHẬP LIỆU</p>
              <p className="text-2xl font-bold text-slate-900 mt-0.5">
                {totalNeedEntryDocs.toLocaleString('vi-VN')}
              </p>
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-full bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[11px] font-bold text-slate-500 uppercase">CHỜ KIỂM DUYỆT</p>
              <p className="text-2xl font-bold text-slate-900 mt-0.5">
                {totalWaitingReviewDocs.toLocaleString('vi-VN')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              setStatusFilter((prev) => (prev === 'HAS_ERROR' ? 'ALL' : 'HAS_ERROR'))
            }
            className={`p-4 rounded-2xl border text-left shadow-xs flex items-center gap-3.5 transition-all ${
              totalErrorFiles > 0
                ? 'bg-red-50/70 border-red-200 hover:border-red-400'
                : 'bg-white border-slate-200'
            }`}
          >
            <div className="w-10 h-10 rounded-full bg-red-100 text-red-600 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[11px] font-bold text-red-700 uppercase">BÁO LỖI FILE</p>
              <p className="text-2xl font-bold text-red-700 mt-0.5">{totalErrorFiles}</p>
            </div>
          </button>
        </div>

        {/* Danh sách Gói Batch Nhập liệu */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Briefcase className="w-5 h-5 text-blue-700" /> Dự án nhập liệu
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {filterProjectId === 'ALL'
                  ? 'Tất cả dự án được phân quyền'
                  : projects.find((p) => p.id === filterProjectId)?.projectName}
              </p>
            </div>
            <span className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5" /> {filteredBatches.length} gói
            </span>
          </div>

          {filteredBatches.length === 0 ? (
            <div className="text-center py-12 text-sm text-slate-400">
              {projects.length === 0
                ? 'Tài khoản của bạn chưa được phân công vào dự án nào. Vui lòng liên hệ Quản lý.'
                : 'Không tìm thấy gói phông nào phù hợp với điều kiện lọc.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {filteredBatches.map((item) => (
                <div
                  key={`${item.project.id}-${item.fond.id}`}
                  className={`p-5 rounded-2xl border transition-all bg-white flex flex-col justify-between space-y-4 ${
                    item.errorDocs.length > 0
                      ? 'border-red-300 shadow-xs'
                      : 'border-slate-200 hover:border-blue-300 hover:shadow-md'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Briefcase className="w-4 h-4 text-blue-700 shrink-0" />
                        <h3 className="text-base font-bold text-slate-900 truncate">
                          {item.fond.fondName}
                        </h3>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {item.errorDocs.length > 0 && (
                          <span className="px-2.5 py-1 rounded-full bg-red-100 text-red-700 border border-red-200 text-xs font-bold flex items-center gap-1">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            {item.errorDocs.length} báo lỗi file
                          </span>
                        )}
                        <span
                          className={`px-3 py-1 rounded-full text-xs font-bold ${
                            item.statusType === 'APPROVED'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : item.statusType === 'PARTIAL'
                              ? 'bg-blue-50 text-blue-700 border border-blue-200'
                              : 'bg-amber-50 text-amber-800 border border-amber-200'
                          }`}
                        >
                          {item.statusLabel}
                        </span>
                      </div>
                    </div>

                    <p className="text-xs text-slate-500 mt-1.5 truncate">
                      <span className="font-semibold text-slate-700">{item.batchCode}</span> •{' '}
                      <span className="font-bold text-blue-700">[{item.project.projectCode}]</span>{' '}
                      {item.project.projectName} • {item.fond.boxes.length} Hộp
                    </p>

                    {item.errorDocs.length > 0 && (
                      <div className="mt-3 p-2.5 rounded-xl bg-red-50 border border-red-200 space-y-1">
                        <p className="text-[11px] font-bold text-red-800 flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          Thông tin nhập liệu có báo lỗi file:
                        </p>
                        {item.errorDocs.map((errDoc) => (
                          <div
                            key={errDoc.id}
                            className="flex items-center justify-between gap-2 text-[11px] text-red-900 pl-4"
                          >
                            <span className="truncate">
                              <b>{errDoc.fileName}:</b> {errDoc.errorNote}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                handleOpenBatchEntry(
                                  item.project.id,
                                  item.fond.id,
                                  errDoc.id
                                )
                              }
                              className="text-red-700 underline font-bold shrink-0 hover:text-red-950"
                            >
                              Xem file
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="grid grid-cols-4 gap-2.5 mt-4">
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                        <p className="text-[11px] text-slate-500">Tổng</p>
                        <p className="text-base font-bold text-slate-900 mt-0.5">
                          {item.totalDocs.toLocaleString('vi-VN')}
                        </p>
                      </div>
                      <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/70">
                        <p className="text-[11px] text-amber-800">Cần nhập</p>
                        <p className="text-base font-bold text-slate-900 mt-0.5">
                          {item.needEntryCount.toLocaleString('vi-VN')}
                        </p>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                        <p className="text-[11px] text-slate-500">Đã gửi</p>
                        <p className="text-base font-bold text-slate-900 mt-0.5">
                          {item.submittedCount.toLocaleString('vi-VN')}
                        </p>
                      </div>
                      <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/70">
                        <p className="text-[11px] text-emerald-800">Đã duyệt</p>
                        <p className="text-base font-bold text-slate-900 mt-0.5">
                          {item.approvedCount.toLocaleString('vi-VN')}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-4 text-slate-500">
                      <span className="flex items-center gap-1">
                        <FileText className="w-3.5 h-3.5" />
                        {item.approvedCount + item.submittedCount}/{item.totalDocs} tài liệu đã
                        gửi/khóa
                      </span>
                      <span className="flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" /> Hạn: {item.project.endDate}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleOpenBatchEntry(item.project.id, item.fond.id)}
                      className="text-blue-700 hover:text-blue-900 font-bold flex items-center gap-1 text-sm cursor-pointer"
                    >
                      Mở nhập liệu <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ============================================================================
  // MÀN HÌNH 2: GIAO DIỆN NHẬP LIỆU CHI TIẾT 3 CỘT + NÚT NOTE BÁO LỖI FILE
  // ============================================================================
  const pendingInViewCount = workspaceDocs.filter((d) => d.status === 'PENDING').length;
  const lockedInViewCount = workspaceDocs.filter((d) => d.status !== 'PENDING').length;
  const errorInViewCount = workspaceDocs.filter((d) => d.hasError).length;

  const canEditApproved =
    currentUser.role === 'ADMIN' ||
    currentUser.role === 'MANAGER' ||
    currentUser.role === 'PM';

  const hasBaseEditPermission = activeDoc
    ? canEditDocumentData(currentUser, activeDoc, projects, documents)
    : false;

  const isReadOnlyDoc =
    !activeDoc ||
    !hasBaseEditPermission ||
    (activeDoc.status === 'COMPLETED' && !(allowEditApproved && canEditApproved));

  return (
    <div className="space-y-3">
      {/* Thanh công cụ trên cùng của Giao diện Nhập liệu */}
      <div className="bg-white px-4 py-2.5 rounded-xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-bold text-slate-900 text-sm">Nhập liệu</span>
          <span className="px-2.5 py-1 rounded-md bg-blue-50 text-blue-700 font-bold">
            Cần xử lý {pendingInViewCount}/{workspaceDocs.length}
          </span>
          {errorInViewCount > 0 && (
            <span className="px-2.5 py-1 rounded-md bg-red-100 text-red-700 font-bold flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5" /> {errorInViewCount} file lỗi
            </span>
          )}
          <span className="text-slate-500">
            - Đã nhập/khóa {lockedInViewCount} • Tài liệu{' '}
            {activeDocIndex >= 0 ? activeDocIndex + 1 : 0}/{workspaceDocs.length}
            {activeDoc ? ` • ${activeDoc.fileName}` : ''}
          </span>
        </div>

        {/* Bộ chọn Hộp & Hồ sơ */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-200">
            <Archive className="w-3.5 h-3.5 text-amber-600" />
            <select
              value={selectedBoxId}
              onChange={(e) => {
                setSelectedBoxId(e.target.value);
                setSelectedCaseFileId('ALL');
              }}
              className="text-xs font-semibold text-slate-800 bg-transparent outline-hidden"
            >
              <option value="ALL">Tất cả Hộp ({availableBoxes.length})</option>
              {availableBoxes.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.boxCode} - {b.boxName}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-200">
            <FolderOpen className="w-3.5 h-3.5 text-emerald-600" />
            <select
              value={selectedCaseFileId}
              onChange={(e) => setSelectedCaseFileId(e.target.value)}
              className="text-xs font-semibold text-slate-800 bg-transparent outline-hidden max-w-[200px] truncate"
            >
              <option value="ALL">Tất cả Hồ sơ ({availableCaseFiles.length})</option>
              {availableCaseFiles.map((cf) => (
                <option key={cf.id} value={cf.id}>
                  {cf.caseCode} - {cf.caseTitle}
                </option>
              ))}
            </select>
          </div>

          {canUploadPdfInWorkspace && (
            <>
              <button
                type="button"
                disabled={isUploading}
                onClick={() => fileUploadRef.current?.click()}
                className="px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50/70 hover:bg-blue-100 disabled:opacity-50 text-blue-700 text-xs font-semibold flex items-center gap-1"
              >
                <Upload className="w-3.5 h-3.5" /> {isUploading ? 'Đang tải...' : 'Nạp PDF'}
              </button>
              <input
                ref={fileUploadRef}
                type="file"
                accept="application/pdf"
                multiple
                onChange={handleUploadPdfsIntoCurrentCase}
                className="hidden"
              />
            </>
          )}

          <button
            type="button"
            onClick={() => setShowDocListPanel((v) => !v)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1"
          >
            <PanelLeft className="w-3.5 h-3.5" /> {showDocListPanel ? 'Thu DS' : 'Mở DS'}
          </button>

          <button
            type="button"
            onClick={() => setSelectedBatch(null)}
            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-bold flex items-center gap-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Batch
          </button>
        </div>
      </div>

      {/* Bố cục 3 cột chính */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 h-[calc(100vh-148px)] min-h-[600px]">
        {/* CỘT 1: DANH SÁCH TÀI LIỆU */}
        {showDocListPanel && (
          <div className="lg:col-span-3 bg-white rounded-xl border border-slate-200 flex flex-col overflow-hidden">
            <div className="p-3.5 border-b border-slate-100">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800 uppercase flex items-center gap-1.5">
                  <FileText className="w-4 h-4 text-blue-700" /> DANH SÁCH TÀI LIỆU
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {workspaceDocs.length} tài liệu • {pendingInViewCount} cần xử lý
              </p>
            </div>

            <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
              {workspaceDocs.length === 0 && (
                <p className="text-xs text-slate-400 text-center py-8 px-2">
                  Hồ sơ này chưa có file PDF nào.
                </p>
              )}

              {workspaceDocs.map((doc, idx) => {
                const isSelected = doc.id === activeDoc?.id;
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => setSelectedDocId(doc.id)}
                    className={`w-full text-left p-3 rounded-xl border transition-all ${
                      doc.hasError
                        ? isSelected
                          ? 'border-red-500 bg-red-50/70 shadow-xs'
                          : 'border-red-300 bg-red-50/30 hover:bg-red-50/60'
                        : isSelected
                        ? 'border-blue-600 bg-blue-50/70 shadow-xs'
                        : 'border-slate-200/80 hover:bg-slate-50 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[11px] font-bold text-slate-400">#{idx + 1}</span>
                      <div className="flex items-center gap-1">
                        {doc.hasError && (
                          <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-700 text-[10px] font-bold flex items-center gap-0.5">
                            <AlertTriangle className="w-3 h-3" /> Lỗi file
                          </span>
                        )}
                        {doc.status === 'COMPLETED' ? (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold">
                            Đã duyệt
                          </span>
                        ) : doc.status === 'SUBMITTED' ? (
                          <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 text-[10px] font-bold">
                            Đã gửi
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                            Cần nhập
                          </span>
                        )}
                      </div>
                    </div>

                    <p className="text-xs font-bold text-slate-900 mt-1 truncate">
                      {doc.fileName}
                    </p>
                    <p className="text-[10px] font-mono text-slate-400 mt-0.5 truncate">
                      {doc.docCode}
                    </p>

                    {doc.hasError && doc.errorNote && (
                      <div className="mt-2 px-2 py-1.5 rounded-lg bg-red-100/80 border border-red-200 text-[11px] text-red-800 leading-snug">
                        <b>Note lỗi:</b> {doc.errorNote}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* CỘT 2: TRÌNH XEM TÀI LIỆU PDF */}
        <div
          className={`${
            showDocListPanel ? 'lg:col-span-5' : 'lg:col-span-7'
          } bg-slate-800 rounded-xl border border-slate-700 flex flex-col overflow-hidden`}
        >
          <div className="h-11 bg-slate-900 px-3 flex items-center justify-between text-slate-200 text-xs shrink-0">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-slate-800 font-mono">
                1 / {activeDoc?.pageCount || 1}
              </span>
              <button
                type="button"
                onClick={() => setZoomPercent((z) => Math.max(60, z - 15))}
                className="p-1.5 hover:bg-slate-800 rounded"
                title="Thu nhỏ"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="font-semibold w-10 text-center">{zoomPercent}%</span>
              <button
                type="button"
                onClick={() => setZoomPercent((z) => Math.min(180, z + 15))}
                className="p-1.5 hover:bg-slate-800 rounded"
                title="Phóng to"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setRotationDeg((r) => (r + 90) % 360)}
                className="p-1.5 hover:bg-slate-800 rounded"
                title="Xoay 90 độ"
              >
                <RotateCw className="w-4 h-4" />
              </button>
            </div>

            <span className="text-[11px] text-slate-400 truncate max-w-[180px]">
              {activeDoc?.folderName}
            </span>
          </div>

          <div className="flex-1 overflow-auto p-4 flex items-center justify-center bg-slate-700/70">
            {!activeDoc ? (
              <p className="text-xs text-slate-300">Chưa có tài liệu nào được chọn.</p>
            ) : activeDoc.pdfUrl && pdfPreview?.docId === activeDoc.id ? (
              <iframe
                src={pdfPreview.url}
                title={activeDoc.fileName}
                className="w-full h-full rounded bg-white"
              />
            ) : activeDoc.pdfUrl ? (
              <div className="p-4 text-sm text-red-200">
                {(pdfLoadError?.docId === activeDoc.id && pdfLoadError.message) ||
                  'Đang tải file PDF...'}
              </div>
            ) : (
              <div
                style={{
                  transform: `scale(${zoomPercent / 100}) rotate(${rotationDeg}deg)`,
                  transformOrigin: 'center center',
                }}
                className="bg-white text-slate-900 w-full max-w-[520px] p-7 rounded shadow-xl border border-slate-300 transition-transform space-y-4 font-serif"
              >
                <div className="flex justify-between text-[11px] border-b border-slate-300 pb-3">
                  <div className="text-center">
                    <p className="font-bold uppercase">
                      {activeDoc.formValues.co_quan_ban_hanh || 'UBND TỈNH / SỞ BAN NGÀNH'}
                    </p>
                    <p className="text-slate-600">
                      Số: {activeDoc.formValues.so_tai_lieu || '124'}/
                      {activeDoc.formValues.ky_hieu || 'QĐ-UBND'}
                    </p>
                  </div>
                  <div className="text-center">
                    <p className="font-bold uppercase">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</p>
                    <p className="font-semibold underline">Độc lập - Tự do - Hạnh phúc</p>
                    <p className="italic text-[10px] mt-1">
                      Ngày {activeDoc.formValues.ngay_thang_nam || '12/03/2024'}
                    </p>
                  </div>
                </div>

                <div className="text-center space-y-1">
                  <p className="text-xs font-bold uppercase tracking-wide">
                    TRÍCH LỤC VĂN BẢN LƯU TRỮ SỐ HÓA
                  </p>
                  <p className="text-[11px] text-slate-600">
                    Mã định danh: <b>{activeDoc.formValues.ma_dinh_danh || activeDoc.fileName}</b> •
                    Tờ số: <b>{activeDoc.formValues.to_so || '01'}</b>
                  </p>
                </div>

                <div className="border border-slate-400 text-[10px]">
                  <div className="grid grid-cols-3 bg-slate-100 font-bold border-b border-slate-400 p-1.5">
                    <span>Chỉ tiêu thống kê</span>
                    <span className="text-center">Kế hoạch</span>
                    <span className="text-right">Thực hiện</span>
                  </div>
                  <div className="grid grid-cols-3 border-b border-slate-300 p-1.5">
                    <span>Tổng diện tích gieo trồng (ha)</span>
                    <span className="text-center">42.500</span>
                    <span className="text-right">41.890</span>
                  </div>
                  <div className="grid grid-cols-3 p-1.5">
                    <span>Hồ sơ hoàn chỉnh</span>
                    <span className="text-center">1.250</span>
                    <span className="text-right">1.248</span>
                  </div>
                </div>

                <p className="text-[11px] leading-relaxed text-justify text-slate-700">
                  Căn cứ Luật Lưu trữ và quy trình chỉnh lý, số hóa tài liệu hành chính điện tử;
                  đơn vị lưu trữ xác nhận tính toàn vẹn của tệp tài liệu{' '}
                  <b>{activeDoc.fileName}</b> thuộc hồ sơ <b>{activeDoc.folderName}</b>.
                </p>

                <div className="flex justify-end pt-2">
                  <div className="text-center relative px-6 py-2">
                    <p className="text-[10px] font-bold uppercase">THỦ TRƯỞNG ĐƠN VỊ</p>
                    <div className="my-1 inline-block px-3 py-1 border-2 border-red-600/80 text-red-600/80 rounded-full text-[9px] font-bold uppercase -rotate-6">
                      ĐÃ ĐỐI CHIẾU BẢN GỐC
                    </div>
                    <p className="text-[10px] font-semibold">Đã ký & đóng dấu</p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* CỘT 3: FORM DỮ LIỆU NHẬP LIỆU ĐỘNG THEO TỪNG DỰ ÁN + NÚT NOTE BÁO LỖI */}
        <div
          className={`${
            showDocListPanel ? 'lg:col-span-4' : 'lg:col-span-5'
          } bg-white rounded-xl border border-slate-200 flex flex-col overflow-hidden`}
        >
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
            <div className="min-w-0">
              <h3 className="text-xs font-bold text-slate-900 uppercase flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-blue-700" /> DỮ LIỆU NHẬP LIỆU
              </h3>
              <p className="text-xs font-semibold text-slate-600 truncate mt-0.5">
                {activeDoc?.fileName || '---'}
              </p>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {activeDoc && (
                <button
                  type="button"
                  onClick={() => setShowErrorNoteBox((v) => !v)}
                  className={`px-2.5 py-1 rounded-lg border text-xs font-bold flex items-center gap-1 transition-colors ${
                    activeDoc.hasError
                      ? 'bg-red-600 text-white border-red-600'
                      : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-300'
                  }`}
                  title="Ghi chú báo lỗi trên file PDF này"
                >
                  <StickyNote className="w-3.5 h-3.5" /> Note
                </button>
              )}

              <button
                type="button"
                disabled={activeDocIndex <= 0}
                onClick={() =>
                  activeDocIndex > 0 &&
                  setSelectedDocId(workspaceDocs[activeDocIndex - 1].id)
                }
                className="px-2 py-1 rounded border border-slate-300 text-xs font-semibold text-slate-600 disabled:opacity-40 flex items-center"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Trước
              </button>
              <button
                type="button"
                disabled={activeDocIndex < 0 || activeDocIndex >= workspaceDocs.length - 1}
                onClick={() =>
                  activeDocIndex + 1 < workspaceDocs.length &&
                  setSelectedDocId(workspaceDocs[activeDocIndex + 1].id)
                }
                className="px-2 py-1 rounded border border-slate-300 text-xs font-semibold text-slate-600 disabled:opacity-40 flex items-center"
              >
                Sau <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <form
            onSubmit={handleSaveCurrentDocument}
            className="flex-1 overflow-y-auto p-4 space-y-3.5"
          >
            {showErrorNoteBox && activeDoc && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-red-800 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-red-600" />
                    Note báo lỗi file: {activeDoc.fileName}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowErrorNoteBox(false)}
                    className="text-red-400 hover:text-red-700"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex flex-wrap gap-1">
                  {[
                    'Mờ chữ / khó đọc',
                    'Thiếu trang scan',
                    'Scan nghiêng / ngược',
                    'Rách / mất góc',
                  ].map((quickTag) => (
                    <button
                      key={quickTag}
                      type="button"
                      onClick={() =>
                        setDraftErrorNote((prev) =>
                          prev ? `${prev}; ${quickTag}` : quickTag
                        )
                      }
                      className="px-2 py-0.5 rounded bg-white border border-red-200 text-[10px] font-semibold text-red-700 hover:bg-red-100"
                    >
                      + {quickTag}
                    </button>
                  ))}
                </div>

                <textarea
                  rows={2}
                  value={draftErrorNote}
                  onChange={(e) => setDraftErrorNote(e.target.value)}
                  placeholder="Mô tả chi tiết lỗi nhìn thấy trên file (VD: Trang 2 bị mờ số quyết định)..."
                  className="w-full px-2.5 py-1.5 rounded-lg border border-red-300 text-xs bg-white focus:border-red-600 outline-hidden"
                />

                <div className="flex items-center justify-end gap-2">
                  {activeDoc.hasError && (
                    <button
                      type="button"
                      onClick={() => {
                        onReportDocumentError(activeDoc.id, null);
                        setDraftErrorNote('');
                        setShowErrorNoteBox(false);
                      }}
                      className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Xóa báo lỗi
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleSaveErrorNote}
                    className="px-3 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold"
                  >
                    Lưu Note lỗi
                  </button>
                </div>
              </div>
            )}

            {/* Thông báo trạng thái khóa sửa theo phân quyền */}
            {isReadOnlyDoc && activeDoc && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    {!hasBaseEditPermission
                      ? 'Tài liệu này do nhân sự khác nhập. Bạn chỉ được chỉnh sửa dữ liệu cá nhân.'
                      : 'Tài liệu đã được duyệt. Dữ liệu chỉ được xem.'}
                  </span>
                  {canEditApproved && activeDoc.status === 'COMPLETED' && (
                    <button
                      type="button"
                      onClick={() => setAllowEditApproved(true)}
                      className="px-2 py-0.5 rounded bg-white border border-emerald-300 text-emerald-800 font-semibold flex items-center gap-1 hover:bg-emerald-100 shrink-0"
                    >
                      <Unlock className="w-3 h-3" /> Mở sửa
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Nút Kiểm duyệt cho ADMIN / MANAGER / PM */}
            {canReviewDocuments && activeDoc?.status === 'SUBMITTED' && (
              <div className="flex items-center justify-end gap-2 rounded-xl border border-blue-200 bg-blue-50 p-3">
                <button
                  type="button"
                  onClick={() => {
                    const note = window.prompt('Nhập lý do trả tài liệu để nhập lại:');
                    if (note?.trim()) {
                      onReviewDocument(activeDoc.id, 'RETURN', note.trim());
                    }
                  }}
                  className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-bold text-amber-800"
                >
                  Trả nhập lại
                </button>
                <button
                  type="button"
                  onClick={() => onReviewDocument(activeDoc.id, 'APPROVE')}
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white"
                >
                  Duyệt tài liệu
                </button>
              </div>
            )}

            {/* Render động các trường theo Biểu mẫu riêng của Dự án */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {projectVisibleFields.map((field) => {
                const isFullWidth =
                  field.fieldType === 'TEXTAREA' ||
                  field.fieldKey === 'co_quan_ban_hanh' ||
                  field.fieldKey === 'trich_yeu';

                return (
                  <div
                    key={field.id}
                    className={isFullWidth ? 'sm:col-span-2' : undefined}
                  >
                    <label className="block text-xs font-bold text-slate-800 mb-1">
                      {field.fieldLabel}{' '}
                      {field.isRequired && <span className="text-red-600">*</span>}
                    </label>

                    {field.fieldType === 'TEXTAREA' ? (
                      <textarea
                        rows={2}
                        required={field.isRequired}
                        disabled={isReadOnlyDoc}
                        value={formState[field.fieldKey] || ''}
                        onChange={(e) =>
                          setFormState((s) => ({
                            ...s,
                            [field.fieldKey]: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white disabled:bg-slate-50"
                      />
                    ) : field.fieldType === 'SELECT' ? (
                      <select
                        required={field.isRequired}
                        disabled={isReadOnlyDoc}
                        value={formState[field.fieldKey] || ''}
                        onChange={(e) =>
                          setFormState((s) => ({
                            ...s,
                            [field.fieldKey]: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white disabled:bg-slate-50"
                      >
                        {(field.options && field.options.length > 0
                          ? field.options
                          : ['Lựa chọn 1', 'Lựa chọn 2']
                        ).map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type={
                          field.fieldType === 'DATE'
                            ? 'date'
                            : field.fieldType === 'NUMBER'
                            ? 'number'
                            : 'text'
                        }
                        required={field.isRequired}
                        disabled={isReadOnlyDoc}
                        value={formState[field.fieldKey] || ''}
                        onChange={(e) =>
                          setFormState((s) => ({
                            ...s,
                            [field.fieldKey]: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white disabled:bg-slate-50"
                      />
                    )}

                    {field.helperText && (
                      <p className="text-[10px] text-slate-400 mt-0.5">{field.helperText}</p>
                    )}
                  </div>
                );
              })}
            </div>

            {!isReadOnlyDoc && activeDoc && (
              <div className="pt-2 border-t border-slate-100 flex items-center gap-2">
                <button
                  type="submit"
                  className="flex-1 py-2.5 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold shadow-xs transition-colors"
                >
                  Lưu & Gửi kiểm duyệt →
                </button>
              </div>
            )}
          </form>
        </div>
      </div>
    </div>
  );
};