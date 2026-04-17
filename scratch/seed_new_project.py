import sys
import os

# Add the project root to sys.path
sys.path.append(os.path.dirname(os.path.abspath(__file__)) + "/..")

from app import get_db, ensure_problem_banks_seeded

def main():
    try:
        db = get_db()
        print("Database connected. Checking seeding...")
        ensure_problem_banks_seeded(db)
        print("Seeding check complete.")
    except Exception as e:
        print(f"Error during seeding: {e}")

if __name__ == "__main__":
    main()
