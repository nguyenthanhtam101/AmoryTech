import uuid
from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy import func

from app.core.database import get_db
from app.models.digitization import (
    Project, Fond, ProjectMember, User, FormTemplate, FormField, Document
)
from app.schemas.project_schema import (
    ProjectCreate, ProjectUpdate, ProjectOut,
    FondCreate, FondUpdate, FondOut,
    MemberAssignRequest, MemberOut,
    FormTemplateSaveRequest, FormTemplateOut
)

router = APIRouter(prefix="/api/projects", tags=["Quản lý Dự án, Phông & Form Động"])


def _enrich_fond_stats(db: Session, fond: Fond) -> FondOut:
    completed_count = db.query(func.count(Document.id)).filter(
        Document.fond_id == fond.id,
        Document.status == "COMPLETED"
    ).scalar() or 0

    progress = round((completed_count / fond.total_pdfs * 100), 1) if fond.total_pdfs > 0 else 0.0
    return FondOut(
        id=fond.id,
        project_id=fond.project_id,
        fond_code=fond.fond_code,
        fond_name=fond.fond_name,
        target_pages=fond.target_pages,
        actual_pages=fond.actual_pages,
        total_pdfs=fond.total_pdfs,
        completed_pdfs=completed_count,
        progress_percent=progress,
        description=fond.description,
        created_at=fond.created_at,
    )


def _enrich_project_stats(db: Session, project: Project) -> ProjectOut:
    fond_outs = [_enrich_fond_stats(db, f) for f in project.fonds]
    actual_pages = sum(f.actual_pages for f in fond_outs)
    total_pdfs = sum(f.total_pdfs for f in fond_outs)
    completed_pdfs = sum(f.completed_pdfs for f in fond_outs)
    progress = round((completed_pdfs / total_pdfs * 100), 1) if total_pdfs > 0 else 0.0

    return ProjectOut(
        id=project.id,
        project_code=project.project_code,
        project_name=project.project_name,
        client_unit=project.client_unit,
        target_pages=project.target_pages,
        actual_pages=actual_pages,
        total_pdfs=total_pdfs,
        completed_pdfs=completed_pdfs,
        progress_percent=progress,
        start_date=project.start_date,
        end_date=project.end_date,
        status=project.status,
        created_at=project.created_at,
        fonds=fond_outs,
    )


# ==================== 1. CRUD DỰ ÁN ====================
@router.get("", response_model=List[ProjectOut])
def list_projects(db: Session = Depends(get_db)):
    projects = db.query(Project).order_by(Project.created_at.desc()).all()
    return [_enrich_project_stats(db, p) for p in projects]


@router.post("", response_model=ProjectOut, status_code=status.HTTP_201_CREATED)
def create_project(payload: ProjectCreate, db: Session = Depends(get_db)):
    exists = db.query(Project).filter(Project.project_code == payload.project_code).first()
    if exists:
        raise HTTPException(status_code=400, detail=f"Mã dự án '{payload.project_code}' đã tồn tại.")

    project = Project(**payload.model_dump())
    db.add(project)
    db.flush()

    # Tự động khởi tạo Form Template mặc định cho dự án mới
    default_template = FormTemplate(
        project_id=project.id,
        template_name=f"Form nhập liệu - {project.project_code}",
        export_sheet_name="Du_Lieu_Nhap"
    )
    db.add(default_template)
    db.commit()
    db.refresh(project)
    return _enrich_project_stats(db, project)


@router.get("/{project_id}", response_model=ProjectOut)
def get_project_detail(project_id: uuid.UUID, db: Session = Depends(get_db)):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Không tìm thấy dự án.")
    return _enrich_project_stats(db, project)


@router.patch("/{project_id}", response_model=ProjectOut)
def update_project(project_id: uuid.UUID, payload: ProjectUpdate, db: Session = Depends(get_db)):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Không tìm thấy dự án.")

    for key, val in payload.model_dump(exclude_unset=True).items():
        setattr(project, key, val)

    db.commit()
    db.refresh(project)
    return _enrich_project_stats(db, project)


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project(project_id: uuid.UUID, db: Session = Depends(get_db)):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Không tìm thấy dự án.")
    db.delete(project)
    db.commit()


# ==================== 2. QUẢN LÝ PHÔNG LƯU TRỮ ====================
@router.post("/{project_id}/fonds", response_model=FondOut, status_code=status.HTTP_201_CREATED)
def create_fond(project_id: uuid.UUID, payload: FondCreate, db: Session = Depends(get_db)):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Không tìm thấy dự án.")

    dup = db.query(Fond).filter(
        Fond.project_id == project_id,
        Fond.fond_code == payload.fond_code
    ).first()
    if dup:
        raise HTTPException(status_code=400, detail=f"Mã phông '{payload.fond_code}' đã tồn tại trong dự án này.")

    fond = Fond(project_id=project_id, **payload.model_dump())
    db.add(fond)
    db.commit()
    db.refresh(fond)
    return _enrich_fond_stats(db, fond)


@router.patch("/fonds/{fond_id}", response_model=FondOut)
def update_fond(fond_id: uuid.UUID, payload: FondUpdate, db: Session = Depends(get_db)):
    fond = db.query(Fond).filter(Fond.id == fond_id).first()
    if not fond:
        raise HTTPException(status_code=404, detail="Không tìm thấy phông lưu trữ.")

    for key, val in payload.model_dump(exclude_unset=True).items():
        setattr(fond, key, val)

    db.commit()
    db.refresh(fond)
    return _enrich_fond_stats(db, fond)


@router.delete("/fonds/{fond_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_fond(fond_id: uuid.UUID, db: Session = Depends(get_db)):
    fond = db.query(Fond).filter(Fond.id == fond_id).first()
    if not fond:
        raise HTTPException(status_code=404, detail="Không tìm thấy phông lưu trữ.")
    db.delete(fond)
    db.commit()


# ==================== 3. PHÂN CÔNG NHÂN SỰ DỰ ÁN ====================
@router.get("/{project_id}/members", response_model=List[MemberOut])
def list_project_members(project_id: uuid.UUID, db: Session = Depends(get_db)):
    rows = (
        db.query(ProjectMember, User)
        .join(User, ProjectMember.user_id == User.id)
        .filter(ProjectMember.project_id == project_id)
        .all()
    )
    return [
        MemberOut(
            id=pm.id,
            user_id=u.id,
            employee_code=u.employee_code,
            full_name=u.full_name,
            team_name=u.team_name,
            fond_id=pm.fond_id,
            assigned_at=pm.assigned_at,
        )
        for pm, u in rows
    ]


@router.post("/{project_id}/members", response_model=MemberOut, status_code=status.HTTP_201_CREATED)
def assign_member_to_project(project_id: uuid.UUID, payload: MemberAssignRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.id == payload.user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Không tìm thấy nhân sự.")

    exists = db.query(ProjectMember).filter(
        ProjectMember.project_id == project_id,
        ProjectMember.user_id == payload.user_id,
        ProjectMember.fond_id == payload.fond_id
    ).first()
    if exists:
        raise HTTPException(status_code=400, detail="Nhân sự này đã được phân công vào vị trí tương ứng.")

    member = ProjectMember(project_id=project_id, user_id=payload.user_id, fond_id=payload.fond_id)
    db.add(member)
    db.commit()
    db.refresh(member)

    return MemberOut(
        id=member.id,
        user_id=user.id,
        employee_code=user.employee_code,
        full_name=user.full_name,
        team_name=user.team_name,
        fond_id=member.fond_id,
        assigned_at=member.assigned_at,
    )


# ==================== 4. THIẾT KẾ FORM DỮ LIỆU ĐỘNG ====================
@router.get("/{project_id}/form-template", response_model=FormTemplateOut)
def get_project_form_template(project_id: uuid.UUID, db: Session = Depends(get_db)):
    template = db.query(FormTemplate).filter(FormTemplate.project_id == project_id).first()
    if not template:
        raise HTTPException(status_code=404, detail="Dự án chưa có cấu hình Form nhập liệu.")
    return template


@router.put("/{project_id}/form-template", response_model=FormTemplateOut)
def save_project_form_template(
    project_id: uuid.UUID,
    payload: FormTemplateSaveRequest,
    db: Session = Depends(get_db)
):
    """
    Tạo mới hoặc cập nhật toàn bộ danh sách các trường dữ liệu động của một Dự án.
    Các trường này sẽ hiển thị thành ô nhập trên Web và làm cột khi xuất Excel.
    """
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Không tìm thấy dự án.")

    # Kiểm tra trùng field_key trong danh sách gửi lên
    keys = [f.field_key for f in payload.fields]
    if len(keys) != len(set(keys)):
        raise HTTPException(status_code=400, detail="Mã trường dữ liệu (field_key) không được trùng nhau.")

    template = db.query(FormTemplate).filter(FormTemplate.project_id == project_id).first()
    if not template:
        template = FormTemplate(project_id=project_id)
        db.add(template)
        db.flush()

    template.template_name = payload.template_name
    template.export_sheet_name = payload.export_sheet_name

    # Xóa các trường cũ và ghi lại theo thứ tự mới
    db.query(FormField).filter(FormField.template_id == template.id).delete()

    for idx, f_item in enumerate(payload.fields):
        new_field = FormField(
            template_id=template.id,
            field_key=f_item.field_key,
            field_label=f_item.field_label,
            field_type=f_item.field_type,
            options_json=f_item.options_json,
            is_required=f_item.is_required,
            is_sticky=f_item.is_sticky,
            sort_order=f_item.sort_order if f_item.sort_order > 0 else idx + 1,
        )
        db.add(new_field)

    db.commit()
    db.refresh(template)
    return template