const api = {
  async fetchNotes(search = "") {
    const url = new URL(`${window.location.origin}/notes`);
    if (search) {
      url.searchParams.set("search", search);
    }
    const response = await fetch(url);
    return response.json();
  },
  async createNote(note) {
    const response = await fetch("/notes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(note),
    });
    return response.json();
  },
  async updateNote(id, note) {
    const response = await fetch(`/notes/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(note),
    });
    return response.json();
  },
  async deleteNote(id) {
    const response = await fetch(`/notes/${id}`, {
      method: "DELETE",
    });
    return response.json();
  },
  async popMessages() {
    const response = await fetch("/messages");
    return response.json();
  },
};

const state = {
  notes: window.initialNotes || [],
  active: null,
  mode: localStorage.getItem("themeMode") || "light",
};

const dom = {
  notesList: document.getElementById("notes-list"),
  noteForm: document.getElementById("note-form"),
  titleInput: document.getElementById("title"),
  contentInput: document.getElementById("content"),
  timestampEl: document.getElementById("note-timestamp"),
  searchInput: document.getElementById("search-input"),
  searchBtn: document.getElementById("search-btn"),
  addBtn: document.getElementById("add-note"),
  deleteBtn: document.getElementById("delete-note"),
  toggleMode: document.getElementById("toggle-mode"),
  toastContainer: document.getElementById("toast-container"),
  html: document.documentElement,
};

function renderNotes(list) {
  dom.notesList.innerHTML = "";
  list.forEach((note) => {
    const item = document.createElement("div");
    item.className = `note-item ${state.active && state.active.id === note.id ? "active" : ""}`;
    item.dataset.id = note.id;
    const snippet = note.content.length > 80 ? `${note.content.slice(0, 80)}…` : note.content;
    item.innerHTML = `
      <div class="note-title">${note.title || "Untitled"}</div>
      <div class="note-snippet">${snippet || "No content"}</div>
      <div class="note-date">${new Date(note.date_created).toLocaleString()}</div>
    `;
    item.addEventListener("click", () => selectNote(note.id));
    dom.notesList.appendChild(item);
  });
  if (!list.length) {
    dom.notesList.innerHTML = '<div class="p-3 text-muted">No notes yet.</div>';
  }
}

function selectNote(id) {
  const note = state.notes.find((n) => n.id === id);
  state.active = note || null;
  updateForm();
  renderNotes(state.notes);
}

function updateForm() {
  if (!state.active) {
    dom.noteForm.dataset.noteId = "";
    dom.noteForm.reset();
    dom.timestampEl.textContent = "";
    return;
  }
  dom.noteForm.dataset.noteId = state.active.id;
  dom.titleInput.value = state.active.title;
  dom.contentInput.value = state.active.content;
  dom.timestampEl.textContent = `Created: ${new Date(state.active.date_created).toLocaleString()}`;
}

function resetForm() {
  state.active = null;
  dom.noteForm.dataset.noteId = "";
  dom.noteForm.reset();
  dom.timestampEl.textContent = "";
  renderNotes(state.notes);
}

function showToast(message, category = "info") {
  const wrapper = document.createElement("div");
  wrapper.innerHTML = `
    <div class="toast align-items-center text-bg-${category} border-0" role="alert" aria-live="assertive" aria-atomic="true">
      <div class="d-flex">
        <div class="toast-body">${message}</div>
        <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast" aria-label="Close"></button>
      </div>
    </div>`;
  const toastEl = wrapper.firstElementChild;
  dom.toastContainer.appendChild(toastEl);
  const toast = new bootstrap.Toast(toastEl, { delay: 2500 });
  toast.show();
  toastEl.addEventListener("hidden.bs.toast", () => toastEl.remove());
}

async function refreshMessages() {
  const res = await api.popMessages();
  if (res.success && Array.isArray(res.messages)) {
    res.messages.forEach(({ message, category }) => {
      const type = category === "warning" ? "warning" : category === "success" ? "success" : "primary";
      showToast(message, type);
    });
  }
}

async function loadNotes(search = "") {
  const res = await api.fetchNotes(search);
  if (res.success) {
    state.notes = res.notes || [];
    if (state.active) {
      const found = state.notes.find((n) => n.id === state.active.id);
      state.active = found || null;
    }
    renderNotes(state.notes);
    updateForm();
  }
}

dom.noteForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const formData = {
    title: dom.titleInput.value.trim(),
    content: dom.contentInput.value.trim(),
  };
  if (!formData.title) {
    showToast("Title is required", "warning");
    return;
  }
  const noteId = dom.noteForm.dataset.noteId;
  if (noteId) {
    const res = await api.updateNote(noteId, formData);
    if (res.success) {
      await loadNotes(dom.searchInput.value.trim());
      selectNote(Number(noteId));
      refreshMessages();
    } else {
      showToast(res.message || "Failed to update note", "warning");
    }
  } else {
    const res = await api.createNote(formData);
    if (res.success) {
      await loadNotes(dom.searchInput.value.trim());
      selectNote(res.note.id);
      refreshMessages();
    } else {
      showToast(res.message || "Failed to create note", "warning");
    }
  }
});

dom.deleteBtn.addEventListener("click", async () => {
  const noteId = dom.noteForm.dataset.noteId;
  if (!noteId) {
    showToast("No note selected", "warning");
    return;
  }
  const confirmed = confirm("Are you sure you want to delete this note?");
  if (!confirmed) {
    return;
  }
  const res = await api.deleteNote(noteId);
  if (res.success) {
    await loadNotes(dom.searchInput.value.trim());
    resetForm();
    refreshMessages();
  } else {
    showToast(res.message || "Failed to delete note", "warning");
  }
});

dom.addBtn.addEventListener("click", () => {
  resetForm();
});

dom.searchBtn.addEventListener("click", () => {
  const term = dom.searchInput.value.trim();
  loadNotes(term);
});

dom.searchInput.addEventListener("keyup", (event) => {
  if (event.key === "Enter") {
    loadNotes(event.target.value.trim());
  }
});

dom.toggleMode.addEventListener("click", () => {
  state.mode = state.mode === "dark" ? "light" : "dark";
  applyTheme();
  localStorage.setItem("themeMode", state.mode);
});

function applyTheme() {
  dom.html.setAttribute("data-bs-theme", state.mode);
}

document.addEventListener("DOMContentLoaded", () => {
  applyTheme();
  renderNotes(state.notes);
  dom.searchInput.value = window.searchTerm || "";
  refreshMessages();
});
