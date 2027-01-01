
import uuid
from pathlib import Path
from decimal import Decimal
from contextlib import asynccontextmanager
from datetime import date, datetime, timezone

import jwt
from fastapi import (
    FastAPI, Depends, HTTPException, Query, UploadFile,
    File, Form, Body
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError

from database import get_db, engine
import models
from schemas import (
    LoginRequest, UserCreate, BranchCreate, BranchUpdate,
    BranchResponse, ApprovalRequest
)
from security import (
    hash_password, verify_password,
    create_access_token, decode_access_token
)


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


# ==========================================================
# CONFIGURATION
# ==========================================================

BASE_DIR = Path(__file__).resolve().parent
UPLOAD_DIR = BASE_DIR / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

MAX_FILE_SIZE = 10 * 1024 * 1024
ALLOWED_EXTENSIONS = {".pdf", ".png", ".jpg", ".jpeg"}
ALLOWED_UTILITIES = {"Electricity", "Water"}

ALLOWED_STATUSES = {
    "Pending", "Approved", "Rejected",
    "Pending Verification", "Returned for Correction",
    "Approved for Payment", "Payment Initiated", "Paid"
}

security_scheme = HTTPBearer(auto_error=False)


def initialize_role_data():
    """Create roles and safely link existing users to database roles."""

    models.Base.metadata.create_all(bind=engine)

    with engine.begin() as connection:
        submission_columns = connection.exec_driver_sql(
            "PRAGMA table_info(utility_submissions)"
        ).fetchall()

        if not any(column[1] == "due_date" for column in submission_columns):
            connection.exec_driver_sql(
                "ALTER TABLE utility_submissions ADD COLUMN due_date DATE"
            )

        user_columns = connection.exec_driver_sql(
            "PRAGMA table_info(users)"
        ).fetchall()

        has_role_id = any(column[1] == "role_id" for column in user_columns)

        if not has_role_id:
            connection.exec_driver_sql(
                "ALTER TABLE users ADD COLUMN role_id INTEGER "
                "REFERENCES roles(id)"
            )

        standard_roles = [("superadmin", "SuperAdmin"),
        ("admin", "Admin"),
        ("branch", "Branch Accountant"),
        ("verifier", "Verifier"),
        ("payment", "Payment Initiator"),
    ]

        for code, name in standard_roles:
            connection.execute(
                text("""
                    INSERT OR IGNORE INTO roles
                        (code, name, is_active, created_at)
                    VALUES (:code, :name, 1, :created_at)
                """),
                {
                    "code": code,
                    "name": name,
                    "created_at": datetime.utcnow()
                }
            )

        existing_role_codes = connection.execute(
            text("SELECT DISTINCT role FROM users WHERE role IS NOT NULL")
        ).fetchall()

        known_names = dict(standard_roles)

        for row in existing_role_codes:
            code = str(row[0]).strip().lower()

            if not code:
                continue

            name = known_names.get(
                code,
                "Legacy Accounts" if code == "accounts"
                else code.replace("_", " ").title()
            )

            connection.execute(
                text("""
                    INSERT OR IGNORE INTO roles
                        (code, name, is_active, created_at)
                    VALUES (:code, :name, 1, :created_at)
                """),
                {
                    "code": code,
                    "name": name,
                    "created_at": datetime.utcnow()
                }
            )

        connection.execute(text("""
            UPDATE users
            SET role_id = (
                SELECT roles.id
                FROM roles
                WHERE roles.code = lower(trim(users.role))
            )
            WHERE role_id IS NULL
        """))


@asynccontextmanager
async def lifespan(app: FastAPI):
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    initialize_role_data()
    yield


app = FastAPI(
    title="MS UTILITIES Track API",
    description="Centralized utility bill, verification and payment management system.",
    version="2.0.0",
    lifespan=lifespan
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        # Vite can be opened from any host on the local network.
        # The explicit local origins above remain available for normal development.
    ],
    allow_origin_regex=r"https?://(?:localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[0-1])\.\d+\.\d+):5173",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"]
)


# ==========================================================
# REQUEST MODELS
# ==========================================================

class BranchStatusUpdate(BaseModel):
    is_active: bool


class PaymentInitiationBody(BaseModel):
    note: str | None = Field(default=None, max_length=500)


class PaymentCompletionBody(BaseModel):
    transaction_reference: str = Field(min_length=2, max_length=150)


class UserCreatePayload(BaseModel):
    full_name: str = Field(min_length=2, max_length=150)
    email: str = Field(min_length=5, max_length=255)
    password: str = Field(min_length=8, max_length=128)
    role: str = Field(min_length=2, max_length=30)
    branch_name: str | None = Field(default=None, max_length=150)


# ==========================================================
# COMMON HELPERS
# ==========================================================

def utc_now():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def get_branch_or_404(branch_id: int, db: Session):
    branch = db.query(models.Branch).filter(
        models.Branch.id == branch_id
    ).first()

    if not branch:
        raise HTTPException(404, "Branch not found.")

    return branch


def get_submission_or_404(submission_id: int, db: Session):
    submission = db.query(models.UtilitySubmission).filter(
        models.UtilitySubmission.id == submission_id
    ).first()

    if not submission:
        raise HTTPException(404, "Utility submission not found.")

    return submission


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(security_scheme),
    db: Session = Depends(get_db)
):
    if not credentials:
        raise HTTPException(
            401,
            "Authentication required.",
            headers={"WWW-Authenticate": "Bearer"}
        )

    try:
        payload = decode_access_token(credentials.credentials)
        user_id = int(payload.get("sub"))
    except (jwt.InvalidTokenError, ValueError, TypeError):
        raise HTTPException(
            401,
            "Invalid or expired authentication token.",
            headers={"WWW-Authenticate": "Bearer"}
        )

    user = db.query(models.User).filter(
        models.User.id == user_id
    ).first()

    if not user or not user.is_active:
        raise HTTPException(401, "User account is inactive or does not exist.")

    if not user.role_record or not user.role_record.is_active:
        raise HTTPException(403, "This account has no active database role assigned.")

    user.role = user.role_record.code
    return user


def require_roles(*allowed_roles):
    def role_dependency(current_user=Depends(get_current_user)):
        if current_user.role == "superadmin" and "admin" in allowed_roles:
            return current_user

        if current_user.role not in allowed_roles:
            raise HTTPException(
                403,
                "You do not have permission to perform this action."
            )

        return current_user

    return role_dependency

def verify_branch_access(user, branch):
    if user.role == "admin":
        return

    if user.role != "branch":
        raise HTTPException(
            403,
            "Only the assigned branch accountant can access this branch."
        )

    if (
        not user.branch_name
        or user.branch_name.strip().lower()
        != branch.branch_name.strip().lower()
    ):
        raise HTTPException(403, "You are not assigned to this branch.")


def verify_submission_branch_access(user, submission):
    verify_branch_access(user, submission.branch)


def submission_to_dict(submission):
    payment = submission.payment_record

    return {
        "id": submission.id,
        "submission_code": submission.submission_code,
        "branch_id": submission.branch_id,
        "branch_name": submission.branch.branch_name if submission.branch else None,
        "branch_code": submission.branch.branch_code if submission.branch else None,
        "usc_number": submission.branch.usc_number if submission.branch else None,
        "can_number": submission.branch.can_number if submission.branch else None,
        "meter_number": submission.branch.meter_number if submission.branch else None,
        "utility_type": submission.utility_type,
        "month": submission.month,
        "year": submission.year,
        "amount": float(submission.amount or 0),
        "previous_reading": submission.previous_reading,
        "current_reading": submission.current_reading,
        "total_units": submission.total_units,
        "number_of_days": submission.number_of_days,
        "due_date": submission.due_date.isoformat() if submission.due_date else None,
        "status": submission.status,
        "submitted_at": submission.submitted_at.isoformat() if submission.submitted_at else None,
        "updated_at": submission.updated_at.isoformat() if submission.updated_at else None,
        "payment": {
            "id": payment.id,
            "initiated_by": payment.initiated_by,
            "transaction_reference": payment.transaction_reference,
            "initiated_at": payment.initiated_at.isoformat() if payment.initiated_at else None,
            "paid_at": payment.paid_at.isoformat() if payment.paid_at else None
        } if payment else None,
        "documents": [
            {
                "id": document.id,
                "document_type": document.document_type,
                "original_filename": document.original_filename,
                "content_type": document.content_type,
                "file_size": document.file_size,
                "uploaded_at": document.uploaded_at.isoformat() if document.uploaded_at else None,
                "download_url": f"/api/documents/{document.id}/download"
            }
            for document in submission.documents
        ]
    }


async def validate_and_save_file(upload: UploadFile):
    if not upload.filename:
        raise HTTPException(400, "Uploaded file must have a filename.")

    extension = Path(upload.filename).suffix.lower()

    if extension not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            400,
            "Only PDF, PNG, JPG and JPEG files are allowed."
        )

    content = await upload.read(MAX_FILE_SIZE + 1)

    if not content:
        raise HTTPException(400, "Uploaded file is empty.")

    if len(content) > MAX_FILE_SIZE:
        raise HTTPException(413, "File size cannot exceed 10 MB.")

    stored_filename = f"{uuid.uuid4().hex}{extension}"
    file_path = UPLOAD_DIR / stored_filename
    file_path.write_bytes(content)

    return {
        "original_filename": Path(upload.filename).name,
        "stored_filename": stored_filename,
        "file_path": str(file_path),
        "content_type": upload.content_type or "application/octet-stream",
        "file_size": len(content)
    }


def create_document(db, submission_id, file_data, document_type="Bill"):
    document = models.Document(
        submission_id=submission_id,
        document_type=document_type,
        original_filename=file_data["original_filename"],
        stored_filename=file_data["stored_filename"],
        file_path=file_data["file_path"],
        content_type=file_data["content_type"],
        file_size=file_data["file_size"]
    )
    db.add(document)
    return document


def create_history(db, submission_id, action, reviewer_name, note=None):
    history = models.ApprovalHistory(
        submission_id=submission_id,
        action=action,
        reviewer_name=reviewer_name,
        note=note[:500] if note else None
    )
    db.add(history)
    return history


def validate_readings(previous_reading, current_reading, total_units, number_of_days):
    if previous_reading < 0 or current_reading < 0:
        raise HTTPException(400, "Meter readings cannot be negative.")

    if current_reading < previous_reading:
        raise HTTPException(400, "Current reading cannot be less than previous reading.")

    if total_units != current_reading - previous_reading:
        raise HTTPException(
            400,
            "Total units must equal current reading minus previous reading."
        )

    if number_of_days < 1 or number_of_days > 366:
        raise HTTPException(400, "Number of days must be between 1 and 366.")


def validate_submission_details(
    utility_type, month, year, amount,
    previous_reading, current_reading, total_units, number_of_days
):
    utility_type = utility_type.strip().title()

    if utility_type not in ALLOWED_UTILITIES:
        raise HTTPException(400, "Only Electricity and Water submissions are allowed.")

    if month < 1 or month > 12:
        raise HTTPException(400, "Month must be between 1 and 12.")

    if year < 2000 or year > 2100:
        raise HTTPException(400, "Please enter a valid billing year.")

    if not amount.is_finite() or amount < 0:
        raise HTTPException(400, "Amount must be a valid non-negative number.")

    validate_readings(
        previous_reading, current_reading,
        total_units, number_of_days
    )

    return utility_type


def get_submission_list_query(db, user):
    query = db.query(models.UtilitySubmission)

    if user.role == "branch":
        if not user.branch_name:
            raise HTTPException(403, "No branch is assigned to this account.")

        query = query.join(models.Branch).filter(
            models.Branch.branch_name == user.branch_name
        )

    return query


# ==========================================================
# HOME AND HEALTH
# ==========================================================

@app.get("/")
def home():
    return {
        "message": "Welcome to MS UTILITIES Track API",
        "status": "running",
        "version": "2.0.0"
    }


@app.get("/api/health")
def health_check():
    return {
        "status": "healthy",
        "database": "connected",
        "application": "MS UTILITIES Track"
    }


# ==========================================================
# DATABASE-BACKED LOGIN ROLES
# ==========================================================

@app.get("/api/roles")
def get_roles(db: Session = Depends(get_db)):
    public_role_codes = ["admin", "branch", "verifier", "payment"]

    roles = db.query(models.Role).filter(
        models.Role.code.in_(public_role_codes),
        models.Role.is_active.is_(True)
    ).all()

    order = {code: index for index, code in enumerate(public_role_codes)}
    roles.sort(key=lambda role: order.get(role.code, 99))

    return {
        "total": len(roles),
        "roles": [
            {"id": role.id, "code": role.code, "name": role.name}
            for role in roles
        ]
    }


# ==========================================================
# AUTHENTICATION
# ==========================================================

@app.post("/api/auth/login")
def login(login_data: LoginRequest, db: Session = Depends(get_db)):
    email = login_data.email.strip().lower()

    user = db.query(models.User).filter(
        models.User.email == email
    ).first()

    if not user or not verify_password(login_data.password, user.hashed_password):
        raise HTTPException(401, "Incorrect email or password.")

    if not user.is_active:
        raise HTTPException(403, "This account has been deactivated.")

    if not user.role_record or not user.role_record.is_active:
        raise HTTPException(403, "This account has no active database role assigned.")

    return {
        "access_token": create_access_token(user.id),
        "token_type": "bearer",
        "user": {
            "id": user.id,
            "full_name": user.full_name,
            "email": user.email,
            "role": user.role_record.code,
            "branch_name": user.branch_name
        }
    }


@app.get("/api/auth/me")
def get_logged_in_user(current_user=Depends(get_current_user)):
    return {
        "id": current_user.id,
        "full_name": current_user.full_name,
        "email": current_user.email,
        "role": current_user.role,
        "branch_name": current_user.branch_name,
        "is_active": current_user.is_active
    }


@app.post("/api/auth/change-password")
def change_password(
    password_data: ChangePasswordRequest,
    current_user=Depends(get_current_user),
    db: Session = Depends(get_db)
):
    if not verify_password(
        password_data.current_password,
        current_user.hashed_password
    ):
        raise HTTPException(
            status_code=400,
            detail="Your current password is incorrect."
        )

    if password_data.current_password == password_data.new_password:
        raise HTTPException(
            status_code=400,
            detail="Your new password must be different from your current password."
        )

    current_user.hashed_password = hash_password(
        password_data.new_password
    )

    db.commit()

    return {
        "message": "Password changed successfully."
    }


# ==========================================================
# ADMIN - USER MANAGEMENT
# ==========================================================

@app.post("/api/users", status_code=201)
def create_user(
    user_data: UserCreatePayload,
    db: Session = Depends(get_db),
    current_user=Depends(require_roles("admin"))
):
    email = user_data.email.strip().lower()

    existing_user = db.query(models.User).filter(
        models.User.email == email
    ).first()

    if existing_user:
        raise HTTPException(
            status_code=409,
            detail="An account with this email already exists."
        )

    role = user_data.role.strip().lower()

    # The existing administrator is the ONLY administrator.
    # No second administrator can be created through this endpoint.
    if role == "admin":
        raise HTTPException(
            status_code=403,
            detail="Only one Admin account is permitted."
        )

    # Only these three account types can be created by Admin.
    allowed_roles = {"branch", "verifier", "payment"}

    if role not in allowed_roles:
        raise HTTPException(
            status_code=400,
            detail="Invalid user role. Admin can create Branch Accountant, Verifier or Payment Initiator accounts."
        )

    role_record = db.query(models.Role).filter(
        models.Role.code == role,
        models.Role.is_active.is_(True)
    ).first()

    if not role_record:
        raise HTTPException(
            status_code=400,
            detail="The selected role is not available."
        )

    branch_name = user_data.branch_name

    if role == "branch":
        if not branch_name or not branch_name.strip():
            raise HTTPException(
                status_code=400,
                detail="A branch accountant must be assigned to a branch."
            )

        branch = db.query(models.Branch).filter(
            models.Branch.branch_name == branch_name.strip()
        ).first()

        if not branch:
            raise HTTPException(
                status_code=404,
                detail="The assigned branch does not exist."
            )

        if not branch.is_active:
            raise HTTPException(
                status_code=400,
                detail="Cannot assign a user to an inactive branch."
            )

        branch_name = branch.branch_name

    else:
        branch_name = None

    new_user = models.User(
        full_name=user_data.full_name.strip(),
        email=email,
        hashed_password=hash_password(user_data.password),
        role=role,
        role_id=role_record.id,
        role_record=role_record,
        branch_name=branch_name,
        is_active=True
    )

    try:
        db.add(new_user)
        db.commit()
        db.refresh(new_user)

    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="Unable to create this user. Check for duplicate information."
        )

    return {
        "message": "User account created successfully.",
        "user": {
            "id": new_user.id,
            "full_name": new_user.full_name,
            "email": new_user.email,
            "role": new_user.role_record.code,
            "branch_name": new_user.branch_name,
            "is_active": new_user.is_active
        }
    }


@app.get("/api/users")
def get_users(
    db: Session = Depends(get_db),
    current_user=Depends(require_roles("admin"))
):
    users = db.query(models.User).order_by(
        models.User.full_name.asc()
    ).all()

    return {
        "total": len(users),
        "users": [
            {
                "id": user.id,
                "full_name": user.full_name,
                "email": user.email,
                "role": user.role_record.code if user.role_record else user.role,
                "branch_name": user.branch_name,
                "is_active": user.is_active,
                "created_at": user.created_at.isoformat() if user.created_at else None
            }
            for user in users
        ]
    }


@app.patch("/api/users/{user_id}/password")
def admin_reset_user_password(
    user_id: int,
    new_password: str = Body(..., embed=True),
    db: Session = Depends(get_db),
    current_user=Depends(require_roles("admin"))
):
    if len(new_password) < 8 or len(new_password) > 128:
        raise HTTPException(
            400,
            "The new password must be between 8 and 128 characters."
        )

    user = db.query(models.User).filter(
        models.User.id == user_id
    ).first()

    if not user:
        raise HTTPException(404, "User not found.")

    if user.role_record and user.role_record.code == "admin":
        raise HTTPException(
            403,
            "Administrator passwords cannot be reset through this endpoint."
        )

    user.hashed_password = hash_password(new_password)

    db.commit()

    return {
        "message": "User password reset successfully.",
        "user_id": user.id
    }

@app.patch("/api/users/{user_id}/status")
def update_user_status(
    user_id: int,
    is_active: bool = Body(..., embed=True),
    db: Session = Depends(get_db),
    current_user=Depends(require_roles("admin"))
):
    user = db.query(models.User).filter(
        models.User.id == user_id
    ).first()

    if not user:
        raise HTTPException(404, "User not found.")

    if user.id == current_user.id and not is_active:
        raise HTTPException(
            400,
            "You cannot deactivate your own administrator account."
        )

    user.is_active = is_active
    db.commit()
    db.refresh(user)

    return {
        "message": "User status updated successfully.",
        "user_id": user.id,
        "is_active": user.is_active
    }


# ==========================================================
# ADMIN - BRANCH MANAGEMENT
# ==========================================================

@app.post("/api/branches", response_model=BranchResponse, status_code=201)
def create_branch(
    branch_data: BranchCreate,
    db: Session = Depends(get_db),
    current_user=Depends(require_roles("admin"))
):
    data = branch_data.model_dump(exclude_unset=True)
    data["branch_code"] = data["branch_code"].strip().upper()
    data["branch_name"] = data["branch_name"].strip()

    for field in [
        "location", "meter_number", "usc_number",
        "can_number", "phone_number", "address"
    ]:
        if isinstance(data.get(field), str):
            data[field] = data[field].strip() or None

    branch = models.Branch(**data, is_active=True)

    try:
        db.add(branch)
        db.commit()
        db.refresh(branch)
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "A branch with this branch code already exists.")

    return branch


@app.get("/api/branches", response_model=list[BranchResponse])
def get_branches(
    search: str | None = Query(default=None),
    is_active: bool | None = Query(default=None),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user)
):
    query = db.query(models.Branch)

    if current_user.role == "branch":
        query = query.filter(models.Branch.branch_name == current_user.branch_name)
    elif current_user.role not in {"admin", "verifier", "payment", "accounts"}:
        raise HTTPException(403, "You cannot view branch information.")

    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.filter(
            models.Branch.branch_name.ilike(term) |
            models.Branch.branch_code.ilike(term) |
            models.Branch.location.ilike(term) |
            models.Branch.usc_number.ilike(term) |
            models.Branch.can_number.ilike(term)
        )

    if is_active is not None:
        query = query.filter(models.Branch.is_active == is_active)

    return query.order_by(
        models.Branch.branch_name.asc()
    ).offset(skip).limit(limit).all()


@app.get("/api/branches/{branch_id}", response_model=BranchResponse)
def get_branch(
    branch_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user)
):
    branch = get_branch_or_404(branch_id, db)
    verify_branch_access(current_user, branch)

    if current_user.role not in {"admin", "branch", "verifier", "payment", "accounts"}:
        raise HTTPException(403, "Access denied.")

    return branch


@app.put("/api/branches/{branch_id}", response_model=BranchResponse)
def update_branch(
    branch_id: int,
    branch_data: BranchUpdate,
    db: Session = Depends(get_db),
    current_user=Depends(require_roles("admin"))
):
    branch = get_branch_or_404(branch_id, db)
    updates = branch_data.model_dump(exclude_unset=True)

    if not updates:
        raise HTTPException(400, "Please provide at least one field to update.")

    for field, value in updates.items():
        if isinstance(value, str):
            value = value.strip() or None
        if field == "branch_code" and value:
            value = value.upper()
        setattr(branch, field, value)

    try:
        db.commit()
        db.refresh(branch)
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "That branch code is already being used.")

    return branch


@app.patch("/api/branches/{branch_id}/status")
def update_branch_status(
    branch_id: int,
    status_data: BranchStatusUpdate,
    db: Session = Depends(get_db),
    current_user=Depends(require_roles("admin"))
):
    branch = get_branch_or_404(branch_id, db)
    branch.is_active = status_data.is_active
    db.commit()
    db.refresh(branch)

    return {
        "message": "Branch status updated successfully.",
        "branch": {
            "id": branch.id,
            "branch_name": branch.branch_name,
            "is_active": branch.is_active
        }
    }


@app.get("/api/branches/{branch_id}/summary")
def get_branch_summary(
    branch_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user)
):
    branch = get_branch_or_404(branch_id, db)
    verify_branch_access(current_user, branch)
    submissions = branch.submissions

    return {
        "branch_id": branch.id,
        "branch_code": branch.branch_code,
        "branch_name": branch.branch_name,
        "total_submissions": len(submissions),
        "pending": sum(1 for x in submissions if x.status in {"Pending", "Pending Verification"}),
        "returned": sum(1 for x in submissions if x.status == "Returned for Correction"),
        "approved": sum(1 for x in submissions if x.status in {"Approved", "Approved for Payment"}),
        "payment_initiated": sum(1 for x in submissions if x.status == "Payment Initiated"),
        "paid": sum(1 for x in submissions if x.status == "Paid"),
        "rejected": sum(1 for x in submissions if x.status == "Rejected")
    }


# ==========================================================
# BRANCH ACCOUNTANT - CREATE SUBMISSION
# ==========================================================

@app.post("/api/submissions", status_code=201)
async def create_submission(
    branch_id: int = Form(...),
    utility_type: str = Form(...),
    month: int = Form(...),
    year: int = Form(...),
    amount: Decimal = Form(...),
    previous_reading: int = Form(...),
    current_reading: int = Form(...),
    total_units: int = Form(...),
    number_of_days: int = Form(...),
    due_date: date = Form(...),
    bill_file: UploadFile = File(...),
    bank_statement: UploadFile | None = File(default=None),
    db: Session = Depends(get_db),
    current_user=Depends(require_roles("branch", "admin"))
):
    branch = get_branch_or_404(branch_id, db)
    verify_branch_access(current_user, branch)

    if not branch.is_active:
        raise HTTPException(400, "This branch is inactive and cannot submit bills.")

    utility_type = validate_submission_details(
        utility_type, month, year, amount,
        previous_reading, current_reading, total_units, number_of_days
    )

    if utility_type == "Electricity" and not branch.usc_number:
        raise HTTPException(
            400,
            "The branch USC number has not been configured by Admin."
        )

    if utility_type == "Water" and not branch.can_number:
        raise HTTPException(
            400,
            "The branch CAN number has not been configured by Admin."
        )

    existing = db.query(models.UtilitySubmission).filter(
        models.UtilitySubmission.branch_id == branch_id,
        models.UtilitySubmission.utility_type == utility_type,
        models.UtilitySubmission.month == month,
        models.UtilitySubmission.year == year
    ).first()

    if existing:
        raise HTTPException(409, "A submission already exists for this branch, utility and billing month.")

    saved_paths = []

    try:
        bill_data = await validate_and_save_file(bill_file)
        saved_paths.append(bill_data["file_path"])

        bank_data = None

        if bank_statement and bank_statement.filename:
            bank_data = await validate_and_save_file(bank_statement)
            saved_paths.append(bank_data["file_path"])

        submission = models.UtilitySubmission(
            submission_code=f"MSU-{year}{month:02d}-{uuid.uuid4().hex[:6].upper()}",
            branch_id=branch_id,
            utility_type=utility_type,
            month=month,
            year=year,
            amount=amount,
            previous_reading=previous_reading,
            current_reading=current_reading,
            total_units=total_units,
            number_of_days=number_of_days,
            due_date=due_date,
            status="Pending Verification"
        )

        db.add(submission)
        db.flush()
        create_document(db, submission.id, bill_data)

        if bank_data:
            create_document(db, submission.id, bank_data, "Bank Statement")

        db.commit()
        db.refresh(submission)

        return {
            "message": "Utility submission created successfully.",
            "submission": submission_to_dict(submission)
        }

    except HTTPException:
        db.rollback()
        for path in saved_paths:
            Path(path).unlink(missing_ok=True)
        raise

    except IntegrityError:
        db.rollback()
        for path in saved_paths:
            Path(path).unlink(missing_ok=True)
        raise HTTPException(409, "A duplicate submission already exists.")

    except Exception:
        db.rollback()
        for path in saved_paths:
            Path(path).unlink(missing_ok=True)
        raise HTTPException(500, "Unable to save the submission. Please try again.")


# ==========================================================
# BRANCH ACCOUNTANT - CORRECT AND RESUBMIT
# ==========================================================

@app.post("/api/submissions/{submission_id}/resubmit")
async def resubmit_submission(
    submission_id: int,
    amount: Decimal = Form(...),
    previous_reading: int = Form(...),
    current_reading: int = Form(...),
    total_units: int = Form(...),
    number_of_days: int = Form(...),
    due_date: date = Form(...),
    bill_file: UploadFile | None = File(default=None),
    db: Session = Depends(get_db),
    current_user=Depends(require_roles("branch", "admin"))
):
    submission = get_submission_or_404(submission_id, db)
    verify_submission_branch_access(current_user, submission)

    if submission.status != "Returned for Correction":
        raise HTTPException(409, "Only returned submissions can be resubmitted.")

    validate_submission_details(
        submission.utility_type, submission.month, submission.year,
        amount, previous_reading, current_reading, total_units, number_of_days
    )

    saved_paths = []

    try:
        new_bill_data = None

        if bill_file and bill_file.filename:
            new_bill_data = await validate_and_save_file(bill_file)
            saved_paths.append(new_bill_data["file_path"])

        submission.amount = amount
        submission.previous_reading = previous_reading
        submission.current_reading = current_reading
        submission.total_units = total_units
        submission.number_of_days = number_of_days
        submission.due_date = due_date
        submission.status = "Pending Verification"
        submission.updated_at = utc_now()

        if new_bill_data:
            create_document(db, submission.id, new_bill_data)

        create_history(
            db, submission.id, "Resubmitted",
            current_user.full_name,
            "Corrected submission resubmitted for verification."
        )

        db.commit()
        db.refresh(submission)

        return {
            "message": "Corrected submission resubmitted successfully.",
            "submission": submission_to_dict(submission)
        }

    except Exception:
        db.rollback()
        for path in saved_paths:
            Path(path).unlink(missing_ok=True)
        raise HTTPException(500, "Unable to resubmit the corrected bill.")


# ==========================================================
# VIEW, FILTER AND SEARCH SUBMISSIONS
# ==========================================================

@app.get("/api/submissions")
def get_submissions(
    branch_id: int | None = Query(default=None, ge=1),
    utility_type: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    month: int | None = Query(default=None, ge=1, le=12),
    year: int | None = Query(default=None, ge=2000, le=2100),
    search: str | None = Query(default=None),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user)
):
    query = get_submission_list_query(db, current_user)

    if branch_id is not None:
        query = query.filter(models.UtilitySubmission.branch_id == branch_id)

    if utility_type:
        utility_type = utility_type.strip().title()
        if utility_type not in ALLOWED_UTILITIES:
            raise HTTPException(400, "Only Electricity and Water are supported.")
        query = query.filter(models.UtilitySubmission.utility_type == utility_type)

    if status_filter:
        if status_filter not in ALLOWED_STATUSES:
            raise HTTPException(400, "Invalid submission status.")
        query = query.filter(models.UtilitySubmission.status == status_filter)

    if month is not None:
        query = query.filter(models.UtilitySubmission.month == month)

    if year is not None:
        query = query.filter(models.UtilitySubmission.year == year)

    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.join(
            models.Branch,
            models.UtilitySubmission.branch_id == models.Branch.id
        ).filter(
            models.UtilitySubmission.submission_code.ilike(term) |
            models.Branch.branch_name.ilike(term) |
            models.Branch.branch_code.ilike(term)
        )

    total = query.count()

    submissions = query.order_by(
        models.UtilitySubmission.submitted_at.desc()
    ).offset(skip).limit(limit).all()

    return {
        "total": total,
        "skip": skip,
        "limit": limit,
        "submissions": [submission_to_dict(x) for x in submissions]
    }


@app.get("/api/submissions/{submission_id}")
def get_submission(
    submission_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user)
):
    submission = get_submission_or_404(submission_id, db)

    if current_user.role == "branch":
        verify_submission_branch_access(current_user, submission)
    elif current_user.role not in {"admin", "verifier", "payment", "accounts"}:
        raise HTTPException(403, "You cannot view this submission.")

    return submission_to_dict(submission)


# ==========================================================
# DOCUMENT DOWNLOAD
# ==========================================================

@app.get("/api/documents/{document_id}/download")
def download_document(
    document_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user)
):
    document = db.query(models.Document).filter(
        models.Document.id == document_id
    ).first()

    if not document:
        raise HTTPException(404, "Document not found.")

    submission = get_submission_or_404(document.submission_id, db)

    if current_user.role == "branch":
        verify_submission_branch_access(current_user, submission)
    elif current_user.role not in {"admin", "branch", "verifier", "payment", "accounts"}:
        raise HTTPException(403, "You cannot download this document.")

    file_path = Path(document.file_path)

    if not file_path.is_file():
        raise HTTPException(404, "The document file is missing from storage.")

    return FileResponse(
        path=str(file_path),
        filename=document.original_filename,
        media_type=document.content_type
    )


# ==========================================================
# VERIFIER - REVIEW SUBMISSION
# ==========================================================

@app.post("/api/submissions/{submission_id}/review")
def review_submission(
    submission_id: int,
    review_data: ApprovalRequest,
    db: Session = Depends(get_db),
    current_user=Depends(require_roles("verifier", "accounts", "admin"))
):
    submission = get_submission_or_404(submission_id, db)

    if submission.status != "Pending Verification":
        raise HTTPException(409, "Only pending verification submissions can be reviewed.")

    action = review_data.action

    if action not in {"Approved", "Returned for Correction", "Rejected"}:
        raise HTTPException(400, "Invalid verification action.")

    if action == "Approved":
        submission.status = "Approved for Payment"
    elif action == "Returned for Correction":
        submission.status = "Returned for Correction"
    else:
        submission.status = "Rejected"

    note = review_data.note.strip() if review_data.note else None

    if action in {"Returned for Correction", "Rejected"} and not note:
        raise HTTPException(400, "A reason is required for this action.")

    submission.updated_at = utc_now()

    history = create_history(
        db, submission.id, action, current_user.full_name, note
    )

    try:
        db.commit()
        db.refresh(submission)
        db.refresh(history)
    except Exception:
        db.rollback()
        raise HTTPException(500, "Unable to process the submission review.")

    return {
        "message": (
            "Submission approved for payment."
            if action == "Approved"
            else "Submission returned for correction."
            if action == "Returned for Correction"
            else "Submission rejected."
        ),
        "submission": submission_to_dict(submission),
        "review": {
            "id": history.id,
            "reviewer_name": history.reviewer_name,
            "action": history.action,
            "note": history.note,
            "created_at": history.created_at.isoformat() if history.created_at else None
        }
    }


# ==========================================================
# VIEW APPROVAL HISTORY
# ==========================================================

@app.get("/api/submissions/{submission_id}/history")
def get_submission_history(
    submission_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user)
):
    submission = get_submission_or_404(submission_id, db)

    if current_user.role == "branch":
        verify_submission_branch_access(current_user, submission)
    elif current_user.role not in {"admin", "verifier", "payment", "accounts"}:
        raise HTTPException(403, "Access denied.")

    records = db.query(models.ApprovalHistory).filter(
        models.ApprovalHistory.submission_id == submission_id
    ).order_by(models.ApprovalHistory.created_at.desc()).all()

    return {
        "submission_id": submission.id,
        "submission_code": submission.submission_code,
        "current_status": submission.status,
        "total_reviews": len(records),
        "history": [
            {
                "id": record.id,
                "action": record.action,
                "reviewer_name": record.reviewer_name,
                "note": record.note,
                "created_at": record.created_at.isoformat() if record.created_at else None
            }
            for record in records
        ]
    }




# ==========================================================
# ADMIN - OVERALL SYSTEM REPORT
# ==========================================================

@app.get("/api/reports/overall")
def get_overall_report(
    db: Session = Depends(get_db),
    current_user=Depends(require_roles("admin"))
):
    branches = db.query(models.Branch).order_by(
        models.Branch.branch_name.asc()
    ).all()

    users = db.query(models.User).all()

    submissions = db.query(models.UtilitySubmission).order_by(
        models.UtilitySubmission.submitted_at.asc()
    ).all()

    submission_ids = [item.id for item in submissions]

    histories = []
    documents = []

    if submission_ids:
        histories = db.query(models.ApprovalHistory).filter(
            models.ApprovalHistory.submission_id.in_(submission_ids)
        ).order_by(
            models.ApprovalHistory.created_at.asc()
        ).all()

        documents = db.query(models.Document).filter(
            models.Document.submission_id.in_(submission_ids)
        ).order_by(
            models.Document.uploaded_at.asc()
        ).all()

    history_by_submission = {}
    documents_by_submission = {}

    for record in histories:
        history_by_submission.setdefault(
            record.submission_id, []
        ).append(record)

    for document in documents:
        documents_by_submission.setdefault(
            document.submission_id, []
        ).append(document)

    total_amount = sum(
        (item.amount or Decimal("0")) for item in submissions
    )

    paid_submissions = [
        item for item in submissions if item.status == "Paid"
    ]

    paid_amount = sum(
        (item.amount or Decimal("0")) for item in paid_submissions
    )

    outstanding_amount = total_amount - paid_amount

    status_counts = {}
    for item in submissions:
        status_counts[item.status] = (
            status_counts.get(item.status, 0) + 1
        )

    report_submissions = []

    for submission in submissions:
        branch = submission.branch
        payment = submission.payment_record
        submission_documents = documents_by_submission.get(
            submission.id, []
        )
        submission_history = history_by_submission.get(
            submission.id, []
        )

        timeline = []

        if submission.submitted_at:
            timeline.append({
                "event_type": "submission",
                "title": "Bill submitted",
                "description": "Utility bill submitted for verification.",
                "actor": branch.branch_name if branch else None,
                "timestamp": submission.submitted_at.isoformat()
            })

        for record in submission_history:
            timeline.append({
                "event_type": "verification",
                "title": record.action,
                "description": record.note,
                "actor": record.reviewer_name,
                "timestamp": (
                    record.created_at.isoformat()
                    if record.created_at else None
                )
            })

        for document in submission_documents:
            timeline.append({
                "event_type": "document",
                "title": f"{document.document_type} uploaded",
                "description": document.original_filename,
                "actor": None,
                "timestamp": (
                    document.uploaded_at.isoformat()
                    if document.uploaded_at else None
                ),
                "document": {
                    "id": document.id,
                    "document_type": document.document_type,
                    "original_filename": document.original_filename,
                    "file_size": document.file_size,
                    "download_url": (
                        f"/api/documents/{document.id}/download"
                    )
                }
            })

        if payment and payment.initiated_at:
            timeline.append({
                "event_type": "payment",
                "title": "Payment initiated",
                "description": "Payment initiation recorded.",
                "actor": payment.initiated_by,
                "timestamp": payment.initiated_at.isoformat()
            })

        if payment and payment.paid_at:
            timeline.append({
                "event_type": "payment",
                "title": "Payment completed",
                "description": (
                    f"Transaction reference: "
                    f"{payment.transaction_reference or 'Not recorded'}"
                ),
                "actor": payment.initiated_by,
                "timestamp": payment.paid_at.isoformat()
            })

        timeline.sort(
            key=lambda event: event["timestamp"] or ""
        )

        report_submissions.append({
            "submission": submission_to_dict(submission),
            "timeline": timeline,
            "verification_history": [
                {
                    "id": record.id,
                    "action": record.action,
                    "reviewer_name": record.reviewer_name,
                    "note": record.note,
                    "created_at": (
                        record.created_at.isoformat()
                        if record.created_at else None
                    )
                }
                for record in submission_history
            ]
        })

    branch_summaries = []

    for branch in branches:
        branch_submissions = [
            item for item in submissions
            if item.branch_id == branch.id
        ]

        branch_paid = [
            item for item in branch_submissions
            if item.status == "Paid"
        ]

        branch_summaries.append({
            "branch_id": branch.id,
            "branch_code": branch.branch_code,
            "branch_name": branch.branch_name,
            "location": branch.location,
            "address": branch.address,
            "phone_number": branch.phone_number,
            "meter_number": branch.meter_number,
            "usc_number": branch.usc_number,
            "can_number": branch.can_number,
            "is_active": branch.is_active,
            "total_submissions": len(branch_submissions),
            "paid_submissions": len(branch_paid),
            "pending_submissions": (
                len(branch_submissions) - len(branch_paid)
            ),
            "total_amount": float(sum(
                (item.amount or Decimal("0"))
                for item in branch_submissions
            )),
            "paid_amount": float(sum(
                (item.amount or Decimal("0"))
                for item in branch_paid
            ))
        })

    return {
        "report_title": "MS UTILITIES TRACK - Overall Report",
        "generated_at": utc_now().isoformat(),
        "generated_by": current_user.full_name,
        "summary": {
            "total_branches": len(branches),
            "active_branches": sum(
                1 for branch in branches if branch.is_active
            ),
            "total_users": len(users),
            "active_users": sum(
                1 for user in users if user.is_active
            ),
            "users_by_role": {
                role: sum(1 for user in users if user.role == role)
                for role in sorted({user.role for user in users})
            },
            "total_submissions": len(submissions),
            "paid_submissions": len(paid_submissions),
            "unpaid_submissions": (
                len(submissions) - len(paid_submissions)
            ),
            "total_documents": len(documents),
            "total_amount": float(total_amount),
            "paid_amount": float(paid_amount),
            "outstanding_amount": float(outstanding_amount),
            "status_counts": status_counts
        },
        "branches": branch_summaries,
        "submissions": report_submissions
    }


# ==========================================================
# PAYMENT INITIATOR - INITIATE PAYMENT
# ==========================================================

@app.post("/api/submissions/{submission_id}/initiate-payment")
def initiate_payment(
    submission_id: int,
    payment_data: PaymentInitiationBody,
    db: Session = Depends(get_db),
    current_user=Depends(require_roles("payment", "admin"))
):
    submission = get_submission_or_404(submission_id, db)

    if submission.status != "Approved for Payment":
        raise HTTPException(409, "Only approved submissions can enter payment initiation.")

    existing_payment = db.query(models.PaymentRecord).filter(
        models.PaymentRecord.submission_id == submission_id
    ).first()

    if existing_payment:
        raise HTTPException(409, "A payment record already exists for this submission.")

    payment_record = models.PaymentRecord(
        submission_id=submission.id,
        initiated_by=current_user.full_name,
        transaction_reference=None,
        initiated_at=utc_now()
    )

    submission.status = "Payment Initiated"
    submission.updated_at = utc_now()

    try:
        db.add(payment_record)
        db.commit()
        db.refresh(payment_record)
        db.refresh(submission)
    except Exception:
        db.rollback()
        raise HTTPException(500, "Unable to initiate payment.")

    return {
        "message": "Payment initiation recorded successfully.",
        "submission_id": submission.id,
        "submission_code": submission.submission_code,
        "status": submission.status,
        "payment": {
            "id": payment_record.id,
            "initiated_by": payment_record.initiated_by,
            "initiated_at": payment_record.initiated_at.isoformat() if payment_record.initiated_at else None
        }
    }


# ==========================================================
# PAYMENT INITIATOR - UPLOAD PAYMENT RECEIPT
# ==========================================================

@app.post("/api/submissions/{submission_id}/payment-receipt", status_code=201)
async def upload_payment_receipt(
    submission_id: int,
    receipt_file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user=Depends(require_roles("payment", "admin"))
):
    submission = get_submission_or_404(submission_id, db)

    if submission.status != "Payment Initiated":
        raise HTTPException(
            409,
            "Payment receipt can only be uploaded for payment-initiated submissions."
        )

    payment_record = db.query(models.PaymentRecord).filter(
        models.PaymentRecord.submission_id == submission_id
    ).first()

    if not payment_record:
        raise HTTPException(404, "Payment initiation record not found.")

    existing_receipt = db.query(models.Document).filter(
        models.Document.submission_id == submission_id,
        models.Document.document_type == "Payment Receipt"
    ).first()

    if existing_receipt:
        raise HTTPException(409, "A payment receipt has already been uploaded.")

    file_data = None

    try:
        file_data = await validate_and_save_file(receipt_file)

        receipt = create_document(
            db,
            submission.id,
            file_data,
            document_type="Payment Receipt"
        )

        db.commit()
        db.refresh(receipt)

        return {
            "message": "Payment receipt uploaded successfully.",
            "submission_id": submission.id,
            "submission_code": submission.submission_code,
            "receipt": {
                "id": receipt.id,
                "document_type": receipt.document_type,
                "original_filename": receipt.original_filename,
                "file_size": receipt.file_size,
                "uploaded_at": receipt.uploaded_at.isoformat() if receipt.uploaded_at else None,
                "download_url": f"/api/documents/{receipt.id}/download"
            }
        }

    except HTTPException:
        db.rollback()
        if file_data:
            Path(file_data["file_path"]).unlink(missing_ok=True)
        raise

    except Exception:
        db.rollback()
        if file_data:
            Path(file_data["file_path"]).unlink(missing_ok=True)
        raise HTTPException(500, "Unable to upload the payment receipt.")

    finally:
        await receipt_file.close()


# ==========================================================
# PAYMENT INITIATOR - MARK AS PAID
# ==========================================================

@app.post("/api/submissions/{submission_id}/mark-paid")
def mark_submission_paid(
    submission_id: int,
    payment_data: PaymentCompletionBody,
    db: Session = Depends(get_db),
    current_user=Depends(require_roles("payment", "admin"))
):
    submission = get_submission_or_404(submission_id, db)

    if submission.status != "Payment Initiated":
        raise HTTPException(409, "Only payment-initiated submissions can be marked Paid.")

    payment_record = db.query(models.PaymentRecord).filter(
        models.PaymentRecord.submission_id == submission_id
    ).first()

    if not payment_record:
        raise HTTPException(404, "Payment initiation record not found.")

    if payment_record.paid_at:
        raise HTTPException(409, "This submission has already been marked Paid.")

    receipt = db.query(models.Document).filter(
        models.Document.submission_id == submission_id,
        models.Document.document_type == "Payment Receipt"
    ).first()

    if not receipt:
        raise HTTPException(
            409,
            "Upload the payment receipt before marking this submission as Paid."
        )

    if not Path(receipt.file_path).is_file():
        raise HTTPException(
            409,
            "The uploaded payment receipt is missing from file storage."
        )

    transaction_reference = payment_data.transaction_reference.strip()

    if len(transaction_reference) < 2:
        raise HTTPException(400, "Please enter a valid transaction reference.")

    try:
        payment_record.transaction_reference = transaction_reference
        payment_record.paid_at = utc_now()
        payment_record.updated_at = utc_now()

        submission.status = "Paid"
        submission.updated_at = utc_now()

        db.commit()
        db.refresh(payment_record)
        db.refresh(submission)

    except Exception:
        db.rollback()
        raise HTTPException(500, "Unable to update payment status.")

    return {
        "message": "Submission successfully marked as Paid.",
        "submission_id": submission.id,
        "submission_code": submission.submission_code,
        "status": submission.status,
        "payment": {
            "transaction_reference": payment_record.transaction_reference,
            "initiated_by": payment_record.initiated_by,
            "initiated_at": payment_record.initiated_at.isoformat() if payment_record.initiated_at else None,
            "paid_at": payment_record.paid_at.isoformat() if payment_record.paid_at else None
        },
        "receipt": {
            "id": receipt.id,
            "original_filename": receipt.original_filename,
            "download_url": f"/api/documents/{receipt.id}/download"
        }
    }


# ==========================================================
# PAYMENT HISTORY
# ==========================================================

@app.get("/api/payments")
def get_payments(
    db: Session = Depends(get_db),
    current_user=Depends(require_roles("payment", "admin", "verifier"))
):
    records = db.query(models.PaymentRecord).order_by(
        models.PaymentRecord.created_at.desc()
    ).all()

    payments = []

    for record in records:
        receipt = db.query(models.Document).filter(
            models.Document.submission_id == record.submission_id,
            models.Document.document_type == "Payment Receipt"
        ).first()

        payments.append({
            "id": record.id,
            "submission_id": record.submission_id,
            "submission_code": record.submission.submission_code,
            "branch_name": record.submission.branch.branch_name,
            "utility_type": record.submission.utility_type,
            "amount": float(record.submission.amount or 0),
            "status": record.submission.status,
            "initiated_by": record.initiated_by,
            "transaction_reference": record.transaction_reference,
            "initiated_at": record.initiated_at.isoformat() if record.initiated_at else None,
            "paid_at": record.paid_at.isoformat() if record.paid_at else None,
            "receipt": {
                "id": receipt.id,
                "original_filename": receipt.original_filename,
                "download_url": f"/api/documents/{receipt.id}/download"
            } if receipt else None
        })

    return {
        "total": len(payments),
        "payments": payments
    }


# ==========================================================
# FINANCE DASHBOARD SUMMARY
# ==========================================================

@app.get("/api/dashboard/finance-summary")
def get_finance_dashboard_summary(
    db: Session = Depends(get_db),
    current_user=Depends(require_roles("admin", "verifier", "payment", "accounts"))
):
    submissions = db.query(models.UtilitySubmission).all()

    status_counts = {
        "Pending Verification": 0,
        "Returned for Correction": 0,
        "Approved for Payment": 0,
        "Payment Initiated": 0,
        "Paid": 0,
        "Rejected": 0
    }

    utility_totals = {"Electricity": 0.0, "Water": 0.0}
    approved_expenditure = 0.0
    paid_expenditure = 0.0
    branch_data = {}

    for submission in submissions:
        amount = float(submission.amount or 0)
        current_status = submission.status

        if current_status == "Pending":
            current_status = "Pending Verification"
        elif current_status == "Approved":
            current_status = "Approved for Payment"

        if current_status in status_counts:
            status_counts[current_status] += 1

        if submission.utility_type in utility_totals:
            utility_totals[submission.utility_type] += amount

        if current_status in {"Approved for Payment", "Payment Initiated", "Paid"}:
            approved_expenditure += amount

        if current_status == "Paid":
            paid_expenditure += amount

        branch_id = submission.branch_id
        branch_name = submission.branch.branch_name if submission.branch else "Unknown Branch"

        if branch_id not in branch_data:
            branch_data[branch_id] = {
                "branch_id": branch_id,
                "branch_name": branch_name,
                "total_submissions": 0,
                "total_expenditure": 0.0,
                "approved_expenditure": 0.0,
                "paid_expenditure": 0.0
            }

        item = branch_data[branch_id]
        item["total_submissions"] += 1
        item["total_expenditure"] += amount

        if current_status in {"Approved for Payment", "Payment Initiated", "Paid"}:
            item["approved_expenditure"] += amount

        if current_status == "Paid":
            item["paid_expenditure"] += amount

    for utility in utility_totals:
        utility_totals[utility] = round(utility_totals[utility], 2)

    for branch in branch_data.values():
        for field in ["total_expenditure", "approved_expenditure", "paid_expenditure"]:
            branch[field] = round(branch[field], 2)

    return {
        "total_submissions": len(submissions),
        "status_summary": status_counts,
        "utility_totals": utility_totals,
        "approved_expenditure": round(approved_expenditure, 2),
        "paid_expenditure": round(paid_expenditure, 2),
        "branch_wise_expenditure": list(branch_data.values())
    }


# ==========================================================
# FINANCE MONTHLY REPORT
# ==========================================================

@app.get("/api/dashboard/finance-monthly-report")
def get_finance_monthly_report(
    db: Session = Depends(get_db),
    current_user=Depends(require_roles("admin", "verifier", "payment", "accounts"))
):
    submissions = db.query(models.UtilitySubmission).all()
    monthly_data = {}

    for submission in submissions:
        key = (submission.year, submission.month)

        if key not in monthly_data:
            monthly_data[key] = {
                "year": submission.year,
                "month": submission.month,
                "total_submissions": 0,
                "pending": 0,
                "returned": 0,
                "approved": 0,
                "payment_initiated": 0,
                "paid": 0,
                "rejected": 0,
                "electricity_amount": 0.0,
                "water_amount": 0.0,
                "total_amount": 0.0,
                "approved_amount": 0.0,
                "paid_amount": 0.0
            }

        report = monthly_data[key]
        amount = float(submission.amount or 0)
        report["total_submissions"] += 1
        report["total_amount"] += amount

        if submission.status in {"Pending", "Pending Verification"}:
            report["pending"] += 1
        elif submission.status == "Returned for Correction":
            report["returned"] += 1
        elif submission.status in {"Approved", "Approved for Payment"}:
            report["approved"] += 1
            report["approved_amount"] += amount
        elif submission.status == "Payment Initiated":
            report["payment_initiated"] += 1
            report["approved_amount"] += amount
        elif submission.status == "Paid":
            report["paid"] += 1
            report["approved_amount"] += amount
            report["paid_amount"] += amount
        elif submission.status == "Rejected":
            report["rejected"] += 1

        if submission.utility_type == "Electricity":
            report["electricity_amount"] += amount
        elif submission.utility_type == "Water":
            report["water_amount"] += amount

    monthly_report = []

    for report in monthly_data.values():
        for field in [
            "electricity_amount", "water_amount", "total_amount",
            "approved_amount", "paid_amount"
        ]:
            report[field] = round(report[field], 2)

        monthly_report.append(report)

    monthly_report.sort(
        key=lambda item: (item["year"], item["month"]),
        reverse=True
    )

    return {
        "total_months": len(monthly_report),
        "monthly_report": monthly_report
    }


# ==========================================================
# FINANCE BRANCH REPORT
# ==========================================================

@app.get("/api/dashboard/finance-branch-report")
def get_finance_branch_report(
    db: Session = Depends(get_db),
    current_user=Depends(require_roles("admin", "verifier", "payment", "accounts"))
):
    branches = db.query(models.Branch).all()
    branch_reports = []

    for branch in branches:
        submissions = db.query(models.UtilitySubmission).filter(
            models.UtilitySubmission.branch_id == branch.id
        ).all()

        report = {
            "branch_id": branch.id,
            "branch_code": branch.branch_code,
            "branch_name": branch.branch_name,
            "total_submissions": len(submissions),
            "pending": 0,
            "returned": 0,
            "approved": 0,
            "payment_initiated": 0,
            "paid": 0,
            "rejected": 0,
            "electricity_amount": 0.0,
            "water_amount": 0.0,
            "total_expenditure": 0.0,
            "approved_expenditure": 0.0,
            "paid_expenditure": 0.0
        }

        for submission in submissions:
            amount = float(submission.amount or 0)
            report["total_expenditure"] += amount

            if submission.status in {"Pending", "Pending Verification"}:
                report["pending"] += 1
            elif submission.status == "Returned for Correction":
                report["returned"] += 1
            elif submission.status in {"Approved", "Approved for Payment"}:
                report["approved"] += 1
                report["approved_expenditure"] += amount
            elif submission.status == "Payment Initiated":
                report["payment_initiated"] += 1
                report["approved_expenditure"] += amount
            elif submission.status == "Paid":
                report["paid"] += 1
                report["approved_expenditure"] += amount
                report["paid_expenditure"] += amount
            elif submission.status == "Rejected":
                report["rejected"] += 1

            if submission.utility_type == "Electricity":
                report["electricity_amount"] += amount
            elif submission.utility_type == "Water":
                report["water_amount"] += amount

        for field in [
            "electricity_amount", "water_amount", "total_expenditure",
            "approved_expenditure", "paid_expenditure"
        ]:
            report[field] = round(report[field], 2)

        branch_reports.append(report)

    return {
        "total_branches": len(branch_reports),
        "branches": branch_reports
    }


# ==========================================================
# VERIFIER - PENDING SUBMISSIONS
# ==========================================================

@app.get("/api/dashboard/pending-submissions")
def get_pending_submissions(
    db: Session = Depends(get_db),
    current_user=Depends(require_roles("verifier", "accounts", "admin"))
):
    submissions = db.query(models.UtilitySubmission).filter(
        models.UtilitySubmission.status == "Pending Verification"
    ).order_by(models.UtilitySubmission.submitted_at.desc()).all()

    return {
        "total_pending": len(submissions),
        "pending_submissions": [submission_to_dict(x) for x in submissions]
    }


# ==========================================================
# PAYMENT INITIATOR - APPROVED SUBMISSIONS
# ==========================================================

@app.get("/api/dashboard/payment-queue")
def get_payment_queue(
    db: Session = Depends(get_db),
    current_user=Depends(require_roles("payment", "admin"))
):
    submissions = db.query(models.UtilitySubmission).filter(
        models.UtilitySubmission.status == "Approved for Payment"
    ).order_by(models.UtilitySubmission.submitted_at.asc()).all()

    return {
        "total_approved": len(submissions),
        "payment_queue": [submission_to_dict(x) for x in submissions]
    }


@app.get("/api/dashboard/payment-initiated")
def get_payment_initiated(
    db: Session = Depends(get_db),
    current_user=Depends(require_roles("payment", "admin"))
):
    submissions = db.query(models.UtilitySubmission).filter(
        models.UtilitySubmission.status == "Payment Initiated"
    ).order_by(models.UtilitySubmission.updated_at.desc()).all()

    return {
        "total_payment_initiated": len(submissions),
        "submissions": [submission_to_dict(x) for x in submissions]
    }
