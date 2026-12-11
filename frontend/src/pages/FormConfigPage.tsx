import React, { useState, useEffect } from 'react';
import {
  FileText,
  Check,
  Plus,
  Copy,
  RotateCcw,
  ChevronUp,
  ChevronDown,
  Settings,
  X,
  CheckCircle2,
} from 'lucide-react';
import type { ProjectItem, FormFieldConfig, FieldType } from '../types/amory';
import { DEFAULT_STANDARD_FIELDS } from '../data/mockData';

interface FormConfigPageProps {
  projects: ProjectItem[];
  onSaveProjectFormFields: (projectId: string, fields: FormFieldConfig[]) => void;
}

export const FormConfigPage: React.FC<FormConfigPageProps> = ({
  projects,
  onSaveProjectFormFields,
}) => {
  const [selectedProjectId, setSelectedProjectId] = useState<string>(projects[0]?.id || '');
  const selectedProject =
    projects.find((p) => p.id === selectedProjectId) || projects[0];

  const [draftFields, setDraftFields] = useState<FormFieldConfig[]>([]);
  const [savedNotice, setSavedNotice] = useState<string>('');

  // Modal Sao chép từ dự án khác
  const [showCopyModal, setShowCopyModal] = useState(false);
  const [sourceCopyProjectId, setSourceCopyProjectId] = useState<string>('');

  // Modal Cấu hình Nâng cao cho 1 trường
  const [advancedFieldId, setAdvancedFieldId] = useState<string | null>(null);
  const advancedField = draftFields.find((f) => f.id === advancedFieldId) || null;

  useEffect(() => {
    if (!selectedProject) return;
    setDraftFields(
      [...selectedProject.formFields].sort((a, b) => a.sortOrder - b.sortOrder)
    );
    setSavedNotice('');
  }, [selectedProject?.id]);

  // Di chuyển thứ tự trường lên / xuống
  const moveField = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= draftFields.length) return;
    const copy = [...draftFields];
    const [removed] = copy.splice(index, 1);
    copy.splice(targetIdx, 0, removed);
    setDraftFields(copy.map((item, idx) => ({ ...item, sortOrder: idx + 1 })));
  };

  // Cập nhật thuộc tính của 1 dòng trường
  const updateField = (id: string, patch: Partial<FormFieldConfig>) => {
    setDraftFields((prev) =>
      prev.map((f) => (f.id === id ? { ...f, ...patch } : f))
    );
  };

  // Thêm trường mới
  const handleAddRow = () => {
    const nextNum = draftFields.length + 1;
    const newField: FormFieldConfig = {
      id: `ff-${Date.now()}`,
      fieldKey: `truong_du_lieu_${nextNum}`,
      fieldLabel: `Trường dữ liệu mới ${nextNum}`,
      fieldType: 'TEXT',
      defaultValue: '',
      helperText: '',
      isRequired: false,
      isVisible: true,
      isSticky: false,
      sortOrder: nextNum,
    };
    setDraftFields((prev) => [...prev, newField]);
  };

  // Xóa trường
  const handleRemoveRow = (id: string) => {
    setDraftFields((prev) =>
      prev
        .filter((f) => f.id !== id)
        .map((item, idx) => ({ ...item, sortOrder: idx + 1 }))
    );
  };

  // Khôi phục bộ trường chuẩn
  const handleRestoreStandard = () => {
    if (
      window.confirm(
        'Khôi phục lại 12 trường tiêu chuẩn lưu trữ cho dự án này?'
      )
    ) {
      setDraftFields(
        DEFAULT_STANDARD_FIELDS.map((f, idx) => ({
          ...f,
          id: `std-restored-${Date.now()}-${idx}`,
          sortOrder: idx + 1,
        }))
      );
    }
  };

  // Sao chép biểu mẫu từ dự án khác
  const handleCopyFromProject = () => {
    const src = projects.find((p) => p.id === sourceCopyProjectId);
    if (!src) return;
    setDraftFields(
      src.formFields.map((f, idx) => ({
        ...f,
        id: `copied-${Date.now()}-${idx}`,
        sortOrder: idx + 1,
      }))
    );
    setShowCopyModal(false);
  };

  // Lưu cấu hình vào dự án đang chọn
  const handleSaveConfig = () => {
    if (!selectedProject) return;
    const normalized = draftFields.map((f, idx) => ({
      ...f,
      fieldKey:
        f.fieldKey.trim() ||
        f.fieldLabel
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_|_$/g, ''),
      sortOrder: idx + 1,
    }));
    onSaveProjectFormFields(selectedProject.id, normalized);
    setSavedNotice(
      `Đã lưu biểu mẫu (${normalized.length} trường) cho dự án [${selectedProject.projectCode}] ${selectedProject.projectName}!`
    );
  };

  return (
    <div className="space-y-5">
      {/* Thanh tiêu đề & chọn Dự án + nút Lưu Cấu Hình */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-lg font-bold text-slate-900 uppercase flex items-center gap-2">
              <FileText className="w-5 h-5 text-blue-700" />
              CẤU HÌNH BIỂU MẪU & TRƯỜNG DỮ LIỆU
            </h1>
            {selectedProject && (
              <span className="px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 text-xs font-bold">
                [{selectedProject.projectCode}] {selectedProject.projectName}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500">
            Tùy chỉnh riêng biểu mẫu nhập liệu cho từng dự án (kiểu dữ liệu, giá trị mặc định,
            bắt buộc, ẩn/hiện và thứ tự hiển thị).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Chọn Dự án để cấu hình mẫu riêng */}
          <div className="flex items-center gap-2 bg-slate-50 px-3 py-2 rounded-xl border border-slate-200">
            <span className="text-xs font-bold text-slate-500 uppercase">Dự án:</span>
            <select
              value={selectedProject?.id || ''}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              className="text-xs font-bold text-slate-900 bg-transparent outline-hidden"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  [{p.projectCode}] — {p.projectName}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handleSaveConfig}
            className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold flex items-center gap-2 shadow-xs transition-colors"
          >
            <Check className="w-4 h-4" /> Lưu Cấu Hình
          </button>
        </div>
      </div>

      {savedNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center justify-between">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            {savedNotice}
          </span>
          <button
            type="button"
            onClick={() => setSavedNotice('')}
            className="text-emerald-600 hover:text-emerald-900"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Khung Biểu mẫu chính */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {/* Thanh công cụ biểu mẫu */}
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/50">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="px-3 py-1.5 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 text-xs font-bold flex items-center gap-2">
              Biểu Mẫu Nhập Liệu Tài Liệu
              <span className="px-2 py-0.5 rounded-full bg-blue-600 text-white text-[11px]">
                {draftFields.length}
              </span>
            </span>

            <button
              type="button"
              onClick={handleAddRow}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-colors"
            >
              <Plus className="w-4 h-4" /> Thêm Trường Mới
            </button>

            <button
              type="button"
              onClick={() => {
                const other = projects.find((p) => p.id !== selectedProject?.id);
                setSourceCopyProjectId(other?.id || projects[0]?.id || '');
                setShowCopyModal(true);
              }}
              className="px-4 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 text-xs font-bold flex items-center gap-1.5 transition-colors"
            >
              <Copy className="w-3.5 h-3.5" /> Sao Chép Từ Dự Án Khác...
            </button>
          </div>

          <button
            type="button"
            onClick={handleRestoreStandard}
            className="px-3.5 py-2 rounded-xl bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-xs font-bold flex items-center gap-1.5 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Khôi Phục Trường Chuẩn
          </button>
        </div>

        {/* Bảng cấu hình từng trường */}
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="bg-slate-100/80 text-slate-600 text-[11px] font-bold uppercase border-b border-slate-200">
                <th className="py-3 px-3 text-center w-20">THỨ TỰ</th>
                <th className="py-3 px-3 min-w-[210px]">TÊN TRƯỜNG HIỂN THỊ (TIẾNG VIỆT)</th>
                <th className="py-3 px-3 min-w-[160px]">MÃ TRƯỜNG (KEY)</th>
                <th className="py-3 px-3 min-w-[180px]">KIỂU DỮ LIỆU</th>
                <th className="py-3 px-3 min-w-[150px]">GIÁ TRỊ MẶC ĐỊNH</th>
                <th className="py-3 px-3 text-center w-28">BẮT BUỘC (*)</th>
                <th className="py-3 px-3 text-center w-24">ẨN / HIỆN</th>
                <th className="py-3 px-3 text-center w-32">NÂNG CAO</th>
                <th className="py-3 px-3 text-center w-16">XÓA</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {draftFields.map((field, index) => (
                <tr key={field.id} className="hover:bg-slate-50/70 transition-colors">
                  {/* THỨ TỰ */}
                  <td className="py-2.5 px-3 text-center">
                    <div className="inline-flex items-center gap-1.5">
                      <span className="text-xs font-bold text-slate-600 w-4">
                        {index + 1}
                      </span>
                      <div className="flex flex-col">
                        <button
                          type="button"
                          disabled={index === 0}
                          onClick={() => moveField(index, -1)}
                          className="text-slate-400 hover:text-blue-700 disabled:opacity-25 leading-none"
                        >
                          <ChevronUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={index === draftFields.length - 1}
                          onClick={() => moveField(index, 1)}
                          className="text-slate-400 hover:text-blue-700 disabled:opacity-25 leading-none"
                        >
                          <ChevronDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </td>

                  {/* TÊN TRƯỜNG HIỂN THỊ */}
                  <td className="py-2.5 px-3">
                    <input
                      type="text"
                      value={field.fieldLabel}
                      onChange={(e) =>
                        updateField(field.id, { fieldLabel: e.target.value })
                      }
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-900 bg-white focus:border-blue-600 outline-hidden"
                    />
                  </td>

                  {/* MÃ TRƯỜNG (KEY) */}
                  <td className="py-2.5 px-3">
                    <input
                      type="text"
                      value={field.fieldKey}
                      onChange={(e) =>
                        updateField(field.id, { fieldKey: e.target.value })
                      }
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-mono text-slate-700 bg-slate-50/60 focus:bg-white focus:border-blue-600 outline-hidden"
                    />
                  </td>

                  {/* KIỂU DỮ LIỆU */}
                  <td className="py-2.5 px-3">
                    <select
                      value={field.fieldType}
                      onChange={(e) =>
                        updateField(field.id, {
                          fieldType: e.target.value as FieldType,
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-800 bg-white focus:border-blue-600 outline-hidden"
                    >
                      <option value="TEXT">Văn bản ngắn (1 dòng)</option>
                      <option value="TEXTAREA">Đoạn văn bản (Nhiều dòng)</option>
                      <option value="SELECT">Danh sách chọn (Dropdown)</option>
                      <option value="DATE">Ngày tháng (DD/MM/YYYY)</option>
                      <option value="NUMBER">Số (Number)</option>
                    </select>
                  </td>

                  {/* GIÁ TRỊ MẶC ĐỊNH */}
                  <td className="py-2.5 px-3">
                    <input
                      type="text"
                      placeholder="Mặc định..."
                      value={field.defaultValue || ''}
                      onChange={(e) =>
                        updateField(field.id, { defaultValue: e.target.value })
                      }
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-700 bg-white focus:border-blue-600 outline-hidden"
                    />
                  </td>

                  {/* BẮT BUỘC (*) */}
                  <td className="py-2.5 px-3 text-center">
                    <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={field.isRequired}
                        onChange={(e) =>
                          updateField(field.id, { isRequired: e.target.checked })
                        }
                        className="rounded border-slate-300 text-blue-600"
                      />
                      Bắt buộc
                    </label>
                  </td>

                  {/* ẨN / HIỆN */}
                  <td className="py-2.5 px-3 text-center">
                    <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={field.isVisible !== false}
                        onChange={(e) =>
                          updateField(field.id, { isVisible: e.target.checked })
                        }
                        className="rounded border-slate-300 text-blue-600"
                      />
                      Hiện
                    </label>
                  </td>

                  {/* NÂNG CAO */}
                  <td className="py-2.5 px-3 text-center">
                    <button
                      type="button"
                      onClick={() => setAdvancedFieldId(field.id)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1"
                    >
                      <Settings className="w-3.5 h-3.5 text-slate-500" /> Nâng Cao...
                    </button>
                  </td>

                  {/* XÓA */}
                  <td className="py-2.5 px-3 text-center">
                    <button
                      type="button"
                      onClick={() => handleRemoveRow(field.id)}
                      className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 font-bold"
                      title="Xóa trường này"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Sao chép từ dự án khác */}
      {showCopyModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-2xl border border-slate-200 shadow-xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                Sao Chép Biểu Mẫu Từ Dự Án Khác
              </h3>
              <button
                type="button"
                onClick={() => setShowCopyModal(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Chọn dự án nguồn muốn lấy cấu trúc trường:
              </label>
              <select
                value={sourceCopyProjectId}
                onChange={(e) => setSourceCopyProjectId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    [{p.projectCode}] {p.projectName} ({p.formFields.length} trường)
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCopyModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleCopyFromProject}
                className="px-4 py-2 rounded-xl bg-blue-700 text-white text-xs font-bold"
              >
                Áp dụng biểu mẫu này
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Cấu hình Nâng cao cho 1 trường */}
      {advancedField && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg rounded-2xl border border-slate-200 shadow-xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Cấu hình Nâng cao: {advancedField.fieldLabel}
                </h3>
                <p className="text-xs text-slate-500 font-mono">{advancedField.fieldKey}</p>
              </div>
              <button
                type="button"
                onClick={() => setAdvancedFieldId(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              {advancedField.fieldType === 'SELECT' && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Danh sách lựa chọn (mỗi giá trị cách nhau bởi dấu phẩy)
                  </label>
                  <textarea
                    rows={3}
                    value={(advancedField.options || []).join(', ')}
                    onChange={(e) =>
                      updateField(advancedField.id, {
                        options: e.target.value
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean),
                      })
                    }
                    placeholder="VD: 01: Quyết định, 02: Công văn, 03: Báo cáo"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Dòng ghi chú hướng dẫn dưới ô nhập liệu
                </label>
                <input
                  type="text"
                  value={advancedField.helperText || ''}
                  onChange={(e) =>
                    updateField(advancedField.id, { helperText: e.target.value })
                  }
                  placeholder="VD: Tự lấy theo tên file PDF nếu người nhập chưa điền."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={advancedField.isSticky}
                  onChange={(e) =>
                    updateField(advancedField.id, { isSticky: e.target.checked })
                  }
                />
                Tự động giữ lại giá trị vừa nhập cho tài liệu kế tiếp
              </label>
            </div>

            <div className="flex justify-end pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setAdvancedFieldId(null)}
                className="px-5 py-2 rounded-xl bg-blue-700 text-white text-xs font-bold"
              >
                Xong
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};