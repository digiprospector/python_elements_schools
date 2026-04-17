from database_v3 import MathDatabase
from config import SUPABASE_URL, SUPABASE_KEY

def test_rpc_count():
    db = MathDatabase(SUPABASE_URL, SUPABASE_KEY)
    
    projects = [cl["project"] for cl in [
        {"project": "一位数和两位数加法"},
        {"project": "一位数和两位数减法"},
        {"project": "除法：两位数除以一位数（整除）"},
        {"project": "带余数的除法"}
    ]]
    
    for proj in projects:
        print(f"Testing RPC for {proj} with count 150...")
        tags = [f"科目:数学", f"年级:小二下", f"项目:{proj}"]
        problems = db.get_problems_by_filters(count=150, required_tags=tags)
        print(f"  Received: {len(problems)}")

if __name__ == "__main__":
    test_rpc_count()
