
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from database import Base


# ==========================================
# 1. ROLE MODEL
# ==========================================

class Role(Base):
    __tablename__ = "roles"

    id: Mapped[int] = mapped_column(
        Integer, primary_key=True, index=True
    )

    code: Mapped[str] = mapped_column(
        String(30), unique=True, index=True, nullable=False
    )

    name: Mapped[str] = mapped_column(
        String(100), nullable=False
    )

    is_active: Mapped[bool] = mapped_column(
        Boolean, default=True, nullable=False
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.utcnow, nullable=False
    )

    users: Mapped[list["User"]] = relationship(
        "User", back_populates="role_record"
    )


# ==========================================
# 2. USER MODEL
# ==========================================

class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(
        Integer, primary_key=True, index=True
    )

    full_name: Mapped[str] = mapped_column(
        String(150), nullable=False
    )

    email: Mapped[str] = mapped_column(
        String(255), unique=True, index=True, nullable=False
    )

    hashed_password: Mapped[str] = mapped_column(
        String(255), nullable=False
    )

    role: Mapped[str] = mapped_column(
        String(30), nullable=False
    )

    # Keep the legacy role string for compatibility with existing endpoints.
    # role_id is nullable so existing SQLite rows can be migrated safely.
    role_id: Mapped[int | None] = mapped_column(
        ForeignKey("roles.id"), nullable=True, index=True
    )

    role_record: Mapped["Role | None"] = relationship(
        "Role", back_populates="users"
    )

    branch_name: Mapped[str | None] = mapped_column(
        String(150), nullable=True
    )

    is_active: Mapped[bool] = mapped_column(
        Boolean, default=True, nullable=False
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.utcnow, nullable=False
    )


# ==========================================
# 3. BRANCH MODEL
# ==========================================

class Branch(Base):
    __tablename__ = "branches"

    id: Mapped[int] = mapped_column(
        Integer, primary_key=True, index=True
    )

    branch_code: Mapped[str] = mapped_column(
        String(30), unique=True, nullable=False
    )

    branch_name: Mapped[str] = mapped_column(
        String(150), nullable=False
    )

    location: Mapped[str | None] = mapped_column(
        String(200), nullable=True
    )

    meter_number: Mapped[str | None] = mapped_column(
        String(100), nullable=True
    )

    usc_number: Mapped[str | None] = mapped_column(
        String(100), nullable=True
    )

    can_number: Mapped[str | None] = mapped_column(
    String(100), nullable=True
    )

    phone_number: Mapped[str | None] = mapped_column(
        String(30), nullable=True
    )

    address: Mapped[str | None] = mapped_column(
        String(500), nullable=True
    )

    is_active: Mapped[bool] = mapped_column(
        Boolean, default=True, nullable=False
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.utcnow, nullable=False
    )

    submissions: Mapped[list["UtilitySubmission"]] = relationship(
        "UtilitySubmission",
        back_populates="branch"
    )


# ==========================================
# 4. UTILITY SUBMISSION MODEL
# ==========================================

class UtilitySubmission(Base):
    __tablename__ = "utility_submissions"

    __table_args__ = (
        UniqueConstraint(
            "branch_id",
            "utility_type",
            "month",
            "year",
            name="uq_branch_utility_month_year"
        ),

        CheckConstraint(
            "month >= 1 AND month <= 12",
            name="ck_submission_month"
        ),

        CheckConstraint(
            "year >= 2000 AND year <= 2100",
            name="ck_submission_year"
        ),

        CheckConstraint(
            "amount >= 0",
            name="ck_submission_amount"
        ),

        CheckConstraint(
            """
            (previous_reading IS NULL OR previous_reading >= 0)
            AND
            (current_reading IS NULL OR current_reading >= 0)
            AND
            (total_units IS NULL OR total_units >= 0)
            AND
            (number_of_days IS NULL OR number_of_days > 0)
            """,
            name="ck_submission_readings"
        ),

        CheckConstraint(
            """
            status IN (
                'Pending',
                'Approved',
                'Rejected',
                'Pending Verification',
                'Returned for Correction',
                'Approved for Payment',
                'Payment Initiated',
                'Paid'
            )
            """,
            name="ck_submission_status"
        ),

        Index(
            "ix_submission_status_year_month",
            "status",
            "year",
            "month"
        ),
    )

    id: Mapped[int] = mapped_column(
        Integer, primary_key=True, index=True
    )

    submission_code: Mapped[str] = mapped_column(
        String(40), unique=True, nullable=False
    )

    branch_id: Mapped[int] = mapped_column(
        ForeignKey("branches.id", ondelete="RESTRICT"),
        nullable=False
    )

    utility_type: Mapped[str] = mapped_column(
        String(50), nullable=False
    )

    month: Mapped[int] = mapped_column(
        Integer, nullable=False
    )

    year: Mapped[int] = mapped_column(
        Integer, nullable=False
    )

    amount: Mapped[Decimal] = mapped_column(
        Numeric(12, 2), nullable=False
    )

    previous_reading: Mapped[Decimal | None] = mapped_column(
        Numeric(12, 2), nullable=True
    )

    current_reading: Mapped[Decimal | None] = mapped_column(
        Numeric(12, 2), nullable=True
    )

    total_units: Mapped[Decimal | None] = mapped_column(
        Numeric(12, 2), nullable=True
    )

    number_of_days: Mapped[int | None] = mapped_column(
        Integer, nullable=True
    )

    due_date: Mapped[date | None] = mapped_column(
        Date, nullable=True
    )

    status: Mapped[str] = mapped_column(
        String(40),
        default="Pending Verification",
        nullable=False
    )

    submitted_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.utcnow, nullable=False
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=datetime.utcnow,
        onupdate=datetime.utcnow,
        nullable=False
    )

    branch: Mapped["Branch"] = relationship(
        "Branch",
        back_populates="submissions"
    )

    documents: Mapped[list["Document"]] = relationship(
        "Document",
        back_populates="submission",
        cascade="all, delete-orphan"
    )

    approval_history: Mapped[list["ApprovalHistory"]] = relationship(
        "ApprovalHistory",
        back_populates="submission",
        cascade="all, delete-orphan"
    )

    payment_record: Mapped["PaymentRecord | None"] = relationship(
        "PaymentRecord",
        back_populates="submission",
        cascade="all, delete-orphan",
        uselist=False
    )


# ==========================================
# 5. DOCUMENT MODEL
# ==========================================

class Document(Base):
    __tablename__ = "documents"

    __table_args__ = (
        CheckConstraint(
    "document_type IN ('Bill', 'Bank Statement', 'Payment Receipt')",
    name="ck_document_type"
),
    )

    id: Mapped[int] = mapped_column(
        Integer, primary_key=True, index=True
    )

    submission_id: Mapped[int] = mapped_column(
        ForeignKey("utility_submissions.id", ondelete="CASCADE"),
        nullable=False
    )

    document_type: Mapped[str] = mapped_column(
        String(30), nullable=False
    )

    original_filename: Mapped[str] = mapped_column(
        String(255), nullable=False
    )

    stored_filename: Mapped[str] = mapped_column(
        String(255), unique=True, nullable=False
    )

    file_path: Mapped[str] = mapped_column(
        String(500), nullable=False
    )

    content_type: Mapped[str | None] = mapped_column(
        String(100), nullable=True
    )

    file_size: Mapped[int] = mapped_column(
        Integer, nullable=False
    )

    uploaded_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.utcnow, nullable=False
    )

    submission: Mapped["UtilitySubmission"] = relationship(
        "UtilitySubmission",
        back_populates="documents"
    )


# ==========================================
# 6. APPROVAL HISTORY MODEL
# ==========================================

class ApprovalHistory(Base):
    __tablename__ = "approval_history"

    __table_args__ = (
        CheckConstraint(
            """
            action IN (
                'Approved',
                'Rejected',
                'Returned for Correction',
                'Resubmitted'
            )
            """,
            name="ck_approval_action"
        ),
    )

    id: Mapped[int] = mapped_column(
        Integer, primary_key=True, index=True
    )

    submission_id: Mapped[int] = mapped_column(
        ForeignKey("utility_submissions.id", ondelete="CASCADE"),
        nullable=False
    )

    action: Mapped[str] = mapped_column(
        String(40), nullable=False
    )

    reviewer_name: Mapped[str] = mapped_column(
        String(150), nullable=False
    )

    note: Mapped[str | None] = mapped_column(
        String(500), nullable=True
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.utcnow, nullable=False
    )

    submission: Mapped["UtilitySubmission"] = relationship(
        "UtilitySubmission",
        back_populates="approval_history"
    )


# ==========================================
# 7. PAYMENT RECORD MODEL
# ==========================================

class PaymentRecord(Base):
    __tablename__ = "payment_records"

    __table_args__ = (
        UniqueConstraint(
            "submission_id",
            name="uq_payment_submission"
        ),
    )

    id: Mapped[int] = mapped_column(
        Integer, primary_key=True, index=True
    )

    submission_id: Mapped[int] = mapped_column(
        ForeignKey("utility_submissions.id", ondelete="CASCADE"),
        nullable=False
    )

    initiated_by: Mapped[str] = mapped_column(
        String(150), nullable=False
    )

    transaction_reference: Mapped[str | None] = mapped_column(
        String(150), nullable=True
    )

    initiated_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False
    )

    paid_at: Mapped[datetime | None] = mapped_column(
        DateTime, nullable=True
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.utcnow, nullable=False
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=datetime.utcnow,
        onupdate=datetime.utcnow,
        nullable=False
    )

    submission: Mapped["UtilitySubmission"] = relationship(
        "UtilitySubmission",
        back_populates="payment_record"
    )
