
import sqlite3
from pathlib import Path

DB_PATH = Path(__file__).resolve().parent / "ms_utilities.db"

connection = sqlite3.connect(
    f"file:{DB_PATH.as_posix()}?mode=ro",
    uri=True
)

connection.row_factory = sqlite3.Row
cursor = connection.cursor()


def show_records(table):
    print(f"\n{'=' * 55}")
    print(f"TABLE: {table.upper()}")
    print("=" * 55)

    cursor.execute(f"SELECT * FROM {table}")
    records = cursor.fetchall()

    if not records:
        print("No records found.")
        return

    for record in records:
        print(dict(record))


def show_constraints(table):
    print(f"\n--- CONSTRAINTS: {table.upper()} ---")

    cursor.execute(f"PRAGMA foreign_key_list({table})")
    for item in cursor.fetchall():
        print("FOREIGN KEY:", dict(item))

    cursor.execute(
        "SELECT sql FROM sqlite_master "
        "WHERE type='table' AND name=?",
        (table,)
    )

    result = cursor.fetchone()

    if result:
        print("TABLE DEFINITION:")
        print(result["sql"])


print("\n========== EXISTING DATABASE RECORDS ==========")

for table in [
    "branches",
    "utility_submissions",
    "documents",
    "approval_history"
]:
    show_records(table)

print("\n========== DATABASE CONSTRAINTS ==========")

for table in [
    "branches",
    "utility_submissions",
    "documents",
    "approval_history"
]:
    show_constraints(table)

print("\n========== UPLOADED FILE CHECK ==========")

cursor.execute("SELECT * FROM documents")

for document in cursor.fetchall():
    path = Path(document["file_path"])

    print(
        document["original_filename"],
        "| File exists:",
        path.is_file()
    )

connection.close()

print("\n========== INSPECTION COMPLETE ==========")
