import React, { useState } from 'react';
import {
  Plus,
  Trash2,
  Edit3,
  Layers,
  Archive,
  FolderOpen,
  FolderUp,
  ChevronRight,
  ChevronDown,
  AlertTriangle,
  TrendingDown,
  Calendar,
  UserCheck,
  X,
  Check,
  Eye,
  FileText,
  ExternalLink,
  Download,
  Loader2,
  Target,
  Database,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import type {
  ProjectItem,
  ProjectStatus,
  UserAccount,
  UserRole,
  PdfDocumentItem,
} from '../types/amory';
import { StructuredUploadModal } from '../components/StructuredUploadModal';

type FondType = ProjectItem['fonds'][number];
type BoxType = FondType['boxes'][number];
type CaseFileType = BoxType['caseFiles'][number];

interface CasePdfPreviewItem {
  id: string;
  docCode: string;
  fileName: string;
  pageCount: number;
  status: string;
  pdfUrl?: string | null;
  hasError?: boolean;
  errorNote?: string | null;
}

interface ProjectsPageProps {
  projects: ProjectItem[];
  users: UserAccount[];
  canManageProjects: boolean;
  currentUserId?: string;
  currentUserRole?: UserRole;
  onAddProject: (project: ProjectItem) => void;
  onUpdateProject: (projectId: string, updated: Partial<ProjectItem>) => void;
  onDeleteProject: (projectId: string) => void;
  onUpdateProjectDailyProgress?: (
    projectId: string,
    date: string,
    pagesDone: number
  ) => Promise<void>;
  onAddFond: (projectId: string, fondCode: string, fondName: string, targetPages: number) => void;
  onAddBox: (projectId: string, fondId: string, boxCode: string, boxName: string) => void;
  onAddCaseFile: (
    projectId: string,
    fondId: string,
    boxId: string,
    caseCode: string,
    caseTitle: string,
    totalPages: number
  ) => void;
  onUpdateCasePages: (
    projectId: string,
    fondId: string,
    boxId: string,
    caseId: string,
    newPages: number
  ) => void;
  onStructuredUploadSuccess?: (
    updatedProject: ProjectItem,
    newDocs: PdfDocumentItem[]
  ) => void;
  onDeleteDocumentsByScope?: (scope: {
    fondId?: string;
    boxId?: string;
    caseFileId?: string;
  }) => void;
}

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000';

const getAuthHeaders = (): Record<string, string> => {
  const token =
    sessionStorage.getItem('amory_access_token') ||
    localStorage.getItem('amory_token') ||
    localStorage.getItem('access_token') ||
    localStorage.getItem('token') ||
    '';
  return token
    ? { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
    : { 'Content-Type': 'application/json' };
};

const STATUS_META: Record<ProjectStatus, { label: string; badgeClass: string }> = {
  PLANNING: { label: 'Lập kế hoạch', badgeClass: 'bg-slate-100 text-slate-700 border-slate-300' },
  ACTIVE: { label: 'Đang thực hiện', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  PAUSED: { label: 'Tạm dừng', badgeClass: 'bg-amber-50 text-amber-700 border-amber-200' },
  COMPLETED: { label: 'Đã hoàn thành', badgeClass: 'bg-blue-50 text-blue-700 border-blue-200' },
};

const DOC_STATUS_LABELS: Record<string, { label: string; cls: string }> = {
  PENDING: { label: 'Chờ nhập', cls: 'bg-slate-100 text-slate-700' },
  IN_PROGRESS: { label: 'Đang nhập', cls: 'bg-amber-100 text-amber-800' },
  COMPLETED: { label: 'Đã nhập', cls: 'bg-blue-100 text-blue-800' },
  APPROVED: { label: 'Đã duyệt', cls: 'bg-emerald-100 text-emerald-800' },
  RETURNED: { label: 'Trả lại', cls: 'bg-red-100 text-red-800' },
};

export const ProjectsPage: React.FC<ProjectsPageProps> = ({
  projects,
  users,
  canManageProjects,
  currentUserId = 'u-410',
  currentUserRole,
  onAddProject,
  onUpdateProject,
  onDeleteProject,
  onUpdateProjectDailyProgress,
  onAddFond,
  onAddBox,
  onAddCaseFile,
  onUpdateCasePages,
  onStructuredUploadSuccess,
  onDeleteDocumentsByScope,
}) => {
  const [selectedProjectId, setSelectedProjectId] = useState<string>(projects[0]?.id || '');
  const selectedProject = projects.find((p) => p.id === selectedProjectId) || projects[0];

  const effectiveRole =
    currentUserRole ||
    users.find((u) => u.id === currentUserId)?.role ||
    'OPERATOR';
  const canUpdateProgress =
    effectiveRole === 'ADMIN' ||
    effectiveRole === 'MANAGER' ||
    effectiveRole === 'PM';

  // State sửa nhanh Dữ liệu scan dự kiến của cả dự án
  const [isEditingTargetPages, setIsEditingTargetPages] = useState(false);
  const [targetPagesDraft, setTargetPagesDraft] = useState<string>('0');

  // State nhập & cập nhật số lượng trang scan trong ngày
  const [scanDate, setScanDate] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [scanPagesInput, setScanPagesInput] = useState<string>('');
  const [isSavingDailyScan, setIsSavingDailyScan] = useState<boolean>(false);

  // State Modal Upload PDF theo cấu trúc
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadDefaultProjectId, setUploadDefaultProjectId] = useState<string>('');

  // State Modal Thêm / Sửa Dự án
  const [showProjectForm, setShowProjectForm] = useState(false);
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [pCode, setPCode] = useState('');
  const [pName, setPName] = useState('');
  const [pManager, setPManager] = useState('');
  const [pUnit, setPUnit] = useState('');
  const [pTarget, setPTarget] = useState(20000);
  const [pStartDate, setPStartDate] = useState('2026-12-06');
  const [pEndDate, setPEndDate] = useState('2026-12-31');
  const [pStatus, setPStatus] = useState<ProjectStatus>('ACTIVE');

  // State Cây thư mục logic (mở/đóng Phông & Hộp)
  const [expandedFonds, setExpandedFonds] = useState<Record<string, boolean>>({ 'fond-01': true });
  const [expandedBoxes, setExpandedBoxes] = useState<Record<string, boolean>>({ 'box-01': true });

  // Input thêm nhanh Phông / Hộp / Hồ sơ
  const [newFondCode, setNewFondCode] = useState('');
  const [newFondName, setNewFondName] = useState('');
  const [addingBoxToFondId, setAddingBoxToFondId] = useState<string | null>(null);
  const [newBoxCode, setNewBoxCode] = useState('');
  const [newBoxName, setNewBoxName] = useState('');
  const [addingCaseToBoxId, setAddingCaseToBoxId] = useState<string | null>(null);
  const [newCaseCode, setNewCaseCode] = useState('');
  const [newCaseTitle, setNewCaseTitle] = useState('');
  const [newCasePages, setNewCasePages] = useState<number>(100);

  // State Sửa Phông
  const [editingFondId, setEditingFondId] = useState<string | null>(null);
  const [editFondCode, setEditFondCode] = useState('');
  const [editFondName, setEditFondName] = useState('');

  // State Sửa Hộp
  const [editingBoxId, setEditingBoxId] = useState<string | null>(null);
  const [editBoxCode, setEditBoxCode] = useState('');
  const [editBoxName, setEditBoxName] = useState('');

  // State Sửa Hồ sơ (Mã HS, Tiêu đề HS, Số trang PDF)
  const [editingCaseId, setEditingCaseId] = useState<string | null>(null);
  const [editCaseCode, setEditCaseCode] = useState('');
  const [editCaseTitle, setEditCaseTitle] = useState('');
  const [editPagesValue, setEditPagesValue] = useState<number>(0);

  // State Modal Xem Hồ sơ & Toàn bộ PDF trong hồ sơ đó
  const [viewingCaseInfo, setViewingCaseInfo] = useState<{
    fond: FondType;
    box: BoxType;
    caseFile: CaseFileType;
  } | null>(null);
  const [caseDocs, setCaseDocs] = useState<CasePdfPreviewItem[]>([]);
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [loadingCaseDocs, setLoadingCaseDocs] = useState<boolean>(false);
  const [caseDocsError, setCaseDocsError] = useState<string>('');

  const openStructuredUploadModal = (projectId?: string) => {
    setUploadDefaultProjectId(projectId || selectedProject?.id || projects[0]?.id || '');
    setShowUploadModal(true);
  };

  // ==================== API SỬA / XÓA PHÔNG, HỘP, HỒ SƠ ====================

  const handleSaveEditFond = async (fond: FondType) => {
    if (!selectedProject || !editFondCode.trim() || !editFondName.trim()) return;
    try {
      const res = await fetch(`${API_BASE}/api/fonds/${fond.id}`, {
        method: 'PATCH',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          fondCode: editFondCode.trim().toUpperCase(),
          fondName: editFondName.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.detail || 'Không thể cập nhật Phông');
      onUpdateProject(selectedProject.id, data);
      setEditingFondId(null);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Lỗi khi sửa Phông');
    }
  };

  const handleDeleteFond = async (fond: FondType) => {
    if (!selectedProject) return;
    if (
      !window.confirm(
        `Bạn có chắc chắn muốn XÓA Phông [${fond.fondCode}] ${fond.fondName} cùng toàn bộ Hộp, Hồ sơ và file PDF bên trong?`
      )
    ) {
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/api/fonds/${fond.id}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.detail || 'Không thể xóa Phông');
      onUpdateProject(selectedProject.id, data);
      onDeleteDocumentsByScope?.({ fondId: fond.id });
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Lỗi khi xóa Phông');
    }
  };

  const handleSaveEditBox = async (box: BoxType) => {
    if (!selectedProject || !editBoxCode.trim() || !editBoxName.trim()) return;
    try {
      const res = await fetch(`${API_BASE}/api/boxes/${box.id}`, {
        method: 'PATCH',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          boxCode: editBoxCode.trim().toUpperCase(),
          boxName: editBoxName.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.detail || 'Không thể cập nhật Hộp');
      onUpdateProject(selectedProject.id, data);
      setEditingBoxId(null);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Lỗi khi sửa Hộp');
    }
  };

  const handleDeleteBox = async (box: BoxType) => {
    if (!selectedProject) return;
    if (
      !window.confirm(
        `Bạn có chắc chắn muốn XÓA Hộp [${box.boxCode}] ${box.boxName} cùng toàn bộ Hồ sơ và file PDF bên trong?`
      )
    ) {
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/api/boxes/${box.id}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.detail || 'Không thể xóa Hộp');
      onUpdateProject(selectedProject.id, data);
      onDeleteDocumentsByScope?.({ boxId: box.id });
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Lỗi khi xóa Hộp');
    }
  };

  const handleSaveEditCaseFile = async (
    fondId: string,
    boxId: string,
    cf: CaseFileType
  ) => {
    if (!selectedProject || !editCaseCode.trim() || !editCaseTitle.trim()) return;
    const safePages = Math.max(1, Number(editPagesValue) || 1);
    try {
      const res = await fetch(`${API_BASE}/api/case-files/${cf.id}`, {
        method: 'PATCH',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          caseCode: editCaseCode.trim().toUpperCase(),
          caseTitle: editCaseTitle.trim(),
          totalPages: safePages,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.detail || 'Không thể cập nhật Hồ sơ');
      onUpdateProject(selectedProject.id, data);
      onUpdateCasePages(selectedProject.id, fondId, boxId, cf.id, safePages);
      setEditingCaseId(null);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Lỗi khi sửa Hồ sơ');
    }
  };

  const handleDeleteCaseFile = async (cf: CaseFileType) => {
    if (!selectedProject) return;
    if (
      !window.confirm(
        `Bạn có chắc chắn muốn XÓA Hồ sơ [${cf.caseCode}] ${cf.caseTitle} cùng toàn bộ file PDF bên trong?`
      )
    ) {
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/api/case-files/${cf.id}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.detail || 'Không thể xóa Hồ sơ');
      onUpdateProject(selectedProject.id, data);
      onDeleteDocumentsByScope?.({ caseFileId: cf.id });
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Lỗi khi xóa Hồ sơ');
    }
  };

  // ==================== MỞ XEM HỒ SƠ & DANH SÁCH PDF ====================

  const handleOpenCaseViewer = async (
    fond: FondType,
    box: BoxType,
    caseFile: CaseFileType
  ) => {
    setViewingCaseInfo({ fond, box, caseFile });
    setCaseDocs([]);
    setSelectedDocId(null);
    setCaseDocsError('');
    setLoadingCaseDocs(true);

    try {
      const res = await fetch(
        `${API_BASE}/api/documents?case_file_id=${encodeURIComponent(caseFile.id)}`,
        { headers: getAuthHeaders() }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data?.detail || 'Không tải được danh sách PDF của hồ sơ');

      const list: CasePdfPreviewItem[] = Array.isArray(data) ? data : [];
      setCaseDocs(list);
      if (list.length > 0) {
        setSelectedDocId(list[0].id);
      }
    } catch (err) {
      setCaseDocsError(err instanceof Error ? err.message : 'Lỗi tải danh sách PDF');
    } finally {
      setLoadingCaseDocs(false);
    }
  };

  const activePreviewDoc =
    caseDocs.find((d) => d.id === selectedDocId) || caseDocs[0] || null;
  const activePdfSrc = activePreviewDoc
    ? `${API_BASE}/api/documents/${activePreviewDoc.id}/file`
    : '';

  // ==================== MODAL THÊM / SỬA DỰ ÁN ====================

  const openCreateModal = () => {
    setEditingProjectId(null);
    setPCode('');
    setPName('');
    setPManager('');
    setPUnit('');
    setPTarget(20000);
    setPStartDate(new Date().toISOString().slice(0, 10));
    setPEndDate('2026-12-31');
    setPStatus('ACTIVE');
    setShowProjectForm(true);
  };

  const openEditModal = (prj: ProjectItem) => {
    setEditingProjectId(prj.id);
    setPCode(prj.projectCode);
    setPName(prj.projectName);
    setPManager(prj.projectManager || '');
    setPUnit(prj.clientUnit);
    setPTarget(prj.targetPages);
    setPStartDate(prj.startDate);
    setPEndDate(prj.endDate);
    setPStatus(prj.status);
    setShowProjectForm(true);
  };

  const handleSaveProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pCode.trim() || !pName.trim() || !pManager.trim()) return;

    if (editingProjectId) {
      onUpdateProject(editingProjectId, {
        projectCode: pCode.trim().toUpperCase(),
        projectName: pName.trim(),
        projectManager: pManager.trim(),
        clientUnit: pUnit.trim(),
        targetPages: Number(pTarget),
        startDate: pStartDate,
        endDate: pEndDate,
        status: pStatus,
      });
    } else {
      const newPrj: ProjectItem = {
        id: `prj-${Date.now()}`,
        projectCode: pCode.trim().toUpperCase(),
        projectName: pName.trim(),
        projectManager: pManager.trim(),
        clientUnit: pUnit.trim() || 'Đơn vị lưu trữ',
        targetPages: Number(pTarget),
        startDate: pStartDate,
        endDate: pEndDate,
        status: pStatus,
        fonds: [],
        dailyProgress: [],
        formFields: [
          {
            id: `ff-${Date.now()}-1`,
            fieldKey: 'so_ky_hieu',
            fieldLabel: 'Số, ký hiệu văn bản',
            fieldType: 'TEXT',
            isRequired: true,
            isSticky: false,
            sortOrder: 1,
          },
          {
            id: `ff-${Date.now()}-2`,
            fieldKey: 'trich_yeu',
            fieldLabel: 'Trích yếu nội dung',
            fieldType: 'TEXTAREA',
            isRequired: true,
            isSticky: false,
            sortOrder: 2,
          },
        ],
      };
      onAddProject(newPrj);
      setSelectedProjectId(newPrj.id);
    }
    setShowProjectForm(false);
  };

  const handleDeleteCurrentProject = (prj: ProjectItem) => {
    if (
      window.confirm(
        `Bạn có chắc chắn muốn XÓA dự án [${prj.projectCode}] ${prj.projectName} cùng toàn bộ Phông, Hộp, Hồ sơ bên trong?`
      )
    ) {
      onDeleteProject(prj.id);
      const remaining = projects.filter((p) => p.id !== prj.id);
      setSelectedProjectId(remaining[0]?.id || '');
    }
  };

  // Phân tích cảnh báo deadline & tốc độ tiến độ hằng ngày
  const analyzeProjectAlert = (prj: ProjectItem) => {
    if (prj.status === 'COMPLETED') return null;

    const today = new Date('2026-12-06T00:00:00');
    const start = new Date(`${prj.startDate}T00:00:00`);
    const end = new Date(`${prj.endDate}T00:00:00`);

    const totalDuration = Math.max(1, (end.getTime() - start.getTime()) / (1000 * 3600 * 24));
    const elapsedDays = Math.max(0, (today.getTime() - start.getTime()) / (1000 * 3600 * 24));
    const daysLeft = Math.ceil((end.getTime() - today.getTime()) / (1000 * 3600 * 24));
    const timeElapsedPct = Math.min(100, Math.round((elapsedDays / totalDuration) * 100));

    const totalPdfs = prj.fonds.reduce((s, f) => s + f.totalPdfs, 0);
    const donePdfs = prj.fonds.reduce((s, f) => s + f.completedPdfs, 0);
    const workDonePct = totalPdfs > 0 ? Math.round((donePdfs / totalPdfs) * 100) : 0;

    const logs = prj.dailyProgress;
    let isPaceDeclining = false;
    let dropPercent = 0;
    if (logs.length >= 3) {
      const prev = logs[logs.length - 3].pagesDone;
      const latest = logs[logs.length - 1].pagesDone;
      if (prev > 0 && latest < prev * 0.8) {
        isPaceDeclining = true;
        dropPercent = Math.round(((prev - latest) / prev) * 100);
      }
    }

    const isNearDeadline = daysLeft <= 10;
    const isBehindSchedule = timeElapsedPct - workDonePct >= 15;

    if (daysLeft < 0) {
      return {
        level: 'CRITICAL',
        title: `QUÁ HẠN HOÀN THÀNH (${Math.abs(daysLeft)} ngày)`,
        message: `Dự án đã vượt ngày dự kiến hoàn thành (${prj.endDate}) nhưng tiến độ mới đạt ${workDonePct}%.`,
      };
    }

    if ((isNearDeadline && isBehindSchedule) || (isNearDeadline && isPaceDeclining)) {
      return {
        level: 'CRITICAL',
        title: `CẢNH BÁO NGUY CƠ TRỄ HẠN — Chỉ còn ${daysLeft} ngày (${prj.endDate})`,
        message: `Thời gian dự án đã trôi qua ${timeElapsedPct}% nhưng khối lượng mới hoàn thành ${workDonePct}%${
          isPaceDeclining ? `, đồng thời sản lượng hằng ngày đang giảm ${dropPercent}% trong 3 ngày qua` : ''
        }. Cần bổ sung nhân sự nhập liệu ngay!`,
      };
    }

    if (isPaceDeclining) {
      return {
        level: 'WARNING',
        title: `CẢNH BÁO GIẢM TỐC ĐỘ TIẾN ĐỘ HẰNG NGÀY (-${dropPercent}%)`,
        message: `Sản lượng trang nhập mỗi ngày của dự án đang có xu hướng giảm liên tục 3 ngày gần nhất (còn ${daysLeft} ngày đến hạn).`,
      };
    }

    return null;
  };

  const alertInfo = selectedProject ? analyzeProjectAlert(selectedProject) : null;

  // Tổng hợp Dữ liệu đã tải lên (Phông, Hộp, Hồ sơ, Trang PDF)
  const totalFondsCount = selectedProject?.fonds.length || 0;
  const totalBoxesCount =
    selectedProject?.fonds.reduce((sum, f) => sum + f.boxes.length, 0) || 0;
  const totalCasesCount =
    selectedProject?.fonds.reduce(
      (sum, f) => sum + f.boxes.reduce((bSum, b) => bSum + b.caseFiles.length, 0),
      0
    ) || 0;
  const totalUploadedPages =
    selectedProject?.fonds.reduce((sum, f) => {
      const casePages = f.boxes.reduce(
        (bSum, b) => bSum + b.caseFiles.reduce((cSum, c) => cSum + (c.totalPages || 0), 0),
        0
      );
      return sum + Math.max(f.actualPages || 0, casePages);
    }, 0) || 0;

  // Tiến độ scan hằng ngày & lũy kế
  const dailyLogs = selectedProject?.dailyProgress || [];
  const totalScannedPages = dailyLogs.reduce((sum, d) => sum + (d.pagesDone || 0), 0);
  const targetScanPages = selectedProject?.targetPages || 0;
  const latestCumulativePct =
    dailyLogs.length > 0
      ? dailyLogs[dailyLogs.length - 1].cumulativePct
      : targetScanPages > 0
      ? Number(((totalScannedPages / targetScanPages) * 100).toFixed(1))
      : 0;

  const existingLogForSelectedDate = dailyLogs.find((item) => item.date === scanDate);

  const handleSaveTargetPagesInline = () => {
    if (!selectedProject) return;
    const parsed = Number(targetPagesDraft.replace(/[.,\s]/g, ''));
    if (!Number.isFinite(parsed) || parsed < 0) {
      alert('Vui lòng nhập số trang scan dự kiến hợp lệ.');
      return;
    }
    onUpdateProject(selectedProject.id, { targetPages: parsed });
    setIsEditingTargetPages(false);
  };

  const handleSubmitDailyProgress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProject || !onUpdateProjectDailyProgress) return;
    const pages = Number(scanPagesInput);
    if (!scanDate || !Number.isFinite(pages) || pages < 0) {
      alert('Vui lòng chọn ngày và nhập số trang scan hợp lệ (>= 0).');
      return;
    }
    setIsSavingDailyScan(true);
    try {
      await onUpdateProjectDailyProgress(selectedProject.id, scanDate, pages);
      setScanPagesInput('');
    } finally {
      setIsSavingDailyScan(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Quản lý Dự án số hóa
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Theo dõi thời hạn, tiến độ hằng ngày, cảnh báo rủi ro và tổ chức dữ liệu theo Phông → Hộp
            → Hồ sơ.
          </p>
        </div>
        {canManageProjects && (
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => openStructuredUploadModal()}
              className="px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 flex items-center gap-2 shadow-sm cursor-pointer"
            >
              <FolderUp className="w-4 h-4" /> Upload PDF
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              className="px-4 py-2.5 rounded-xl bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800 flex items-center gap-2 shadow-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Tạo Dự án mới
            </button>
          </div>
        )}
      </div>

      {/* Modal Thêm / Sửa Dự án */}
      {showProjectForm && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveProject}
            className="bg-white w-full max-w-xl rounded-2xl border border-slate-200 shadow-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-lg font-bold text-slate-900">
                {editingProjectId ? 'Cập nhật Thông tin Dự án' : 'Tạo Dự án Số hóa Mới'}
              </h3>
              <button
                type="button"
                onClick={() => setShowProjectForm(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Mã Dự án *</label>
                <input
                  type="text"
                  required
                  value={pCode}
                  onChange={(e) => setPCode(e.target.value)}
                  placeholder="VD: DA-09"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Trạng thái Dự án
                </label>
                <select
                  value={pStatus}
                  onChange={(e) => setPStatus(e.target.value as ProjectStatus)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="PLANNING">Lập kế hoạch</option>
                  <option value="ACTIVE">Đang thực hiện</option>
                  <option value="PAUSED">Tạm dừng</option>
                  <option value="COMPLETED">Đã hoàn thành</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tên Dự án *
                </label>
                <input
                  type="text"
                  required
                  value={pName}
                  onChange={(e) => setPName(e.target.value)}
                  placeholder="Nhập tên dự án..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tên Quản lý dự án *
                </label>
                <input
                  type="text"
                  required
                  list="manager-suggestions"
                  value={pManager}
                  onChange={(e) => setPManager(e.target.value)}
                  placeholder="Chọn hoặc nhập tên quản lý..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
                <datalist id="manager-suggestions">
                  {users.map((u) => (
                    <option key={u.id} value={u.fullName} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Đơn vị chủ đầu tư
                </label>
                <input
                  type="text"
                  value={pUnit}
                  onChange={(e) => setPUnit(e.target.value)}
                  placeholder="VD: Sở Nội vụ..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Ngày bắt đầu *
                </label>
                <input
                  type="date"
                  required
                  value={pStartDate}
                  onChange={(e) => setPStartDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Ngày dự kiến hoàn thành *
                </label>
                <input
                  type="date"
                  required
                  value={pEndDate}
                  onChange={(e) => setPEndDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Dữ liệu scan dự kiến của cả dự án (trang)
                </label>
                <input
                  type="number"
                  min={0}
                  value={pTarget}
                  onChange={(e) => setPTarget(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowProjectForm(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-600"
              >
                Hủy bỏ
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800"
              >
                {editingProjectId ? 'Lưu thay đổi' : 'Tạo Dự án'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Danh sách thẻ Dự án để chuyển đổi nhanh */}
      <div className="flex flex-wrap gap-2.5">
        {projects.map((prj) => {
          const isSelected = prj.id === selectedProject?.id;
          const prjAlert = analyzeProjectAlert(prj);
          return (
            <button
              key={prj.id}
              onClick={() => {
                setSelectedProjectId(prj.id);
                setIsEditingTargetPages(false);
              }}
              className={`px-4 py-2.5 rounded-xl text-sm font-semibold border transition-all flex items-center gap-2 ${
                isSelected
                  ? 'bg-blue-700 text-white border-blue-700 shadow-sm'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <span>
                [{prj.projectCode}] {prj.projectName}
              </span>
              {prjAlert && (
                <AlertTriangle
                  className={`w-4 h-4 ${isSelected ? 'text-amber-300' : 'text-red-600'}`}
                />
              )}
            </button>
          );
        })}
      </div>

      {selectedProject && (
        <>
          {/* BANNER CẢNH BÁO TIẾN ĐỘ & THỜI HẠN */}
          {alertInfo && (
            <div
              className={`p-4 rounded-2xl border flex items-start gap-3.5 ${
                alertInfo.level === 'CRITICAL'
                  ? 'bg-red-50 border-red-300 text-red-900'
                  : 'bg-amber-50 border-amber-300 text-amber-900'
              }`}
            >
              <div
                className={`p-2 rounded-xl shrink-0 ${
                  alertInfo.level === 'CRITICAL'
                    ? 'bg-red-100 text-red-700'
                    : 'bg-amber-100 text-amber-700'
                }`}
              >
                <TrendingDown className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-sm font-bold">{alertInfo.title}</h3>
                <p className="text-xs mt-1 leading-relaxed">{alertInfo.message}</p>
              </div>
            </div>
          )}

          {/* THÔNG TIN CHI TIẾT DỰ ÁN + NÚT UPLOAD / SỬA / XÓA + BIỂU ĐỒ */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 flex flex-col justify-between space-y-4">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 text-xs font-bold">
                      {selectedProject.projectCode}
                    </span>
                    <span
                      className={`px-2.5 py-1 rounded-full text-xs font-bold border ${
                        STATUS_META[selectedProject.status].badgeClass
                      }`}
                    >
                      {STATUS_META[selectedProject.status].label}
                    </span>
                  </div>

                  {canManageProjects && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openStructuredUploadModal(selectedProject.id)}
                        className="px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold flex items-center gap-1.5"
                      >
                        <FolderUp className="w-3.5 h-3.5" /> Upload PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(selectedProject)}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Sửa dự án
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteCurrentProject(selectedProject)}
                        className="px-3 py-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold flex items-center gap-1.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Xóa
                      </button>
                    </div>
                  )}
                </div>

                <h2 className="text-lg font-bold text-slate-900 mt-3">
                  {selectedProject.projectName}
                </h2>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 mt-1.5">
                  <span className="flex items-center gap-1 text-slate-700 font-medium">
                    <UserCheck className="w-3.5 h-3.5 text-blue-700" /> Quản lý dự án:{' '}
                    <b>{selectedProject.projectManager || 'Chưa phân công'}</b>
                  </span>
                  <span>•</span>
                  <span>
                    Đơn vị: <b>{selectedProject.clientUnit}</b>
                  </span>
                </div>

                {/* 4 Ô CHỈ SỐ THÔNG TIN DỰ ÁN */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                    <p className="text-[11px] text-slate-500 flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-blue-700" /> Ngày bắt đầu
                    </p>
                    <p className="text-sm font-bold text-slate-800 mt-0.5">
                      {selectedProject.startDate}
                    </p>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                    <p className="text-[11px] text-slate-500 flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-red-600" /> Dự kiến hoàn thành
                    </p>
                    <p className="text-sm font-bold text-slate-800 mt-0.5">
                      {selectedProject.endDate}
                    </p>
                  </div>

                  {/* Ô Dữ liệu scan dự kiến của cả dự án (có thể sửa trực tiếp) */}
                  <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/80">
                    <div className="flex items-center justify-between gap-1">
                      <p className="text-[11px] text-amber-800 font-semibold flex items-center gap-1">
                        <Target className="w-3.5 h-3.5 text-amber-600" /> Dữ liệu scan dự kiến
                      </p>
                      {canUpdateProgress && !isEditingTargetPages && (
                        <button
                          type="button"
                          onClick={() => {
                            setTargetPagesDraft(String(selectedProject.targetPages || 0));
                            setIsEditingTargetPages(true);
                          }}
                          className="text-[11px] font-bold text-amber-700 hover:text-amber-950 underline"
                        >
                          Cập nhật
                        </button>
                      )}
                    </div>

                    {isEditingTargetPages ? (
                      <div className="flex items-center gap-1.5 mt-1.5">
                        <input
                          type="number"
                          min={0}
                          value={targetPagesDraft}
                          onChange={(e) => setTargetPagesDraft(e.target.value)}
                          className="w-full px-2 py-1 rounded border border-amber-400 bg-white text-xs font-bold text-slate-900"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={handleSaveTargetPagesInline}
                          className="p-1 rounded bg-emerald-600 text-white hover:bg-emerald-700 shrink-0"
                          title="Lưu"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsEditingTargetPages(false)}
                          className="p-1 rounded border border-slate-300 bg-white text-slate-600 hover:bg-slate-100 shrink-0"
                          title="Hủy"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <p className="text-sm font-bold text-slate-900 mt-1">
                          {targetScanPages.toLocaleString('vi-VN')} trang
                        </p>
                        <p className="text-[11px] text-amber-700 mt-0.5">
                          Đã scan: <b>{totalScannedPages.toLocaleString('vi-VN')}</b> trang
                        </p>
                      </>
                    )}
                  </div>

                  {/* Ô Dữ liệu đã tải lên (Phông, Hộp, Hồ sơ, Trang PDF) */}
                  <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200/80">
                    <p className="text-[11px] text-blue-700 font-semibold flex items-center gap-1">
                      <Database className="w-3.5 h-3.5 text-blue-700" /> Dữ liệu đã tải lên
                    </p>
                    <p className="text-xs font-bold text-slate-900 mt-1">
                      {totalFondsCount} Phông • {totalBoxesCount} Hộp • {totalCasesCount} Hồ sơ
                    </p>
                    <p className="text-[11px] font-semibold text-blue-700 mt-0.5">
                      {totalUploadedPages.toLocaleString('vi-VN')} trang PDF đã tải lên
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Biểu đồ & Nhập cập nhật tiến độ hằng ngày */}
            <div className="lg:col-span-6 border-t lg:border-t-0 lg:border-l border-slate-100 pt-4 lg:pt-0 lg:pl-6 flex flex-col justify-between space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-slate-700 uppercase">
                  Theo dõi trực tiếp Tiến độ Hằng ngày (Trang scan / Ngày)
                </h3>
                <span className="text-xs font-bold text-blue-700">
                  Lũy kế: {latestCumulativePct}%
                </span>
              </div>

              {/* Thanh nhập số lượng trang scan trong ngày cho Admin, Manager, PM */}
              {canUpdateProgress && (
                <form
                  onSubmit={handleSubmitDailyProgress}
                  className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200"
                >
                  <input
                    type="date"
                    required
                    value={scanDate}
                    onChange={(e) => {
                      const picked = e.target.value;
                      setScanDate(picked);
                      const found = dailyLogs.find((item) => item.date === picked);
                      setScanPagesInput(found ? String(found.pagesDone) : '');
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800"
                  />
                  <input
                    type="number"
                    min={0}
                    required
                    placeholder={
                      existingLogForSelectedDate
                        ? `Đang lưu: ${existingLogForSelectedDate.pagesDone} trang`
                        : 'Nhập số trang scan trong ngày...'
                    }
                    value={scanPagesInput}
                    onChange={(e) => setScanPagesInput(e.target.value)}
                    className="flex-1 min-w-[155px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                  />
                  <button
                    type="submit"
                    disabled={isSavingDailyScan}
                    className="px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-bold shrink-0 cursor-pointer"
                  >
                    {isSavingDailyScan
                      ? 'Đang lưu...'
                      : existingLogForSelectedDate
                      ? 'Cập nhật ngày này'
                      : '+ Cập nhật tiến độ'}
                  </button>
                </form>
              )}

              <div className="h-44">
                {dailyLogs.length === 0 ? (
                  <div className="h-full border border-dashed border-slate-200 rounded-xl flex items-center justify-center text-xs text-slate-400 px-4 text-center">
                    Chưa có dữ liệu trang scan hằng ngày. Nhập ngày và số trang scan ở trên để cập
                    nhật tiến độ.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={dailyLogs}
                      margin={{ top: 5, right: 10, left: -15, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip
                        formatter={(value, name) => {
                          const num = Number(value ?? 0);
                          if (name === 'cumulativePct') return [`${num}%`, 'Lũy kế'];
                          return [`${num.toLocaleString('vi-VN')} trang`, 'Trang scan ngày'];
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="pagesDone"
                        name="Trang scan ngày"
                        stroke="#1D4ED8"
                        fill="#DBEAFE"
                        strokeWidth={2.5}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>

          {/* CÂY THƯ MỤC LOGIC: PHÔNG -> HỘP -> HỒ SƠ */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Layers className="w-5 h-5 text-blue-700" /> Cây Thư mục: Phông → Hộp → Hồ
                  sơ
                </h2>
                <p className="text-xs text-slate-500">
                  Quản lý phân cấp Phông, Hộp, Hồ sơ (thêm, sửa, xóa) và bấm <b>Xem hồ sơ</b> để
                  xem toàn bộ file PDF bên trong.
                </p>
              </div>

              {canManageProjects && (
                <button
                  type="button"
                  onClick={() => openStructuredUploadModal(selectedProject.id)}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-2xs"
                >
                  <FolderUp className="w-4 h-4" /> Upload thư mục PDF (P01 / H01 / HS001)
                </button>
              )}
            </div>

            {/* Form Thêm Phông mới vào Dự án */}
            {canManageProjects && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newFondCode.trim() || !newFondName.trim()) return;
                  onAddFond(
                    selectedProject.id,
                    newFondCode.trim().toUpperCase(),
                    newFondName.trim(),
                    10000
                  );
                  setNewFondCode('');
                  setNewFondName('');
                }}
                className="flex flex-wrap sm:flex-nowrap gap-2.5 bg-slate-50 p-3.5 rounded-xl border border-slate-200/80"
              >
                <input
                  type="text"
                  placeholder="Mã Phông (VD: PHONG-03)"
                  value={newFondCode}
                  onChange={(e) => setNewFondCode(e.target.value)}
                  className="w-full sm:w-48 px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                />
                <input
                  type="text"
                  placeholder="Tên Phông lưu trữ mới..."
                  value={newFondName}
                  onChange={(e) => setNewFondName(e.target.value)}
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 shrink-0"
                >
                  + Thêm Phông
                </button>
              </form>
            )}

            {/* Hiển thị Cây thư mục */}
            <div className="space-y-3">
              {selectedProject.fonds.length === 0 && (
                <p className="text-xs text-slate-400 text-center py-6">
                  Dự án chưa có Phông nào. Hãy bấm <b>Upload thư mục PDF</b> hoặc thêm Phông ở
                  thanh trên.
                </p>
              )}

              {selectedProject.fonds.map((fond) => {
                const isFondOpen = !!expandedFonds[fond.id];
                const isEditingThisFond = editingFondId === fond.id;
                const fondSumCasePages = fond.boxes.reduce(
                  (bSum, b) => bSum + b.caseFiles.reduce((cSum, c) => cSum + c.totalPages, 0),
                  0
                );
                const displayFondPages = Math.max(fond.actualPages, fondSumCasePages);

                return (
                  <div
                    key={fond.id}
                    className="border border-slate-200 rounded-xl overflow-hidden bg-white"
                  >
                    {/* CẤP 2: PHÔNG */}
                    <div className="px-4 py-3 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
                      {isEditingThisFond ? (
                        <div className="flex flex-wrap items-center gap-2 flex-1">
                          <input
                            type="text"
                            value={editFondCode}
                            onChange={(e) => setEditFondCode(e.target.value)}
                            placeholder="Mã Phông"
                            className="w-40 px-2.5 py-1.5 rounded border border-blue-400 text-xs font-bold uppercase bg-white"
                          />
                          <input
                            type="text"
                            value={editFondName}
                            onChange={(e) => setEditFondName(e.target.value)}
                            placeholder="Tên Phông"
                            className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded border border-blue-400 text-xs bg-white"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveEditFond(fond)}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1"
                          >
                            <Check className="w-3.5 h-3.5" /> Lưu
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingFondId(null)}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-600 text-xs font-semibold"
                          >
                            Hủy
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedFonds((prev) => ({ ...prev, [fond.id]: !isFondOpen }))
                            }
                            className="flex items-center gap-2 text-left font-bold text-sm text-slate-900"
                          >
                            {isFondOpen ? (
                              <ChevronDown className="w-4 h-4 text-blue-700" />
                            ) : (
                              <ChevronRight className="w-4 h-4 text-slate-500" />
                            )}
                            <Layers className="w-4 h-4 text-blue-700" />
                            <span className="text-blue-700">[{fond.fondCode}]</span>
                            <span>{fond.fondName}</span>
                            <span className="text-xs font-normal text-slate-500">
                              ({fond.boxes.length} Hộp •{' '}
                              <b>{displayFondPages.toLocaleString('vi-VN')}</b> trang PDF)
                            </span>
                          </button>

                          {canManageProjects && (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setExpandedFonds((prev) => ({ ...prev, [fond.id]: true }));
                                  setAddingBoxToFondId(
                                    addingBoxToFondId === fond.id ? null : fond.id
                                  );
                                }}
                                className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-blue-50 text-xs font-semibold text-blue-700"
                              >
                                + Thêm Hộp
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingFondId(fond.id);
                                  setEditFondCode(fond.fondCode);
                                  setEditFondName(fond.fondName);
                                }}
                                title="Sửa Phông"
                                className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-semibold flex items-center gap-1"
                              >
                                <Edit3 className="w-3.5 h-3.5" /> Sửa
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteFond(fond)}
                                title="Xóa Phông"
                                className="px-2.5 py-1.5 rounded-lg bg-red-50 border border-red-200 hover:bg-red-100 text-red-700 text-xs font-semibold flex items-center gap-1"
                              >
                                <Trash2 className="w-3.5 h-3.5" /> Xóa
                              </button>
                            </div>
                          )}
                        </>
                      )}
                    </div>

                    {/* Form thêm Hộp vào Phông */}
                    {canManageProjects && addingBoxToFondId === fond.id && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (!newBoxCode.trim() || !newBoxName.trim()) return;
                          onAddBox(
                            selectedProject.id,
                            fond.id,
                            newBoxCode.trim().toUpperCase(),
                            newBoxName.trim()
                          );
                          setNewBoxCode('');
                          setNewBoxName('');
                          setAddingBoxToFondId(null);
                        }}
                        className="px-6 py-2.5 bg-blue-50/60 border-t border-blue-100 flex flex-wrap sm:flex-nowrap gap-2"
                      >
                        <input
                          type="text"
                          placeholder="Mã Hộp (VD: H03)"
                          value={newBoxCode}
                          onChange={(e) => setNewBoxCode(e.target.value)}
                          className="w-full sm:w-40 px-2.5 py-1.5 rounded border border-slate-300 text-xs bg-white"
                        />
                        <input
                          type="text"
                          placeholder="Tên hộp tài liệu..."
                          value={newBoxName}
                          onChange={(e) => setNewBoxName(e.target.value)}
                          className="flex-1 px-2.5 py-1.5 rounded border border-slate-300 text-xs bg-white"
                        />
                        <button
                          type="submit"
                          className="px-3.5 py-1.5 rounded bg-blue-700 text-white text-xs font-semibold"
                        >
                          Lưu Hộp
                        </button>
                      </form>
                    )}

                    {/* CẤP 3: DANH SÁCH HỘP TRONG PHÔNG */}
                    {isFondOpen && (
                      <div className="p-3.5 pl-7 space-y-2.5 border-t border-slate-100">
                        {fond.boxes.length === 0 && (
                          <p className="text-xs text-slate-400 italic">
                            Chưa có Hộp nào trong Phông này.
                          </p>
                        )}
                        {fond.boxes.map((box) => {
                          const isBoxOpen = !!expandedBoxes[box.id];
                          const isEditingThisBox = editingBoxId === box.id;
                          const boxTotalPages = box.caseFiles.reduce(
                            (sum, c) => sum + c.totalPages,
                            0
                          );
                          return (
                            <div
                              key={box.id}
                              className="border border-slate-200/80 rounded-xl bg-slate-50/40"
                            >
                              <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                                {isEditingThisBox ? (
                                  <div className="flex flex-wrap items-center gap-2 flex-1">
                                    <input
                                      type="text"
                                      value={editBoxCode}
                                      onChange={(e) => setEditBoxCode(e.target.value)}
                                      placeholder="Mã Hộp"
                                      className="w-32 px-2.5 py-1 rounded border border-amber-400 text-xs font-bold uppercase bg-white"
                                    />
                                    <input
                                      type="text"
                                      value={editBoxName}
                                      onChange={(e) => setEditBoxName(e.target.value)}
                                      placeholder="Tên Hộp"
                                      className="flex-1 min-w-[180px] px-2.5 py-1 rounded border border-amber-400 text-xs bg-white"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => handleSaveEditBox(box)}
                                      className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1"
                                    >
                                      <Check className="w-3 h-3" /> Lưu
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingBoxId(null)}
                                      className="px-2 py-1 rounded border border-slate-300 bg-white text-slate-600 text-xs font-semibold"
                                    >
                                      Hủy
                                    </button>
                                  </div>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedBoxes((prev) => ({
                                          ...prev,
                                          [box.id]: !isBoxOpen,
                                        }))
                                      }
                                      className="flex items-center gap-2 text-xs font-bold text-slate-800"
                                    >
                                      {isBoxOpen ? (
                                        <ChevronDown className="w-4 h-4 text-amber-600" />
                                      ) : (
                                        <ChevronRight className="w-4 h-4 text-slate-400" />
                                      )}
                                      <Archive className="w-4 h-4 text-amber-600" />
                                      <span className="text-amber-700">{box.boxCode}</span> —{' '}
                                      <span>{box.boxName}</span>
                                      <span className="font-normal text-slate-500">
                                        ({box.caseFiles.length} Hồ sơ •{' '}
                                        <b>{boxTotalPages.toLocaleString('vi-VN')}</b> trang PDF)
                                      </span>
                                    </button>

                                    {canManageProjects && (
                                      <div className="flex items-center gap-1.5">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setExpandedBoxes((prev) => ({
                                              ...prev,
                                              [box.id]: true,
                                            }));
                                            setAddingCaseToBoxId(
                                              addingCaseToBoxId === box.id ? null : box.id
                                            );
                                            setNewCasePages(100);
                                          }}
                                          className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 hover:bg-amber-50 text-xs font-semibold text-amber-800"
                                        >
                                          + Thêm Hồ sơ
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setEditingBoxId(box.id);
                                            setEditBoxCode(box.boxCode);
                                            setEditBoxName(box.boxName);
                                          }}
                                          title="Sửa Hộp"
                                          className="px-2 py-1 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-semibold flex items-center gap-1"
                                        >
                                          <Edit3 className="w-3 h-3" /> Sửa
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleDeleteBox(box)}
                                          title="Xóa Hộp"
                                          className="px-2 py-1 rounded-lg bg-red-50 border border-red-200 hover:bg-red-100 text-red-700 text-xs font-semibold flex items-center gap-1"
                                        >
                                          <Trash2 className="w-3 h-3" /> Xóa
                                        </button>
                                      </div>
                                    )}
                                  </>
                                )}
                              </div>

                              {/* Form thêm Hồ sơ vào Hộp */}
                              {canManageProjects && addingCaseToBoxId === box.id && (
                                <form
                                  onSubmit={(e) => {
                                    e.preventDefault();
                                    if (!newCaseCode.trim() || !newCaseTitle.trim()) return;
                                    onAddCaseFile(
                                      selectedProject.id,
                                      fond.id,
                                      box.id,
                                      newCaseCode.trim().toUpperCase(),
                                      newCaseTitle.trim(),
                                      Math.max(1, Number(newCasePages))
                                    );
                                    setNewCaseCode('');
                                    setNewCaseTitle('');
                                    setNewCasePages(100);
                                    setAddingCaseToBoxId(null);
                                  }}
                                  className="px-4 py-2.5 bg-amber-50/70 border-t border-amber-100 flex flex-wrap sm:flex-nowrap items-center gap-2"
                                >
                                  <input
                                    type="text"
                                    required
                                    placeholder="Mã HS (VD: HS05)"
                                    value={newCaseCode}
                                    onChange={(e) => setNewCaseCode(e.target.value)}
                                    className="w-full sm:w-32 px-2.5 py-1.5 rounded border border-slate-300 text-xs bg-white"
                                  />
                                  <input
                                    type="text"
                                    required
                                    placeholder="Tiêu đề hồ sơ..."
                                    value={newCaseTitle}
                                    onChange={(e) => setNewCaseTitle(e.target.value)}
                                    className="flex-1 px-2.5 py-1.5 rounded border border-slate-300 text-xs bg-white"
                                  />
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <span className="text-xs font-semibold text-slate-700">
                                      Số trang PDF:
                                    </span>
                                    <input
                                      type="number"
                                      min={1}
                                      required
                                      value={newCasePages}
                                      onChange={(e) => setNewCasePages(Number(e.target.value))}
                                      className="w-24 px-2.5 py-1.5 rounded border border-slate-300 text-xs bg-white font-semibold text-right"
                                    />
                                  </div>
                                  <button
                                    type="submit"
                                    className="px-3.5 py-1.5 rounded bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shrink-0"
                                  >
                                    Lưu Hồ sơ
                                  </button>
                                </form>
                              )}

                              {/* CẤP 4: DANH SÁCH HỒ SƠ TRONG HỘP */}
                              {isBoxOpen && (
                                <div className="px-4 pb-3 pt-1.5 pl-8 space-y-1.5 border-t border-slate-100">
                                  {box.caseFiles.length === 0 && (
                                    <p className="text-xs text-slate-400 italic py-1">
                                      Chưa có Hồ sơ nào trong Hộp này.
                                    </p>
                                  )}
                                  {box.caseFiles.map((cf) => {
                                    const isEditingThisCase = editingCaseId === cf.id;
                                    return (
                                      <div
                                        key={cf.id}
                                        className="flex flex-wrap items-center justify-between gap-2 text-xs bg-white px-3.5 py-2 rounded-lg border border-slate-200/80"
                                      >
                                        {isEditingThisCase ? (
                                          <div className="flex flex-wrap items-center gap-2 flex-1">
                                            <input
                                              type="text"
                                              value={editCaseCode}
                                              onChange={(e) => setEditCaseCode(e.target.value)}
                                              placeholder="Mã HS"
                                              className="w-28 px-2 py-1 rounded border border-emerald-400 text-xs font-bold uppercase bg-white"
                                            />
                                            <input
                                              type="text"
                                              value={editCaseTitle}
                                              onChange={(e) => setEditCaseTitle(e.target.value)}
                                              placeholder="Tiêu đề hồ sơ"
                                              className="flex-1 min-w-[160px] px-2 py-1 rounded border border-emerald-400 text-xs bg-white"
                                            />
                                            <div className="flex items-center gap-1">
                                              <input
                                                type="number"
                                                min={1}
                                                value={editPagesValue}
                                                onChange={(e) =>
                                                  setEditPagesValue(Number(e.target.value))
                                                }
                                                className="w-20 px-2 py-1 rounded border border-blue-400 text-xs font-bold text-right"
                                              />
                                              <span className="text-slate-500">trang</span>
                                            </div>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handleSaveEditCaseFile(fond.id, box.id, cf)
                                              }
                                              className="px-2.5 py-1 rounded bg-emerald-600 text-white hover:bg-emerald-700 font-semibold flex items-center gap-1"
                                            >
                                              <Check className="w-3 h-3" /> Lưu
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => setEditingCaseId(null)}
                                              className="px-2 py-1 rounded border border-slate-300 bg-white text-slate-600 font-semibold"
                                            >
                                              Hủy
                                            </button>
                                          </div>
                                        ) : (
                                          <>
                                            <div className="flex items-center gap-2 min-w-0">
                                              <FolderOpen className="w-4 h-4 text-emerald-600 shrink-0" />
                                              <span className="font-bold text-emerald-700">
                                                {cf.caseCode}
                                              </span>
                                              <span className="text-slate-800 font-medium truncate">
                                                {cf.caseTitle}
                                              </span>
                                              {cf.totalPdfs > 0 && (
                                                <span className="text-[11px] text-slate-400">
                                                  ({cf.completedPdfs}/{cf.totalPdfs} PDF)
                                                </span>
                                              )}
                                            </div>

                                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                              <span className="px-2.5 py-1 rounded-md bg-blue-50/70 text-blue-800 font-semibold">
                                                {cf.totalPages.toLocaleString('vi-VN')} trang PDF
                                              </span>

                                              {/* Nút Xem hồ sơ (Mở danh sách & xem tất cả PDF của hồ sơ này) */}
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  handleOpenCaseViewer(fond, box, cf)
                                                }
                                                className="px-2.5 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 font-semibold flex items-center gap-1 transition-colors"
                                              >
                                                <Eye className="w-3.5 h-3.5 text-emerald-600" />
                                                <span>Xem hồ sơ</span>
                                              </button>

                                              {canManageProjects && (
                                                <>
                                                  <button
                                                    type="button"
                                                    onClick={() => {
                                                      setEditingCaseId(cf.id);
                                                      setEditCaseCode(cf.caseCode);
                                                      setEditCaseTitle(cf.caseTitle);
                                                      setEditPagesValue(cf.totalPages);
                                                    }}
                                                    title="Sửa Hồ sơ"
                                                    className="px-2 py-1 rounded-md bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold flex items-center gap-1"
                                                  >
                                                    <Edit3 className="w-3 h-3" /> Sửa
                                                  </button>
                                                  <button
                                                    type="button"
                                                    onClick={() => handleDeleteCaseFile(cf)}
                                                    title="Xóa Hồ sơ"
                                                    className="px-2 py-1 rounded-md bg-red-50 border border-red-200 hover:bg-red-100 text-red-700 font-semibold flex items-center gap-1"
                                                  >
                                                    <Trash2 className="w-3 h-3" /> Xóa
                                                  </button>
                                                </>
                                              )}
                                            </div>
                                          </>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}

      {/* MODAL XEM HỒ SƠ & TẤT CẢ FILE PDF TRONG HỒ SƠ */}
      {viewingCaseInfo && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-2xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-6xl h-[88vh] rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
            {/* Header Modal */}
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 bg-slate-50">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                  <span className="font-semibold text-blue-700">
                    [{viewingCaseInfo.fond.fondCode}] {viewingCaseInfo.fond.fondName}
                  </span>
                  <span>/</span>
                  <span className="font-semibold text-amber-700">
                    {viewingCaseInfo.box.boxCode}
                  </span>
                  <span>/</span>
                  <span className="font-bold text-emerald-700">
                    {viewingCaseInfo.caseFile.caseCode}
                  </span>
                </div>
                <h3 className="text-base font-bold text-slate-900 truncate mt-0.5">
                  Hồ sơ: {viewingCaseInfo.caseFile.caseTitle} ({caseDocs.length} tệp PDF •{' '}
                  {viewingCaseInfo.caseFile.totalPages.toLocaleString('vi-VN')} trang)
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setViewingCaseInfo(null)}
                className="p-2 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Nội dung 2 cột: Trái = Danh sách PDF trong hồ sơ | Phải = Khung xem PDF */}
            <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0">
              {/* Cột trái: Danh sách PDF */}
              <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 overflow-y-auto p-3.5 space-y-2 bg-slate-50/50">
                <p className="text-[11px] font-bold uppercase text-slate-500 px-1">
                  Danh sách file PDF ({caseDocs.length})
                </p>

                {loadingCaseDocs && (
                  <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-500">
                    <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                    <span>Đang tải danh sách PDF...</span>
                  </div>
                )}

                {caseDocsError && (
                  <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                    {caseDocsError}
                  </div>
                )}

                {!loadingCaseDocs && !caseDocsError && caseDocs.length === 0 && (
                  <div className="py-10 text-center text-xs text-slate-400">
                    Hồ sơ này chưa có tệp PDF nào được tải lên.
                  </div>
                )}

                {caseDocs.map((doc, index) => {
                  const isActive = activePreviewDoc?.id === doc.id;
                  const st = DOC_STATUS_LABELS[doc.status] || {
                    label: doc.status,
                    cls: 'bg-slate-100 text-slate-700',
                  };
                  return (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => setSelectedDocId(doc.id)}
                      className={`w-full text-left p-3 rounded-xl border transition-all space-y-1.5 ${
                        isActive
                          ? 'bg-blue-50/90 border-blue-600 ring-1 ring-blue-600 shadow-2xs'
                          : 'bg-white border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2 min-w-0">
                          <FileText
                            className={`w-4 h-4 shrink-0 mt-0.5 ${
                              isActive ? 'text-blue-700' : 'text-red-500'
                            }`}
                          />
                          <span className="text-xs font-bold text-slate-900 break-all">
                            {index + 1}. {doc.fileName}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pl-6">
                        <span className="text-[11px] font-semibold text-slate-500">
                          {doc.pageCount} trang
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${st.cls}`}>
                          {st.label}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Cột phải: Trình xem PDF trực tiếp */}
              <div className="lg:col-span-8 flex flex-col min-h-0 bg-slate-800">
                {activePreviewDoc ? (
                  <>
                    <div className="px-4 py-2.5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold truncate max-w-md">
                        Đang xem: {activePreviewDoc.fileName} ({activePreviewDoc.pageCount} trang)
                      </span>
                      <div className="flex items-center gap-2">
                        <a
                          href={activePdfSrc}
                          target="_blank"
                          rel="noreferrer"
                          className="px-2.5 py-1 rounded-lg bg-slate-700 hover:bg-slate-600 text-white font-semibold flex items-center gap-1"
                        >
                          <ExternalLink className="w-3.5 h-3.5" /> Mở tab mới
                        </a>
                        <a
                          href={`${activePdfSrc}?download=1`}
                          download={activePreviewDoc.fileName}
                          className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold flex items-center gap-1"
                        >
                          <Download className="w-3.5 h-3.5" /> Tải PDF
                        </a>
                      </div>
                    </div>
                    <iframe
                      key={activePreviewDoc.id}
                      src={activePdfSrc}
                      title={activePreviewDoc.fileName}
                      className="w-full flex-1 border-0 bg-slate-700"
                    />
                  </>
                ) : (
                  <div className="flex-1 flex items-center justify-center text-xs text-slate-300">
                    Chọn một tệp PDF ở danh sách bên trái để xem nội dung.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Upload Dữ liệu PDF theo Cấu trúc */}
      <StructuredUploadModal
        key={uploadDefaultProjectId || 'upload-modal'}
        isOpen={showUploadModal}
        onClose={() => setShowUploadModal(false)}
        projects={projects}
        defaultProjectId={uploadDefaultProjectId}
        currentUserId={currentUserId}
        onSuccess={(updatedProject, newDocs) => {
          setSelectedProjectId(updatedProject.id);
          const nextExpandedFonds: Record<string, boolean> = {};
          const nextExpandedBoxes: Record<string, boolean> = {};
          updatedProject.fonds.forEach((f) => {
            nextExpandedFonds[f.id] = true;
            f.boxes.forEach((b) => {
              nextExpandedBoxes[b.id] = true;
            });
          });
          setExpandedFonds((prev) => ({ ...prev, ...nextExpandedFonds }));
          setExpandedBoxes((prev) => ({ ...prev, ...nextExpandedBoxes }));
          onStructuredUploadSuccess?.(updatedProject, newDocs);
        }}
      />
    </div>
  );
};