from database_v3 import MathDatabase
from config import SUPABASE_URL, SUPABASE_KEY
from problem_catalog import PROJECT_CATALOG

def check_db_counts():
    db = MathDatabase(SUPABASE_URL, SUPABASE_KEY)
    
    for entry in PROJECT_CATALOG:
        if entry.get("template_mode"):
            continue
            
        subject = entry["subject"]
        grade = entry["grade"]
        project = entry["project"]
        
        # Build scope tags similar to build_scope_tags in problem_catalog.py
        tags = [f"科目:{subject}", f"年级:{grade}", f"项目:{project}"]
        
        count = db.get_problem_count(required_tags=tags)
        print(f"Project: {project} | Count: {count}")
        
        # Check specific common cases
        if count < 150:
            print(f"  !!! Warning: Count is less than 150")

if __name__ == "__main__":
    check_db_counts()
