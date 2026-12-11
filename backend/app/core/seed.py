from sqlalchemy.orm import Session
from app.core.config import settings
from app.core.security import hash_password
from app.models.entities import (
    UserModel,
    ProjectModel,
    FormFieldModel,
    FondModel,
    BoxModel,
    CaseFileModel,
    PdfDocumentModel,
    EmployeeDailyStatModel,
)

STANDARD_FIELDS_TEMPLATE = [
    {
        "field_key": "ma_dinh_danh",
        "field_label": "Mã định danh tài liệu",
        "field_type": "TEXT",
        "default_value": "",
        "helper_text": "Tự lấy theo tên file PDF nếu người nhập chưa điền.",
        "options": [],
        "is_required": True,
        "is_visible": True,
        "is_sticky": False,
    },
    {
        "field_key": "ma_luu_tru",
        "field_label": "Mã lưu trữ tài liệu",
        "field_type": "TEXT",
        "default_value": "",
        "helper_text": "Tự lấy theo tên file PDF nếu người nhập chưa điền.",
        "options": [],
        "is_required": False,
        "is_visible": True,
        "is_sticky": False,
    },
    {
        "field_key": "so_thu_tu",
        "field_label": "Số thứ tự tài liệu trong hồ sơ",
        "field_type": "TEXT",
        "default_value": "",
        "helper_text": "Tự lấy 7 chữ số cuối trong tên file nếu có.",
        "options": [],
        "is_required": False,
        "is_visible": True,
        "is_sticky": False,
    },
    {
        "field_key": "thoi_han_bao_quan",
        "field_label": "Thời hạn bảo quản",
        "field_type": "SELECT",
        "default_value": "05: 20 năm",
        "helper_text": "",
        "options": [
            "01: Vĩnh viễn",
            "02: 70 năm",
            "03: 50 năm",
            "04: 30 năm",
            "05: 20 năm",
            "06: 10 năm",
        ],
        "is_required": False,
        "is_visible": True,
        "is_sticky": True,
    },
    {
        "field_key": "ten_tai_lieu",
        "field_label": "Tên tài liệu",
        "field_type": "TEXT",
        "default_value": "",
        "helper_text": "",
        "options": [],
        "is_required": True,
        "is_visible": True,
        "is_sticky": False,
    },
    {
        "field_key": "loai_tai_lieu",
        "field_label": "Loại tài liệu",
        "field_type": "SELECT",
        "default_value": "32: Khác",
        "helper_text": "Chọn mã loại tài liệu theo danh mục 01-32.",
        "options": [
            "01: Quyết định",
            "02: Công văn",
            "03: Báo cáo",
            "04: Tờ trình",
            "05: Biên bản",
            "32: Khác",
        ],
        "is_required": True,
        "is_visible": True,
        "is_sticky": False,
    },
    {
        "field_key": "to_so",
        "field_label": "Tờ số",
        "field_type": "TEXT",
        "default_value": "01",
        "helper_text": "Tờ số bóc tách từ tài liệu.",
        "options": [],
        "is_required": False,
        "is_visible": True,
        "is_sticky": False,
    },
    {
        "field_key": "so_tai_lieu",
        "field_label": "Số của tài liệu",
        "field_type": "TEXT",
        "default_value": "",
        "helper_text": "",
        "options": [],
        "is_required": False,
        "is_visible": True,
        "is_sticky": False,
    },
    {
        "field_key": "ky_hieu",
        "field_label": "Ký hiệu của tài liệu",
        "field_type": "TEXT",
        "default_value": "",
        "helper_text": "",
        "options": [],
        "is_required": False,
        "is_visible": True,
        "is_sticky": False,
    },
    {
        "field_key": "ngay_thang_nam",
        "field_label": "Ngày, tháng, năm văn bản",
        "field_type": "DATE",
        "default_value": "",
        "helper_text": "",
        "options": [],
        "is_required": False,
        "is_visible": True,
        "is_sticky": False,
    },
    {
        "field_key": "co_quan_ban_hanh",
        "field_label": "Tên cơ quan, tổ chức ban hành",
        "field_type": "TEXT",
        "default_value": "",
        "helper_text": "",
        "options": [],
        "is_required": True,
        "is_visible": True,
        "is_sticky": True,
    },
    {
        "field_key": "trich_yeu",
        "field_label": "Trích yếu nội dung",
        "field_type": "TEXTAREA",
        "default_value": "",
        "helper_text": "",
        "options": [],
        "is_required": True,
        "is_visible": True,
        "is_sticky": False,
    },
]


def seed_initial_data(db: Session) -> None:
    if not settings.ENABLE_DEMO_SEED:
        return
    if db.query(UserModel).first():
        return

    admin_pwd = settings.ADMIN_INITIAL_PASSWORD or "Amory@2026"
    staff_pwd = settings.ADMIN_INITIAL_PASSWORD or "AmoryStaff@2026"

    users = [
        UserModel(
            id="u-410",
            numeric_id=410,
            employee_code="NV410",
            username=settings.ADMIN_INITIAL_USERNAME,
            password_hash=hash_password(admin_pwd),
            full_name="Nguyễn Thành Tâm",
            role="MANAGER",
            assigned_project_id="prj-01",
            team_name="Ban Quản Lý",
            daily_page_target=0,
            status="ACTIVE",
        ),
        UserModel(
            id="u-411",
            numeric_id=411,
            employee_code="NV411",
            username="CKC1_001",
            password_hash=hash_password(staff_pwd),
            full_name="Nguyễn Văn An",
            role="QA_CHECK",
            assigned_project_id="prj-01",
            team_name="Tổ Kiểm Duyệt 1",
            daily_page_target=700,
            status="ACTIVE",
        ),
        UserModel(
            id="u-412",
            numeric_id=412,
            employee_code="NV412",
            username="CKC1_002",
            password_hash=hash_password(staff_pwd),
            full_name="Trần Thị Bình",
            role="OPERATOR",
            assigned_project_id="prj-01",
            team_name="Tổ Nhập Liệu 1",
            daily_page_target=750,
            status="ACTIVE",
        ),
    ]
    db.add_all(users)

    # Dự án 1
    prj1 = ProjectModel(
        id="prj-01",
        project_code="DA-07",
        project_name="CT_BHH - Số hóa Tài liệu Lưu trữ Trung tâm",
        project_manager="Nguyễn Thành Tâm",
        client_unit="Trung tâm Lưu trữ Lịch sử",
        target_pages=45000,
        start_date="2026-10-15",
        end_date="2026-12-12",
        status="ACTIVE",
        daily_progress=[
            {"date": "01/12", "pagesDone": 1450, "cumulativePct": 48},
            {"date": "02/12", "pagesDone": 1380, "cumulativePct": 51},
            {"date": "03/12", "pagesDone": 1120, "cumulativePct": 54},
            {"date": "04/12", "pagesDone": 890, "cumulativePct": 56},
            {"date": "05/12", "pagesDone": 640, "cumulativePct": 57},
            {"date": "06/12", "pagesDone": 510, "cumulativePct": 58},
        ],
    )
    db.add(prj1)

    for idx, tpl in enumerate(STANDARD_FIELDS_TEMPLATE, start=1):
        db.add(
            FormFieldModel(
                id=f"prj01-ff-{idx}",
                project_id="prj-01",
                sort_order=idx,
                **tpl,
            )
        )

    db.add_all(
        [
            FondModel(
                id="fond-01",
                project_id="prj-01",
                batch_code="BATCH-20261030-1045",
                fond_code="PHONG-01",
                fond_name="Phông Văn phòng UBND",
                target_pages=25000,
                actual_pages=16200,
                total_pdfs=1200,
                completed_pdfs=740,
            ),
            FondModel(
                id="fond-02",
                project_id="prj-01",
                batch_code="BATCH-20261103-0851",
                fond_code="PHONG-02",
                fond_name="Phông Tài nguyên & Môi trường",
                target_pages=20000,
                actual_pages=9900,
                total_pdfs=900,
                completed_pdfs=480,
            ),
        ]
    )

    db.add_all(
        [
            BoxModel(
                id="box-01",
                fond_id="fond-01",
                box_code="HOP-001",
                box_name="Hộp số 01 - Năm 2024",
            ),
            BoxModel(
                id="box-02",
                fond_id="fond-01",
                box_code="HOP-002",
                box_name="Hộp số 02 - Năm 2025",
            ),
            BoxModel(
                id="box-03",
                fond_id="fond-02",
                box_code="HOP-001",
                box_name="Hộp số 01 - Hồ sơ Cấp GCN QSDĐ",
            ),
        ]
    )

    db.add_all(
        [
            CaseFileModel(
                id="case-01",
                box_id="box-01",
                case_code="HS-001",
                case_title="Hồ sơ Quyết định hành chính Quý I/2024",
                total_pdfs=45,
                completed_pdfs=44,
                total_pages=320,
            ),
            CaseFileModel(
                id="case-02",
                box_id="box-01",
                case_code="HS-002",
                case_title="Hồ sơ Báo cáo Kinh tế - Xã hội năm 2024",
                total_pdfs=60,
                completed_pdfs=35,
                total_pages=480,
            ),
            CaseFileModel(
                id="case-03",
                box_id="box-02",
                case_code="HS-003",
                case_title="Hồ sơ Văn bản chỉ đạo điều hành 2025",
                total_pdfs=80,
                completed_pdfs=20,
                total_pages=610,
            ),
            CaseFileModel(
                id="case-04",
                box_id="box-03",
                case_code="HS-010",
                case_title="Hồ sơ đất đai xã Yên Mỹ đợt 1",
                total_pdfs=120,
                completed_pdfs=65,
                total_pages=940,
            ),
        ]
    )

    # Dự án 2
    prj2 = ProjectModel(
        id="prj-02",
        project_code="DA-08",
        project_name="Chỉnh lý Hồ sơ Địa chính Giai đoạn 2",
        project_manager="Nguyễn Văn An",
        client_unit="Sở Tài nguyên & Môi trường",
        target_pages=30000,
        start_date="2026-11-01",
        end_date="2027-02-28",
        status="ACTIVE",
        daily_progress=[
            {"date": "01/12", "pagesDone": 980, "cumulativePct": 35},
            {"date": "02/12", "pagesDone": 1050, "cumulativePct": 39},
            {"date": "03/12", "pagesDone": 1120, "cumulativePct": 43},
            {"date": "04/12", "pagesDone": 1240, "cumulativePct": 47},
            {"date": "05/12", "pagesDone": 1310, "cumulativePct": 51},
            {"date": "06/12", "pagesDone": 1390, "cumulativePct": 56},
        ],
    )
    db.add(prj2)

    prj2_fields = [
        ("ma_dinh_danh", "Mã hồ sơ địa chính", "TEXT", True),
        ("ten_tai_lieu", "Tên tờ bản đồ / tài liệu", "TEXT", True),
        ("chu_su_dung", "Họ tên chủ sử dụng đất", "TEXT", True),
        ("so_thua", "Số thửa / Tờ bản đồ số", "TEXT", False),
        ("ngay_thang_nam", "Ngày cấp giấy chứng nhận", "DATE", False),
    ]
    for idx, (k, lbl, ftype, req) in enumerate(prj2_fields, start=1):
        db.add(
            FormFieldModel(
                id=f"prj02-ff-{idx}",
                project_id="prj-02",
                field_key=k,
                field_label=lbl,
                field_type=ftype,
                is_required=req,
                is_visible=True,
                sort_order=idx,
            )
        )

    db.add(
        FondModel(
            id="fond-03",
            project_id="prj-02",
            batch_code="BATCH-20261105-0912",
            fond_code="PHONG-DC-01",
            fond_name="Phông Địa chính Đo đạc Bản đồ",
            target_pages=30000,
            actual_pages=16800,
            total_pdfs=850,
            completed_pdfs=476,
        )
    )
    db.add(
        BoxModel(
            id="box-04",
            fond_id="fond-03",
            box_code="HOP-01",
            box_name="Hộp Bản đồ giải thửa 2026",
        )
    )
    db.add(
        CaseFileModel(
            id="case-05",
            box_id="box-04",
            case_code="HS-DC-01",
            case_title="Tập bản đồ tờ số 01 đến 15",
            total_pdfs=95,
            completed_pdfs=52,
            total_pages=760,
        )
    )

    db.flush()

    # Tài liệu PDF mẫu (bao gồm 1 file có Note báo lỗi)
    db.add_all(
        [
            PdfDocumentModel(
                id="doc-01",
                doc_code="DOC_20261025_235000_258B4212",
                project_id="prj-01",
                fond_id="fond-01",
                box_id="box-01",
                case_file_id="case-01",
                folder_name="PHONG-01 / HOP-001 / HS-001",
                file_name="2014.225.0000028.pdf",
                page_count=1,
                status="COMPLETED",
                review_note="Duyệt từ giao diện duyệt nhập liệu",
                assigned_user_id="u-412",
                form_values={
                    "ma_dinh_danh": "2014.225.0000028",
                    "ma_luu_tru": "2014.225.0000028",
                    "so_thu_tu": "0000028",
                    "thoi_han_bao_quan": "05: 20 năm",
                    "ten_tai_lieu": "2014.225.0000028.pdf",
                    "loai_tai_lieu": "32: Khác",
                    "to_so": "59",
                    "so_tai_lieu": "09",
                    "ky_hieu": "BC-SNN",
                    "ngay_thang_nam": "2014-02-26",
                    "co_quan_ban_hanh": "Sở Nông nghiệp và PTNT",
                    "trich_yeu": "Báo cáo tiến độ sản xuất nông nghiệp tháng 02 năm 2014",
                },
                started_at="08:01:10",
                completed_at="08:02:38",
                duration_seconds=88,
            ),
            PdfDocumentModel(
                id="doc-02",
                doc_code="DOC_20261025_235000_B51E7EC3",
                project_id="prj-01",
                fond_id="fond-01",
                box_id="box-01",
                case_file_id="case-01",
                folder_name="PHONG-01 / HOP-001 / HS-001",
                file_name="2014.225.0000033.pdf",
                page_count=3,
                status="PENDING",
                has_error=True,
                error_note="Trang 2 bị mờ chữ phần số quyết định, cần kiểm tra lại bản scan gốc.",
                error_reported_by="CKC1_002",
                error_reported_at="09:15",
                assigned_user_id="u-412",
                form_values={
                    "ma_dinh_danh": "2014.225.0000033",
                    "ma_luu_tru": "2014.225.0000033",
                    "so_thu_tu": "0000033",
                    "thoi_han_bao_quan": "01: Vĩnh viễn",
                    "ten_tai_lieu": "2014.225.0000033.pdf",
                    "loai_tai_lieu": "01: Quyết định",
                    "to_so": "60",
                    "so_tai_lieu": "124",
                    "ky_hieu": "QĐ-UBND",
                    "ngay_thang_nam": "2024-03-12",
                    "co_quan_ban_hanh": "UBND Huyện",
                },
            ),
            PdfDocumentModel(
                id="doc-03",
                doc_code="DOC_20261025_235000_95CFCF58",
                project_id="prj-01",
                fond_id="fond-01",
                box_id="box-01",
                case_file_id="case-01",
                folder_name="PHONG-01 / HOP-001 / HS-001",
                file_name="2014.225.0000053.pdf",
                page_count=2,
                status="PENDING",
                assigned_user_id="u-412",
                form_values={
                    "ma_dinh_danh": "2014.225.0000053",
                    "ma_luu_tru": "2014.225.0000053",
                    "so_thu_tu": "0000053",
                    "thoi_han_bao_quan": "05: 20 năm",
                    "ten_tai_lieu": "2014.225.0000053.pdf",
                    "loai_tai_lieu": "02: Công văn",
                    "to_so": "63",
                    "so_tai_lieu": "210",
                    "ky_hieu": "CV-UBND",
                    "ngay_thang_nam": "2024-03-18",
                    "co_quan_ban_hanh": "UBND Huyện",
                },
            ),
            PdfDocumentModel(
                id="doc-04",
                doc_code="DOC_20261025_235000_F0CE0442",
                project_id="prj-01",
                fond_id="fond-01",
                box_id="box-01",
                case_file_id="case-02",
                folder_name="PHONG-01 / HOP-001 / HS-002",
                file_name="2014.225.0000042.pdf",
                page_count=5,
                status="PENDING",
                assigned_user_id="u-412",
                form_values={
                    "ma_dinh_danh": "2014.225.0000042",
                    "ten_tai_lieu": "2014.225.0000042.pdf",
                },
            ),
            PdfDocumentModel(
                id="doc-05",
                doc_code="DOC_20261103_085100_119A88C1",
                project_id="prj-01",
                fond_id="fond-02",
                box_id="box-03",
                case_file_id="case-04",
                folder_name="PHONG-02 / HOP-001 / HS-010",
                file_name="2024.301.0000105.pdf",
                page_count=6,
                status="PENDING",
                assigned_user_id="u-412",
                form_values={
                    "ma_dinh_danh": "2024.301.0000105",
                    "ten_tai_lieu": "2024.301.0000105.pdf",
                },
            ),
            PdfDocumentModel(
                id="doc-06",
                doc_code="DOC_20261105_091200_772F10E9",
                project_id="prj-02",
                fond_id="fond-03",
                box_id="box-04",
                case_file_id="case-05",
                folder_name="PHONG-DC-01 / HOP-01 / HS-DC-01",
                file_name="2026.DC01.0000001.pdf",
                page_count=2,
                status="PENDING",
                assigned_user_id="u-413",
                form_values={
                    "ma_dinh_danh": "2026.DC01.0000001",
                    "ten_tai_lieu": "2026.DC01.0000001.pdf",
                },
            ),
        ]
    )

    db.add_all(
        [
            EmployeeDailyStatModel(
                user_id="u-411",
                employee_code="NV411",
                full_name="Nguyễn Văn An",
                team_name="Tổ Kiểm Duyệt 1",
                work_date="06/12/2026",
                shift_range="08:00 - 11:45 | 13:30 - 17:20",
                active_hours=7.4,
                files_completed=148,
                pages_completed=810,
                daily_page_target=700,
            ),
            EmployeeDailyStatModel(
                user_id="u-412",
                employee_code="NV412",
                full_name="Trần Thị Bình",
                team_name="Tổ Nhập Liệu 1",
                work_date="06/12/2026",
                shift_range="08:02 - 11:50 | 13:30 - 17:30",
                active_hours=7.8,
                files_completed=165,
                pages_completed=920,
                daily_page_target=750,
            ),
            EmployeeDailyStatModel(
                user_id="u-413",
                employee_code="NV413",
                full_name="Lê Hoàng Cường",
                team_name="Tổ Nhập Liệu 2",
                work_date="06/12/2026",
                shift_range="08:15 - 11:30 | 13:45 - 17:00",
                active_hours=6.5,
                files_completed=112,
                pages_completed=580,
                daily_page_target=700,
            ),
        ]
    )

    db.commit()