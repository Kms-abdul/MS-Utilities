
from sqlalchemy import inspect
from database import engine
from models import Base

inspector = inspect(engine)

print("\n========== MODEL / DATABASE CHECK ==========\n")

for table_name, model_table in Base.metadata.tables.items():

    print(f"\nTABLE: {table_name}")

    if not inspector.has_table(table_name):
        print("ERROR: Table missing from database!")
        continue

    database_columns = {
        column["name"]
        for column in inspector.get_columns(table_name)
    }

    model_columns = {
        column.name
        for column in model_table.columns
    }

    missing_columns = model_columns - database_columns
    extra_columns = database_columns - model_columns

    if not missing_columns and not extra_columns:
        print("SUCCESS: All columns match!")
    else:
        if missing_columns:
            print("Missing in database:", missing_columns)

        if extra_columns:
            print("Extra in database:", extra_columns)

print("\n========== CHECK COMPLETE ==========")
