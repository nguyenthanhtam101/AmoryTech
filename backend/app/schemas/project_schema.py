import uuid
from datetime import date, datetime
from typing import Optional, List, Any, Literal
from pydantic import BaseModel, Field, ConfigDict


# ================= FOND SCHEMAS =================
class FondCreate(BaseModel):
    fond_code: str = Field(..., min_length=1, max_length=50, examples=["PHONG-UBND-01"])
    fond_name: str = Field(..., min_length=1, max_length=255, examples=["Phông UBND xã Yên Mỹ"])
    target_pages: int = Field(default=0, ge=0)
    description: Optional[str] = None


class FondUpdate(BaseModel):
    fond_name: Optional[str] = None
    target_pages: Optional[int] = Field(default=None, ge=0)
    description: Optional[str] = None


class FondOut(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    fond_code: str
    fond_name: str
    target_pages: int
    actual_pages: int
    total_pdfs: int
    completed_pdfs: int = 0
    progress_percent: float = 0.0
    description: Optional[str] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


# ================= PROJECT MEMBER SCHEMAS =================
class MemberAssignRequest(BaseModel):
    user_id: uuid.UUID
    fond_id: Optional[uuid.UUID] = None  # None = phụ trách toàn dự án


class MemberOut(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    employee_code: str
    full_name: str
    team_name: Optional[str] = None
    fond_id: Optional[uuid.UUID] = None
    assigned_at: datetime


# ================= PROJECT SCHEMAS =================
class ProjectCreate(BaseModel):
    project_code: str = Field(..., min_length=2, max_length=50, examples=["AMORY-2026-001"])
    project_name: str = Field(..., min_length=2, max_length=255, examples=["Số hóa Tài liệu Lưu trữ Huyện Yên Mỹ"])
    client_unit: Optional[str] = Field(default=None, examples=["Trung tâm Lưu trữ Lịch sử"])
    target_pages: int = Field(default=0, ge=0)
    start_date: Optional[date] = None
    end_date: Optional[date] = None


class ProjectUpdate(BaseModel):
    project_name: Optional[str] = None
    client_unit: Optional[str] = None
    target_pages: Optional[int] = Field(default=None, ge=0)
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    status: Optional[Literal["PLANNING", "ACTIVE", "COMPLETED", "PAUSED"]] = None


class ProjectOut(BaseModel):
    id: uuid.UUID
    project_code: str
    project_name: str
    client_unit: Optional[str] = None
    target_pages: int
    actual_pages: int = 0
    total_pdfs: int = 0
    completed_pdfs: int = 0
    progress_percent: float = 0.0
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    status: str
    created_at: datetime
    fonds: List[FondOut] = []

    model_config = ConfigDict(from_attributes=True)


# ================= DYNAMIC FORM BUILDER SCHEMAS =================
class FormFieldItem(BaseModel):
    field_key: str = Field(..., pattern=r"^[a-z0-9_]+$", examples=["so_ky_hieu"])
    field_label: str = Field(..., min_length=1, examples=["Số, ký hiệu văn bản"])
    field_type: Literal["TEXT", "TEXTAREA", "NUMBER", "DATE", "SELECT"] = "TEXT"
    options_json: Optional[List[str]] = None
    is_required: bool = False
    is_sticky: bool = False
    sort_order: int = 0


class FormTemplateSaveRequest(BaseModel):
    template_name: str = Field(default="Biểu mẫu nhập liệu chuẩn")
    export_sheet_name: str = Field(default="Du_Lieu_So_Hoa", max_length=31)
    fields: List[FormFieldItem]


class FormFieldOut(FormFieldItem):
    id: uuid.UUID
    model_config = ConfigDict(from_attributes=True)


class FormTemplateOut(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    template_name: str
    export_sheet_name: str
    updated_at: datetime
    fields: List[FormFieldOut] = []

    model_config = ConfigDict(from_attributes=True)