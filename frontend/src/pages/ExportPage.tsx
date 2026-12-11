import React, { useState } from 'react';
import { FileSpreadsheet, Download, Filter } from 'lucide-react';
import type { ProjectItem, PdfDocumentItem, UserAccount } from '../types/amory';
import { getPermissions } from '../utils/permissions';

interface ExportPageProps {
  currentUser: UserAccount;
  projects: ProjectItem[];
  documents: PdfDocumentItem[];
  users: UserAccount[];
}

export const ExportPage: React.FC<ExportPageProps> = ({
  currentUser,
  projects,
  documents,
  users,
}) => {
  const perms = getPermissions(currentUser.role);
  const canExportProject = perms.exportProjectExcel !== 'NONE';
  const canExportFond = perms.exportFondExcel !== 'NONE';
  const canExportEmployee = perms.exportEmployeeExcel !== 'NONE';

  const defaultMode: 'PROJECT' | 'FOND' | 'EMPLOYEE' = canExportProject
    ? 'PROJECT'
    : canExportFond
    ? 'FOND'
    : 'EMPLOYEE';

  const [exportMode, setExportMode] = useState<'PROJECT' | 'FOND' | 'EMPLOYEE'>(
    defaultMode
  );
  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    projects[0]?.id || ''
  );
  const [selectedFondId, setSelectedFondId] = useState<string>(
    projects[0]?.fonds[0]?.id || ''
  );
  const [selectedUserId, setSelectedUserId] = useState<string>(
    perms.exportEmployeeExcel === 'SELF'
      ? currentUser.id
      : users[0]?.id || currentUser.id
  );
  const [includeAuditCols, setIncludeAuditCols] = useState<boolean>(true);

  const activeProject =
    projects.find((p) => p.id === selectedProjectId) || projects[0];

  const filteredDocs = documents.filter((doc) => {
    if (doc.status !== 'COMPLETED' && doc.status !== 'SUBMITTED') return false;
    if (exportMode === 'PROJECT') return doc.projectId === selectedProjectId;
    if (exportMode === 'FOND') return doc.fondId === selectedFondId;
    if (exportMode === 'EMPLOYEE') {
      const targetUid =
        perms.exportEmployeeExcel === 'SELF' ? currentUser.id : selectedUserId;
      return doc.assignedUserId === targetUid;
    }
    return true;
  });

  const handleDownloadExcel = () => {
    if (filteredDocs.length === 0) {
      alert('Không có bản ghi đã nhập nào khớp với bộ lọc hiện tại!');
      return;
    }

    const templateProject =
      projects.find((p) => p.id === filteredDocs[0]?.projectId) || activeProject;
    const formFields = templateProject?.formFields || [];
    const dynamicHeaders = formFields.map((f) => f.fieldLabel);
    const baseHeaders = ['STT', 'Ten_File_PDF', 'So_Trang', ...dynamicHeaders];
    if (includeAuditCols) {
      baseHeaders.push('Nhan_Vien_Nhap', 'Gio_Hoan_Thanh', 'Thoi_Gian_Nhap_Giay');
    }

    const rows = filteredDocs.map((doc, index) => {
      const emp = users.find((u) => u.id === doc.assignedUserId);
      const dynamicVals = formFields.map(
        (f) => `"${(doc.formValues[f.fieldKey] || '').replace(/"/g, '""')}"`
      );
      const row = [index + 1, `"${doc.fileName}"`, doc.pageCount, ...dynamicVals];
      if (includeAuditCols) {
        row.push(
          `"${emp?.fullName || doc.assignedUserId}"`,
          `"${doc.completedAt || ''}"`,
          doc.durationSeconds || 0
        );
      }
      return row.join(',');
    });

    const csvContent = '\uFEFF' + [baseHeaders.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `AmoryTech_Export_${exportMode}_${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const availableModes = [
    ...(canExportProject
      ? [{ id: 'PROJECT' as const, label: '1. Xuất theo Dự án' }]
      : []),
    ...(canExportFond
      ? [{ id: 'FOND' as const, label: '2. Xuất theo Phông lưu trữ' }]
      : []),
    ...(canExportEmployee
      ? [{ id: 'EMPLOYEE' as const, label: '3. Xuất theo Nhân viên' }]
      : []),
  ];

  const previewProject =
    projects.find((p) => p.id === filteredDocs[0]?.projectId) || activeProject;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Kết xuất Dữ liệu ra Excel</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Xuất dữ liệu đã nhập chuẩn hóa theo phạm vi phân quyền của tài khoản.
        </p>
      </div>

      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-bold text-slate-500 uppercase flex items-center gap-1">
            <Filter className="w-4 h-4" /> Chế độ xuất dữ liệu:
          </span>
          {availableModes.map((mode) => (
            <button
              key={mode.id}
              onClick={() => setExportMode(mode.id)}
              className={`px-4 py-2 rounded-xl text-sm font-semibold border transition-all ${
                exportMode === mode.id
                  ? 'bg-blue-700 text-white border-blue-700'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
          {exportMode === 'PROJECT' && canExportProject && (
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Chọn Dự án
              </label>
              <select
                value={selectedProjectId}
                onChange={(e) => setSelectedProjectId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.projectCode} - {p.projectName}
                  </option>
                ))}
              </select>
            </div>
          )}

          {exportMode === 'FOND' && canExportFond && (
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Chọn Phông lưu trữ
              </label>
              <select
                value={selectedFondId}
                onChange={(e) => setSelectedFondId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
              >
                {projects.flatMap((p) =>
                  p.fonds.map((f) => (
                    <option key={f.id} value={f.id}>
                      [{p.projectCode}] {f.fondCode} - {f.fondName}
                    </option>
                  ))
                )}
              </select>
            </div>
          )}

          {exportMode === 'EMPLOYEE' && canExportEmployee && (
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nhân viên nhập liệu
              </label>
              <select
                disabled={perms.exportEmployeeExcel === 'SELF'}
                value={
                  perms.exportEmployeeExcel === 'SELF'
                    ? currentUser.id
                    : selectedUserId
                }
                onChange={(e) => setSelectedUserId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white disabled:bg-slate-100"
              >
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.employeeCode} - {u.fullName} ({u.teamName})
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            onClick={handleDownloadExcel}
            className="py-2.5 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4" /> Tải file Excel ({filteredDocs.length} dòng)
          </button>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
          <input
            type="checkbox"
            checked={includeAuditCols}
            onChange={(e) => setIncludeAuditCols(e.target.checked)}
          />
          Kèm cột đối soát quản lý (Tên nhân viên nhập, Giờ hoàn thành, Thời gian nhập
          tính bằng giây)
        </label>
      </div>

      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-3">
        <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
          <FileSpreadsheet className="w-5 h-5 text-emerald-600" /> Xem trước Dữ liệu
          Kết xuất
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 text-slate-600 uppercase border-y border-slate-200">
                <th className="py-2.5 px-3">STT</th>
                <th className="py-2.5 px-3">File PDF</th>
                {previewProject?.formFields.map((f) => (
                  <th key={f.id} className="py-2.5 px-3">
                    {f.fieldLabel}
                  </th>
                ))}
                {includeAuditCols && (
                  <th className="py-2.5 px-3">Nhân viên / Thời gian</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredDocs.map((doc, i) => {
                const emp = users.find((u) => u.id === doc.assignedUserId);
                return (
                  <tr key={doc.id}>
                    <td className="py-2.5 px-3">{i + 1}</td>
                    <td className="py-2.5 px-3 font-semibold text-blue-700">
                      {doc.fileName}
                    </td>
                    {previewProject?.formFields.map((f) => (
                      <td key={f.id} className="py-2.5 px-3 text-slate-800">
                        {doc.formValues[f.fieldKey] || '-'}
                      </td>
                    ))}
                    {includeAuditCols && (
                      <td className="py-2.5 px-3 text-slate-600">
                        {emp?.fullName || currentUser.fullName} (
                        {doc.durationSeconds}s)
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};