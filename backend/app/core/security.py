import hashlib
import hmac
import re
from datetime import datetime, timedelta, timezone
from typing import Callable

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from passlib.context import CryptContext
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.models.entities import UserModel

PASSWORD_CONTEXT = CryptContext(
    schemes=["bcrypt_sha256", "bcrypt"],
    deprecated="auto",
)
bearer_scheme = HTTPBearer(auto_error=False)


def hash_password(raw_password: str) -> str:
    return PASSWORD_CONTEXT.hash(raw_password)


def verify_password(raw_password: str, hashed: str) -> bool:
    if re.fullmatch(r"[a-f0-9]{64}", hashed):
        legacy_hash = hashlib.sha256(
            f"{settings.SECRET_KEY}:{raw_password}".encode("utf-8")
        ).hexdigest()
        return hmac.compare_digest(legacy_hash, hashed)
    return PASSWORD_CONTEXT.verify(raw_password, hashed)


def password_needs_rehash(hashed: str) -> bool:
    if re.fullmatch(r"[a-f0-9]{64}", hashed):
        return True
    return PASSWORD_CONTEXT.needs_update(hashed)


def create_access_token(user_id: str, username: str, role: str) -> str:
    expires_at = datetime.now(timezone.utc) + timedelta(
        minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES
    )
    payload = {
        "sub": user_id,
        "username": username,
        "role": role,
        "exp": expires_at,
    }
    return jwt.encode(payload, settings.SECRET_KEY, algorithm="HS256")


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> UserModel:
    unauthorized = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Vui lòng đăng nhập để tiếp tục",
        headers={"WWW-Authenticate": "Bearer"},
    )
    if credentials is None:
        raise unauthorized

    try:
        payload = jwt.decode(
            credentials.credentials,
            settings.SECRET_KEY,
            algorithms=["HS256"],
        )
        user_id = payload.get("sub")
        if not isinstance(user_id, str) or not user_id:
            raise unauthorized
    except JWTError as exc:
        raise unauthorized from exc

    user = db.query(UserModel).filter(UserModel.id == user_id).first()
    if not user or user.status != "ACTIVE":
        raise unauthorized
    return user


def require_roles(*roles: str) -> Callable:
    def role_dependency(user: UserModel = Depends(get_current_user)) -> UserModel:
        if user.role not in roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Bạn không có quyền thực hiện thao tác này",
            )
        return user

    return role_dependency


def require_project_access(user: UserModel, project_id: str) -> None:
    if user.role in {"ADMIN", "MANAGER"}:
        return
    if user.assigned_project_id != project_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Bạn không được phân công vào dự án này",
        )
