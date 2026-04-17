import json
from problem_catalog import PROJECT_CATALOG, generate_template_problems, find_catalog_entry
import random

def test_generation(project_name, count=150, tags=None):
    print(f"Testing {project_name} for {count} problems...")
    entry = find_catalog_entry("数学", "小二下", project_name)
    if not entry:
        print("Project not found")
        return
    
    if entry.get("template_mode"):
        problems = generate_template_problems(entry, count, tags or [])
        print(f"Generated {len(problems)} problems")
    else:
        print("Database project - cannot test generation without DB")

if __name__ == "__main__":
    # Test word problems
    test_generation("应用题：有余数除法", 150, ["去尾法"])
    test_generation("应用题：有余数除法", 150, ["进一法"])
    test_generation("应用题：两步混合运算", 150, ["先乘后加"])
