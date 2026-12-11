"""Create model tables that are missing from the configured database.

Revision ID: 8d3c1a7f2b90
Revises: 27ee84564fe0
"""
from typing import Sequence, Union

from alembic import op

from app.core.database import Base
import app.models.entities  # noqa: F401

revision: str = "8d3c1a7f2b90"
down_revision: Union[str, None] = "27ee84564fe0"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    Base.metadata.create_all(bind=op.get_bind(), checkfirst=True)


def downgrade() -> None:
    # Tables may have existed before this repair migration, so dropping them is unsafe.
    pass
