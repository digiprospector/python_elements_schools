import random
from problem_catalog import PROJECT_CATALOG, generate_template_problems, find_catalog_entry
import sys

def test_all_template_projects():
    projects = [
        "应用题：有余数除法",
        "应用题：两步混合运算"
    ]
    
    for proj in projects:
        print(f"\n--- Testing project: {proj} ---")
        entry = find_catalog_entry("数学", "小二下", proj)
        config = entry["practice_config"]
        
        # Test each tag group
        for group in config["tag_groups"]:
            print(f"  Tag group: {group['title']}")
            for option in group["options"]:
                # Try to generate 150 problems for this specific tag
                problems = generate_template_problems(entry, 150, [option])
                print(f"    Tag '{option}': Generated {len(problems)} problems")
                if len(problems) < 150:
                    print(f"      !!! SHORTAGE detected for {option}")

if __name__ == "__main__":
    test_all_template_projects()
