from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    model_validator,
)


# ==========================================
# COMMON TYPES
# ==========================================

UserRole = Literal[
    "admin",
    "branch",
    "verifier",
    "payment",
    "accounts",  # Legacy compatibility
]

UtilityType = Literal["Electricity", "Water"]

SubmissionStatus = Literal[
    "Pending",
    "Approved",
    "Rejected",
    "Pending Verification",
    "Returned for Correction",
    "Approved for Payment",
    "Payment Initiated",
    "Paid",
]


# ==========================================
# 1. LOGIN SCHEMAS
# ==========================================

class LoginRequest(BaseModel):
    email: str = Field(min_length=5, max_length=255)
    password: str = Field(min_length=1, max_length=128)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"

    user_id: int
    full_name: str
    email: str
    role: UserRole
    branch_name: str | None = None


# ==========================================
# 2. USER MANAGEMENT SCHEMAS
# ==========================================

class UserCreate(BaseModel):
    full_name: str = Field(min_length=2, max_length=150)
    email: str = Field(min_length=5, max_length=255)
    password: str = Field(min_length=8, max_length=128)

    role: Literal[
        "branch",
        "verifier",
        "payment",
        "accounts",
    ]

    branch_name: str | None = Field(
        default=None,
        max_length=150
    )


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    email: str
    role: str
    branch_name: str | None
    is_active: bool
    created_at: datetime


# ==========================================
# 3. BRANCH MANAGEMENT SCHEMAS
# ==========================================

class BranchCreate(BaseModel):
    branch_code: str = Field(min_length=2, max_length=30)
    branch_name: str = Field(min_length=2, max_length=150)

    location: str | None = Field(
        default=None,
        max_length=200
    )

    meter_number: str | None = Field(
        default=None,
        max_length=100
    )

    usc_number: str | None = Field(
        default=None,
        max_length=100
    )

    can_number: str | None = Field(
        default=None,
        max_length=100
    )

    phone_number: str | None = Field(
        default=None,
        max_length=30
    )

    address: str | None = Field(
        default=None,
        max_length=500
    )


class BranchUpdate(BaseModel):
    branch_code: str | None = Field(
        default=None,
        min_length=2,
        max_length=30
    )

    branch_name: str | None = Field(
        default=None,
        min_length=2,
        max_length=150
    )

    location: str | None = Field(
        default=None,
        max_length=200
    )

    meter_number: str | None = Field(
        default=None,
        max_length=100
    )

    usc_number: str | None = Field(
        default=None,
        max_length=100
    )

    can_number: str | None = Field(
        default=None,
        max_length=100
    )

    phone_number: str | None = Field(
        default=None,
        max_length=30
    )

    address: str | None = Field(
        default=None,
        max_length=500
    )

    is_active: bool | None = None


class BranchResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    branch_code: str
    branch_name: str
    location: str | None
    meter_number: str | None
    usc_number: str | None
    can_number: str | None
    phone_number: str | None
    address: str | None
    is_active: bool
    created_at: datetime


# ==========================================
# 4. UTILITY SUBMISSION SCHEMAS
# ==========================================

class SubmissionCreate(BaseModel):
    branch_id: int = Field(gt=0)

    utility_type: UtilityType

    month: int = Field(ge=1, le=12)
    year: int = Field(ge=2000, le=2100)

    amount: Decimal = Field(ge=0, max_digits=12, decimal_places=2)

    previous_reading: Decimal = Field(
        ge=0,
        max_digits=12,
        decimal_places=2
    )

    current_reading: Decimal = Field(
        ge=0,
        max_digits=12,
        decimal_places=2
    )

    total_units: Decimal = Field(
        ge=0,
        max_digits=12,
        decimal_places=2
    )

    number_of_days: int = Field(gt=0)

    @model_validator(mode="after")
    def validate_readings(self):
        if self.current_reading < self.previous_reading:
            raise ValueError(
                "Current reading cannot be less than previous reading."
            )

        expected_units = (
            self.current_reading - self.previous_reading
        )

        if self.total_units != expected_units:
            raise ValueError(
                "Total units must equal current reading minus previous reading."
            )

        return self


class SubmissionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    submission_code: str
    branch_id: int
    utility_type: str
    month: int
    year: int
    amount: Decimal

    previous_reading: Decimal | None
    current_reading: Decimal | None
    total_units: Decimal | None
    number_of_days: int | None

    status: str
    submitted_at: datetime
    updated_at: datetime


# ==========================================
# 5. VERIFICATION / APPROVAL SCHEMAS
# ==========================================

class ApprovalRequest(BaseModel):
    # Approved and Rejected are retained for the
    # existing endpoint's backward compatibility.
    action: Literal[
        "Approved",
        "Rejected",
        "Returned for Correction",
    ]

    reviewer_name: str = Field(
        min_length=2,
        max_length=150
    )

    note: str | None = Field(
        default=None,
        max_length=1000
    )

    @model_validator(mode="after")
    def validate_review_note(self):
        if self.action in (
            "Rejected",
            "Returned for Correction",
        ):
            if not self.note or not self.note.strip():
                raise ValueError(
                    "A reason is required for returning or rejecting a submission."
                )

        return self


class ApprovalHistoryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    submission_id: int
    action: str
    reviewer_name: str
    note: str | None
    created_at: datetime


class ResubmissionRequest(BaseModel):
    reviewer_name: str = Field(
        min_length=2,
        max_length=150
    )

    note: str | None = Field(
        default=None,
        max_length=1000
    )


# ==========================================
# 6. DOCUMENT SCHEMAS
# ==========================================

class DocumentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    submission_id: int
    document_type: str
    original_filename: str
    stored_filename: str
    file_path: str
    content_type: str | None
    file_size: int
    uploaded_at: datetime


# ==========================================
# 7. PAYMENT SCHEMAS
# ==========================================

class PaymentInitiateRequest(BaseModel):
    initiated_by: str = Field(
        min_length=2,
        max_length=150
    )


class PaymentCompleteRequest(BaseModel):
    transaction_reference: str = Field(
        min_length=2,
        max_length=150
    )


class PaymentRecordResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    submission_id: int
    initiated_by: str
    transaction_reference: str | None
    initiated_at: datetime
    paid_at: datetime | None
    created_at: datetime
    updated_at: datetime