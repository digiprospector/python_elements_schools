#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Math practice system Flask app.
"""

import os
import random
import secrets

from flask import Flask, jsonify, render_template, request, session

from database_v3 import DatabaseSchemaError, DatabaseWriteError, MathDatabase
from problem_catalog import (
    PROJECT_CATALOG,
    build_project_problems,
    build_template_filter_description,
    build_scope_tags,
    filter_problems_by_selected_groups,
    find_catalog_entry,
    format_answer,
    generate_template_problems,
    get_filtered_templates,
    get_scope_from_tags,
    get_catalog_for_ui,
    normalize_tag_groups,
    get_selected_tag_groups,
    is_template_project,
)

app = Flask(__name__)


class AppConfigError(RuntimeError):
    """Raised when required application configuration is missing."""


is_vercel_runtime = os.environ.get("VERCEL_ENV") in {"preview", "production"} or os.environ.get("VERCEL") == "1"


def _get_stable_secret_key():
    """Return a stable secret key for local development.

    When FLASK_SECRET_KEY is not set, generate a random key once and persist it
    to a local file so that Flask sessions survive server restarts (including
    debug auto-reload).
    """
    env_key = os.environ.get("FLASK_SECRET_KEY")
    if env_key:
        return env_key

    key_file = os.path.join(os.path.dirname(__file__), ".flask_secret_key")
    if os.path.exists(key_file):
        with open(key_file, "r") as f:
            stored = f.read().strip()
            if stored:
                return stored

    new_key = secrets.token_hex(32)
    with open(key_file, "w") as f:
        f.write(new_key)
    return new_key


app.secret_key = _get_stable_secret_key()
app.config.update(
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=is_vercel_runtime,
)

db = None
seed_checked = False


def ensure_problem_banks_seeded(db):
    for entry in PROJECT_CATALOG:
        if is_template_project(entry):
            continue

        scope_tags = build_scope_tags(entry["subject"], entry["grade"], entry["project"])
        existing_count = db.get_problem_count(required_tags=scope_tags)
        expected_count = int(entry.get("expected_count") or 0)

        if existing_count > 0 and expected_count > 0 and existing_count < expected_count:
            print(
                f"检测到题库不完整: {entry['subject']} / {entry['grade']} / {entry['project']} "
                f"(当前 {existing_count}, 期望 {expected_count})，正在重建"
            )
            deleted = db.purge_project_data(scope_tags)
            print(f"已清理旧题 {deleted} 道，开始重新初始化")
            existing_count = 0

        if existing_count > 0 and (expected_count == 0 or existing_count >= expected_count):
            print(
                f"题库已存在: {entry['subject']} / {entry['grade']} / {entry['project']} "
                f"({existing_count} 题)"
            )
            continue

        print(f"正在初始化题库: {entry['subject']} / {entry['grade']} / {entry['project']}")
        problems = build_project_problems(entry)
        inserted = db.insert_problems(problems)
        print(f"题库初始化完成: {entry['project']} ({inserted} 题)")


def get_current_selection():
    subject = session.get("subject", "")
    grade = session.get("grade", "")
    projects = session.get("projects", [])
    if not projects and session.get("project"):
        projects = [session.get("project")]

    if not subject or not grade or not projects:
        return None

    valid_projects = []
    for project in projects:
        if find_catalog_entry(subject, grade, project):
            valid_projects.append(project)

    if not valid_projects:
        return None

    return {"subject": subject, "grade": grade, "projects": valid_projects}


def get_scope_tags_from_selection(selection):
    return build_scope_tags(selection["subject"], selection["grade"], selection["project"])


def build_practice_settings_scope_key(selection):
    return "::".join([selection["subject"], selection["grade"], "++".join(selection["projects"])])


def get_allowed_practice_tags(catalog_entry):
    allowed_tags = set()
    practice_config = catalog_entry.get("practice_config") or {}
    for group in normalize_tag_groups(practice_config):
        allowed_tags.update(group.get("options", []))
    return allowed_tags


def validate_required_tag_groups(catalog_entry, type_value, selected_tags):
    for group in get_selected_tag_groups(catalog_entry, selected_tags, type_value):
        if group["required"] and not group["selected_options"]:
            raise ValueError(f"请至少选择一个“{group['title'] or '筛选条件'}”")


def normalize_practice_settings(selection, settings):
    catalog_entry = find_catalog_entry(selection["subject"], selection["grade"], selection["project"])
    if not catalog_entry:
        raise ValueError("当前学习路径无效")

    practice_config = catalog_entry.get("practice_config") or {}

    try:
        count = int(settings.get("count", 10))
    except (TypeError, ValueError):
        raise ValueError("题目数量无效") from None

    if count < 1 or count > 500:
        raise ValueError("题目数量超出允许范围")

    raw_type_value = settings.get("type", "")
    if raw_type_value is None:
        raw_type_value = ""
    type_value = str(raw_type_value).strip()
    allowed_types = {option.get("value", "") for option in practice_config.get("type_options", [])}
    if type_value not in allowed_types:
        raise ValueError("题目类型无效")

    tags = settings.get("tags", [])
    if not isinstance(tags, list):
        raise ValueError("标签格式无效")

    allowed_tags = get_allowed_practice_tags(catalog_entry)
    normalized_tags = []
    for tag in tags:
        tag_value = str(tag).strip()
        if not tag_value:
            continue
        if tag_value not in allowed_tags:
            raise ValueError("包含未支持的标签")
        if tag_value not in normalized_tags:
            normalized_tags.append(tag_value)

    validate_required_tag_groups(catalog_entry, type_value, normalized_tags)

    return {
        "count": count,
        "type": type_value,
        "tags": normalized_tags,
    }


def strip_scope_tags(tags):
    if isinstance(tags, str):
        tag_list = [tag for tag in tags.split(",") if tag]
    else:
        tag_list = list(tags)
    return [tag for tag in tag_list if not (tag.startswith("科目:") or tag.startswith("年级:") or tag.startswith("项目:"))]


def serialize_problem(problem):
    serialized = dict(problem)
    scope = get_scope_from_tags(serialized["tags"])
    if scope:
        entry = find_catalog_entry(scope["subject"], scope["grade"], scope["project"])
    else:
        entry = None

    answer_mode = entry["answer_mode"] if entry else "integer"
    serialized["answer_mode"] = answer_mode
    serialized["answer_display"] = format_answer(answer_mode, serialized["answer"])
    return serialized


config_path = os.path.join(os.path.dirname(__file__), "config.py")


def is_truthy_env(name, default=False):
    value = os.environ.get(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def should_auto_seed_problem_banks():
    if "AUTO_SEED_PROBLEM_BANKS" in os.environ:
        return is_truthy_env("AUTO_SEED_PROBLEM_BANKS")
    return not is_truthy_env("VERCEL")


def load_supabase_config():
    env_url = os.environ.get("SUPABASE_URL", "").strip()
    env_key = os.environ.get("SUPABASE_KEY", "").strip()

    if env_url and env_key:
        return env_url, env_key

    if os.path.exists(config_path):
        from config import SUPABASE_KEY, SUPABASE_URL

        if (
            SUPABASE_URL != "https://your-project.supabase.co"
            and SUPABASE_KEY != "your-anon-key"
        ):
            return SUPABASE_URL, SUPABASE_KEY

    raise AppConfigError(
        "缺少 Supabase 配置。请设置环境变量 SUPABASE_URL 和 SUPABASE_KEY，"
        "或在本地 config.py 中填入真实配置。"
    )


def get_db():
    global db, seed_checked

    if db is None:
        supabase_url, supabase_key = load_supabase_config()
        db = MathDatabase(supabase_url, supabase_key)

    if not seed_checked and should_auto_seed_problem_banks():
        ensure_problem_banks_seeded(db)
        seed_checked = True

    return db


def normalize_generated_problem_payload(problem_payload):
    if not isinstance(problem_payload, dict):
        raise ValueError("参数错误")

    required_fields = ["question", "num1", "num2", "answer", "type", "tags"]
    for field in required_fields:
        if field not in problem_payload:
            raise ValueError("参数错误")

    try:
        num1 = int(problem_payload["num1"])
        num2 = int(problem_payload["num2"])
        answer = int(problem_payload["answer"])
    except (TypeError, ValueError):
        raise ValueError("参数错误") from None

    question = str(problem_payload["question"]).strip()
    problem_type = str(problem_payload["type"]).strip()
    tags = problem_payload["tags"]
    if isinstance(tags, list):
        tags = ",".join([str(tag).strip() for tag in tags if str(tag).strip()])
    else:
        tags = str(tags).strip()

    if not question or not problem_type or not tags:
        raise ValueError("参数错误")

    return {
        "question": question,
        "num1": num1,
        "num2": num2,
        "answer": answer,
        "type": problem_type,
        "tags": tags,
    }


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/practice")
def practice():
    return render_template("practice.html")


@app.route("/statistics")
def statistics():
    return render_template("statistics.html")


@app.route("/wrong-book")
def wrong_book():
    return render_template("wrong_book.html")


@app.route("/api/login", methods=["POST"])
def login():
    data = request.get_json() or {}
    username = data.get("username", "").strip()

    if not username:
        return jsonify({"success": False, "message": "用户名不能为空"})

    try:
        database = get_db()
        user_id = database.add_user(username)
    except AppConfigError as exc:
        return jsonify({"success": False, "message": str(exc)}), 500
    except DatabaseSchemaError as exc:
        return jsonify({"success": False, "message": str(exc)}), 500
    except DatabaseWriteError as exc:
        return jsonify({"success": False, "message": f"Supabase 写入失败: {exc}"}), 500

    session["user_id"] = user_id
    session["username"] = username

    return jsonify({"success": True, "user_id": user_id, "username": username})


@app.route("/api/session_state", methods=["GET"])
def session_state():
    practice_settings = None

    if "user_id" in session:
        selection = get_current_selection()
        if selection:
            try:
                database = get_db()
                settings_map = database.get_user_practice_settings(session["user_id"])
                practice_settings = settings_map.get(build_practice_settings_scope_key(selection))
            except AppConfigError as exc:
                return jsonify({"success": False, "message": str(exc)}), 500
            except (DatabaseSchemaError, DatabaseWriteError) as exc:
                return jsonify({"success": False, "message": str(exc)}), 500

    return jsonify(
        {
            "success": True,
            "logged_in": "user_id" in session,
            "username": session.get("username", ""),
            "selection": {
                "subject": session.get("subject", ""),
                "grade": session.get("grade", ""),
                "projects": session.get("projects", [session.get("project")] if session.get("project") else []),
            },
            "catalog": get_catalog_for_ui(),
            "practice_settings": practice_settings,
        }
    )


@app.route("/api/set_learning_path", methods=["POST"])
def set_learning_path():
    if "user_id" not in session:
        return jsonify({"success": False, "message": "请先登录"})

    data = request.get_json() or {}
    subject = data.get("subject", "").strip()
    grade = data.get("grade", "").strip()
    projects = data.get("projects", [])

    if not isinstance(projects, list) or not projects:
        # Fallback to single project for backward compatibility
        project = data.get("project", "").strip()
        if project:
            projects = [project]

    if not projects:
        return jsonify({"success": False, "message": "请至少选择一个项目"})

    valid_projects = []
    for project_name in projects:
        if find_catalog_entry(subject, grade, project_name):
            valid_projects.append(project_name)

    if not valid_projects:
        return jsonify({"success": False, "message": "学习路径选择无效"})

    session["subject"] = subject
    session["grade"] = grade
    session["projects"] = valid_projects
    # For backward comp with index.html if still using single project key
    session["project"] = valid_projects[0]

    return jsonify(
        {
            "success": True,
            "selection": {
                "subject": subject,
                "grade": grade,
                "projects": valid_projects,
            },
        }
    )


@app.route("/api/save_practice_settings", methods=["POST"])
def save_practice_settings():
    if "user_id" not in session:
        return jsonify({"success": False, "message": "请先登录"}), 401

    selection = get_current_selection()
    if not selection:
        return jsonify({"success": False, "message": "请先选择科目、年级和项目"}), 400

    data = request.get_json() or {}

    try:
        database = get_db()
        # If frontend sends explicit project settings map, we save it directly
        if "project_settings" in data:
            final_settings = data["project_settings"]
        else:
            # Single project or legacy mode
            single_selection = {
                "subject": selection["subject"],
                "grade": selection["grade"],
                "project": selection["projects"][0]
            }
            final_settings = normalize_practice_settings(single_selection, data)

        database.save_user_practice_settings(
            session["user_id"],
            build_practice_settings_scope_key(selection),
            final_settings,
        )
    except ValueError as exc:
        return jsonify({"success": False, "message": str(exc)}), 400
    except (AppConfigError, DatabaseSchemaError, DatabaseWriteError) as exc:
        return jsonify({"success": False, "message": str(exc)}), 500

    return jsonify({"success": True, "practice_settings": final_settings})


@app.route("/api/get_problems", methods=["GET"])
def get_problems():
    if "user_id" not in session:
        return jsonify({"success": False, "message": "请先登录"}), 401

    selection = get_current_selection()
    if not selection:
        return jsonify({"success": False, "message": "请先选择科目、年级和项目"}), 400

    total_count = request.args.get("count", 10, type=int)
    problem_type = request.args.get("type", None)
    tags = request.args.getlist("tags[]")
    
    # Per-project settings (JSON string encoded in URL)
    # Format: {"Project Name": {"type": "Type", "tags": ["Tag1", "Tag2"]}, ...}
    project_settings_raw = request.args.get("project_settings", None)
    project_settings = {}
    if project_settings_raw:
        import json
        try:
            project_settings = json.loads(project_settings_raw)
        except (ValueError, TypeError):
            pass

    is_combined = len(selection["projects"]) > 1
    
    # Combined mode logic: pick problems from each project
    all_combined_problems = []
    database = get_db()
    
    # DEBUG LOGGING FOR COUNT ISSUES
    with open("exports_debug.log", "a", encoding="utf-8") as f:
        import datetime
        timestamp = datetime.datetime.now().isoformat()
        f.write(f"\n[{timestamp}] Request count: {total_count}, combined: {is_combined}, projects: {selection['projects']}\n")

    
    # Calculate specific counts if provided
    project_counts = {}
    if is_combined:
        group_sum = 0
        has_custom_counts = False
        temp_project_counts = {}
        for p in selection["projects"]:
            if p in project_settings and "count" in project_settings[p]:
                p_count = int(project_settings[p]["count"])
                temp_project_counts[p] = p_count
                group_sum += p_count
                has_custom_counts = True
        
        if has_custom_counts and group_sum > 0:
            # Scale each project count by the multiplier (for multiple groups)
            multiplier = max(1, total_count // group_sum)
            for p, p_count in temp_project_counts.items():
                project_counts[p] = p_count * multiplier
            
            # Ensure the sum matches total_count exactly by distributing any remainder
            current_sum = sum(project_counts.values())
            if current_sum < total_count:
                # Add remainder to the first project
                first_p = selection["projects"][0]
                project_counts[first_p] += (total_count - current_sum)
            
            # Update total_count for logging
            total_count = sum(project_counts.values())
        else:
            # Default logic: divide equally
            base_count = total_count // len(selection["projects"])
            remainder = total_count % len(selection["projects"])
            for i, p in enumerate(selection["projects"]):
                project_counts[p] = base_count + (1 if i < remainder else 0)
    else:
        project_counts[selection["projects"][0]] = total_count


    try:
        for project_name in selection["projects"]:
            current_count = project_counts.get(project_name, 0)
            if current_count <= 0:
                continue
                
            catalog_entry = find_catalog_entry(selection["subject"], selection["grade"], project_name)
            if not catalog_entry:
                continue

            # Check for per-project settings override
            current_tags = tags
            current_type = problem_type
            if project_name in project_settings:
                current_type = project_settings[project_name].get("type", problem_type)
                current_tags = project_settings[project_name].get("tags", tags)

            # In combined mode, we apply specific project tags if provided, otherwise random
            if is_combined:
                if is_template_project(catalog_entry):
                    proj_problems = generate_template_problems(catalog_entry, current_count, current_tags, current_type or "")
                else:
                    scope_tags = build_scope_tags(selection["subject"], selection["grade"], project_name)
                    if current_tags:
                        candidate_problems = database.get_all_problems_by_filters(current_type, scope_tags)
                        selected_groups = get_selected_tag_groups(catalog_entry, current_tags, current_type or "")
                        filtered_problems = filter_problems_by_selected_groups(candidate_problems, selected_groups)
                        random.SystemRandom().shuffle(filtered_problems)
                        proj_problems = filtered_problems[:current_count]
                    else:
                        proj_problems = database.get_problems_by_filters(current_count, current_type, scope_tags)
            else:
                # Single project selection - use full filtering logic
                try:
                    # Normalized request needs a single project name for tag validation
                    prog_selection = {"subject": selection["subject"], "grade": selection["grade"], "project": project_name}
                    normalized_request = normalize_practice_settings(
                        prog_selection,
                        {"count": current_count, "type": problem_type, "tags": tags},
                    )
                    current_count = normalized_request["count"]
                    problem_type = normalized_request["type"] or None
                    tags = normalized_request["tags"]
                except ValueError as exc:
                    return jsonify({"success": False, "message": str(exc)}), 400

                if is_template_project(catalog_entry):
                    proj_problems = generate_template_problems(catalog_entry, current_count, tags, problem_type or "")
                else:
                    scope_tags = build_scope_tags(selection["subject"], selection["grade"], project_name)
                    if tags:
                        candidate_problems = database.get_all_problems_by_filters(problem_type, scope_tags)
                        selected_groups = get_selected_tag_groups(catalog_entry, tags, problem_type or "")
                        filtered_problems = filter_problems_by_selected_groups(candidate_problems, selected_groups)
                        random.SystemRandom().shuffle(filtered_problems)
                        proj_problems = filtered_problems[:current_count]
                    else:
                        proj_problems = database.get_problems_by_filters(current_count, problem_type, scope_tags)

            all_combined_problems.extend(proj_problems)
            with open("exports_debug.log", "a", encoding="utf-8") as f:
                f.write(f"  Project: {project_name}, Requested: {current_count}, Collected: {len(proj_problems)}\n")

        if not all_combined_problems:
            return jsonify({"success": False, "message": "没有找到符合条件的题目，请调整选择。"}), 400

        # Shuffle again to interleave projects
        random.SystemRandom().shuffle(all_combined_problems)
        
        return jsonify({
            "success": True, 
            "problems": [serialize_problem(p) for p in all_combined_problems]
        })

    except AppConfigError as exc:
        return jsonify({"success": False, "message": str(exc)}), 500
    except (DatabaseSchemaError, DatabaseWriteError) as exc:
        return jsonify({"success": False, "message": str(exc)}), 500


@app.route("/api/debug_problems", methods=["GET"])
def debug_problems():
    selection = get_current_selection()
    if not selection:
        return jsonify({"success": False, "message": "请先选择科目、年级和项目"}), 400

    problem_type = request.args.get("type", None)
    tags = request.args.getlist("tags[]")

    try:
        normalized_request = normalize_practice_settings(
            selection,
            {"count": 10, "type": problem_type, "tags": tags},
        )
    except ValueError as exc:
        return jsonify({"success": False, "message": str(exc)}), 400

    problem_type = normalized_request["type"] or None
    tags = normalized_request["tags"]
    catalog_entry = find_catalog_entry(selection["subject"], selection["grade"], selection["project"])

    try:
        if catalog_entry and is_template_project(catalog_entry):
            desc = build_template_filter_description(catalog_entry, tags, problem_type or "")
            problems = generate_template_problems(catalog_entry, 10, tags, problem_type or "")
        else:
            scope_tags = get_scope_tags_from_selection(selection)
            database = get_db()
            desc, problems = database.debug_problems_by_filters(problem_type, scope_tags)
            if tags:
                selected_groups = get_selected_tag_groups(catalog_entry, tags, problem_type or "")
                desc = f"{desc} | {build_template_filter_description(catalog_entry, tags, problem_type or '')}"
                problems = filter_problems_by_selected_groups(problems, selected_groups)
    except AppConfigError as exc:
        return jsonify({"success": False, "message": str(exc)}), 500
    except (DatabaseSchemaError, DatabaseWriteError) as exc:
        return jsonify({"success": False, "message": str(exc)}), 500

    print(f"\n[DEBUG] Query: {desc}")
    print(f"[DEBUG] 匹配题目数量: {len(problems)}")

    return jsonify(
        {
            "success": True,
            "sql": desc,
            "total": len(problems),
            "problems": [serialize_problem(problem) for problem in problems],
        }
    )


@app.route("/api/submit_answer", methods=["POST"])
def submit_answer():
    if "user_id" not in session:
        return jsonify({"success": False, "message": "请先登录"})

    data = request.get_json() or {}
    problem_id = data.get("problem_id")
    generated_problem = data.get("problem")
    user_answer = data.get("user_answer")

    if user_answer is None:
        return jsonify({"success": False, "message": "参数错误"})

    try:
        user_answer = int(user_answer)
    except ValueError:
        return jsonify({"success": False, "message": "答案必须是数字"})

    try:
        database = get_db()
        resolved_problem_id = None

        if problem_id is not None:
            try:
                resolved_problem_id = int(problem_id)
            except (TypeError, ValueError):
                resolved_problem_id = None

        if resolved_problem_id is None:
            if not generated_problem:
                return jsonify({"success": False, "message": "参数错误"})
            normalized_problem = normalize_generated_problem_payload(generated_problem)
            inserted = database.insert_problems_and_return([normalized_problem])
            if not inserted:
                raise DatabaseWriteError("生成题目落库失败")
            resolved_problem_id = inserted[0]["id"]

        is_correct = database.record_answer(session["user_id"], resolved_problem_id, user_answer)
        problem = database.get_problem_by_id(resolved_problem_id)
    except AppConfigError as exc:
        return jsonify({"success": False, "message": str(exc)}), 500
    except (DatabaseSchemaError, DatabaseWriteError) as exc:
        return jsonify({"success": False, "message": str(exc)}), 500

    if problem:
        serialized_problem = serialize_problem(problem)
        correct_answer = serialized_problem["answer"]
        correct_answer_display = serialized_problem["answer_display"]
    else:
        correct_answer = None
        correct_answer_display = None

    return jsonify(
        {
            "success": True,
            "is_correct": is_correct,
            "correct_answer": correct_answer,
            "correct_answer_display": correct_answer_display,
        }
    )


@app.route("/api/get_statistics", methods=["GET"])
def get_statistics():
    if "user_id" not in session:
        return jsonify({"success": False, "message": "请先登录"})

    try:
        database = get_db()
        stats = database.get_user_statistics(session["user_id"])
    except AppConfigError as exc:
        return jsonify({"success": False, "message": str(exc)}), 500
    except (DatabaseSchemaError, DatabaseWriteError) as exc:
        return jsonify({"success": False, "message": str(exc)}), 500

    if stats["total_answers"] > 0:
        stats["accuracy"] = round(stats["correct_count"] / stats["total_answers"] * 100, 1)
    else:
        stats["accuracy"] = 0

    stats["username"] = session.get("username", "")
    stats["selection"] = {
        "subject": session.get("subject", ""),
        "grade": session.get("grade", ""),
        "project": session.get("project", ""),
    }

    return jsonify({"success": True, "statistics": stats})


@app.route("/api/logout", methods=["POST"])
def logout():
    session.clear()
    return jsonify({"success": True})


@app.route("/api/get_wrong_problems", methods=["GET"])
def get_wrong_problems():
    if "user_id" not in session:
        return jsonify({"success": False, "message": "请先登录"})

    try:
        database = get_db()
        wrong_problems = database.get_wrong_problems(session["user_id"])
    except AppConfigError as exc:
        return jsonify({"success": False, "message": str(exc)}), 500
    except (DatabaseSchemaError, DatabaseWriteError) as exc:
        return jsonify({"success": False, "message": str(exc)}), 500

    selection = get_current_selection()
    if selection:
        scope_tags = set(get_scope_tags_from_selection(selection))
        wrong_problems = [
            problem
            for problem in wrong_problems
            if scope_tags.issubset(set(problem["tags"].split(",")))
        ]

    return jsonify({"success": True, "wrong_problems": [serialize_problem(problem) for problem in wrong_problems]})


@app.route("/api/get_similar_problems", methods=["POST"])
def get_similar_problems():
    if "user_id" not in session:
        return jsonify({"success": False, "message": "请先登录"})

    selection = get_current_selection()
    if not selection:
        return jsonify({"success": False, "message": "请先选择科目、年级和项目"}), 400

    data = request.get_json() or {}
    tags = data.get("tags")
    count = data.get("count", 10)
    exclude_id = data.get("exclude_id")

    if not tags:
        return jsonify({"success": False, "message": "参数错误"})

    try:
        candidate_count = max(int(count) * 20, 100)
        scope_tags = set(get_scope_tags_from_selection(selection))
        content_tags = strip_scope_tags(tags)
        if len(content_tags) < 2:
            return jsonify({"success": False, "message": "当前题目的有效相似标签不足。"}), 400
        database = get_db()
        problems = database.get_similar_problems(",".join(content_tags), candidate_count, exclude_id)
    except AppConfigError as exc:
        return jsonify({"success": False, "message": str(exc)}), 500
    except (DatabaseSchemaError, DatabaseWriteError) as exc:
        return jsonify({"success": False, "message": str(exc)}), 500

    scoped_problems = [
        problem
        for problem in problems
        if scope_tags.issubset(set(problem["tags"].split(",")))
    ][: int(count)]

    return jsonify({"success": True, "problems": [serialize_problem(problem) for problem in scoped_problems]})


if __name__ == "__main__":
    app.run(debug=True, host="0.0.0.0", port=5000)
