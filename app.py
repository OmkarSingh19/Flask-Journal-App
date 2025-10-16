import json
import os
import sqlite3
from datetime import datetime

from flask import (
    Flask,
    flash,
    g,
    get_flashed_messages,
    jsonify,
    render_template,
    request,
)


app = Flask(__name__, template_folder="templates", static_folder="static")
app.config["SECRET_KEY"] = "change-me"
app.config["DATABASE"] = os.path.join(app.root_path, "notes.db")


def get_db():
    if "db" not in g:
        needs_tables = not os.path.exists(app.config["DATABASE"])
        g.db = sqlite3.connect(app.config["DATABASE"])
        g.db.row_factory = sqlite3.Row
        if needs_tables:
            init_db()
    return g.db


def close_db(_=None):
    db = g.pop("db", None)
    if db is not None:
        db.close()


app.teardown_appcontext(close_db)


def init_db():
    db = sqlite3.connect(app.config["DATABASE"])
    db.execute(
        """
        CREATE TABLE IF NOT EXISTS notes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            content TEXT NOT NULL,
            date_created TEXT NOT NULL
        )
        """
    )
    db.commit()
    db.close()


def row_to_dict(row):
    return {
        "id": row["id"],
        "title": row["title"],
        "content": row["content"],
        "date_created": row["date_created"],
    }


def fetch_notes(search_term=None):
    db = get_db()
    if search_term:
        like_term = f"%{search_term.lower()}%"
        rows = db.execute(
            """
            SELECT id, title, content, date_created
            FROM notes
            WHERE LOWER(title) LIKE ? OR LOWER(content) LIKE ?
            ORDER BY datetime(date_created) DESC
            """,
            (like_term, like_term),
        ).fetchall()
    else:
        rows = db.execute(
            """
            SELECT id, title, content, date_created
            FROM notes
            ORDER BY datetime(date_created) DESC
            """
        ).fetchall()
    return [row_to_dict(row) for row in rows]


@app.template_filter("friendly_date")
def friendly_date(value):
    if not value:
        return ""
    try:
        dt = datetime.fromisoformat(value)
        return dt.strftime("%b %d, %Y %I:%M %p")
    except ValueError:
        return value


@app.route("/", methods=["GET"])
def index():
    search = request.args.get("search", "").strip()
    notes = fetch_notes(search)
    context = {
        "notes": notes,
        "notes_data": json.dumps(notes),
        "search": search,
        "active_note": None,
    }
    return render_template("index.html", **context)


@app.route("/edit/<int:note_id>", methods=["GET"])
def edit_page(note_id):
    db = get_db()
    row = db.execute(
        "SELECT id, title, content, date_created FROM notes WHERE id = ?",
        (note_id,),
    ).fetchone()
    if row is None:
        return render_template("edit.html", active_note=None, notes=[], notes_data="[]", search=""), 404
    notes = fetch_notes()
    context = {
        "notes": notes,
        "notes_data": json.dumps(notes),
        "search": "",
        "active_note": row_to_dict(row),
    }
    return render_template("edit.html", **context)


@app.route("/notes", methods=["GET"])
def list_notes():
    search = request.args.get("search", "").strip()
    notes = fetch_notes(search)
    return jsonify({"success": True, "notes": notes})


@app.route("/notes", methods=["POST"])
def create_note():
    payload = request.get_json(silent=True) or request.form
    title = (payload.get("title") or "").strip()
    content = (payload.get("content") or "").strip()
    if not title:
        return jsonify({"success": False, "message": "Title is required."}), 400
    timestamp = datetime.utcnow().isoformat()
    db = get_db()
    cursor = db.execute(
        "INSERT INTO notes (title, content, date_created) VALUES (?, ?, ?)",
        (title, content, timestamp),
    )
    db.commit()
    note_id = cursor.lastrowid
    note = {
        "id": note_id,
        "title": title,
        "content": content,
        "date_created": timestamp,
    }
    flash("Note added.", "success")
    return jsonify({"success": True, "message": "Note added.", "note": note})


@app.route("/notes/<int:note_id>", methods=["GET"])
def get_note(note_id):
    db = get_db()
    row = db.execute(
        "SELECT id, title, content, date_created FROM notes WHERE id = ?",
        (note_id,),
    ).fetchone()
    if row is None:
        return jsonify({"success": False, "message": "Note not found."}), 404
    return jsonify({"success": True, "note": row_to_dict(row)})


@app.route("/notes/<int:note_id>", methods=["PUT"])
def update_note(note_id):
    payload = request.get_json(silent=True) or {}
    title = (payload.get("title") or "").strip()
    content = (payload.get("content") or "").strip()
    if not title:
        return jsonify({"success": False, "message": "Title is required."}), 400
    db = get_db()
    row = db.execute("SELECT id FROM notes WHERE id = ?", (note_id,)).fetchone()
    if row is None:
        return jsonify({"success": False, "message": "Note not found."}), 404
    db.execute(
        "UPDATE notes SET title = ?, content = ? WHERE id = ?",
        (title, content, note_id),
    )
    db.commit()
    updated = db.execute(
        "SELECT id, title, content, date_created FROM notes WHERE id = ?",
        (note_id,),
    ).fetchone()
    flash("Note updated.", "info")
    return jsonify({"success": True, "message": "Note updated.", "note": row_to_dict(updated)})


@app.route("/notes/<int:note_id>", methods=["DELETE"])
def delete_note(note_id):
    db = get_db()
    row = db.execute("SELECT id FROM notes WHERE id = ?", (note_id,)).fetchone()
    if row is None:
        return jsonify({"success": False, "message": "Note not found."}), 404
    db.execute("DELETE FROM notes WHERE id = ?", (note_id,))
    db.commit()
    flash("Note deleted.", "warning")
    return jsonify({"success": True, "message": "Note deleted."})


@app.route("/messages", methods=["GET"])
def pop_messages():
    messages = get_flashed_messages(with_categories=True)
    formatted = [
        {
            "category": category,
            "message": message,
        }
        for category, message in messages
    ]
    return jsonify({"success": True, "messages": formatted})


if __name__ == "__main__":
    os.makedirs(os.path.dirname(app.config["DATABASE"]), exist_ok=True)
    with app.app_context():
        init_db()
    app.run(debug=True)
