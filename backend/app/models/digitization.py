import uuid
from datetime import datetime, date
from typing import Optional, List, Any
from sqlalchemy import (
    String, Integer, BigInteger, Float, Boolean, Text, Date, DateTime,
    ForeignKey, UniqueConstraint, func
)
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.core.database import Base


# 1. Bảng Vai trò (Roles)
class Role(Base):
    __tablename__ = "roles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    role_code: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)  # ADMIN, MANAGER, LEADER, OPERATOR
    role_name: Mapped[str] = mapped_column(String(100), nullable=False)
    permissions_json: Mapped[dict] = mapped_column(JSONB, default=dict)

    users: Mapped[List["User"]] = relationship(back_populates="role")


# 2. Bảng Nhân sự (Users)
class User(Base):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    employee_code: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)
    username: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    full_name: Mapped[str] = mapped_column(String(150), nullable=False)
    role_id: Mapped[int] = mapped_column(ForeignKey("roles.id"), nullable=False)
    team_name: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    daily_page_target: Mapped[int] = mapped_column(Integer, default=700)  # Định mức trang scan/ngày
    status: Mapped[str] = mapped_column(String(20), default="ACTIVE")     # ACTIVE, INACTIVE
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    role: Mapped["Role"] = relationship(back_populates="users")
    project_assignments: Mapped[List["ProjectMember"]] = relationship(back_populates="user")


# 3. Bảng Dự án Số hóa (Projects)
class Project(Base):
    __tablename__ = "projects"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_code: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)
    project_name: Mapped[str] = mapped_column(String(255), nullable=False)
    client_unit: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    target_pages: Mapped[int] = mapped_column(BigInteger, default=0)
    start_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    end_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="ACTIVE")  # PLANNING, ACTIVE, COMPLETED, PAUSED
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    fonds: Mapped[List["Fond"]] = relationship(back_populates="project", cascade="all, delete-orphan")
    members: Mapped[List["ProjectMember"]] = relationship(back_populates="project", cascade="all, delete-orphan")
    form_template: Mapped[Optional["FormTemplate"]] = relationship(
        back_populates="project", uselist=False, cascade="all, delete-orphan"
    )


# 4. Bảng Phông Lưu trữ (Fonds)
class Fond(Base):
    __tablename__ = "fonds"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    fond_code: Mapped[str] = mapped_column(String(50), nullable=False)
    fond_name: Mapped[str] = mapped_column(String(255), nullable=False)
    target_pages: Mapped[int] = mapped_column(Integer, default=0)
    actual_pages: Mapped[int] = mapped_column(Integer, default=0)   # Tự động cộng dồn khi upload PDF
    total_pdfs: Mapped[int] = mapped_column(Integer, default=0)     # Tổng số file PDF trong phông
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    project: Mapped["Project"] = relationship(back_populates="fonds")
    folders: Mapped[List["UploadFolder"]] = relationship(back_populates="fond", cascade="all, delete-orphan")

    __table_args__ = (
        UniqueConstraint("project_id", "fond_code", name="uq_project_fond_code"),
    )


# 5. Bảng Phân công Nhân sự vào Dự án / Phông (ProjectMembers)
class ProjectMember(Base):
    __tablename__ = "project_members"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    fond_id: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("fonds.id", ondelete="CASCADE"), nullable=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    assigned_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    project: Mapped["Project"] = relationship(back_populates="members")
    user: Mapped["User"] = relationship(back_populates="project_assignments")


# 6. Bảng Mẫu Form Nhập liệu của Dự án (FormTemplates)
class FormTemplate(Base):
    __tablename__ = "form_templates"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), unique=True, nullable=False)
    template_name: Mapped[str] = mapped_column(String(200), nullable=False)
    export_sheet_name: Mapped[str] = mapped_column(String(100), default="Du_Lieu_So_Hoa")
    updated_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now(), onupdate=func.now())

    project: Mapped["Project"] = relationship(back_populates="form_template")
    fields: Mapped[List["FormField"]] = relationship(
        back_populates="template",
        cascade="all, delete-orphan",
        order_by="FormField.sort_order"
    )


# 7. Bảng Trường Dữ liệu Động (FormFields)
class FormField(Base):
    __tablename__ = "form_fields"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    template_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("form_templates.id", ondelete="CASCADE"), nullable=False)
    field_key: Mapped[str] = mapped_column(String(100), nullable=False)    # VD: so_ky_hieu, trich_yeu
    field_label: Mapped[str] = mapped_column(String(150), nullable=False)  # VD: Số, ký hiệu văn bản
    field_type: Mapped[str] = mapped_column(String(30), default="TEXT")    # TEXT, TEXTAREA, NUMBER, DATE, SELECT
    options_json: Mapped[Optional[Any]] = mapped_column(JSONB, nullable=True)  # Danh sách lựa chọn nếu là SELECT
    is_required: Mapped[bool] = mapped_column(Boolean, default=False)
    is_sticky: Mapped[bool] = mapped_column(Boolean, default=False)      # Giữ lại giá trị từ file trước để nhập nhanh
    sort_order: Mapped[int] = mapped_column(Integer, default=0)

    template: Mapped["FormTemplate"] = relationship(back_populates="fields")

    __table_args__ = (
        UniqueConstraint("template_id", "field_key", name="uq_template_field_key"),
    )


# 8. Bảng Thư mục PDF Upload trực tiếp (UploadFolders)
class UploadFolder(Base):
    __tablename__ = "upload_folders"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    fond_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("fonds.id", ondelete="CASCADE"), nullable=False)
    folder_name: Mapped[str] = mapped_column(String(255), nullable=False)
    folder_path: Mapped[str] = mapped_column(String(500), nullable=False)
    uploaded_by: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("users.id"), nullable=True)
    assigned_to: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("users.id"), nullable=True)
    total_files: Mapped[int] = mapped_column(Integer, default=0)
    total_pages: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    fond: Mapped["Fond"] = relationship(back_populates="folders")
    documents: Mapped[List["Document"]] = relationship(back_populates="folder", cascade="all, delete-orphan")


# 9. Bảng Tài liệu PDF cụ thể (Documents)
class Document(Base):
    __tablename__ = "documents"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    folder_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("upload_folders.id", ondelete="CASCADE"), nullable=False)
    fond_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("fonds.id", ondelete="CASCADE"), nullable=False)
    project_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), nullable=False)
    file_name: Mapped[str] = mapped_column(String(255), nullable=False)
    storage_path: Mapped[str] = mapped_column(String(500), nullable=False)
    page_count: Mapped[int] = mapped_column(Integer, default=1)
    status: Mapped[str] = mapped_column(String(30), default="PENDING")  # PENDING, IN_PROGRESS, COMPLETED
    assigned_to: Mapped[Optional[uuid.UUID]] = mapped_column(ForeignKey("users.id"), nullable=True)

    folder: Mapped["UploadFolder"] = relationship(back_populates="documents")
    entry_data: Mapped[Optional["DocumentData"]] = relationship(
        back_populates="document", uselist=False, cascade="all, delete-orphan"
    )


# 10. Bảng Dữ liệu Nhập & Thời gian nhập từng file (DocumentData)
class DocumentData(Base):
    __tablename__ = "document_data"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    document_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("documents.id", ondelete="CASCADE"), unique=True, nullable=False)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), nullable=False)
    form_values_json: Mapped[dict] = mapped_column(JSONB, default=dict)
    started_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    completed_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    duration_seconds: Mapped[int] = mapped_column(Integer, default=0)
    seconds_per_page: Mapped[float] = mapped_column(Float, default=0.0)

    document: Mapped["Document"] = relationship(back_populates="entry_data")


# 11. Bảng Nhật ký Giờ làm việc theo Ngày của Nhân sự (UserWorkLogs)
class UserWorkLog(Base):
    __tablename__ = "user_work_logs"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    work_date: Mapped[date] = mapped_column(Date, nullable=False)
    first_login_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    last_activity_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    active_seconds: Mapped[int] = mapped_column(Integer, default=0)
    idle_seconds: Mapped[int] = mapped_column(Integer, default=0)
    files_completed: Mapped[int] = mapped_column(Integer, default=0)
    pages_completed: Mapped[int] = mapped_column(Integer, default=0)

    __table_args__ = (
        UniqueConstraint("user_id", "work_date", name="uq_user_work_date"),
    )