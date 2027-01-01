
import sqlite3
from pathlib import Path
from datetime import datetime


# ==========================================
# DATABASE CONFIGURATION
# ==========================================

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "ms_utilities.db"

BACKUP_PATH = BASE_DIR / (
    f"ms_utilities_backup_before_migration_"
    f"{datetime.now().strftime('%Y%m%d_%H%M%S')}.db"
)


# ==========================================
# HELPER FUNCTIONS
# ==========================================

def get_columns(cursor, table_name):
    cursor.execute(f"PRAGMA table_info({table_name})")
    return {row[1] for row in cursor.fetchall()}


def create_backup():
    print("\nCreating automatic database backup...")

    source = sqlite3.connect(DB_PATH)
    destination = sqlite3.connect(BACKUP_PATH)

    try:
        source.backup(destination)
    finally:
        destination.close()
        source.close()

    print(f"Backup created: {BACKUP_PATH.name}")


# ==========================================
# DATABASE MIGRATION
# ==========================================

def migrate_database():

    if not DB_PATH.exists():
        raise FileNotFoundError(
            f"Database not found: {DB_PATH}"
        )

    connection = sqlite3.connect(DB_PATH)
    connection.row_factory = sqlite3.Row

    try:
        cursor = connection.cursor()

        # Check existing tables
        cursor.execute(
            "SELECT name FROM sqlite_master WHERE type='table'"
        )
        existing_tables = {
            row["name"] for row in cursor.fetchall()
        }

        required_tables = {
            "branches",
            "utility_submissions",
            "documents",
            "approval_history",
        }

        if not required_tables.issubset(existing_tables):
            raise RuntimeError(
                "One or more expected database tables are missing."
            )

        # Prevent accidental repeat migration
        submission_columns = get_columns(
            cursor, "utility_submissions"
        )

        if (
            "previous_reading" in submission_columns
            and "total_units" in submission_columns
            and "payment_records" in existing_tables
        ):
            print("\nDatabase already contains the new structure.")
            print("No migration was performed.")
            return

        # Create backup before any database changes
        connection.close()
        create_backup()

        connection = sqlite3.connect(DB_PATH)
        connection.row_factory = sqlite3.Row
        cursor = connection.cursor()

        # Disable foreign keys before the transaction.
        # They will be checked before committing.
        cursor.execute("PRAGMA foreign_keys = OFF")

        cursor.execute("BEGIN IMMEDIATE")

        print("\n========== STARTING MIGRATION ==========")

        # --------------------------------------
        # 1. EXTEND BRANCHES TABLE
        # --------------------------------------

        print("\n1. Updating branches table...")

        branch_columns = get_columns(cursor, "branches")

        new_branch_columns = {
            "meter_number": "VARCHAR(100)",
            "usc_number": "VARCHAR(100)",
            "phone_number": "VARCHAR(30)",
            "address": "VARCHAR(500)",
        }

        for column, column_type in new_branch_columns.items():
            if column not in branch_columns:
                cursor.execute(
                    f"ALTER TABLE branches "
                    f"ADD COLUMN {column} {column_type}"
                )

        print("Branch information fields added.")

        # --------------------------------------
        # 2. REBUILD UTILITY SUBMISSIONS TABLE
        # --------------------------------------

        print("\n2. Updating utility_submissions table...")

        cursor.execute("""
            DROP TABLE IF EXISTS utility_submissions_new
        """)

        cursor.execute("""
            CREATE TABLE utility_submissions_new (
                id INTEGER NOT NULL,
                submission_code VARCHAR(40) NOT NULL,
                branch_id INTEGER NOT NULL,
                utility_type VARCHAR(50) NOT NULL,
                month INTEGER NOT NULL,
                year INTEGER NOT NULL,
                amount NUMERIC(12, 2) NOT NULL,

                previous_reading NUMERIC(12, 2),
                current_reading NUMERIC(12, 2),
                total_units NUMERIC(12, 2),
                number_of_days INTEGER,

                status VARCHAR(40) NOT NULL,

                submitted_at DATETIME NOT NULL,
                updated_at DATETIME NOT NULL,

                PRIMARY KEY (id),

                CONSTRAINT uq_branch_utility_month_year
                UNIQUE (branch_id, utility_type, month, year),

                CONSTRAINT ck_submission_month
                CHECK (month >= 1 AND month <= 12),

                CONSTRAINT ck_submission_year
                CHECK (year >= 2000 AND year <= 2100),

                CONSTRAINT ck_submission_amount
                CHECK (amount >= 0),

                CONSTRAINT ck_submission_readings
                CHECK (
                    (previous_reading IS NULL OR previous_reading >= 0)
                    AND
                    (current_reading IS NULL OR current_reading >= 0)
                    AND
                    (total_units IS NULL OR total_units >= 0)
                    AND
                    (number_of_days IS NULL OR number_of_days > 0)
                ),

                CONSTRAINT ck_submission_status
                CHECK (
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
                ),

                FOREIGN KEY(branch_id)
                REFERENCES branches(id)
                ON DELETE RESTRICT
            )
        """)

        cursor.execute("""
            INSERT INTO utility_submissions_new (
                id,
                submission_code,
                branch_id,
                utility_type,
                month,
                year,
                amount,
                previous_reading,
                current_reading,
                total_units,
                number_of_days,
                status,
                submitted_at,
                updated_at
            )
            SELECT
                id,
                submission_code,
                branch_id,
                utility_type,
                month,
                year,
                amount,
                NULL,
                NULL,
                NULL,
                NULL,
                CASE
                    WHEN status = 'Pending'
                        THEN 'Pending Verification'
                    WHEN status = 'Approved'
                        THEN 'Approved for Payment'
                    ELSE status
                END,
                submitted_at,
                updated_at
            FROM utility_submissions
        """)

        cursor.execute("DROP TABLE utility_submissions")

        cursor.execute("""
            ALTER TABLE utility_submissions_new
            RENAME TO utility_submissions
        """)

        print("Submission table upgraded.")
        print("Existing submission IDs and records preserved.")

        # --------------------------------------
        # 3. REBUILD APPROVAL HISTORY TABLE
        # --------------------------------------

        print("\n3. Updating approval_history table...")

        cursor.execute("""
            DROP TABLE IF EXISTS approval_history_new
        """)

        cursor.execute("""
            CREATE TABLE approval_history_new (
                id INTEGER NOT NULL,
                submission_id INTEGER NOT NULL,
                action VARCHAR(40) NOT NULL,
                reviewer_name VARCHAR(150) NOT NULL,
                note VARCHAR(500),
                created_at DATETIME NOT NULL,

                PRIMARY KEY (id),

                CONSTRAINT ck_approval_action
                CHECK (
                    action IN (
                        'Approved',
                        'Rejected',
                        'Returned for Correction',
                        'Resubmitted'
                    )
                ),

                FOREIGN KEY(submission_id)
                REFERENCES utility_submissions(id)
                ON DELETE CASCADE
            )
        """)

        cursor.execute("""
            INSERT INTO approval_history_new (
                id,
                submission_id,
                action,
                reviewer_name,
                note,
                created_at
            )
            SELECT
                id,
                submission_id,
                action,
                reviewer_name,
                note,
                created_at
            FROM approval_history
        """)

        cursor.execute("DROP TABLE approval_history")

        cursor.execute("""
            ALTER TABLE approval_history_new
            RENAME TO approval_history
        """)

        print("Approval history upgraded.")
        print("Existing approval records preserved.")

        # --------------------------------------
        # 4. CREATE PAYMENT RECORDS TABLE
        # --------------------------------------

        print("\n4. Creating payment_records table...")

        cursor.execute("""
            CREATE TABLE IF NOT EXISTS payment_records (
                id INTEGER NOT NULL,
                submission_id INTEGER NOT NULL,
                initiated_by VARCHAR(150) NOT NULL,
                transaction_reference VARCHAR(150),
                initiated_at DATETIME NOT NULL,
                paid_at DATETIME,
                created_at DATETIME NOT NULL,
                updated_at DATETIME NOT NULL,

                PRIMARY KEY (id),

                CONSTRAINT uq_payment_submission
                UNIQUE (submission_id),

                FOREIGN KEY(submission_id)
                REFERENCES utility_submissions(id)
                ON DELETE CASCADE
            )
        """)

        print("Payment records table created.")

        # --------------------------------------
        # 5. RESTORE USEFUL INDEX
        # --------------------------------------

        print("\n5. Creating submission index...")

        cursor.execute("""
            CREATE INDEX IF NOT EXISTS
            ix_submission_status_year_month
            ON utility_submissions(status, year, month)
        """)

        # --------------------------------------
        # 6. VALIDATE FOREIGN KEYS
        # --------------------------------------

        print("\n6. Validating database relationships...")

        violations = cursor.execute(
            "PRAGMA foreign_key_check"
        ).fetchall()

        if violations:
            raise RuntimeError(
                f"Foreign key violations found: {violations}"
            )

        # --------------------------------------
        # 7. VALIDATE RECORD COUNTS
        # --------------------------------------

        print("\n7. Checking existing records...")

        expected_counts = {
            "branches": 1,
            "utility_submissions": 3,
            "documents": 3,
            "approval_history": 3,
        }

        for table, expected in expected_counts.items():
            actual = cursor.execute(
                f"SELECT COUNT(*) FROM {table}"
            ).fetchone()[0]

            print(f"{table}: {actual} records")

            if actual != expected:
                raise RuntimeError(
                    f"Unexpected record count in {table}. "
                    f"Expected {expected}, found {actual}."
                )

        # Verify payment table exists
        payment_count = cursor.execute(
            "SELECT COUNT(*) FROM payment_records"
        ).fetchone()[0]

        print(f"payment_records: {payment_count} records")

        # Commit only after every validation passes
        connection.commit()

        cursor.execute("PRAGMA foreign_keys = ON")

        print("\n========== MIGRATION SUCCESSFUL ==========")
        print("Existing records have been preserved.")
        print("Existing document paths have been preserved.")
        print("New database structure is ready.")

    except Exception as error:

        if connection:
            connection.rollback()

        print("\n========== MIGRATION FAILED ==========")
        print(f"Reason: {error}")
        print("Database transaction rolled back.")

        raise

    finally:
        if connection:
            connection.close()


# ==========================================
# RUN MIGRATION
# ==========================================

if __name__ == "__main__":
    migrate_database()
