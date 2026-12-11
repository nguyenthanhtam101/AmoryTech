from sqlalchemy import (
    String,
    Integer,
    Float,
    Boolean,
    Text,
    ForeignKey,
    JSON,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.core.database import Base


class UserModel(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(50), primary_key=True)
    numeric_id: Mapped[int] = mapped_column(Integer, unique=True, index=True)
    employee_code: Mapped[str] = mapped_column(String(30), unique=True, index=True)
    username: Mapped[str] = mapped_column(String(60), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(128))
    full_name: Mapped[str] = mapped_column(String(120))
    role: Mapped[str] = mapped_column(String(30), default="OPERATOR")
    assigned_project_id: Mapped[str] = mapped_column(String(50), default="")
    team_name: Mapped[str] = mapped_column(String(100), default="")
    daily_page_target: Mapped[int] = mapped_column(Integer, default=700)
    status: Mapped[str] = mapped_column(String(20), default="ACTIVE")


class ProjectModel(Base):
    __tablename__ = "projects"

    id: Mapped[str] = mapped_column(String(50), primary_key=True)
    project_code: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    project_name: Mapped[str] = mapped_column(String(200))
    project_manager: Mapped[str] = mapped_column(String(120))
    client_unit: Mapped[str] = mapped_column(String(200), default="")
    target_pages: Mapped[int] = mapped_column(Integer, default=0)
    start_date: Mapped[str] = mapped_column(String(20), default="")
    end_date: Mapped[str] = mapped_column(String(20), default="")
    status: Mapped[str] = mapped_column(String(20), default="ACTIVE")
    daily_progress: Mapped[list] = mapped_column(JSON, default=list)

    fonds: Mapped[list["FondModel"]] = relationship(
        back_populates="project", cascade="all, delete-orphan"
    )
    form_fields: Mapped[list["FormFieldModel"]] = relationship(
        back_populates="project",
        cascade="all, delete-orphan",
        order_by="FormFieldModel.sort_order",
    )


class FormFieldModel(Base):
    __tablename__ = "form_fields"

    id: Mapped[str] = mapped_column(String(60), primary_key=True)
    project_id: Mapped[str] = mapped_column(
        String(50), ForeignKey("projects.id", ondelete="CASCADE"), index=True
    )
    field_key: Mapped[str] = mapped_column(String(80))
    field_label: Mapped[str] = mapped_column(String(160))
    field_type: Mapped[str] = mapped_column(String(20), default="TEXT")
    default_value: Mapped[str] = mapped_column(String(255), default="")
    helper_text: Mapped[str] = mapped_column(String(255), default="")
    options: Mapped[list] = mapped_column(JSON, default=list)
    is_required: Mapped[bool] = mapped_column(Boolean, default=False)
    is_visible: Mapped[bool] = mapped_column(Boolean, default=True)
    is_sticky: Mapped[bool] = mapped_column(Boolean, default=False)
    sort_order: Mapped[int] = mapped_column(Integer, default=1)

    project: Mapped["ProjectModel"] = relationship(back_populates="form_fields")


class FondModel(Base):
    __tablename__ = "fonds"

    id: Mapped[str] = mapped_column(String(50), primary_key=True)
    project_id: Mapped[str] = mapped_column(
        String(50), ForeignKey("projects.id", ondelete="CASCADE"), index=True
    )
    batch_code: Mapped[str] = mapped_column(String(60), default="")
    fond_code: Mapped[str] = mapped_column(String(50))
    fond_name: Mapped[str] = mapped_column(String(200))
    target_pages: Mapped[int] = mapped_column(Integer, default=0)
    actual_pages: Mapped[int] = mapped_column(Integer, default=0)
    total_pdfs: Mapped[int] = mapped_column(Integer, default=0)
    completed_pdfs: Mapped[int] = mapped_column(Integer, default=0)

    project: Mapped["ProjectModel"] = relationship(back_populates="fonds")
    boxes: Mapped[list["BoxModel"]] = relationship(
        back_populates="fond", cascade="all, delete-orphan"
    )


class BoxModel(Base):
    __tablename__ = "boxes"

    id: Mapped[str] = mapped_column(String(50), primary_key=True)
    fond_id: Mapped[str] = mapped_column(
        String(50), ForeignKey("fonds.id", ondelete="CASCADE"), index=True
    )
    box_code: Mapped[str] = mapped_column(String(50))
    box_name: Mapped[str] = mapped_column(String(200))

    fond: Mapped["FondModel"] = relationship(back_populates="boxes")
    case_files: Mapped[list["CaseFileModel"]] = relationship(
        back_populates="box", cascade="all, delete-orphan"
    )


class CaseFileModel(Base):
    __tablename__ = "case_files"

    id: Mapped[str] = mapped_column(String(50), primary_key=True)
    box_id: Mapped[str] = mapped_column(
        String(50), ForeignKey("boxes.id", ondelete="CASCADE"), index=True
    )
    case_code: Mapped[str] = mapped_column(String(50))
    case_title: Mapped[str] = mapped_column(String(250))
    total_pdfs: Mapped[int] = mapped_column(Integer, default=0)
    completed_pdfs: Mapped[int] = mapped_column(Integer, default=0)
    total_pages: Mapped[int] = mapped_column(Integer, default=0)

    box: Mapped["BoxModel"] = relationship(back_populates="case_files")


class PdfDocumentModel(Base):
    __tablename__ = "pdf_documents"

    id: Mapped[str] = mapped_column(String(60), primary_key=True)
    doc_code: Mapped[str] = mapped_column(String(80), unique=True, index=True)
    project_id: Mapped[str] = mapped_column(
        String(50), ForeignKey("projects.id", ondelete="CASCADE"), index=True
    )
    fond_id: Mapped[str] = mapped_column(String(50), index=True)
    box_id: Mapped[str | None] = mapped_column(String(50), nullable=True, index=True)
    case_file_id: Mapped[str | None] = mapped_column(String(50), nullable=True, index=True)
    folder_name: Mapped[str] = mapped_column(String(200), default="")
    file_name: Mapped[str] = mapped_column(String(255))
    page_count: Mapped[int] = mapped_column(Integer, default=1)
    status: Mapped[str] = mapped_column(String(20), default="PENDING")
    review_note: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Note báo lỗi file
    has_error: Mapped[bool] = mapped_column(Boolean, default=False)
    error_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    error_reported_by: Mapped[str | None] = mapped_column(String(80), nullable=True)
    error_reported_at: Mapped[str | None] = mapped_column(String(30), nullable=True)

    assigned_user_id: Mapped[str] = mapped_column(String(50), default="")
    pdf_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    form_values: Mapped[dict] = mapped_column(JSON, default=dict)
    started_at: Mapped[str | None] = mapped_column(String(20), nullable=True)
    completed_at: Mapped[str | None] = mapped_column(String(20), nullable=True)
    duration_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)


class EmployeeDailyStatModel(Base):
    __tablename__ = "employee_daily_stats"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(String(50), index=True)
    employee_code: Mapped[str] = mapped_column(String(30))
    full_name: Mapped[str] = mapped_column(String(120))
    team_name: Mapped[str] = mapped_column(String(100))
    work_date: Mapped[str] = mapped_column(String(20))
    shift_range: Mapped[str] = mapped_column(String(80))
    active_hours: Mapped[float] = mapped_column(Float, default=0.0)
    files_completed: Mapped[int] = mapped_column(Integer, default=0)
    pages_completed: Mapped[int] = mapped_column(Integer, default=0)
    daily_page_target: Mapped[int] = mapped_column(Integer, default=700)