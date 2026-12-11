import re
import time
import uuid
from datetime import datetime
from pathlib import Path
from urllib.parse import unquote, urlparse
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, Request
from fastapi.responses import FileResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session, selectinload
from pypdf import PdfReader
from app.core.config import settings
from app.core.database import get_db
from app.core.security import get_current_user
from app.models.entities import (
    ProjectModel,
    PdfDocumentModel,
    FondModel,
    BoxModel,
    CaseFileModel,
    EmployeeDailyStatModel,
)
from app.schemas.amory import (
    ProjectOut,
    PdfDocumentOut,
    SaveEntryRequest,
    ReportErrorRequest,
)

router = APIRouter(tags=["Documents & Data Entry"])

IGNORED_SYSTEM_FILES = {".ds_store", "thumbs.db", "desktop.ini"}


class ReviewDocumentRequest(BaseModel):
    decision: str  # APPROVE | RETURN
    reviewNote: str | None = None


class UpdateFondRequest(BaseModel):
    fondCode: str
    fondName: str


class UpdateBoxRequest(BaseModel):
    boxCode: str
    boxName: str


class UpdateCaseFileRequest(BaseModel):
    caseCode: str
    caseTitle: str
    totalPages: int | None = None


def _count_pdf_pages(file_path: Path) -> int:
    try:
        reader = PdfReader(str(file_path))
        return max(1, len(reader.pages))
    except Exception:
        return 1


def _safe_fs_segment(name: str) -> str:
    cleaned = re.sub(r'[<>:"/\\|?*]+', "_", name.strip())
    return cleaned or "unnamed"


def _split_code_and_label(
    raw: str,
    prefix: str,
    default_vn_label: str,
    custom_code: str | None = None,
) -> tuple[str, str]:
    """
    - Nếu thư mục đã bắt đầu bằng 'Phông', 'Hộp', 'Hồ sơ' thì giữ nguyên tên gốc,
      không cắt 1 ký tự đầu gây lỗi lặp chữ ('Phông hông...').
    - Nếu có custom_code (ví dụ ô nhập Mã Phông), ưu tiên dùng custom_code làm mã.
    """
    text = raw.strip()
    override_code = (custom_code or "").strip().upper()

    if text.lower().startswith(default_vn_label.lower()):
        code = override_code or text.upper()
        return code, text

    if " - " in text:
        left, right = text.split(" - ", 1)
        code = override_code or left.strip().upper()
        label = right.strip() or f"{default_vn_label} {left.strip()[len(prefix):]}"
        return code, label

    code = override_code or text.upper()
    suffix = text[len(prefix) :].lstrip("._- ").strip()
    label = f"{default_vn_label} {suffix}" if suffix else text
    return code, label


def _parse_fond_dir(segment: str, custom_code: str | None = None) -> tuple[str, str] | None:
    text = segment.strip()
    upper = text.upper()
    if not upper.startswith("P") or len(text) < 2:
        return None
    return _split_code_and_label(text, "P", "Phông", custom_code=custom_code)


def _parse_box_dir(segment: str) -> tuple[str, str] | None:
    text = segment.strip()
    upper = text.upper()
    if not upper.startswith("H") or upper.startswith("HS") or len(text) < 2:
        return None
    return _split_code_and_label(text, "H", "Hộp")


def _parse_case_dir(segment: str) -> tuple[str, str] | None:
    text = segment.strip()
    upper = text.upper()
    if not upper.startswith("HS") or len(text) < 3:
        return None
    return _split_code_and_label(text, "HS", "Hồ sơ")


def _load_full_project(db: Session, project_id: str) -> ProjectModel | None:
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


def _recalculate_fond_totals(db: Session, fond_id: str) -> None:
    fond = db.query(FondModel).filter(FondModel.id == fond_id).first()
    if not fond:
        return
    boxes = db.query(BoxModel).filter(BoxModel.fond_id == fond_id).all()
    box_ids = [b.id for b in boxes]
    if not box_ids:
        fond.total_pdfs = 0
        fond.completed_pdfs = 0
        fond.actual_pages = 0
        return
    cases = db.query(CaseFileModel).filter(CaseFileModel.box_id.in_(box_ids)).all()
    fond.total_pdfs = sum(c.total_pdfs for c in cases)
    fond.completed_pdfs = sum(c.completed_pdfs for c in cases)
    fond.actual_pages = sum(c.total_pages for c in cases)


def _delete_stored_pdf_quietly(pdf_url: str | None) -> None:
    if not pdf_url:
        return
    try:
        parsed = urlparse(pdf_url)
        rel = unquote(parsed.path)
        if "/uploads/" in rel:
            rel = rel.split("/uploads/", 1)[1]
        rel = rel.lstrip("/")
        file_path = (settings.storage_path / rel).resolve()
        storage_root = settings.storage_path.resolve()
        if storage_root in file_path.parents and file_path.is_file():
            file_path.unlink()
    except Exception:
        pass


# ==================== CRUD SỬA / XÓA PHÔNG, HỘP, HỒ SƠ ====================


@router.patch("/api/fonds/{fond_id}")
def update_fond(fond_id: str, payload: UpdateFondRequest, db: Session = Depends(get_db)):
    fond = db.query(FondModel).filter(FondModel.id == fond_id).first()
    if not fond:
        raise HTTPException(status_code=404, detail="Không tìm thấy Phông lưu trữ")

    new_code = payload.fondCode.strip().upper()
    new_name = payload.fondName.strip()
    if not new_code or not new_name:
        raise HTTPException(status_code=400, detail="Mã Phông và Tên Phông không được để trống")

    dup = (
        db.query(FondModel)
        .filter(
            FondModel.project_id == fond.project_id,
            FondModel.fond_code == new_code,
            FondModel.id != fond_id,
        )
        .first()
    )
    if dup:
        raise HTTPException(status_code=400, detail=f"Mã Phông '{new_code}' đã tồn tại trong dự án")

    fond.fond_code = new_code
    fond.fond_name = new_name
    db.commit()

    updated_project = _load_full_project(db, fond.project_id)
    return ProjectOut.model_validate(updated_project).model_dump(by_alias=True)


@router.delete("/api/fonds/{fond_id}")
def delete_fond(fond_id: str, db: Session = Depends(get_db)):
    fond = db.query(FondModel).filter(FondModel.id == fond_id).first()
    if not fond:
        raise HTTPException(status_code=404, detail="Không tìm thấy Phông lưu trữ")

    project_id = fond.project_id
    docs = db.query(PdfDocumentModel).filter(PdfDocumentModel.fond_id == fond_id).all()
    for d in docs:
        _delete_stored_pdf_quietly(d.pdf_url)
    db.query(PdfDocumentModel).filter(PdfDocumentModel.fond_id == fond_id).delete(
        synchronize_session=False
    )

    box_ids = [b.id for b in db.query(BoxModel).filter(BoxModel.fond_id == fond_id).all()]
    if box_ids:
        db.query(CaseFileModel).filter(CaseFileModel.box_id.in_(box_ids)).delete(
            synchronize_session=False
        )
        db.query(BoxModel).filter(BoxModel.fond_id == fond_id).delete(synchronize_session=False)

    db.delete(fond)
    db.commit()

    updated_project = _load_full_project(db, project_id)
    return ProjectOut.model_validate(updated_project).model_dump(by_alias=True)


@router.patch("/api/boxes/{box_id}")
def update_box(box_id: str, payload: UpdateBoxRequest, db: Session = Depends(get_db)):
    box = db.query(BoxModel).filter(BoxModel.id == box_id).first()
    if not box:
        raise HTTPException(status_code=404, detail="Không tìm thấy Hộp lưu trữ")

    fond = db.query(FondModel).filter(FondModel.id == box.fond_id).first()
    new_code = payload.boxCode.strip().upper()
    new_name = payload.boxName.strip()
    if not new_code or not new_name:
        raise HTTPException(status_code=400, detail="Mã Hộp và Tên Hộp không được để trống")

    dup = (
        db.query(BoxModel)
        .filter(
            BoxModel.fond_id == box.fond_id,
            BoxModel.box_code == new_code,
            BoxModel.id != box_id,
        )
        .first()
    )
    if dup:
        raise HTTPException(status_code=400, detail=f"Mã Hộp '{new_code}' đã tồn tại trong Phông này")

    box.box_code = new_code
    box.box_name = new_name
    db.commit()

    updated_project = _load_full_project(db, fond.project_id)  # type: ignore
    return ProjectOut.model_validate(updated_project).model_dump(by_alias=True)


@router.delete("/api/boxes/{box_id}")
def delete_box(box_id: str, db: Session = Depends(get_db)):
    box = db.query(BoxModel).filter(BoxModel.id == box_id).first()
    if not box:
        raise HTTPException(status_code=404, detail="Không tìm thấy Hộp lưu trữ")

    fond = db.query(FondModel).filter(FondModel.id == box.fond_id).first()
    fond_id = box.fond_id
    project_id = fond.project_id  # type: ignore

    docs = db.query(PdfDocumentModel).filter(PdfDocumentModel.box_id == box_id).all()
    for d in docs:
        _delete_stored_pdf_quietly(d.pdf_url)
    db.query(PdfDocumentModel).filter(PdfDocumentModel.box_id == box_id).delete(
        synchronize_session=False
    )
    db.query(CaseFileModel).filter(CaseFileModel.box_id == box_id).delete(synchronize_session=False)
    db.delete(box)
    db.flush()

    _recalculate_fond_totals(db, fond_id)
    db.commit()

    updated_project = _load_full_project(db, project_id)
    return ProjectOut.model_validate(updated_project).model_dump(by_alias=True)


@router.patch("/api/case-files/{case_id}")
def update_case_file(case_id: str, payload: UpdateCaseFileRequest, db: Session = Depends(get_db)):
    cf = db.query(CaseFileModel).filter(CaseFileModel.id == case_id).first()
    if not cf:
        raise HTTPException(status_code=404, detail="Không tìm thấy Hồ sơ")

    box = db.query(BoxModel).filter(BoxModel.id == cf.box_id).first()
    fond = db.query(FondModel).filter(FondModel.id == box.fond_id).first()  # type: ignore

    new_code = payload.caseCode.strip().upper()
    new_title = payload.caseTitle.strip()
    if not new_code or not new_title:
        raise HTTPException(status_code=400, detail="Mã Hồ sơ và Tiêu đề không được để trống")

    dup = (
        db.query(CaseFileModel)
        .filter(
            CaseFileModel.box_id == cf.box_id,
            CaseFileModel.case_code == new_code,
            CaseFileModel.id != case_id,
        )
        .first()
    )
    if dup:
        raise HTTPException(status_code=400, detail=f"Mã Hồ sơ '{new_code}' đã tồn tại trong Hộp này")

    cf.case_code = new_code
    cf.case_title = new_title
    if payload.totalPages is not None and payload.totalPages >= 1:
        cf.total_pages = int(payload.totalPages)

    db.flush()
    _recalculate_fond_totals(db, fond.id)  # type: ignore
    db.commit()

    updated_project = _load_full_project(db, fond.project_id)  # type: ignore
    return ProjectOut.model_validate(updated_project).model_dump(by_alias=True)


@router.delete("/api/case-files/{case_id}")
def delete_case_file(case_id: str, db: Session = Depends(get_db)):
    cf = db.query(CaseFileModel).filter(CaseFileModel.id == case_id).first()
    if not cf:
        raise HTTPException(status_code=404, detail="Không tìm thấy Hồ sơ")

    box = db.query(BoxModel).filter(BoxModel.id == cf.box_id).first()
    fond = db.query(FondModel).filter(FondModel.id == box.fond_id).first()  # type: ignore
    fond_id = fond.id  # type: ignore
    project_id = fond.project_id  # type: ignore

    docs = db.query(PdfDocumentModel).filter(PdfDocumentModel.case_file_id == case_id).all()
    for d in docs:
        _delete_stored_pdf_quietly(d.pdf_url)
    db.query(PdfDocumentModel).filter(PdfDocumentModel.case_file_id == case_id).delete(
        synchronize_session=False
    )
    db.delete(cf)
    db.flush()

    _recalculate_fond_totals(db, fond_id)
    db.commit()

    updated_project = _load_full_project(db, project_id)
    return ProjectOut.model_validate(updated_project).model_dump(by_alias=True)


# ==================== DANH SÁCH & UPLOAD TÀI LIỆU PDF ====================


@router.get("/api/documents", response_model=list[PdfDocumentOut])
def list_documents(
    project_id: str | None = None,
    fond_id: str | None = None,
    box_id: str | None = None,
    case_file_id: str | None = None,
    has_error: bool | None = None,
    db: Session = Depends(get_db),
):
    q = db.query(PdfDocumentModel)
    if project_id:
        q = q.filter(PdfDocumentModel.project_id == project_id)
    if fond_id:
        q = q.filter(PdfDocumentModel.fond_id == fond_id)
    if box_id:
        q = q.filter(PdfDocumentModel.box_id == box_id)
    if case_file_id:
        q = q.filter(PdfDocumentModel.case_file_id == case_file_id)
    if has_error is not None:
        q = q.filter(PdfDocumentModel.has_error == has_error)
    return q.all()


@router.get("/api/documents/{doc_id}/file")
def get_document_file(
    doc_id: str,
    download: bool = False,
    db: Session = Depends(get_db),
):
    doc = db.query(PdfDocumentModel).filter(PdfDocumentModel.id == doc_id).first()
    if not doc or not doc.pdf_url:
        raise HTTPException(status_code=404, detail="Không tìm thấy tệp PDF")

    parsed = urlparse(doc.pdf_url)
    rel = unquote(parsed.path)
    if "/uploads/" in rel:
        rel = rel.split("/uploads/", 1)[1]
    rel = rel.lstrip("/")

    file_path = (settings.storage_path / rel).resolve()
    storage_root = settings.storage_path.resolve()
    if storage_root not in file_path.parents or not file_path.is_file():
        raise HTTPException(status_code=404, detail="Tệp PDF không tồn tại trên máy chủ")

    return FileResponse(
        path=str(file_path),
        media_type="application/pdf",
        filename=doc.file_name,
        content_disposition_type="attachment" if download else "inline",
    )


@router.post("/api/documents/upload-structured")
async def upload_structured_documents(
    request: Request,
    mode: str = Form(...),  # UPLOAD_FOND | UPLOAD_BOX | UPLOAD_EXISTING_FOND
    projectId: str = Form(...),
    fondCode: str = Form(default=""),
    fondId: str = Form(default=""),
    boxId: str = Form(default=""),
    caseFileId: str = Form(default=""),
    assignedUserId: str = Form(default="u-412"),
    relativePaths: list[str] = Form(...),
    files: list[UploadFile] = File(...),
    db: Session = Depends(get_db),
):
    project = db.query(ProjectModel).filter(ProjectModel.id == projectId).first()
    if not project:
        raise HTTPException(status_code=404, detail="Không tìm thấy dự án đích")

    if len(files) != len(relativePaths) or len(files) == 0:
        raise HTTPException(
            status_code=400,
            detail="Danh sách file và đường dẫn thư mục không khớp hoặc rỗng.",
        )

    custom_fond_code = fondCode.strip().upper()
    if mode == "UPLOAD_FOND" and not custom_fond_code:
        raise HTTPException(
            status_code=400,
            detail="Vui lòng nhập Mã Phông trước khi upload Phông mới lên Dự án.",
        )

    valid_items: list[tuple[list[str], UploadFile]] = []
    errors: list[str] = []

    for raw_path, up_file in zip(relativePaths, files):
        norm = raw_path.replace("\\", "/").strip("/")
        parts = [p.strip() for p in norm.split("/") if p.strip()]
        if not parts:
            continue
        if parts[-1].lower() in IGNORED_SYSTEM_FILES:
            continue

        if mode == "UPLOAD_FOND":
            if len(parts) != 4:
                errors.append(
                    f"Sai cấu trúc 4 cấp (Phông > H01 > HS001 > .pdf): '{norm}'"
                )
                continue
            if not _parse_fond_dir(parts[0], custom_fond_code):
                errors.append(
                    f"Thư mục gốc '{parts[0]}' phải bắt đầu bằng 'P' hoặc 'Phông' (tại '{norm}')"
                )
            if not _parse_box_dir(parts[1]):
                errors.append(
                    f"Thư mục hộp '{parts[1]}' phải bắt đầu bằng 'H' kèm mã/tên hộp, VD: H01 (tại '{norm}')"
                )
            if not _parse_case_dir(parts[2]):
                errors.append(
                    f"Thư mục hồ sơ '{parts[2]}' phải bắt đầu bằng 'HS' kèm mã/tên hồ sơ, VD: HS001 (tại '{norm}')"
                )
            if not parts[3].lower().endswith(".pdf") or len(parts[3]) <= 4:
                errors.append(f"Tệp '{parts[3]}' không phải file .pdf (tại '{norm}')")

        elif mode == "UPLOAD_BOX":
            if len(parts) != 3:
                errors.append(
                    f"Sai cấu trúc 3 cấp (H01 > HS001 > .pdf): '{norm}'"
                )
                continue
            if not _parse_box_dir(parts[0]):
                errors.append(
                    f"Thư mục gốc '{parts[0]}' phải bắt đầu bằng 'H' kèm mã/tên hộp, VD: H01 (tại '{norm}')"
                )
            if not _parse_case_dir(parts[1]):
                errors.append(
                    f"Thư mục hồ sơ '{parts[1]}' phải bắt đầu bằng 'HS' kèm mã/tên hồ sơ, VD: HS001 (tại '{norm}')"
                )
            if not parts[2].lower().endswith(".pdf") or len(parts[2]) <= 4:
                errors.append(f"Tệp '{parts[2]}' không phải file .pdf (tại '{norm}')")

        elif mode == "UPLOAD_EXISTING_FOND":
            if not caseFileId:
                if len(parts) != 2:
                    errors.append(
                        f"Sai cấu trúc 2 cấp (HS001 > .pdf) khi nạp vào Hộp có sẵn: '{norm}'"
                    )
                    continue
                if not _parse_case_dir(parts[0]):
                    errors.append(
                        f"Thư mục '{parts[0]}' phải bắt đầu bằng 'HS' kèm mã/tên hồ sơ, VD: HS001 (tại '{norm}')"
                    )
                if not parts[1].lower().endswith(".pdf") or len(parts[1]) <= 4:
                    errors.append(f"Tệp '{parts[1]}' không phải file .pdf (tại '{norm}')")
            else:
                if len(parts) != 1 or not parts[0].lower().endswith(".pdf"):
                    errors.append(
                        f"Chỉ được phép chọn file .pdf trực tiếp vào Hồ sơ có sẵn: '{norm}'"
                    )
                    continue
        else:
            raise HTTPException(status_code=400, detail=f"Chế độ upload không hợp lệ: {mode}")

        valid_items.append((parts, up_file))

    if not valid_items and not errors:
        errors.append("Không tìm thấy file .pdf hợp lệ nào trong thư mục đã chọn.")

    if errors:
        raise HTTPException(
            status_code=400,
            detail={
                "message": "Cấu trúc thư mục không đúng quy định, hệ thống từ chối upload.",
                "errors": errors[:15],
            },
        )

    if mode == "UPLOAD_FOND":
        root_dirs = {parts[0].strip() for parts, _ in valid_items}
        if len(root_dirs) != 1:
            raise HTTPException(
                status_code=400,
                detail={
                    "message": "Mỗi lần up Phông lên Dự án chỉ được chọn đúng 1 thư mục gốc Phông.",
                    "errors": [f"Phát hiện nhiều thư mục gốc: {', '.join(sorted(root_dirs))}"],
                },
            )
        dup_fond = (
            db.query(FondModel)
            .filter(FondModel.project_id == projectId, FondModel.fond_code == custom_fond_code)
            .first()
        )
        if dup_fond:
            raise HTTPException(
                status_code=400,
                detail={
                    "message": f"Mã Phông '{custom_fond_code}' đã tồn tại trong dự án này. Hãy nhập Mã Phông khác hoặc chọn 'Up Hộp lên Phông'.",
                    "errors": [f"Trùng mã phông: {custom_fond_code}"],
                },
            )

    target_fond: FondModel | None = None
    target_box: BoxModel | None = None
    target_case: CaseFileModel | None = None

    if mode in ("UPLOAD_BOX", "UPLOAD_EXISTING_FOND"):
        target_fond = (
            db.query(FondModel)
            .filter(FondModel.id == fondId, FondModel.project_id == projectId)
            .first()
        )
        if not target_fond:
            raise HTTPException(status_code=404, detail="Vui lòng chọn Phông hợp lệ.")

    if mode == "UPLOAD_BOX":
        incoming_boxes = {_parse_box_dir(parts[0])[0] for parts, _ in valid_items}  # type: ignore
        existing_boxes = (
            db.query(BoxModel)
            .filter(BoxModel.fond_id == target_fond.id, BoxModel.box_code.in_(incoming_boxes))
            .all()
        )
        if existing_boxes:
            dup_names = ", ".join(b.box_code for b in existing_boxes)
            raise HTTPException(
                status_code=400,
                detail={
                    "message": f"Hộp ({dup_names}) đã tồn tại trong Phông '{target_fond.fond_code}'.",
                    "errors": [f"Trùng thư mục hộp: {dup_names}"],
                },
            )

    if mode == "UPLOAD_EXISTING_FOND":
        target_box = (
            db.query(BoxModel)
            .filter(BoxModel.id == boxId, BoxModel.fond_id == target_fond.id)
            .first()
        )
        if not target_box:
            raise HTTPException(status_code=404, detail="Vui lòng chọn Hộp hợp lệ trong Phông.")
        if caseFileId:
            target_case = (
                db.query(CaseFileModel)
                .filter(CaseFileModel.id == caseFileId, CaseFileModel.box_id == target_box.id)
                .first()
            )
            if not target_case:
                raise HTTPException(status_code=404, detail="Vui lòng chọn Hồ sơ hợp lệ.")

    base_url = str(request.base_url).rstrip("/")
    today_batch = f"BATCH-{datetime.now().strftime('%Y%m%d-%H%M')}"

    fond_cache: dict[str, FondModel] = {}
    box_cache: dict[tuple[str, str], BoxModel] = {}
    case_cache: dict[tuple[str, str], CaseFileModel] = {}

    created_docs: list[PdfDocumentModel] = []
    fonds_created = 0
    boxes_created = 0
    cases_created = 0
    total_pages_added = 0

    for idx, (parts, up_file) in enumerate(valid_items):
        if mode == "UPLOAD_FOND":
            f_code, f_name = _parse_fond_dir(parts[0], custom_fond_code)  # type: ignore
            b_code, b_name = _parse_box_dir(parts[1])  # type: ignore
            c_code, c_title = _parse_case_dir(parts[2])  # type: ignore
            pdf_name = Path(parts[3]).name

            if f_code not in fond_cache:
                new_fond = FondModel(
                    id=f"fond-{int(time.time() * 1000)}-{fonds_created}",
                    project_id=projectId,
                    batch_code=today_batch,
                    fond_code=f_code,
                    fond_name=f_name,
                    target_pages=0,
                    actual_pages=0,
                    total_pdfs=0,
                    completed_pdfs=0,
                )
                db.add(new_fond)
                db.flush()
                fond_cache[f_code] = new_fond
                fonds_created += 1
            cur_fond = fond_cache[f_code]

            if (cur_fond.id, b_code) not in box_cache:
                new_box = BoxModel(
                    id=f"box-{int(time.time() * 1000)}-{boxes_created}",
                    fond_id=cur_fond.id,
                    box_code=b_code,
                    box_name=b_name,
                )
                db.add(new_box)
                db.flush()
                box_cache[(cur_fond.id, b_code)] = new_box
                boxes_created += 1
            cur_box = box_cache[(cur_fond.id, b_code)]

            if (cur_box.id, c_code) not in case_cache:
                new_case = CaseFileModel(
                    id=f"case-{int(time.time() * 1000)}-{cases_created}",
                    box_id=cur_box.id,
                    case_code=c_code,
                    case_title=c_title,
                    total_pdfs=0,
                    completed_pdfs=0,
                    total_pages=0,
                )
                db.add(new_case)
                db.flush()
                case_cache[(cur_box.id, c_code)] = new_case
                cases_created += 1
            cur_case = case_cache[(cur_box.id, c_code)]

        elif mode == "UPLOAD_BOX":
            cur_fond = target_fond  # type: ignore
            b_code, b_name = _parse_box_dir(parts[0])  # type: ignore
            c_code, c_title = _parse_case_dir(parts[1])  # type: ignore
            pdf_name = Path(parts[2]).name

            if (cur_fond.id, b_code) not in box_cache:
                new_box = BoxModel(
                    id=f"box-{int(time.time() * 1000)}-{boxes_created}",
                    fond_id=cur_fond.id,
                    box_code=b_code,
                    box_name=b_name,
                )
                db.add(new_box)
                db.flush()
                box_cache[(cur_fond.id, b_code)] = new_box
                boxes_created += 1
            cur_box = box_cache[(cur_fond.id, b_code)]

            if (cur_box.id, c_code) not in case_cache:
                new_case = CaseFileModel(
                    id=f"case-{int(time.time() * 1000)}-{cases_created}",
                    box_id=cur_box.id,
                    case_code=c_code,
                    case_title=c_title,
                    total_pdfs=0,
                    completed_pdfs=0,
                    total_pages=0,
                )
                db.add(new_case)
                db.flush()
                case_cache[(cur_box.id, c_code)] = new_case
                cases_created += 1
            cur_case = case_cache[(cur_box.id, c_code)]

        else:  # UPLOAD_EXISTING_FOND
            cur_fond = target_fond  # type: ignore
            cur_box = target_box  # type: ignore
            if target_case is None:
                c_code, c_title = _parse_case_dir(parts[0])  # type: ignore
                pdf_name = Path(parts[1]).name
                if (cur_box.id, c_code) not in case_cache:
                    existing_cf = (
                        db.query(CaseFileModel)
                        .filter(
                            CaseFileModel.box_id == cur_box.id,
                            CaseFileModel.case_code == c_code,
                        )
                        .first()
                    )
                    if existing_cf:
                        case_cache[(cur_box.id, c_code)] = existing_cf
                    else:
                        new_case = CaseFileModel(
                            id=f"case-{int(time.time() * 1000)}-{cases_created}",
                            box_id=cur_box.id,
                            case_code=c_code,
                            case_title=c_title,
                            total_pdfs=0,
                            completed_pdfs=0,
                            total_pages=0,
                        )
                        db.add(new_case)
                        db.flush()
                        case_cache[(cur_box.id, c_code)] = new_case
                        cases_created += 1
                cur_case = case_cache[(cur_box.id, c_code)]
            else:
                cur_case = target_case
                pdf_name = Path(parts[0]).name

        rel_dir = (
            Path(_safe_fs_segment(project.project_code))
            / _safe_fs_segment(cur_fond.fond_code)
            / _safe_fs_segment(cur_box.box_code)
            / _safe_fs_segment(cur_case.case_code)
        )
        dest_dir = settings.storage_path / rel_dir
        dest_dir.mkdir(parents=True, exist_ok=True)

        stored_name = f"{uuid.uuid4().hex[:6]}_{_safe_fs_segment(pdf_name)}"
        dest_file = dest_dir / stored_name
        content = await up_file.read()
        dest_file.write_bytes(content)

        page_count = _count_pdf_pages(dest_file)
        total_pages_added += page_count

        cur_case.total_pdfs += 1
        cur_case.total_pages += page_count
        cur_fond.total_pdfs += 1
        cur_fond.actual_pages += page_count
        if mode == "UPLOAD_FOND":
            cur_fond.target_pages += page_count

        stem = Path(pdf_name).stem
        url_rel = "/".join([*rel_dir.parts, stored_name])
        doc = PdfDocumentModel(
            id=f"doc-{int(time.time() * 1000)}-{idx}",
            doc_code=f"DOC_{datetime.now().strftime('%Y%m%d_%H%M%S')}_{uuid.uuid4().hex[:8].upper()}",
            project_id=projectId,
            fond_id=cur_fond.id,
            box_id=cur_box.id,
            case_file_id=cur_case.id,
            folder_name=f"{cur_fond.fond_code} / {cur_box.box_code} / {cur_case.case_code}",
            file_name=pdf_name,
            page_count=page_count,
            status="PENDING",
            assigned_user_id=assignedUserId,
            pdf_url=f"{base_url}/uploads/{url_rel}",
            form_values={
                "ma_dinh_danh": stem,
                "ma_luu_tru": stem,
                "ten_tai_lieu": pdf_name,
            },
        )
        db.add(doc)
        created_docs.append(doc)

    db.commit()
    for d in created_docs:
        db.refresh(d)
    updated_project = _load_full_project(db, projectId)

    return {
        "project": ProjectOut.model_validate(updated_project).model_dump(by_alias=True),
        "documents": [
            PdfDocumentOut.model_validate(d).model_dump(by_alias=True) for d in created_docs
        ],
        "summary": {
            "fondsCreated": fonds_created,
            "boxesCreated": boxes_created,
            "casesCreated": cases_created,
            "filesUploaded": len(created_docs),
            "totalPages": total_pages_added,
        },
    }


@router.post("/api/documents/upload", response_model=list[PdfDocumentOut])
async def upload_pdfs_to_case(
    request: Request,
    projectId: str = Form(...),
    fondId: str = Form(...),
    boxId: str = Form(...),
    caseFileId: str = Form(...),
    assignedUserId: str = Form(default="u-412"),
    files: list[UploadFile] = File(...),
    db: Session = Depends(get_db),
):
    fond = db.query(FondModel).filter(FondModel.id == fondId).first()
    box = db.query(BoxModel).filter(BoxModel.id == boxId).first()
    cf = db.query(CaseFileModel).filter(CaseFileModel.id == caseFileId).first()

    folder_label = (
        f"{fond.fond_code if fond else fondId} / "
        f"{box.box_code if box else boxId} / "
        f"{cf.case_code if cf else caseFileId}"
    )

    base_url = str(request.base_url).rstrip("/")
    created_docs: list[PdfDocumentModel] = []
    added_pages = 0

    for idx, up_file in enumerate(files):
        safe_name = Path(up_file.filename or f"doc_{idx}.pdf").name
        if not safe_name.lower().endswith(".pdf"):
            raise HTTPException(
                status_code=400, detail=f"Tệp '{safe_name}' không phải định dạng .pdf"
            )
        stored_name = f"{datetime.now().strftime('%Y%m%d_%H%M%S')}_{uuid.uuid4().hex[:6]}_{safe_name}"
        dest_path = settings.storage_path / stored_name

        content = await up_file.read()
        dest_path.write_bytes(content)
        page_count = _count_pdf_pages(dest_path)
        added_pages += page_count

        stem = Path(safe_name).stem
        doc = PdfDocumentModel(
            id=f"doc-{int(time.time() * 1000)}-{idx}",
            doc_code=f"DOC_{datetime.now().strftime('%Y%m%d_%H%M%S')}_{uuid.uuid4().hex[:8].upper()}",
            project_id=projectId,
            fond_id=fondId,
            box_id=boxId,
            case_file_id=caseFileId,
            folder_name=folder_label,
            file_name=safe_name,
            page_count=page_count,
            status="PENDING",
            assigned_user_id=assignedUserId,
            pdf_url=f"{base_url}/uploads/{stored_name}",
            form_values={
                "ma_dinh_danh": stem,
                "ma_luu_tru": stem,
                "ten_tai_lieu": safe_name,
            },
        )
        db.add(doc)
        created_docs.append(doc)

    if cf:
        cf.total_pdfs += len(created_docs)
        cf.total_pages += added_pages
    if fond:
        fond.total_pdfs += len(created_docs)
        fond.actual_pages += added_pages

    db.commit()
    for d in created_docs:
        db.refresh(d)
    return created_docs


@router.post("/api/documents/{doc_id}/entry", response_model=PdfDocumentOut)
def save_document_entry(
    doc_id: str,
    payload: SaveEntryRequest,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    doc = db.query(PdfDocumentModel).filter(PdfDocumentModel.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Không tìm thấy tài liệu")

    role = (current_user.role or "").upper()
    if role == "OPERATOR" and doc.status != "PENDING" and doc.assigned_user_id != current_user.id:
        raise HTTPException(
            status_code=403,
            detail="Nhân viên nhập liệu chỉ được chỉnh sửa dữ liệu cá nhân.",
        )

    was_pending = doc.status == "PENDING"
    doc.form_values = payload.formValues
    doc.started_at = payload.startedAt
    doc.completed_at = payload.completedAt
    doc.duration_seconds = payload.durationSeconds
    doc.status = payload.status
    doc.assigned_user_id = current_user.id

    if was_pending:
        fond = db.query(FondModel).filter(FondModel.id == doc.fond_id).first()
        if fond:
            fond.completed_pdfs += 1
        if doc.case_file_id:
            cf = (
                db.query(CaseFileModel)
                .filter(CaseFileModel.id == doc.case_file_id)
                .first()
            )
            if cf:
                cf.completed_pdfs += 1

        emp = (
            db.query(EmployeeDailyStatModel)
            .filter(EmployeeDailyStatModel.user_id == current_user.id)
            .first()
        )
        if emp:
            emp.files_completed += 1
            emp.pages_completed += doc.page_count

    db.commit()
    db.refresh(doc)
    return doc


@router.post("/api/documents/{doc_id}/review", response_model=PdfDocumentOut)
def review_document(
    doc_id: str,
    payload: ReviewDocumentRequest,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    if (current_user.role or "").upper() not in {"ADMIN", "MANAGER", "PM"}:
        raise HTTPException(status_code=403, detail="Bạn không có quyền kiểm duyệt tài liệu")

    doc = db.query(PdfDocumentModel).filter(PdfDocumentModel.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Không tìm thấy tài liệu")

    if payload.decision == "APPROVE":
        doc.status = "COMPLETED"
        doc.has_error = False
        doc.error_note = None
    else:
        doc.status = "PENDING"
        if payload.reviewNote:
            doc.has_error = True
            doc.error_note = payload.reviewNote.strip()
            doc.error_reported_by = current_user.username
            doc.error_reported_at = datetime.now().strftime("%H:%M")

    db.commit()
    db.refresh(doc)
    return doc


@router.patch("/api/documents/{doc_id}/error-note", response_model=PdfDocumentOut)
def report_document_error(
    doc_id: str, payload: ReportErrorRequest, db: Session = Depends(get_db)
):
    doc = db.query(PdfDocumentModel).filter(PdfDocumentModel.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Không tìm thấy tài liệu")

    note_text = (payload.errorNote or "").strip()
    if note_text:
        doc.has_error = True
        doc.error_note = note_text
        doc.error_reported_by = payload.reportedBy or "OPERATOR"
        doc.error_reported_at = datetime.now().strftime("%H:%M")
    else:
        doc.has_error = False
        doc.error_note = None
        doc.error_reported_by = None
        doc.error_reported_at = None

    db.commit()
    db.refresh(doc)
    return doc