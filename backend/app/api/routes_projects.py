import time
import random
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session, selectinload
from app.core.database import get_db
from app.core.security import get_current_user, require_roles
from app.core.seed import STANDARD_FIELDS_TEMPLATE
from app.models.entities import (
    ProjectModel,
    FormFieldModel,
    FondModel,
    BoxModel,
    CaseFileModel,
    UserModel,
)
from app.schemas.amory import (
    ProjectOut,
    ProjectCreateRequest,
    ProjectUpdateRequest,
    FormFieldOut,
    FormFieldInput,
    FondCreateRequest,
    BoxCreateRequest,
    CaseFileCreateRequest,
    CasePagesUpdateRequest,
)

router = APIRouter(tags=["Projects & Hierarchy & Form Config"])


class DailyProgressUpdateRequest(BaseModel):
    date: str = Field(..., min_length=8, max_length=20)
    pagesDone: int = Field(..., ge=0)


def _recalculate_daily_progress(
    entries: list[dict], target_pages: int
) -> list[dict]:
    sorted_entries = sorted(entries, key=lambda x: str(x.get("date", "")))
    running_pages = 0
    result: list[dict] = []
    for item in sorted_entries:
        pages = int(item.get("pagesDone") or 0)
        running_pages += pages
        pct = round((running_pages / target_pages) * 100, 1) if target_pages > 0 else 0.0
        result.append(
            {
                "date": str(item["date"]),
                "pagesDone": pages,
                "cumulativePct": pct,
            }
        )
    return result


def _query_full_project(db: Session, project_id: str) -> ProjectModel | None:
    return (
        db.query(ProjectModel)
        .options(
            selectinload(ProjectModel.form_fields),
            selectinload(ProjectModel.fonds)
            .selectinload(FondModel.boxes)
            .selectinload(BoxModel.case_files),
        )
        .filter(ProjectModel.id == project_id)
        .first()
    )


@router.get("/api/projects", response_model=list[ProjectOut])
def list_projects(
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
):
    query = (
        db.query(ProjectModel)
        .options(
            selectinload(ProjectModel.form_fields),
            selectinload(ProjectModel.fonds)
            .selectinload(FondModel.boxes)
            .selectinload(BoxModel.case_files),
        )
    )
    if current_user.role not in {"ADMIN", "MANAGER"}:
        query = query.filter(
            ProjectModel.id == current_user.assigned_project_id
        )
    return query.all()


@router.post("/api/projects", response_model=ProjectOut)
def create_project(
    payload: ProjectCreateRequest,
    db: Session = Depends(get_db),
    _: UserModel = Depends(require_roles("ADMIN", "MANAGER")),
):
    prj_id = f"prj-{int(time.time() * 1000)}"
    prj = ProjectModel(
        id=prj_id,
        project_code=payload.projectCode.strip(),
        project_name=payload.projectName.strip(),
        project_manager=payload.projectManager.strip(),
        client_unit=payload.clientUnit.strip(),
        target_pages=payload.targetPages,
        start_date=payload.startDate,
        end_date=payload.endDate,
        status=payload.status,
        daily_progress=[],
    )
    db.add(prj)

    # Khởi tạo sẵn 12 trường tiêu chuẩn lưu trữ cho dự án mới
    for idx, tpl in enumerate(STANDARD_FIELDS_TEMPLATE, start=1):
        db.add(
            FormFieldModel(
                id=f"{prj_id}-ff-{idx}",
                project_id=prj_id,
                sort_order=idx,
                **tpl,
            )
        )

    db.commit()
    return _query_full_project(db, prj_id)


@router.patch("/api/projects/{project_id}", response_model=ProjectOut)
def update_project(
    project_id: str,
    payload: ProjectUpdateRequest,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_roles("ADMIN", "MANAGER", "PM")),
):
    prj = db.query(ProjectModel).filter(ProjectModel.id == project_id).first()
    if not prj:
        raise HTTPException(status_code=404, detail="Không tìm thấy dự án")

    role = (current_user.role or "").upper()
    if role == "PM":
        has_other_fields = any(
            v is not None
            for v in (
                payload.projectName,
                payload.projectManager,
                payload.clientUnit,
                payload.startDate,
                payload.endDate,
                payload.status,
            )
        )
        if has_other_fields:
            raise HTTPException(
                status_code=403,
                detail="PM chỉ được cập nhật dữ liệu scan dự kiến của dự án.",
            )

    if payload.projectName is not None:
        prj.project_name = payload.projectName
    if payload.projectManager is not None:
        prj.project_manager = payload.projectManager
    if payload.clientUnit is not None:
        prj.client_unit = payload.clientUnit
    if payload.targetPages is not None:
        prj.target_pages = payload.targetPages
        prj.daily_progress = _recalculate_daily_progress(
            list(prj.daily_progress or []), int(prj.target_pages or 0)
        )
    if payload.startDate is not None:
        prj.start_date = payload.startDate
    if payload.endDate is not None:
        prj.end_date = payload.endDate
    if payload.status is not None:
        prj.status = payload.status

    db.commit()
    return _query_full_project(db, project_id)


@router.post("/api/projects/{project_id}/daily-progress", response_model=ProjectOut)
def upsert_project_daily_progress(
    project_id: str,
    payload: DailyProgressUpdateRequest,
    db: Session = Depends(get_db),
    _: UserModel = Depends(require_roles("ADMIN", "MANAGER", "PM")),
):
    prj = db.query(ProjectModel).filter(ProjectModel.id == project_id).first()
    if not prj:
        raise HTTPException(status_code=404, detail="Không tìm thấy dự án")

    date_key = payload.date.strip()
    existing = list(prj.daily_progress or [])
    filtered = [item for item in existing if str(item.get("date")) != date_key]
    filtered.append({"date": date_key, "pagesDone": int(payload.pagesDone)})

    prj.daily_progress = _recalculate_daily_progress(
        filtered, int(prj.target_pages or 0)
    )
    db.commit()
    return _query_full_project(db, project_id)


@router.delete("/api/projects/{project_id}")
def delete_project(
    project_id: str,
    db: Session = Depends(get_db),
    _: UserModel = Depends(require_roles("ADMIN", "MANAGER")),
):
    prj = db.query(ProjectModel).filter(ProjectModel.id == project_id).first()
    if not prj:
        raise HTTPException(status_code=404, detail="Không tìm thấy dự án")
    db.delete(prj)
    db.commit()
    return {"ok": True}


# --- CẤU HÌNH BIỂU MẪU RIÊNG CHO TỪNG DỰ ÁN ---
@router.put("/api/projects/{project_id}/form-fields", response_model=list[FormFieldOut])
def save_project_form_fields(
    project_id: str,
    fields: list[FormFieldInput],
    db: Session = Depends(get_db),
    _: UserModel = Depends(require_roles("ADMIN", "MANAGER")),
):
    prj = db.query(ProjectModel).filter(ProjectModel.id == project_id).first()
    if not prj:
        raise HTTPException(status_code=404, detail="Không tìm thấy dự án")

    db.query(FormFieldModel).filter(FormFieldModel.project_id == project_id).delete()

    created: list[FormFieldModel] = []
    for idx, f in enumerate(fields, start=1):
        row = FormFieldModel(
            id=f.id or f"ff-{int(time.time() * 1000)}-{idx}",
            project_id=project_id,
            field_key=f.fieldKey.strip(),
            field_label=f.fieldLabel.strip(),
            field_type=f.fieldType,
            default_value=f.defaultValue,
            helper_text=f.helperText,
            options=f.options,
            is_required=f.isRequired,
            is_visible=f.isVisible,
            is_sticky=f.isSticky,
            sort_order=idx,
        )
        db.add(row)
        created.append(row)

    db.commit()
    return created


# --- CÂY THƯ MỤC 4 CẤP: PHÔNG -> HỘP -> HỒ SƠ ---
@router.post("/api/projects/{project_id}/fonds", response_model=ProjectOut)
def add_fond(
    project_id: str,
    payload: FondCreateRequest,
    db: Session = Depends(get_db),
    _: UserModel = Depends(require_roles("ADMIN", "MANAGER")),
):
    prj = db.query(ProjectModel).filter(ProjectModel.id == project_id).first()
    if not prj:
        raise HTTPException(status_code=404, detail="Không tìm thấy dự án")

    today_str = datetime.now().strftime("%Y%m%d")
    fond = FondModel(
        id=f"fond-{int(time.time() * 1000)}",
        project_id=project_id,
        batch_code=f"BATCH-{today_str}-{random.randint(1000, 9999)}",
        fond_code=payload.fondCode.strip(),
        fond_name=payload.fondName.strip(),
        target_pages=payload.targetPages,
        actual_pages=0,
        total_pdfs=0,
        completed_pdfs=0,
    )
    db.add(fond)
    db.commit()
    return _query_full_project(db, project_id)


@router.post("/api/fonds/{fond_id}/boxes", response_model=ProjectOut)
def add_box(
    fond_id: str,
    payload: BoxCreateRequest,
    db: Session = Depends(get_db),
    _: UserModel = Depends(require_roles("ADMIN", "MANAGER")),
):
    fond = db.query(FondModel).filter(FondModel.id == fond_id).first()
    if not fond:
        raise HTTPException(status_code=404, detail="Không tìm thấy Phông")

    box = BoxModel(
        id=f"box-{int(time.time() * 1000)}",
        fond_id=fond_id,
        box_code=payload.boxCode.strip(),
        box_name=payload.boxName.strip(),
    )
    db.add(box)
    db.commit()
    return _query_full_project(db, fond.project_id)


@router.post("/api/boxes/{box_id}/case-files", response_model=ProjectOut)
def add_case_file(
    box_id: str,
    payload: CaseFileCreateRequest,
    db: Session = Depends(get_db),
    _: UserModel = Depends(require_roles("ADMIN", "MANAGER")),
):
    box = db.query(BoxModel).filter(BoxModel.id == box_id).first()
    if not box:
        raise HTTPException(status_code=404, detail="Không tìm thấy Hộp")

    fond = db.query(FondModel).filter(FondModel.id == box.fond_id).first()
    cf = CaseFileModel(
        id=f"case-{int(time.time() * 1000)}",
        box_id=box_id,
        case_code=payload.caseCode.strip(),
        case_title=payload.caseTitle.strip(),
        total_pdfs=0,
        completed_pdfs=0,
        total_pages=payload.totalPages,
    )
    db.add(cf)
    if fond:
        fond.actual_pages += payload.totalPages
    db.commit()
    return _query_full_project(db, fond.project_id)


@router.patch("/api/case-files/{case_id}/pages", response_model=ProjectOut)
def update_case_pages(
    case_id: str,
    payload: CasePagesUpdateRequest,
    db: Session = Depends(get_db),
    _: UserModel = Depends(require_roles("ADMIN", "MANAGER")),
):
    cf = db.query(CaseFileModel).filter(CaseFileModel.id == case_id).first()
    if not cf:
        raise HTTPException(status_code=404, detail="Không tìm thấy Hồ sơ")

    box = db.query(BoxModel).filter(BoxModel.id == cf.box_id).first()
    fond = db.query(FondModel).filter(FondModel.id == box.fond_id).first()

    diff = payload.totalPages - cf.total_pages
    cf.total_pages = payload.totalPages
    if fond:
        fond.actual_pages = max(0, fond.actual_pages + diff)

    db.commit()
    return _query_full_project(db, fond.project_id)