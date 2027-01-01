
from getpass import getpass

from sqlalchemy import select

from database import SessionLocal
from models import User
from security import hash_password


def create_admin():
    print("\n========================================")
    print("       MS UTILITIES TRACK")
    print("          ADMIN SETUP")
    print("========================================\n")

    full_name = input("Enter Admin Full Name: ").strip()
    email = input("Enter Admin Email: ").strip().lower()

    if not full_name:
        print("Error: Full name cannot be empty.")
        return

    if not email or "@" not in email:
        print("Error: Enter a valid email address.")
        return

    password = getpass("Create Admin Password: ")
    confirm_password = getpass("Confirm Admin Password: ")

    if len(password) < 8:
        print("Error: Password must contain at least 8 characters.")
        return

    if password != confirm_password:
        print("Error: Passwords do not match.")
        return

    db = SessionLocal()

    try:
        existing_user = db.scalar(
            select(User).where(User.email == email)
        )

        if existing_user:
            print("\nAn account with this email already exists.")
            return

        admin = User(
            full_name=full_name,
            email=email,
            hashed_password=hash_password(password),
            role="admin",
            branch_name=None,
            is_active=True
        )

        db.add(admin)
        db.commit()
        db.refresh(admin)

        print("\n========================================")
        print("       ADMIN CREATED SUCCESSFULLY!")
        print("========================================")
        print(f"Admin ID: {admin.id}")
        print(f"Name: {admin.full_name}")
        print(f"Email: {admin.email}")
        print(f"Role: {admin.role}")
        print("\nYou can now log in through MS UTILITIES Track.")

    except Exception as error:
        db.rollback()
        print(f"\nAdmin creation failed: {error}")

    finally:
        db.close()


if __name__ == "__main__":
    create_admin()
