export type UserRole = 'ADMIN' | 'MANAGER' | 'PM' | 'OPERATOR';

export interface UserAccount {
  id: string;
  numericId: number;
  employeeCode: string;
  username: string;
  fullName: string;
  role: UserRole;
  assignedProjectId: string;
  teamName: string;
  dailyPageTarget: number;
  status: 'ACTIVE' | 'LOCKED';
}

export type FieldType = 'TEXT' | 'TEXTAREA' | 'NUMBER' | 'DATE' | 'SELECT';

export interface FormFieldConfig {
  id: string;
  fieldKey: string;
  fieldLabel: string;
  fieldType: FieldType;
  defaultValue?: string;
  helperText?: string;
  options?: string[];
  isRequired: boolean;
  isVisible?: boolean;
  isSticky: boolean;
  sortOrder: number;
}

// Cấp 4: Hồ sơ nằm trong Hộp
export interface CaseFileItem {
  id: string;
  boxId: string;
  caseCode: string;
  caseTitle: string;
  totalPdfs: number;
  completedPdfs: number;
  totalPages: number;
}

// Cấp 3: Hộp nằm trong Phông
export interface BoxItem {
  id: string;
  fondId: string;
  boxCode: string;
  boxName: string;
  caseFiles: CaseFileItem[];
}

// Cấp 2: Phông (tương ứng 1 Batch nhập liệu) nằm trong Dự án
export interface FondItem {
  id: string;
  projectId: string;
  batchCode?: string;
  fondCode: string;
  fondName: string;
  targetPages: number;
  actualPages: number;
  totalPdfs: number;
  completedPdfs: number;
  boxes: BoxItem[];
}

export interface ProjectDailyLog {
  date: string;
  pagesDone: number;
  cumulativePct: number;
}

export type ProjectStatus = 'PLANNING' | 'ACTIVE' | 'PAUSED' | 'COMPLETED';

// Cấp 1: Dự án
export interface ProjectItem {
  id: string;
  projectCode: string;
  projectName: string;
  projectManager: string;
  clientUnit: string;
  targetPages: number;
  startDate: string;
  endDate: string;
  status: ProjectStatus;
  fonds: FondItem[];
  formFields: FormFieldConfig[];
  dailyProgress: ProjectDailyLog[];
}

export type DocumentEntryStatus = 'PENDING' | 'SUBMITTED' | 'COMPLETED';

export interface PdfDocumentItem {
  id: string;
  docCode: string;
  projectId: string;
  fondId: string;
  boxId?: string;
  caseFileId?: string;
  folderName: string;
  fileName: string;
  pageCount: number;
  status: DocumentEntryStatus;
  reviewNote?: string;
  hasError?: boolean;
  errorNote?: string;
  errorReportedBy?: string;
  errorReportedAt?: string;
  assignedUserId: string;
  pdfUrl?: string;
  formValues: Record<string, string>;
  startedAt?: string;
  completedAt?: string;
  durationSeconds?: number;
}

export interface EmployeeDailyStat {
  userId: string;
  employeeCode: string;
  fullName: string;
  teamName: string;
  workDate: string;
  shiftRange: string;
  activeHours: number;
  filesCompleted: number;
  pagesCompleted: number;
  dailyPageTarget: number;
}