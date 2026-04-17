from problem_catalog import PROJECT_CATALOG, generate_template_problems, find_catalog_entry
import random

def count_unique_possibilities(project_name, tags=None):
    entry = find_catalog_entry("数学", "小二下", project_name)
    if not entry.get("template_mode"):
        return None
        
    print(f"Calculating unique possibilities for {project_name} with tags {tags}...")
    
    # We can't easily calculate it analytically, so let's try to generate a huge number
    # and see where it plateaus.
    problems = generate_template_problems(entry, 2000, tags or [])
    return len(problems)

if __name__ == "__main__":
    count1 = count_unique_possibilities("应用题：有余数除法")
    print(f"Total unique (Division): {count1}")
    
    count2 = count_unique_possibilities("应用题：两步混合运算")
    print(f"Total unique (Mixed): {count2}")
    
    # Test specific patterns
    from problem_catalog import MIXED_PATTERN_ORDER_TAG
    for pattern, tag in MIXED_PATTERN_ORDER_TAG.items():
        count = count_unique_possibilities("应用题：两步混合运算", [tag])
        print(f"Total unique ({tag}): {count}")
