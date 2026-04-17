from database_v3 import MathDatabase
from config import SUPABASE_URL, SUPABASE_KEY

def check_filtered_counts():
    db = MathDatabase(SUPABASE_URL, SUPABASE_KEY)
    
    # Check "带余数的除法" with all possible single tags
    tags_pool = ["被除数是一位数", "被除数是两位数", "除数是2", "除数是3", "除数是4", "除数是5", "除数是6", "除数是7", "除数是8", "除数是9"]
    
    print("Checking '带余数的除法' with filters:")
    for tag in tags_pool:
        count = db.get_problem_count(required_tags=["项目:带余数的除法", tag])
        print(f"  Tag: {tag} | Count: {count}")

if __name__ == "__main__":
    check_filtered_counts()
