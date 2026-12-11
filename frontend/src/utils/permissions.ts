import type {
  UserRole,
  UserAccount,
  ProjectItem,
  PdfDocumentItem,
} from '../types/amory';

export type PermissionScope = 'ALL' | 'PROJECT' | 'SELF' | 'NONE';

export interface RolePermissionMatrix {
  uploadFolder: PermissionScope;
  assignPackages: PermissionScope;
  openDataEntry: PermissionScope;
  editEnteredData: PermissionScope;
  viewTimeLogs: PermissionScope;
  viewKpiReports: PermissionScope;
  exportProjectExcel: PermissionScope;
  exportFondExcel: PermissionScope;
  exportEmployeeExcel: PermissionScope;
}

export const ROLE_OPTIONS: { value: UserRole; label: string }[] = [
  { value: 'ADMIN', label: 'Admin Hệ thống' },
  { value: 'MANAGER', label: 'Quản lý (Manager)' },
  { value: 'PM', label: 'Quản lý Dự án (PM)' },
  { value: 'OPERATOR', label: 'Nhân viên Nhập liệu' },
];

export const normalizeRole = (rawRole?: string): UserRole => {
  const upper = (rawRole || '').trim().toUpperCase();
  if (upper === 'ADMIN' || upper === 'MANAGER' || upper === 'PM' || upper === 'OPERATOR') {
    return upper;
  }
  if (upper === 'LEADER') return 'PM';
  return 'OPERATOR';
};

export const ROLE_PERMISSIONS: Record<UserRole, RolePermissionMatrix> = {
  ADMIN: {
    uploadFolder: 'ALL',
    assignPackages: 'ALL',
    openDataEntry: 'ALL',
    editEnteredData: 'ALL',
    viewTimeLogs: 'ALL',
    viewKpiReports: 'ALL',
    exportProjectExcel: 'ALL',
    exportFondExcel: 'ALL',
    exportEmployeeExcel: 'ALL',
  },
  MANAGER: {
    uploadFolder: 'ALL',
    assignPackages: 'ALL',
    openDataEntry: 'PROJECT',
    editEnteredData: 'PROJECT',
    viewTimeLogs: 'ALL',
    viewKpiReports: 'ALL',
    exportProjectExcel: 'ALL',
    exportFondExcel: 'ALL',
    exportEmployeeExcel: 'ALL',
  },
  PM: {
    uploadFolder: 'PROJECT',
    assignPackages: 'PROJECT',
    openDataEntry: 'PROJECT',
    editEnteredData: 'PROJECT',
    viewTimeLogs: 'PROJECT',
    viewKpiReports: 'PROJECT',
    exportProjectExcel: 'PROJECT',
    exportFondExcel: 'PROJECT',
    exportEmployeeExcel: 'PROJECT',
  },
  OPERATOR: {
    uploadFolder: 'NONE',
    assignPackages: 'NONE',
    openDataEntry: 'PROJECT',
    editEnteredData: 'SELF',
    viewTimeLogs: 'SELF',
    viewKpiReports: 'SELF',
    exportProjectExcel: 'NONE',
    exportFondExcel: 'NONE',
    exportEmployeeExcel: 'SELF',
  },
};

export const getPermissions = (role?: string): RolePermissionMatrix => {
  return ROLE_PERMISSIONS[normalizeRole(role)];
};

/**
 * Lấy danh sách ID dự án mà user được phân công tham gia.
 */
export const getAssignedProjectIds = (
  user: UserAccount,
  projects: ProjectItem[],
  documents: PdfDocumentItem[]
): Set<string> => {
  const role = normalizeRole(user.role);
  if (role === 'ADMIN') {
    return new Set(projects.map((p) => p.id));
  }

  // Nếu tài khoản được gán 'ALL' (tất cả dự án)
  if (user.assignedProjectId === 'ALL') {
    return new Set(projects.map((p) => p.id));
  }

  const ids = new Set<string>();
  if (user.assignedProjectId) {
    ids.add(user.assignedProjectId);
  }

  // PM được gán làm quản lý dự án theo họ tên
  for (const p of projects) {
    if (
      p.projectManager &&
      p.projectManager.trim().toLowerCase() === user.fullName.trim().toLowerCase()
    ) {
      ids.add(p.id);
    }
  }

  // Dự án có tài liệu từng giao cho user
  for (const d of documents) {
    if (d.assignedUserId === user.id && d.projectId) {
      ids.add(d.projectId);
    }
  }

  // Nếu MANAGER chưa bị giới hạn vào 1 dự án cụ thể thì mặc định thấy tất cả dự án
  if (role === 'MANAGER' && ids.size === 0) {
    return new Set(projects.map((p) => p.id));
  }

  return ids;
};

/**
 * Lọc danh sách Dự án theo phạm vi quyền ('ALL' | 'PROJECT' | 'NONE').
 */
export const filterProjectsByScope = (
  user: UserAccount,
  projects: ProjectItem[],
  documents: PdfDocumentItem[],
  scope: PermissionScope
): ProjectItem[] => {
  if (scope === 'NONE') return [];
  if (scope === 'ALL') return projects;
  const allowedIds = getAssignedProjectIds(user, projects, documents);
  return projects.filter((p) => allowedIds.has(p.id));
};

/**
 * Lọc danh sách PDF hiển thị trong màn hình Nhập liệu 3 vùng:
 * - ADMIN: Toàn quyền
 * - MANAGER / PM / OPERATOR: Theo dự án được phân công (hiện đầy đủ file PDF trong dự án)
 */
export const getVisibleDocumentsForEntry = (
  user: UserAccount,
  projects: ProjectItem[],
  documents: PdfDocumentItem[]
): PdfDocumentItem[] => {
  const perms = getPermissions(user.role);
  if (perms.openDataEntry === 'ALL') return documents;
  if (perms.openDataEntry === 'PROJECT') {
    const allowedIds = getAssignedProjectIds(user, projects, documents);
    return documents.filter((d) => allowedIds.has(d.projectId));
  }
  return [];
};

/**
 * Kiểm tra quyền chỉnh sửa dữ liệu của một file PDF:
 * - File chưa hoàn thành (PENDING): nhân viên thuộc dự án đều được nhập mới
 * - File đã nhập/đã gửi/đã duyệt:
 *   + ADMIN: Toàn quyền
 *   + MANAGER / PM: Theo dự án
 *   + OPERATOR: Cá nhân (chỉ sửa lại được file do chính mình nhập)
 */
export const canEditDocumentData = (
  user: UserAccount,
  doc: PdfDocumentItem,
  projects: ProjectItem[],
  documents: PdfDocumentItem[]
): boolean => {
  const perms = getPermissions(user.role);
  if (perms.editEnteredData === 'ALL') return true;

  const allowedIds = getAssignedProjectIds(user, projects, documents);
  if (!allowedIds.has(doc.projectId)) return false;

  if (perms.editEnteredData === 'PROJECT') return true;

  // OPERATOR ('SELF'): nhập mới file PENDING, hoặc sửa lại file cá nhân đã nhập
  if (doc.status === 'PENDING') return true;
  if (doc.status === 'COMPLETED') return false;
  return doc.assignedUserId === user.id;
};