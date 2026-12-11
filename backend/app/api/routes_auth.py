import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import (
    create_access_token,
    get_current_user,
    hash_password,
    password_needs_rehash,
    require_roles,
    verify_password,
)
from app.models.entities import UserModel
from app.schemas.amory import (
    LoginRequest,
    LoginResponse,
    PasswordResetRequest,
    UserCreateRequest,
    UserOut,
    UserUpdateRequest,
)

router = APIRouter(tags=["Auth & Users"])

VALID_ROLES = {"ADMIN", "MANAGER", "PM", "OPERATOR"}


def normalize_user_role(raw_role: str | None) -> str:
    upper = (raw_role or "").strip().upper()
    if upper in VALID_ROLES:
        return upper
    if upper == "LEADER":
        return "PM"
    return "OPERATOR"


@router.post("/api/auth/login", response_model=LoginResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = (
        db.query(UserModel)
        .filter(UserModel.username == payload.username.strip())
        .first()
    )
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Sai tên đăng nhập hoặc mật khẩu")
    if user.status != "ACTIVE":
        raise HTTPException(
            status_code=403, detail="Tài khoản đang bị khóa, vui lòng liên hệ Quản lý"
        )

    dirty = False
    normalized_role = normalize_user_role(user.role)
    if user.role != normalized_role:
        user.role = normalized_role
        dirty = True

    if password_needs_rehash(user.password_hash):
        user.password_hash = hash_password(payload.password)
        dirty = True

    if dirty:
        db.commit()
        db.refresh(user)

    token = create_access_token(user.id, user.username, user.role)
    return LoginResponse(access_token=token, user=UserOut.model_validate(user))


@router.get("/api/auth/me", response_model=UserOut)
def get_me(user: UserModel = Depends(get_current_user), db: Session = Depends(get_db)):
    normalized_role = normalize_user_role(user.role)
    if user.role != normalized_role:
        user.role = normalized_role
        db.commit()
        db.refresh(user)
    return user


@router.get("/api/users", response_model=list[UserOut])
def list_users(
    db: Session = Depends(get_db),
    _: UserModel = Depends(require_roles("ADMIN", "MANAGER", "PM")),
):
    users = db.query(UserModel).order_by(UserModel.numeric_id.asc()).all()
    changed = False
    for u in users:
        norm = normalize_user_role(u.role)
        if u.role != norm:
            u.role = norm
            changed = True
    if changed:
        db.commit()
    return users


@router.post("/api/users", response_model=UserOut)
def create_user(
    payload: UserCreateRequest,
    db: Session = Depends(get_db),
    _: UserModel = Depends(require_roles("ADMIN", "MANAGER")),
):
    role = normalize_user_role(payload.role)
    if (payload.role or "").strip().upper() not in VALID_ROLES:
        raise HTTPException(
            status_code=400,
            detail="Vai trò không hợp lệ. Chỉ chấp nhận: ADMIN, MANAGER, PM, OPERATOR",
        )

    username = payload.username.strip()
    employee_code = payload.employeeCode.strip()
    if db.query(UserModel).filter(UserModel.username == username).first():
        raise HTTPException(status_code=409, detail="Tên đăng nhập đã tồn tại")
    if db.query(UserModel).filter(UserModel.employee_code == employee_code).first():
        raise HTTPException(status_code=409, detail="Mã nhân viên đã tồn tại")

    numeric_id = db.query(func.max(UserModel.numeric_id)).scalar()
    new_user = UserModel(
        id=f"u-{uuid.uuid4().hex}",
        numeric_id=(numeric_id or 409) + 1,
        employee_code=employee_code,
        username=username,
        password_hash=hash_password(payload.password),
        full_name=payload.fullName.strip(),
        role=role,
        assigned_project_id=payload.assignedProjectId,
        team_name=payload.teamName,
        daily_page_target=payload.dailyPageTarget,
        status="ACTIVE",
    )
    db.add(new_user)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="Tài khoản hoặc mã nhân viên đã được tạo bởi một yêu cầu khác",
        ) from exc
    db.refresh(new_user)
    return new_user


@router.patch("/api/users/{user_id}", response_model=UserOut)
def update_user(
    user_id: str,
    payload: UserUpdateRequest,
    db: Session = Depends(get_db),
    actor: UserModel = Depends(require_roles("ADMIN", "MANAGER")),
):
    user = db.query(UserModel).filter(UserModel.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Không tìm thấy nhân sự")
    if actor.id == user.id and payload.status == "LOCKED":
        raise HTTPException(
            status_code=400, detail="Không thể tự khóa tài khoản đang đăng nhập"
        )

    if payload.role is not None:
        if payload.role.strip().upper() not in VALID_ROLES:
            raise HTTPException(
                status_code=400,
                detail="Vai trò không hợp lệ. Chỉ chấp nhận: ADMIN, MANAGER, PM, OPERATOR",
            )
        user.role = normalize_user_role(payload.role)
    if payload.assignedProjectId is not None:
        user.assigned_project_id = payload.assignedProjectId
    if payload.teamName is not None:
        user.team_name = payload.teamName
    if payload.dailyPageTarget is not None:
        user.daily_page_target = payload.dailyPageTarget
    if payload.status is not None:
        user.status = payload.status

    db.commit()
    db.refresh(user)
    return user


@router.put("/api/users/{user_id}/password")
def reset_user_password(
    user_id: str,
    payload: PasswordResetRequest,
    db: Session = Depends(get_db),
    _: UserModel = Depends(require_roles("ADMIN", "MANAGER")),
):
    user = db.query(UserModel).filter(UserModel.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Không tìm thấy nhân sự")
    user.password_hash = hash_password(payload.password)
    db.commit()
    return {"ok": True}


@router.delete("/api/users/{user_id}")
def delete_user(
    user_id: str,
    db: Session = Depends(get_db),
    actor: UserModel = Depends(require_roles("ADMIN", "MANAGER")),
):
    user = db.query(UserModel).filter(UserModel.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Không tìm thấy nhân sự")
    if actor.id == user.id:
        raise HTTPException(
            status_code=400, detail="Không thể xóa tài khoản đang đăng nhập"
        )
    db.delete(user)
    db.commit()
    return {"ok": True}