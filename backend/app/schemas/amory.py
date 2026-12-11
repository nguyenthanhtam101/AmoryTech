from typing import Literal
from pydantic import BaseModel, ConfigDict, Field


class CamelSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True, populate_by_name=True)


# --- AUTH & USERS ---
class LoginRequest(BaseModel):
    username: str
    password: str


class UserOut(CamelSchema):
    id: str
    numeric_id: int = Field(serialization_alias="numericId")
    employee_code: str = Field(serialization_alias="employeeCode")
    username: str
    full_name: str = Field(serialization_alias="fullName")
    role: str
    assigned_project_id: str = Field(serialization_alias="assignedProjectId")
    team_name: str = Field(serialization_alias="teamName")
    daily_page_target: int = Field(serialization_alias="dailyPageTarget")
    status: str


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class UserCreateRequest(BaseModel):
    employeeCode: str = Field(min_length=1, max_length=30)
    username: str = Field(min_length=3, max_length=60)
    password: str = Field(min_length=10, max_length=72)
    fullName: str = Field(min_length=1, max_length=120)
    role: Literal["ADMIN", "MANAGER", "QA_CHECK", "LEADER", "OPERATOR"] = "OPERATOR"
    assignedProjectId: str = ""
    teamName: str = "Tổ Nhập Liệu 1"
    dailyPageTarget: int = Field(default=700, ge=0)


class UserUpdateRequest(BaseModel):
    role: Literal["ADMIN", "MANAGER", "QA_CHECK", "LEADER", "OPERATOR"] | None = None
    assignedProjectId: str | None = None
    teamName: str | None = None
    dailyPageTarget: int | None = Field(default=None, ge=0)
    status: Literal["ACTIVE", "LOCKED"] | None = None


class PasswordResetRequest(BaseModel):
    password: str = Field(min_length=10, max_length=72)


# --- FORM FIELDS CONFIG ---
class FormFieldOut(CamelSchema):
    id: str
    field_key: str = Field(serialization_alias="fieldKey")
    field_label: str = Field(serialization_alias="fieldLabel")
    field_type: str = Field(serialization_alias="fieldType")
    default_value: str = Field(default="", serialization_alias="defaultValue")
    helper_text: str = Field(default="", serialization_alias="helperText")
    options: list[str] = Field(default_factory=list)
    is_required: bool = Field(serialization_alias="isRequired")
    is_visible: bool = Field(serialization_alias="isVisible")
    is_sticky: bool = Field(serialization_alias="isSticky")
    sort_order: int = Field(serialization_alias="sortOrder")


class FormFieldInput(BaseModel):
    id: str | None = None
    fieldKey: str
    fieldLabel: str
    fieldType: str = "TEXT"
    defaultValue: str = ""
    helperText: str = ""
    options: list[str] = Field(default_factory=list)
    isRequired: bool = False
    isVisible: bool = True
    isSticky: bool = False
    sortOrder: int = 1


# --- HIERARCHY: CASE FILE -> BOX -> FOND -> PROJECT ---
class CaseFileOut(CamelSchema):
    id: str
    box_id: str = Field(serialization_alias="boxId")
    case_code: str = Field(serialization_alias="caseCode")
    case_title: str = Field(serialization_alias="caseTitle")
    total_pdfs: int = Field(serialization_alias="totalPdfs")
    completed_pdfs: int = Field(serialization_alias="completedPdfs")
    total_pages: int = Field(serialization_alias="totalPages")


class BoxOut(CamelSchema):
    id: str
    fond_id: str = Field(serialization_alias="fondId")
    box_code: str = Field(serialization_alias="boxCode")
    box_name: str = Field(serialization_alias="boxName")
    case_files: list[CaseFileOut] = Field(
        default_factory=list, serialization_alias="caseFiles"
    )


class FondOut(CamelSchema):
    id: str
    project_id: str = Field(serialization_alias="projectId")
    batch_code: str = Field(serialization_alias="batchCode")
    fond_code: str = Field(serialization_alias="fondCode")
    fond_name: str = Field(serialization_alias="fondName")
    target_pages: int = Field(serialization_alias="targetPages")
    actual_pages: int = Field(serialization_alias="actualPages")
    total_pdfs: int = Field(serialization_alias="totalPdfs")
    completed_pdfs: int = Field(serialization_alias="completedPdfs")
    boxes: list[BoxOut] = Field(default_factory=list)


class ProjectOut(CamelSchema):
    id: str
    project_code: str = Field(serialization_alias="projectCode")
    project_name: str = Field(serialization_alias="projectName")
    project_manager: str = Field(serialization_alias="projectManager")
    client_unit: str = Field(serialization_alias="clientUnit")
    target_pages: int = Field(serialization_alias="targetPages")
    start_date: str = Field(serialization_alias="startDate")
    end_date: str = Field(serialization_alias="endDate")
    status: str
    fonds: list[FondOut] = Field(default_factory=list)
    form_fields: list[FormFieldOut] = Field(
        default_factory=list, serialization_alias="formFields"
    )
    daily_progress: list[dict] = Field(
        default_factory=list, serialization_alias="dailyProgress"
    )


class ProjectCreateRequest(BaseModel):
    projectCode: str
    projectName: str
    projectManager: str
    clientUnit: str = ""
    targetPages: int = 10000
    startDate: str = ""
    endDate: str = ""
    status: str = "ACTIVE"


class ProjectUpdateRequest(BaseModel):
    projectName: str | None = None
    projectManager: str | None = None
    clientUnit: str | None = None
    targetPages: int | None = None
    startDate: str | None = None
    endDate: str | None = None
    status: str | None = None


class FondCreateRequest(BaseModel):
    fondCode: str
    fondName: str
    targetPages: int = 0


class BoxCreateRequest(BaseModel):
    boxCode: str
    boxName: str


class CaseFileCreateRequest(BaseModel):
    caseCode: str
    caseTitle: str
    totalPages: int = 0


class CasePagesUpdateRequest(BaseModel):
    totalPages: int


# --- DOCUMENTS & DATA ENTRY & ERROR NOTE ---
class PdfDocumentOut(CamelSchema):
    id: str
    doc_code: str = Field(serialization_alias="docCode")
    project_id: str = Field(serialization_alias="projectId")
    fond_id: str = Field(serialization_alias="fondId")
    box_id: str | None = Field(default=None, serialization_alias="boxId")
    case_file_id: str | None = Field(default=None, serialization_alias="caseFileId")
    folder_name: str = Field(serialization_alias="folderName")
    file_name: str = Field(serialization_alias="fileName")
    page_count: int = Field(serialization_alias="pageCount")
    status: str
    review_note: str | None = Field(default=None, serialization_alias="reviewNote")
    has_error: bool = Field(default=False, serialization_alias="hasError")
    error_note: str | None = Field(default=None, serialization_alias="errorNote")
    error_reported_by: str | None = Field(
        default=None, serialization_alias="errorReportedBy"
    )
    error_reported_at: str | None = Field(
        default=None, serialization_alias="errorReportedAt"
    )
    assigned_user_id: str = Field(serialization_alias="assignedUserId")
    pdf_url: str | None = Field(default=None, serialization_alias="pdfUrl")
    form_values: dict[str, str] = Field(
        default_factory=dict, serialization_alias="formValues"
    )
    started_at: str | None = Field(default=None, serialization_alias="startedAt")
    completed_at: str | None = Field(default=None, serialization_alias="completedAt")
    duration_seconds: int | None = Field(
        default=None, serialization_alias="durationSeconds"
    )


class SaveEntryRequest(BaseModel):
    formValues: dict[str, str]
    startedAt: str
    completedAt: str
    durationSeconds: int = Field(ge=0)
    status: Literal["SUBMITTED", "COMPLETED"] = "SUBMITTED"


class DocumentReviewRequest(BaseModel):
    decision: Literal["APPROVE", "RETURN"]
    reviewNote: str | None = None


class ReportErrorRequest(BaseModel):
    errorNote: str | None = None
    reportedBy: str | None = None


class EmployeeDailyStatOut(CamelSchema):
    user_id: str = Field(serialization_alias="userId")
    employee_code: str = Field(serialization_alias="employeeCode")
    full_name: str = Field(serialization_alias="fullName")
    team_name: str = Field(serialization_alias="teamName")
    work_date: str = Field(serialization_alias="workDate")
    shift_range: str = Field(serialization_alias="shiftRange")
    active_hours: float = Field(serialization_alias="activeHours")
    files_completed: int = Field(serialization_alias="filesCompleted")
    pages_completed: int = Field(serialization_alias="pagesCompleted")
    daily_page_target: int = Field(serialization_alias="dailyPageTarget")