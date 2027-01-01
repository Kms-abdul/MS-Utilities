
import sqlite3
import shutil
from pathlib import Path
from datetime import datetime


BASE_DIR = Path(__file__).resolve().parent
DATABASE_PATH = BASE_DIR / "ms_utilities.db"

BACKUP_PATH = BASE_DIR / (
    f"ms_utilities_backup_{datetime.now().strftime('%Y%m%d_%H%M%S')}.db"
)


def migrate():
    if not DATABASE_PATH.exists():
        raise FileNotFoundError(
            f"Database not found: {DATABASE_PATH}"
        )

    # Preserve the original database before changing anything.
    shutil.copy2(DATABASE_PATH, BACKUP_PATH)
    print(f"Backup created: {BACKUP_PATH}")

    connection = sqlite3.connect(DATABASE_PATH)

    try:
        connection.execute("PRAGMA foreign_keys = OFF")

        old_count = connection.execute(
            "SELECT COUNT(*) FROM documents"
        ).fetchone()[0]

        existing_types = {
            row[0]
            for row in connection.execute(
                "SELECT DISTINCT document_type FROM documents"
            ).fetchall()
        }

        if "Payment Receipt" in existing_types:
            print("Payment Receipt is already supported.")
            return

        connection.execute("BEGIN")

        connection.execute("""
            CREATE TABLE documents_new (
                id INTEGER NOT NULL,
                submission_id INTEGER NOT NULL,
                document_type VARCHAR(30) NOT NULL,
                original_filename VARCHAR(255) NOT NULL,
                stored_filename VARCHAR(255) NOT NULL,
                file_path VARCHAR(500) NOT NULL,
                content_type VARCHAR(100),
                file_size INTEGER NOT NULL,
                uploaded_at DATETIME NOT NULL,

                PRIMARY KEY (id),

                CONSTRAINT ck_document_type
                CHECK (
                    document_type IN (
                        'Bill',
                        'Bank Statement',
                        'Payment Receipt'
                    )
                ),

                FOREIGN KEY(submission_id)
                REFERENCES utility_submissions(id)
                ON DELETE CASCADE,

                UNIQUE (stored_filename)
            )
        """)

        connection.execute("""
            INSERT INTO documents_new (
                id,
                submission_id,
                document_type,
                original_filename,
                stored_filename,
                file_path,
                content_type,
                file_size,
                uploaded_at
            )
            SELECT
                id,
                submission_id,
                document_type,
                original_filename,
                stored_filename,
                file_path,
                content_type,
                file_size,
                uploaded_at
            FROM documents
        """)

        connection.execute("DROP TABLE documents")
        connection.execute(
            "ALTER TABLE documents_new RENAME TO documents"
        )

        connection.execute("""
            CREATE INDEX ix_documents_id
            ON documents (id)
        """)

        new_count = connection.execute(
            "SELECT COUNT(*) FROM documents"
        ).fetchone()[0]

        if new_count != old_count:
            raise RuntimeError(
                "Document count mismatch. Migration cancelled."
            )

        connection.commit()

        connection.execute("PRAGMA foreign_keys = ON")

        integrity = connection.execute(
            "PRAGMA integrity_check"
        ).fetchone()[0]

        foreign_key_errors = connection.execute(
            "PRAGMA foreign_key_check"
        ).fetchall()

        if integrity != "ok" or foreign_key_errors:
            raise RuntimeError(
                "Post-migration database validation failed."
            )

        print("Migration completed successfully!")
        print(f"Existing documents preserved: {new_count}")
        print("Payment Receipt is now an allowed document type.")

    except Exception:
        connection.rollback()
        raise

    finally:
        connection.close()


if __name__ == "__main__":
    migrate()
