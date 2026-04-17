import sys
import os

# Add the project root to sys.path to import problem_catalog
sys.path.append(os.path.dirname(os.path.abspath(__file__)) + "/..")

from problem_catalog import generate_division_single_digit_bank

def test_gen():
    problems = generate_division_single_digit_bank("数学", "小二下", "除法：被除数和商均为个位数")
    print(f"Total problems generated: {len(problems)}")
    for p in problems[:10]:
        print(f"Q: {p['question']} | A: {p['answer']} | Tags: {p['tags']}")

if __name__ == "__main__":
    test_gen()
