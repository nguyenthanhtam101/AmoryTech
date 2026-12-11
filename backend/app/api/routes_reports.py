from io import BytesIO
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session, selectinload
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment
from app.core.database import get_db
from app.core.security import get_current_user, require_project_access, require_roles
from app.models.entities import (
    ProjectModel,
    PdfDocumentModel,
    EmployeeDailyStatModel,
    UserModel,
)
from app.schemas.amory import (
    EmployeeDailyStatOut,
    ProjectOut,
    PdfDocumentOut,
    UserOut,
)

router = APIRouter(tags=["Bootstrap & Stats & Excel Export"])


@router.get("/api/bootstrap")
def get_bootstrap_data(
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
):
    """Tải đồng bộ toàn bộ state khởi đầu cho Frontend chỉ trong 1 API call."""
    project_query = (
        db.query(ProjectModel)
        .options(
            selectinload(ProjectModel.form_fields),
            selectinload(ProjectModel.fonds),
        )
    )
    document_query = db.query(PdfDocumentModel)
    user_query = db.query(UserModel)
    stats_query = db.query(EmployeeDailyStatModel)
    if current_user.role not in {"ADMIN", "MANAGER"}:
        project_query = project_query.filter(
            ProjectModel.id == current_user.assigned_project_id
        )
        if current_user.role == "OPERATOR":
            document_query = document_query.filter(
                PdfDocumentModel.assigned_user_id == current_user.id
            )
        else:
            document_query = document_query.filter(
                PdfDocumentModel.project_id == current_user.assigned_project_id
            )
        user_query = user_query.filter(UserModel.id == current_user.id)
        stats_query = stats_query.filter(
            EmployeeDailyStatModel.user_id == current_user.id
        )

    projects = project_query.all()
    documents = document_query.all()
    users = user_query.order_by(UserModel.numeric_id.asc()).all()
    stats = stats_query.all()

    return {
        "users": [UserOut.model_validate(u).model_dump(by_alias=True) for u in users],
        "projects": [
            ProjectOut.model_validate(p).model_dump(by_alias=True) for p in projects
        ],
        "documents": [
            PdfDocumentOut.model_validate(d).model_dump(by_alias=True) for d in documents
        ],
        "employeeStats": [
            EmployeeDailyStatOut.model_validate(s).model_dump(by_alias=True)
            for s in stats
        ],
    }


@router.get("/api/stats/employee-daily", response_model=list[EmployeeDailyStatOut])
def get_employee_daily_stats(
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
):
    query = db.query(EmployeeDailyStatModel)
    if current_user.role not in {"ADMIN", "MANAGER"}:
        query = query.filter(EmployeeDailyStatModel.user_id == current_user.id)
    return query.all()


@router.get("/api/export/excel")
def export_project_excel(
    project_id: str,
    fond_id: str | None = None,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(
        require_roles("ADMIN", "MANAGER", "LEADER")
    ),
):
    require_project_access(current_user, project_id)
    prj = (
        db.query(ProjectModel)
        .options(selectinload(ProjectModel.form_fields))
        .filter(ProjectModel.id == project_id)
        .first()
    )
    if not prj:
        raise HTTPException(status_code=404, detail="Không tìm thấy dự án")

    q = db.query(PdfDocumentModel).filter(PdfDocumentModel.project_id == project_id)
    if fond_id and fond_id != "ALL":
        q = q.filter(PdfDocumentModel.fond_id == fond_id)
    docs = q.all()

    wb = Workbook()
    ws = wb.active
    ws.title = "DuLieuNhapLieu"

    dynamic_fields = sorted(prj.form_fields, key=lambda f: f.sort_order)
    headers = [
        "STT",
        "Mã Tài Liệu",
        "Đường Dẫn Hồ Sơ",
        "Tên File PDF",
        "Số Trang",
        "Trạng Thái",
        "Báo Lỗi File",
    ] + [f.field_label for f in dynamic_fields]

    ws.append(headers)
    header_fill = PatternFill(start_color="1D4ED8", end_color="1D4ED8", fill_type="solid")
    header_font = Font(color="FFFFFF", bold=True)
    for col_idx in range(1, len(headers) + 1):
        cell = ws.cell(row=1, column=col_idx)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center")

    for idx, doc in enumerate(docs, start=1):
        vals = doc.form_values or {}
        row = [
            idx,
            doc.doc_code,
            doc.folder_name,
            doc.file_name,
            doc.page_count,
            doc.status,
            doc.error_note if doc.has_error else "",
        ] + [vals.get(f.field_key, "") for f in dynamic_fields]
        ws.append(row)

    stream = BytesIO()
    wb.save(stream)
    stream.seek(0)

    filename = f"Export_{prj.project_code}.xlsx"
    return StreamingResponse(
        stream,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )