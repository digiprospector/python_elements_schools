import sys
import os

# Add the project root to sys.path
sys.path.append(os.path.dirname(os.path.abspath(__file__)) + "/..")

from app import get_db, ensure_problem_banks_seeded
from problem_catalog import build_scope_tags

def main():
    try:
        db = get_db()
        print("Database connected.")
        
        # Purge old versions
        old_scope_1 = build_scope_tags("数学", "小二下", "除法：被除数和商均为个位数")
        deleted_1 = db.purge_project_data(old_scope_1)
        print(f"Purged old version 1: {deleted_1} problems removed.")
        
        old_scope_2 = build_scope_tags("数学", "小二下", "除法：两位数除以一位数（整除）")
        deleted_2 = db.purge_project_data(old_scope_2)
        print(f"Purged old version 2: {deleted_2} problems removed.")
        
        # Seed new project (and others)
        print("Starting seeding process...")
        ensure_problem_banks_seeded(db)
        print("Seeding complete.")
        
    except Exception as e:
        print(f"Error during migration: {e}")

if __name__ == "__main__":
    main()
