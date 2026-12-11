import React from 'react';
import {
  LayoutDashboard,
  FolderKanban,
  Keyboard,
  Users,
  FileSpreadsheet,
  FileSliders,
  Database,
  ChevronsLeft,
  ChevronsRight,
} from 'lucide-react';
import type { UserRole } from '../types/amory';
import { normalizeRole } from '../utils/permissions';

export type NavTab =
  | 'dashboard'
  | 'projects'
  | 'form_config'
  | 'entry'
  | 'staff'
  | 'export';

interface SidebarProps {
  role: UserRole;
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  pendingCount: number;
  errorCount: number;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  role,
  activeTab,
  setActiveTab,
  pendingCount,
  errorCount,
  isCollapsed,
  onToggleCollapse,
}) => {
  const navItems: {
    id: NavTab;
    label: string;
    icon: React.ReactNode;
    badge?: number;
    badgeColor?: string;
  }[] = [
    {
      id: 'dashboard',
      label: 'Tổng quan',
      icon: <LayoutDashboard className="w-5 h-5 shrink-0" />,
    },
    {
      id: 'projects',
      label: 'Dự án & Phông',
      icon: <FolderKanban className="w-5 h-5 shrink-0" />,
    },
    {
      id: 'form_config',
      label: 'Cấu hình Biểu mẫu',
      icon: <FileSliders className="w-5 h-5 shrink-0" />,
    },
    {
      id: 'entry',
      label: 'Nhập liệu',
      icon: <Keyboard className="w-5 h-5 shrink-0" />,
      badge: pendingCount,
    },
    {
      id: 'staff',
      label: 'Nhân sự & Hiệu suất',
      icon: <Users className="w-5 h-5 shrink-0" />,
    },
    {
      id: 'export',
      label: 'Xuất dữ liệu Excel',
      icon: <FileSpreadsheet className="w-5 h-5 shrink-0" />,
    },
  ];

  const allowedTabs: Record<UserRole, NavTab[]> = {
    ADMIN: ['dashboard', 'projects', 'form_config', 'entry', 'staff', 'export'],
    MANAGER: ['dashboard', 'projects', 'form_config', 'entry', 'staff', 'export'],
    PM: ['dashboard', 'projects', 'form_config', 'entry', 'staff', 'export'],
    OPERATOR: ['projects', 'entry', 'staff', 'export'],
  };

  const currentRole = normalizeRole(role);
  const visibleNavItems = navItems.filter((item) =>
    allowedTabs[currentRole].includes(item.id)
  );

  return (
    <aside
      className={`${
        isCollapsed ? 'w-20' : 'w-64'
      } sticky top-0 h-screen bg-white border-r border-slate-200 flex flex-col shrink-0 select-none transition-all duration-200 z-40`}
    >
      <div
        className={`h-16 bg-blue-700 text-white flex items-center shrink-0 ${
          isCollapsed ? 'justify-center px-2' : 'justify-between px-4'
        }`}
      >
        {!isCollapsed && (
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center text-white shrink-0">
              <Database className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="font-bold text-white text-sm leading-tight truncate">
                Amory Technology
              </div>
              <div className="text-[11px] text-blue-100 truncate">
                Quản lý dự án số hóa
              </div>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={onToggleCollapse}
          className="p-1.5 rounded-lg text-blue-100 hover:text-white hover:bg-white/15 transition-colors"
          title={isCollapsed ? 'Mở rộng thanh menu' : 'Thu gọn thanh menu'}
        >
          {isCollapsed ? (
            <ChevronsRight className="w-5 h-5" />
          ) : (
            <ChevronsLeft className="w-5 h-5" />
          )}
        </button>
      </div>

      <nav className="p-3 space-y-1.5 mt-1 flex-1 overflow-y-auto">
        {visibleNavItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              title={isCollapsed ? item.label : undefined}
              className={`w-full flex items-center ${
                isCollapsed
                  ? 'justify-center px-2 py-3 relative'
                  : 'justify-between px-3.5 py-3'
              } rounded-xl text-sm font-medium transition-all ${
                isActive
                  ? 'bg-blue-700 text-white shadow-md shadow-blue-700/20'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-3">
                {item.icon}
                {!isCollapsed && <span className="truncate">{item.label}</span>}
              </span>

              {!isCollapsed && item.badge !== undefined && item.badge > 0 && (
                <span
                  className={`text-xs px-2 py-0.5 rounded-full font-semibold ${
                    isActive ? 'bg-white/20 text-white' : 'bg-blue-100 text-blue-700'
                  }`}
                >
                  {item.badge}
                </span>
              )}

              {!isCollapsed && item.id === 'entry' && errorCount > 0 && (
                <span
                  className="ml-1 text-[10px] px-1.5 py-0.5 rounded-full font-bold bg-red-100 text-red-700"
                  title={`${errorCount} file có báo lỗi`}
                >
                  !{errorCount}
                </span>
              )}

              {isCollapsed && item.badge !== undefined && item.badge > 0 && (
                <span className="absolute top-1.5 right-2 w-2 h-2 rounded-full bg-amber-400" />
              )}
            </button>
          );
        })}
      </nav>
    </aside>
  );
};