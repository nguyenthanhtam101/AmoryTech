import React from 'react';
import {
  FolderKanban,
  Layers,
  FileCheck2,
  Users,
  ArrowRight,
  TrendingUp,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  LineChart,
  Line,
  Legend,
} from 'recharts';
import type { ProjectItem, PdfDocumentItem, EmployeeDailyStat } from '../types/amory';
import { DAILY_OUTPUT_TREND } from '../data/mockData';

interface DashboardPageProps {
  projects: ProjectItem[];
  documents: PdfDocumentItem[];
  employeeStats: EmployeeDailyStat[];
  canNavigateToProjects: boolean;
  onNavigateToEntry: () => void;
  onNavigateToProjects: () => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  projects,
  documents,
  employeeStats,
  canNavigateToProjects,
  onNavigateToEntry,
  onNavigateToProjects,
}) => {
  const totalFonds = projects.reduce((acc, p) => acc + p.fonds.length, 0);
  const totalTargetPages = projects.reduce((acc, p) => acc + p.targetPages, 0);
  const totalActualPages = projects.reduce(
    (acc, p) => acc + p.fonds.reduce((sum, f) => sum + f.actualPages, 0),
    0
  );
  const completedDocsCount = documents.filter((d) => d.status === 'COMPLETED').length;

  // Dữ liệu biểu đồ tiến độ theo Phông
  const fondChartData = projects.flatMap((p) =>
    p.fonds.map((f) => ({
      name: f.fondCode,
      fullName: f.fondName,
      'Trang mục tiêu': f.targetPages,
      'Trang đã scan': f.actualPages,
    }))
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Tổng quan Hệ thống Số hóa</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Theo dõi trực quan tiến độ Dự án, Phông lưu trữ, số trang scan và hiệu suất nhân sự.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {canNavigateToProjects && (
            <button
              onClick={onNavigateToProjects}
              className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-50 transition-colors"
            >
              Quản lý Dự án & Phông
            </button>
          )}
          <button
            onClick={onNavigateToEntry}
            className="px-4 py-2.5 rounded-xl bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800 shadow-sm flex items-center gap-2 transition-colors"
          >
            Vào nhập liệu <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center">
            <FolderKanban className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500 uppercase">Dự án đang chạy</p>
            <p className="text-2xl font-bold text-slate-900 mt-0.5">{projects.length}</p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center">
            <Layers className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500 uppercase">Tổng số Phông</p>
            <p className="text-2xl font-bold text-slate-900 mt-0.5">{totalFonds}</p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
            <FileCheck2 className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500 uppercase">Số trang scan / Chỉ tiêu</p>
            <p className="text-xl font-bold text-slate-900 mt-0.5">
              {totalActualPages.toLocaleString('vi-VN')}{' '}
              <span className="text-xs font-normal text-slate-400">
                / {totalTargetPages.toLocaleString('vi-VN')}
              </span>
            </p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500 uppercase">Nhân sự / File đã nhập</p>
            <p className="text-xl font-bold text-slate-900 mt-0.5">
              {employeeStats.length} NV{' '}
              <span className="text-xs font-normal text-emerald-600">
                ({completedDocsCount} file mới)
              </span>
            </p>
          </div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Chart 1: Tiến độ Trang scan theo từng Phông */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Khối lượng Trang scan theo Phông lưu trữ
              </h2>
              <p className="text-xs text-slate-500">So sánh số trang thực tế so với chỉ tiêu từng phông</p>
            </div>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={fondChartData} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="Trang mục tiêu" fill="#CBD5E1" radius={[6, 6, 0, 0]} />
                <Bar dataKey="Trang đã scan" fill="#1D4ED8" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 2: Sản lượng nhập liệu theo ngày */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-blue-700" /> Sản lượng Trang scan nhập theo Ngày
              </h2>
              <p className="text-xs text-slate-500">Biểu đồ tốc độ hoàn thành toàn đội 6 ngày gần nhất</p>
            </div>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={DAILY_OUTPUT_TREND} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend />
                <Line
                  type="monotone"
                  dataKey="pages"
                  name="Trang hoàn thành"
                  stroke="#1D4ED8"
                  strokeWidth={3}
                  dot={{ r: 4 }}
                />
                <Line
                  type="monotone"
                  dataKey="target"
                  name="Định mức ngày"
                  stroke="#10B981"
                  strokeDasharray="5 5"
                  strokeWidth={2}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Project & Fond Progress List */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs">
        <h2 className="text-base font-bold text-slate-900 mb-4">Tiến độ chi tiết Dự án & Các Phông</h2>
        <div className="space-y-4">
          {projects.map((project) => {
            const pTotalPdfs = project.fonds.reduce((s, f) => s + f.totalPdfs, 0);
            const pCompletedPdfs = project.fonds.reduce((s, f) => s + f.completedPdfs, 0);
            const pPercent = pTotalPdfs > 0 ? Math.round((pCompletedPdfs / pTotalPdfs) * 100) : 0;

            return (
              <div
                key={project.id}
                className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-bold text-blue-700 bg-blue-50 px-2.5 py-1 rounded-md mr-2">
                      {project.projectCode}
                    </span>
                    <span className="font-bold text-slate-900">{project.projectName}</span>
                    <p className="text-xs text-slate-500 mt-1">
                      Đơn vị: {project.clientUnit} • Thời hạn: {project.startDate} → {project.endDate}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="text-sm font-bold text-slate-800">
                      {pCompletedPdfs.toLocaleString('vi-VN')} / {pTotalPdfs.toLocaleString('vi-VN')} PDF
                    </span>
                    <span className="ml-2 text-xs font-bold text-blue-700">({pPercent}%)</span>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-blue-700 rounded-full transition-all duration-500"
                    style={{ width: `${pPercent}%` }}
                  />
                </div>

                {/* Fonds inside Project */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                  {project.fonds.map((fond) => {
                    const fPercent =
                      fond.totalPdfs > 0 ? Math.round((fond.completedPdfs / fond.totalPdfs) * 100) : 0;
                    return (
                      <div
                        key={fond.id}
                        className="bg-white p-3 rounded-lg border border-slate-200/80 flex items-center justify-between"
                      >
                        <div>
                          <p className="text-xs font-bold text-slate-800">
                            {fond.fondName}{' '}
                            <span className="text-slate-400 font-normal">({fond.fondCode})</span>
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Số trang scan: <b>{fond.actualPages.toLocaleString('vi-VN')}</b> /{' '}
                            {fond.targetPages.toLocaleString('vi-VN')} trang
                          </p>
                        </div>
                        <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700">
                          {fPercent}%
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};