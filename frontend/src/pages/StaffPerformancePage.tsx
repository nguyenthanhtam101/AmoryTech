import React, { useState } from 'react';
import {
  Clock,
  Award,
  AlertTriangle,
  CheckCircle2,
  Lock,
  Unlock,
  KeyRound,
  Trash2,
  UserPlus,
  Search,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import type {
  EmployeeDailyStat,
  PdfDocumentItem,
  UserAccount,
  UserRole,
  ProjectItem,
} from '../types/amory';
import { ROLE_OPTIONS } from '../utils/permissions';

interface StaffPerformancePageProps {
  currentUser: UserAccount;
  users: UserAccount[];
  projects: ProjectItem[];
  employeeStats: EmployeeDailyStat[];
  documents: PdfDocumentItem[];
  onAddUser: (newUser: UserAccount, password: string) => void;
  onResetPassword: (userId: string, password: string) => Promise<boolean>;
  onUpdateUserRole: (userId: string, role: UserRole) => void;
  onUpdateUserProject: (userId: string, projectId: string) => void;
  onToggleLockUser: (userId: string) => void;
  onDeleteUser: (userId: string) => void;
}

export const StaffPerformancePage: React.FC<StaffPerformancePageProps> = ({
  currentUser,
  users,
  projects,
  employeeStats,
  documents,
  onAddUser,
  onResetPassword,
  onUpdateUserRole,
  onUpdateUserProject,
  onToggleLockUser,
  onDeleteUser,
}) => {
  const canManageAccounts =
    currentUser.role === 'ADMIN' || currentUser.role === 'MANAGER';

  const [searchTerm, setSearchTerm] = useState('');
  const [filterProjectId, setFilterProjectId] = useState<string>('ALL');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [showAddUser, setShowAddUser] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('OPERATOR');
  const [newPrjId, setNewPrjId] = useState<string>(projects[0]?.id || '');
  const [resetTarget, setResetTarget] = useState<UserAccount | null>(null);
  const [resetPassword, setResetPassword] = useState('');

  const filteredUsers = users.filter((u) => {
    const matchProject =
      filterProjectId === 'ALL' || u.assignedProjectId === filterProjectId;
    const matchSearch =
      u.username.toLowerCase().includes(searchTerm.toLowerCase()) ||
      u.fullName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      String(u.numericId).includes(searchTerm);
    return matchProject && matchSearch;
  });

  const handleCreateAccount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUsername.trim() || !newFullName.trim() || newPassword.length < 10) return;
    const maxNumId = users.reduce((max, u) => Math.max(max, u.numericId), 409);
    const nextNum = maxNumId + 1;
    onAddUser(
      {
        id: `u-${nextNum}`,
        numericId: nextNum,
        employeeCode: `NV${nextNum}`,
        username: newUsername.trim(),
        fullName: newFullName.trim(),
        role: newRole,
        assignedProjectId: newPrjId || projects[0]?.id || '',
        teamName: 'Tổ Nhập Liệu 1',
        dailyPageTarget: 700,
        status: 'ACTIVE',
      },
      newPassword
    );
    setNewUsername('');
    setNewFullName('');
    setNewPassword('');
    setShowAddUser(false);
  };

  const handleResetPassword = (user: UserAccount) => {
    setResetTarget(user);
    setResetPassword('');
  };

  const [logUserId, setLogUserId] = useState<string>(
    currentUser.role === 'OPERATOR' ? currentUser.id : 'ALL'
  );
  const completedLogs = documents.filter(
    (d) =>
      (d.status === 'COMPLETED' || d.status === 'SUBMITTED') &&
      (logUserId === 'ALL' || d.assignedUserId === logUserId)
  );

  const chartData = employeeStats.map((emp) => ({
    name: emp.fullName,
    'Trang / Giờ': Math.round(emp.pagesCompleted / Math.max(1, emp.activeHours)),
  }));

  return (
    <div className="space-y-6">
      {resetTarget && canManageAccounts && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              if (!resetTarget || resetPassword.length < 10) return;
              const updated = await onResetPassword(resetTarget.id, resetPassword);
              if (!updated) return;
              setResetTarget(null);
              setResetPassword('');
            }}
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            <div>
              <h2 className="text-base font-bold text-slate-900">Đặt lại mật khẩu</h2>
              <p className="mt-1 text-xs text-slate-500">
                Tài khoản {resetTarget.username} · {resetTarget.fullName}
              </p>
            </div>
            <label className="block text-xs font-semibold text-slate-700">
              Mật khẩu mới (ít nhất 10 ký tự)
              <input
                type="password"
                required
                minLength={10}
                autoComplete="new-password"
                value={resetPassword}
                onChange={(event) => setResetPassword(event.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="rounded-lg bg-blue-700 px-3 py-2 text-xs font-bold text-white"
              >
                Cập nhật mật khẩu
              </button>
            </div>
          </form>
        </div>
      )}

      {/* PHẦN 1: QUẢN LÝ TÀI KHOẢN & PHÂN QUYỀN (CHỈ ADMIN & MANAGER) */}
      {canManageAccounts && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <h1 className="text-base font-bold text-slate-900 uppercase tracking-wide">
                DANH SÁCH NHÂN SỰ CỦA DỰ ÁN
              </h1>
              <span className="px-3 py-1 rounded-lg bg-blue-600 text-white text-xs font-bold">
                {filteredUsers.length} tài khoản
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Tìm ID, tài khoản, họ tên..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-9 pr-3 py-1.5 rounded-lg border border-slate-300 text-xs w-52"
                />
              </div>

              <select
                value={filterProjectId}
                onChange={(e) => setFilterProjectId(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium bg-white"
              >
                <option value="ALL">Tất cả Dự án</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    [{p.projectCode}] {p.projectName}
                  </option>
                ))}
              </select>

              <button
                onClick={() => setShowAddUser(!showAddUser)}
                className="px-3.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <UserPlus className="w-3.5 h-3.5" /> Thêm tài khoản
              </button>
            </div>
          </div>

          {showAddUser && (
            <form
              onSubmit={handleCreateAccount}
              className="px-6 py-4 bg-blue-50/60 border-b border-blue-100 grid grid-cols-1 sm:grid-cols-6 gap-3 items-end"
            >
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Tên tài khoản *
                </label>
                <input
                  type="text"
                  required
                  placeholder="VD: CKC1_007"
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Họ và tên *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Nhập họ tên..."
                  value={newFullName}
                  onChange={(e) => setNewFullName(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Mật khẩu ban đầu *
                </label>
                <input
                  type="password"
                  required
                  minLength={10}
                  autoComplete="new-password"
                  placeholder="Ít nhất 10 ký tự"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Vai trò (4 Role chuẩn)
                </label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as UserRole)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                >
                  {ROLE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Gán Dự án
                </label>
                <select
                  value={newPrjId || projects[0]?.id || ''}
                  onChange={(e) => setNewPrjId(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                >
                  <option value="ALL">Tất cả Dự án</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      [{p.projectCode}] {p.projectName}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="flex-1 py-1.5 px-3 rounded-lg bg-blue-700 text-white text-xs font-semibold"
                >
                  Tạo TK
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddUser(false)}
                  className="py-1.5 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                >
                  Hủy
                </button>
              </div>
            </form>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/90 text-slate-600 text-xs font-bold uppercase border-b border-slate-200">
                  <th className="py-3.5 px-4 w-10">
                    <input
                      type="checkbox"
                      checked={
                        filteredUsers.length > 0 &&
                        selectedIds.length === filteredUsers.length
                      }
                      onChange={(e) =>
                        setSelectedIds(
                          e.target.checked ? filteredUsers.map((u) => u.id) : []
                        )
                      }
                    />
                  </th>
                  <th className="py-3.5 px-3">#ID</th>
                  <th className="py-3.5 px-3">TÀI KHOẢN</th>
                  <th className="py-3.5 px-3">HỌ VÀ TÊN</th>
                  <th className="py-3.5 px-3">VAI TRÒ</th>
                  <th className="py-3.5 px-3">DỰ ÁN</th>
                  <th className="py-3.5 px-3 text-center">TRẠNG THÁI</th>
                  <th className="py-3.5 px-5 text-right">THAO TÁC</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredUsers.map((u) => {
                  const isActive = u.status === 'ACTIVE';
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-4">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(u.id)}
                          onChange={(e) =>
                            setSelectedIds((prev) =>
                              e.target.checked
                                ? [...prev, u.id]
                                : prev.filter((id) => id !== u.id)
                            )
                          }
                        />
                      </td>
                      <td className="py-3.5 px-3 text-slate-500 font-medium text-xs">
                        #{u.numericId}
                      </td>
                      <td className="py-3.5 px-3 font-bold text-slate-900">
                        {u.username}
                      </td>
                      <td className="py-3.5 px-3 text-slate-800">{u.fullName}</td>

                      <td className="py-3.5 px-3">
                        <select
                          value={u.role}
                          onChange={(e) =>
                            onUpdateUserRole(u.id, e.target.value as UserRole)
                          }
                          className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 focus:border-blue-600 outline-hidden"
                        >
                          {ROLE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="py-3.5 px-3">
                        <select
                          value={u.assignedProjectId}
                          onChange={(e) =>
                            onUpdateUserProject(u.id, e.target.value)
                          }
                          className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 max-w-[200px] truncate focus:border-blue-600 outline-hidden"
                        >
                          <option value="ALL">Tất cả Dự án</option>
                          {projects.map((p) => (
                            <option key={p.id} value={p.id}>
                              [{p.projectCode}] {p.projectName}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="py-3.5 px-3 text-center">
                        {isActive ? (
                          <span className="inline-block px-3 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">
                            Hoạt Động
                          </span>
                        ) : (
                          <span className="inline-block px-3 py-1 rounded-md bg-slate-100 border border-slate-300 text-slate-600 text-xs font-bold">
                            Đã Khóa
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-5">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => handleResetPassword(u)}
                            className="px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50/50 hover:bg-blue-100 text-blue-700 text-xs font-semibold flex items-center gap-1 transition-colors"
                          >
                            <KeyRound className="w-3.5 h-3.5" /> Reset MK
                          </button>

                          <button
                            type="button"
                            onClick={() => onToggleLockUser(u.id)}
                            className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1 transition-colors ${
                              isActive
                                ? 'border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800'
                                : 'border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-700'
                            }`}
                          >
                            {isActive ? (
                              <>
                                <Lock className="w-3.5 h-3.5" /> Khóa TK
                              </>
                            ) : (
                              <>
                                <Unlock className="w-3.5 h-3.5" /> Mở khóa
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              if (
                                window.confirm(
                                  `Xác nhận xóa tài khoản "${u.username}"?`
                                )
                              ) {
                                onDeleteUser(u.id);
                              }
                            }}
                            className="px-2.5 py-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold flex items-center gap-1 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Xóa
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* PHẦN 2: THỜI GIAN LÀM VIỆC CHI TIẾT & BÁO CÁO PHÂN TÍCH HIỆU SUẤT KPI */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
        <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
          <Award className="w-5 h-5 text-blue-700" /> Theo dõi Thời gian Làm việc Chi
          tiết & Hiệu suất KPI Ngày
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 text-slate-600 text-xs uppercase border-y border-slate-200">
                <th className="py-3 px-3">Mã NV</th>
                <th className="py-3 px-3">Họ tên Nhân viên</th>
                <th className="py-3 px-3">Khung giờ làm chi tiết</th>
                <th className="py-3 px-3 text-center">Giờ thực tế</th>
                <th className="py-3 px-3 text-right">File xong</th>
                <th className="py-3 px-3 text-right">Trang scan</th>
                <th className="py-3 px-3 text-right">Năng suất (Trang/h)</th>
                <th className="py-3 px-3 text-right">Đạt KPI</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {employeeStats.map((emp) => {
                const pagesPerHour = Math.round(
                  emp.pagesCompleted / Math.max(1, emp.activeHours)
                );
                const kpiPercent = Math.round(
                  (emp.pagesCompleted / Math.max(1, emp.dailyPageTarget)) * 100
                );
                return (
                  <tr key={emp.userId} className="hover:bg-slate-50/80">
                    <td className="py-3 px-3 font-bold text-blue-700">
                      {emp.employeeCode}
                    </td>
                    <td className="py-3 px-3 font-semibold text-slate-800">
                      {emp.fullName}
                    </td>
                    <td className="py-3 px-3 text-xs font-mono text-slate-700">
                      {emp.shiftRange}
                    </td>
                    <td className="py-3 px-3 text-center font-semibold">
                      {emp.activeHours}h
                    </td>
                    <td className="py-3 px-3 text-right font-semibold">
                      {emp.filesCompleted}
                    </td>
                    <td className="py-3 px-3 text-right font-bold text-slate-900">
                      {emp.pagesCompleted} / {emp.dailyPageTarget}
                    </td>
                    <td className="py-3 px-3 text-right font-bold text-blue-700">
                      {pagesPerHour} trang/h
                    </td>
                    <td className="py-3 px-3 text-right">
                      <span
                        className={`text-xs font-bold px-2.5 py-1 rounded-full ${
                          kpiPercent >= 100
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {kpiPercent}%
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* PHẦN 3: BIỂU ĐỒ NĂNG SUẤT & NHẬT KÝ THỜI GIAN TỪNG FILE */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
          <h3 className="text-base font-bold text-slate-900 mb-3">
            So sánh Năng suất (Trang scan / Giờ)
          </h3>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="Trang / Giờ" fill="#1D4ED8" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-7 bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Clock className="w-5 h-5 text-blue-700" /> Nhật ký Thời gian Nhập Từng
              File PDF
            </h3>
            {users.length > 1 && (
              <select
                value={logUserId}
                onChange={(e) => setLogUserId(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold bg-white"
              >
                <option value="ALL">Tất cả nhân viên</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.username} - {u.fullName}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="overflow-x-auto max-h-60 overflow-y-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 text-slate-600 uppercase border-y border-slate-200">
                  <th className="py-2.5 px-2">Tài khoản</th>
                  <th className="py-2.5 px-2">File PDF</th>
                  <th className="py-2.5 px-2 text-center">Giờ mở → Lưu</th>
                  <th className="py-2.5 px-2 text-right">Tổng giây</th>
                  <th className="py-2.5 px-2 text-center">Đánh giá</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {completedLogs.map((doc) => {
                  const emp = users.find((u) => u.id === doc.assignedUserId);
                  const sec = doc.durationSeconds || 0;
                  return (
                    <tr key={doc.id}>
                      <td className="py-2.5 px-2 font-bold text-slate-800">
                        {emp?.username || doc.assignedUserId}
                      </td>
                      <td className="py-2.5 px-2 text-blue-700 font-medium">
                        {doc.fileName}
                      </td>
                      <td className="py-2.5 px-2 text-center font-mono text-slate-600">
                        {doc.startedAt} → {doc.completedAt}
                      </td>
                      <td className="py-2.5 px-2 text-right font-bold">{sec}s</td>
                      <td className="py-2.5 px-2 text-center">
                        {sec < 5 ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-100 text-red-700 font-bold">
                            <AlertTriangle className="w-3 h-3" /> Quá nhanh
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-bold">
                            <CheckCircle2 className="w-3 h-3" /> Hợp lệ
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};