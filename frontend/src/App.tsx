import React, { useState, useEffect } from 'react';
import { Database, Lock, User, LogOut, RefreshCw, Eye, EyeOff } from 'lucide-react';
import type {
  UserAccount,
  UserRole,
  ProjectItem,
  PdfDocumentItem,
  EmployeeDailyStat,
  FormFieldConfig,
} from './types/amory';
import { api } from './services/api';
import { Sidebar, type NavTab } from './components/Sidebar';
import { DashboardPage } from './pages/DashboardPage';
import { ProjectsPage } from './pages/ProjectsPage';
import { FormConfigPage } from './pages/FormConfigPage';
import { DataEntryWorkspace } from './pages/DataEntryWorkspace';
import { StaffPerformancePage } from './pages/StaffPerformancePage';
import { ExportPage } from './pages/ExportPage';
import {
  normalizeRole,
  getPermissions,
  getAssignedProjectIds,
  filterProjectsByScope,
  getVisibleDocumentsForEntry,
} from './utils/permissions';

export function App() {
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [authError, setAuthError] = useState('');

  const [activeTab, setActiveTab] = useState<NavTab>('projects');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);

  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [documents, setDocuments] = useState<PdfDocumentItem[]>([]);
  const [employeeStats, setEmployeeStats] = useState<EmployeeDailyStat[]>([]);
  const [isLoadingData, setIsLoadingData] = useState<boolean>(api.hasSession());
  const [backendError, setBackendError] = useState<string>('');

  const loadAllFromBackend = async () => {
    setIsLoadingData(true);
    setBackendError('');
    try {
      const data = await api.getBootstrap();
      setUsers(
        data.users.map((u) => ({
          ...u,
          role: normalizeRole(u.role),
        }))
      );
      setProjects(data.projects);
      setDocuments(data.documents);
      setEmployeeStats(data.employeeStats);
    } catch (err) {
      setBackendError(
        err instanceof Error
          ? `Không kết nối được Backend (${err.message}). Hãy kiểm tra uvicorn đang chạy ở cổng 8000.`
          : 'Không kết nối được Backend.'
      );
    } finally {
      setIsLoadingData(false);
    }
  };

  useEffect(() => {
    const handleUnauthorized = () => {
      setCurrentUser(null);
      setUsers([]);
      setProjects([]);
      setDocuments([]);
      setEmployeeStats([]);
    };
    window.addEventListener('amory:unauthorized', handleUnauthorized);
    if (api.hasSession()) {
      api
        .getCurrentUser()
        .then((rawUser) => {
          const user: UserAccount = {
            ...rawUser,
            role: normalizeRole(rawUser.role),
          };
          setCurrentUser(user);
          setActiveTab(
            user.role === 'ADMIN' || user.role === 'MANAGER' || user.role === 'PM'
              ? 'dashboard'
              : 'entry'
          );
          return loadAllFromBackend();
        })
        .catch((err: unknown) => {
          api.logout();
          setBackendError(
            err instanceof Error
              ? `Phiên đăng nhập không hợp lệ (${err.message}). Vui lòng đăng nhập lại.`
              : 'Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại.'
          );
          setIsLoadingData(false);
        });
    }
    return () => window.removeEventListener('amory:unauthorized', handleUnauthorized);
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    try {
      const res = await api.login(loginUsername.trim(), loginPassword);
      const normalizedUser: UserAccount = {
        ...res.user,
        role: normalizeRole(res.user.role),
      };
      setCurrentUser(normalizedUser);
      setActiveTab(
        normalizedUser.role === 'ADMIN' ||
          normalizedUser.role === 'MANAGER' ||
          normalizedUser.role === 'PM'
          ? 'dashboard'
          : 'entry'
      );
      setLoginPassword('');
      setShowLoginPassword(false);
      await loadAllFromBackend();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Đăng nhập thất bại');
    }
  };

  // --- CRUD DỰ ÁN ---
  const handleAddProject = async (newPrj: ProjectItem) => {
    try {
      const created = await api.createProject({
        projectCode: newPrj.projectCode,
        projectName: newPrj.projectName,
        projectManager: newPrj.projectManager,
        clientUnit: newPrj.clientUnit,
        targetPages: newPrj.targetPages,
        startDate: newPrj.startDate,
        endDate: newPrj.endDate,
        status: newPrj.status,
      });
      setProjects((prev) => [created, ...prev]);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Lỗi khi tạo dự án mới');
    }
  };

  const handleUpdateProject = async (
    projectId: string,
    updated: Partial<ProjectItem>
  ) => {
    try {
      const saved = await api.updateProject(projectId, updated);
      setProjects((prev) => prev.map((p) => (p.id === projectId ? saved : p)));
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Lỗi cập nhật dự án');
    }
  };

  const handleUpdateProjectDailyProgress = async (
    projectId: string,
    date: string,
    pagesDone: number
  ) => {
    try {
      const saved = await api.updateProjectDailyProgress(projectId, {
        date,
        pagesDone,
      });
      setProjects((prev) => prev.map((p) => (p.id === projectId ? saved : p)));
    } catch (err) {
      alert(
        err instanceof Error ? err.message : 'Lỗi cập nhật tiến độ scan trong ngày'
      );
    }
  };

  const handleDeleteProject = async (projectId: string) => {
    try {
      await api.deleteProject(projectId);
      setProjects((prev) => prev.filter((p) => p.id !== projectId));
      setDocuments((prev) => prev.filter((d) => d.projectId !== projectId));
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Lỗi xóa dự án');
    }
  };

  // --- LƯU CẤU HÌNH BIỂU MẪU RIÊNG CHO TỪNG DỰ ÁN ---
  const handleSaveProjectFormFields = async (
    projectId: string,
    fields: FormFieldConfig[]
  ) => {
    try {
      const savedFields = await api.saveProjectFormFields(projectId, fields);
      setProjects((prev) =>
        prev.map((p) => (p.id === projectId ? { ...p, formFields: savedFields } : p))
      );
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Lỗi lưu cấu hình biểu mẫu');
    }
  };

  // --- GHI NHẬN / XÓA NOTE BÁO LỖI FILE ---
  const handleReportDocumentError = async (
    docId: string,
    errorNote: string | null
  ) => {
    try {
      const updatedDoc = await api.reportDocumentError(
        docId,
        errorNote,
        currentUser?.username
      );
      setDocuments((prev) => prev.map((d) => (d.id === docId ? updatedDoc : d)));
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Lỗi lưu ghi chú báo lỗi');
    }
  };

  // --- CÂY THƯ MỤC 4 CẤP: PHÔNG -> HỘP -> HỒ SƠ ---
  const handleAddFond = async (
    projectId: string,
    fondCode: string,
    fondName: string,
    targetPages: number
  ) => {
    try {
      const updatedProject = await api.addFond(projectId, {
        fondCode,
        fondName,
        targetPages,
      });
      setProjects((prev) =>
        prev.map((p) => (p.id === projectId ? updatedProject : p))
      );
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Lỗi thêm Phông');
    }
  };

  const handleAddBox = async (
    projectId: string,
    fondId: string,
    boxCode: string,
    boxName: string
  ) => {
    try {
      const updatedProject = await api.addBox(fondId, { boxCode, boxName });
      setProjects((prev) =>
        prev.map((p) => (p.id === projectId ? updatedProject : p))
      );
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Lỗi thêm Hộp');
    }
  };

  const handleAddCaseFile = async (
    projectId: string,
    _fondId: string,
    boxId: string,
    caseCode: string,
    caseTitle: string,
    totalPages: number
  ) => {
    try {
      const updatedProject = await api.addCaseFile(boxId, {
        caseCode,
        caseTitle,
        totalPages,
      });
      setProjects((prev) =>
        prev.map((p) => (p.id === projectId ? updatedProject : p))
      );
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Lỗi thêm Hồ sơ');
    }
  };

  const handleUpdateCasePages = async (
    projectId: string,
    _fondId: string,
    _boxId: string,
    caseId: string,
    newPages: number
  ) => {
    try {
      const updatedProject = await api.updateCasePages(caseId, newPages);
      setProjects((prev) =>
        prev.map((p) => (p.id === projectId ? updatedProject : p))
      );
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Lỗi cập nhật số trang');
    }
  };

  const handleAddDocumentsToCase = (newDocs: PdfDocumentItem[]) => {
    setDocuments((prev) => [...prev, ...newDocs]);
  };

  // --- QUẢN LÝ TÀI KHOẢN NHÂN SỰ ---
  const handleAddUser = async (newUser: UserAccount, password: string) => {
    try {
      const created = await api.createUser({
        employeeCode: newUser.employeeCode,
        username: newUser.username,
        password,
        fullName: newUser.fullName,
        role: normalizeRole(newUser.role),
        assignedProjectId: newUser.assignedProjectId,
        teamName: newUser.teamName,
        dailyPageTarget: newUser.dailyPageTarget,
      });
      setUsers((prev) => [...prev, { ...created, role: normalizeRole(created.role) }]);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Lỗi tạo tài khoản nhân sự');
    }
  };

  const handleUpdateUserRole = async (userId: string, role: UserRole) => {
    try {
      const updated = await api.updateUser(userId, { role: normalizeRole(role) });
      setUsers((prev) =>
        prev.map((u) =>
          u.id === userId ? { ...updated, role: normalizeRole(updated.role) } : u
        )
      );
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Lỗi phân quyền nhân sự');
    }
  };

  const handleUpdateUserProject = async (userId: string, projectId: string) => {
    try {
      const updated = await api.updateUser(userId, {
        assignedProjectId: projectId,
      });
      setUsers((prev) => prev.map((u) => (u.id === userId ? updated : u)));
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Lỗi gán dự án');
    }
  };

  const handleToggleLockUser = async (userId: string) => {
    const target = users.find((u) => u.id === userId);
    if (!target) return;
    const nextStatus = target.status === 'ACTIVE' ? 'LOCKED' : 'ACTIVE';
    try {
      const updated = await api.updateUser(userId, { status: nextStatus });
      setUsers((prev) => prev.map((u) => (u.id === userId ? updated : u)));
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Lỗi khóa/mở khóa tài khoản');
    }
  };

  const handleDeleteUser = async (userId: string) => {
    try {
      await api.deleteUser(userId);
      setUsers((prev) => prev.filter((u) => u.id !== userId));
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Lỗi xóa tài khoản');
    }
  };

  // --- LƯU NHẬP LIỆU TÀI LIỆU ---
  const handleSaveDocumentEntry = async (
    docId: string,
    values: Record<string, string>,
    startedAt: string,
    completedAt: string,
    durationSeconds: number
  ): Promise<boolean> => {
    try {
      const updatedDoc = await api.saveDocumentEntry(docId, {
        formValues: values,
        startedAt,
        completedAt,
        durationSeconds,
        status: currentUser?.role === 'OPERATOR' ? 'SUBMITTED' : 'COMPLETED',
      });
      setDocuments((prev) =>
        prev.map((d) =>
          d.id === docId
            ? { ...updatedDoc, assignedUserId: currentUser?.id || updatedDoc.assignedUserId }
            : d
        )
      );
      await loadAllFromBackend();
      return true;
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Lỗi lưu dữ liệu nhập liệu');
      return false;
    }
  };

  const handleReviewDocument = async (
    docId: string,
    decision: 'APPROVE' | 'RETURN',
    reviewNote?: string
  ) => {
    try {
      const updatedDoc = await api.reviewDocument(docId, decision, reviewNote);
      setDocuments((prev) => prev.map((doc) => (doc.id === docId ? updatedDoc : doc)));
      await loadAllFromBackend();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Lỗi kiểm duyệt tài liệu');
    }
  };

  const handleResetUserPassword = async (
    userId: string,
    password: string
  ): Promise<boolean> => {
    try {
      await api.resetUserPassword(userId, password);
      alert('Đã đặt lại mật khẩu thành công.');
      return true;
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Lỗi đặt lại mật khẩu');
      return false;
    }
  };

  const handleLogout = () => {
    api.logout();
    setCurrentUser(null);
    setUsers([]);
    setProjects([]);
    setDocuments([]);
    setEmployeeStats([]);
    setActiveTab('entry');
  };

  if (isLoadingData && !currentUser) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center space-y-2">
          <RefreshCw className="w-7 h-7 text-blue-700 animate-spin mx-auto" />
          <p className="text-sm font-semibold text-slate-700">
            Đang kết nối dữ liệu từ Backend...
          </p>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <form
          onSubmit={handleLogin}
          className="bg-white w-full max-w-md p-8 rounded-2xl border border-slate-200 shadow-lg space-y-5"
        >
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-blue-700 text-white flex items-center justify-center">
              <Database className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">Amory Technology</h1>
              <p className="text-xs text-slate-500">Hệ thống Quản lý Dự án Số hóa</p>
            </div>
          </div>

          {authError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
              {authError}
            </div>
          )}

          {backendError && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-800">
              {backendError}
            </div>
          )}

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tên đăng nhập
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="text"
                  autoComplete="username"
                  required
                  value={loginUsername}
                  onChange={(e) => setLoginUsername(e.target.value)}
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Mật khẩu
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type={showLoginPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  className="w-full pl-9 pr-10 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowLoginPassword((prev) => !prev)}
                  title={showLoginPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  aria-label={showLoginPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                >
                  {showLoginPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
          </div>

          <button
            type="submit"
            className="w-full py-3 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-bold shadow-sm cursor-pointer"
          >
            Đăng nhập Hệ thống
          </button>
        </form>
      </div>
    );
  }

  // ==================== TÍNH TOÁN PHẠM VI DỮ LIỆU THEO MA TRẬN 4 ROLE ====================
  const perms = getPermissions(currentUser.role);
  const assignedProjectIds = getAssignedProjectIds(currentUser, projects, documents);

  // Dự án hiển thị ở tab Dự án & Phông (ADMIN/MANAGER: tất cả; PM/OPERATOR: dự án được gán)
  const projectsTabList =
    currentUser.role === 'ADMIN' || currentUser.role === 'MANAGER'
      ? projects
      : projects.filter((p) => assignedProjectIds.has(p.id));

  // Quyền Upload & quản lý Phông/Hộp/Hồ sơ
  const canManageProjects = perms.uploadFolder !== 'NONE';

  // Dự án & tài liệu hiển thị ở tab Nhập liệu 3 vùng
  const entryProjects = filterProjectsByScope(
    currentUser,
    projects,
    documents,
    perms.openDataEntry
  );
  const entryDocuments = getVisibleDocumentsForEntry(currentUser, projects, documents);

  // Dữ liệu hiển thị ở tab Nhân sự & KPI (ALL | PROJECT | SELF)
  const staffProjects = filterProjectsByScope(
    currentUser,
    projects,
    documents,
    perms.viewKpiReports
  );
  const staffUsers =
    perms.viewKpiReports === 'ALL'
      ? users
      : perms.viewKpiReports === 'PROJECT'
      ? users.filter(
          (u) =>
            u.id === currentUser.id ||
            u.assignedProjectId === 'ALL' ||
            assignedProjectIds.has(u.assignedProjectId)
        )
      : users.filter((u) => u.id === currentUser.id);

  const staffUserIdSet = new Set(staffUsers.map((u) => u.id));
  const staffStats =
    perms.viewKpiReports === 'ALL'
      ? employeeStats
      : perms.viewKpiReports === 'PROJECT'
      ? employeeStats.filter((s) => staffUserIdSet.has(s.userId))
      : employeeStats.filter((s) => s.userId === currentUser.id);

  const staffDocuments =
    perms.viewKpiReports === 'ALL'
      ? documents
      : perms.viewKpiReports === 'PROJECT'
      ? documents.filter((d) => assignedProjectIds.has(d.projectId))
      : documents.filter((d) => d.assignedUserId === currentUser.id);

  // Dữ liệu hiển thị ở tab Xuất Excel (Dự án / Phông / Nhân viên)
  const exportProjects =
    perms.exportProjectExcel === 'ALL'
      ? projects
      : perms.exportProjectExcel === 'PROJECT'
      ? projects.filter((p) => assignedProjectIds.has(p.id))
      : projects.filter((p) => assignedProjectIds.has(p.id));

  const exportUsers =
    perms.exportEmployeeExcel === 'ALL'
      ? users
      : perms.exportEmployeeExcel === 'PROJECT'
      ? staffUsers
      : [currentUser];

  const exportDocuments =
    perms.exportProjectExcel === 'ALL'
      ? documents
      : perms.exportProjectExcel === 'PROJECT'
      ? documents.filter((d) => assignedProjectIds.has(d.projectId))
      : documents.filter((d) => d.assignedUserId === currentUser.id);

  const pendingCount = entryDocuments.filter((d) => d.status === 'PENDING').length;
  const errorCount = entryDocuments.filter((d) => d.hasError).length;

  return (
    <div className="min-h-screen bg-slate-50/80 flex text-slate-900">
      <Sidebar
        role={currentUser.role}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        pendingCount={pendingCount}
        errorCount={errorCount}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed((v) => !v)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between shrink-0 shadow-2xs">
          <div>
            <p className="text-sm font-bold text-slate-800">
              Hệ thống Quản lý Dự án Số hóa & Nhập liệu
            </p>
            <p className="text-xs text-slate-400">
              Cấu hình biểu mẫu động, quản lý phông lưu trữ và kiểm soát chất lượng file
            </p>
          </div>

          <div className="flex items-center gap-4">
            <div className="text-right">
              <p className="text-sm font-bold text-slate-900 uppercase leading-tight">
                {currentUser.fullName}
              </p>
              <p className="text-[11px] font-bold text-blue-700 tracking-wide">
                {currentUser.role}
              </p>
            </div>
            <button
              onClick={handleLogout}
              className="px-3 py-2 rounded-xl border border-slate-200 hover:bg-red-50 hover:border-red-200 hover:text-red-700 text-slate-600 text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              <LogOut className="w-4 h-4" /> Đăng xuất
            </button>
          </div>
        </header>

        {backendError && (
          <div className="mx-5 mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700 flex items-center justify-between">
            <span>{backendError}</span>
            <button
              type="button"
              onClick={loadAllFromBackend}
              className="px-3 py-1 rounded-lg bg-red-600 text-white font-bold"
            >
              Thử kết nối lại
            </button>
          </div>
        )}

        <main className="flex-1 p-5">
          {activeTab === 'dashboard' && (
            <DashboardPage
              projects={projectsTabList}
              documents={entryDocuments}
              employeeStats={staffStats}
              canNavigateToProjects={
                currentUser.role === 'ADMIN' ||
                currentUser.role === 'MANAGER' ||
                currentUser.role === 'PM'
              }
              onNavigateToEntry={() => setActiveTab('entry')}
              onNavigateToProjects={() => setActiveTab('projects')}
            />
          )}

          {activeTab === 'projects' && (
            <ProjectsPage
              projects={projectsTabList}
              users={users}
              canManageProjects={canManageProjects}
              currentUserId={currentUser.id}
              currentUserRole={currentUser.role}
              onAddProject={handleAddProject}
              onUpdateProject={handleUpdateProject}
              onDeleteProject={handleDeleteProject}
              onUpdateProjectDailyProgress={handleUpdateProjectDailyProgress}
              onAddFond={handleAddFond}
              onAddBox={handleAddBox}
              onAddCaseFile={handleAddCaseFile}
              onUpdateCasePages={handleUpdateCasePages}
              onStructuredUploadSuccess={(updatedProject, newDocs) => {
                setProjects((prev) =>
                  prev.map((p) => (p.id === updatedProject.id ? updatedProject : p))
                );
                setDocuments((prev) => [...prev, ...newDocs]);
              }}
              onDeleteDocumentsByScope={({ fondId, boxId, caseFileId }) => {
                setDocuments((prev) =>
                  prev.filter((doc) => {
                    if (fondId && doc.fondId === fondId) return false;
                    if (boxId && doc.boxId === boxId) return false;
                    if (caseFileId && doc.caseFileId === caseFileId) return false;
                    return true;
                  })
                );
              }}
            />
          )}

          {activeTab === 'form_config' && (
            <FormConfigPage
              projects={projectsTabList}
              onSaveProjectFormFields={handleSaveProjectFormFields}
            />
          )}

          {activeTab === 'entry' && (
            <DataEntryWorkspace
              projects={entryProjects}
              documents={entryDocuments}
              currentUser={currentUser}
              onSaveDocumentEntry={handleSaveDocumentEntry}
              onAddDocumentsToCase={handleAddDocumentsToCase}
              onReportDocumentError={handleReportDocumentError}
              onReviewDocument={handleReviewDocument}
            />
          )}

          {activeTab === 'staff' && (
            <StaffPerformancePage
              currentUser={currentUser}
              users={staffUsers}
              projects={staffProjects}
              employeeStats={staffStats}
              documents={staffDocuments}
              onAddUser={handleAddUser}
              onUpdateUserRole={handleUpdateUserRole}
              onUpdateUserProject={handleUpdateUserProject}
              onToggleLockUser={handleToggleLockUser}
              onDeleteUser={handleDeleteUser}
              onResetPassword={handleResetUserPassword}
            />
          )}

          {activeTab === 'export' && (
            <ExportPage
              currentUser={currentUser}
              projects={exportProjects}
              documents={exportDocuments}
              users={exportUsers}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default App;