// src/shared/teamPersistence.js

function baseKey(teamId) {
  return `govdraft:${teamId || "unknown"}`;
}

function indexKey(teamId) {
  return `${baseKey(teamId)}:docIndex`;
}

function docKey(teamId, docId) {
  return `${baseKey(teamId)}:doc:${docId}`;
}

/* ---------------------------
   Document Index
---------------------------- */

export function loadDocIndex(teamId) {
  try {
    const raw = localStorage.getItem(indexKey(teamId));
    const parsed = raw ? JSON.parse(raw) : null;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveDocIndex(teamId, docs) {
  try {
    localStorage.setItem(indexKey(teamId), JSON.stringify(docs || []));
  } catch {
    // ignore
  }
}

export function upsertDocInIndex(teamId, docMeta) {
  const docs = loadDocIndex(teamId);
  const existingIdx = docs.findIndex((d) => d.id === docMeta.id);

  const now = Date.now();
  const next = {
    id: docMeta.id,
    name: docMeta.name || "Untitled",
    createdAt: docMeta.createdAt || now,
    updatedAt: docMeta.updatedAt || now,
  };

  if (existingIdx >= 0) {
    docs[existingIdx] = { ...docs[existingIdx], ...next, updatedAt: now };
  } else {
    docs.unshift(next);
  }

  saveDocIndex(teamId, docs);
  return docs;
}

export function renameDocInIndex(teamId, docId, name) {
  const docs = loadDocIndex(teamId);
  const idx = docs.findIndex((d) => d.id === docId);
  if (idx >= 0) {
    docs[idx] = { ...docs[idx], name: name || "Untitled", updatedAt: Date.now() };
    saveDocIndex(teamId, docs);
  }
  return docs;
}

export function deleteDoc(teamId, docId) {
  try {
    localStorage.removeItem(docKey(teamId, docId));
  } catch {
    // ignore
  }
  const docs = loadDocIndex(teamId).filter((d) => d.id !== docId);
  saveDocIndex(teamId, docs);
  return docs;
}

/* ---------------------------
   Per-Document Session State
---------------------------- */

export function loadDocSession(teamId, docId) {
  try {
    const raw = localStorage.getItem(docKey(teamId, docId));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveDocSession(teamId, docId, payload) {
  try {
    localStorage.setItem(docKey(teamId, docId), JSON.stringify(payload));
  } catch {
    // ignore
  }
}

/* ---------------------------
   ✅ AI Interaction Log helpers (ADDITIVE)
---------------------------- */

export function loadAIInteractionLog(teamId, docId) {
  const session = loadDocSession(teamId, docId);
  return session?.aiInteractionLog || null;
}

export function saveAIInteractionLog(teamId, docId, log) {
  const session = loadDocSession(teamId, docId) || {};
  saveDocSession(teamId, docId, {
    ...session,
    aiInteractionLog: log,
  });
}

/* ---------------------------
   Legacy helper (optional)
---------------------------- */

export function clearTeamAll(teamId) {
  const docs = loadDocIndex(teamId);
  for (const d of docs) {
    try {
      localStorage.removeItem(docKey(teamId, d.id));
    } catch {
      // ignore
    }
  }
  try {
    localStorage.removeItem(indexKey(teamId));
  } catch {
    // ignore
  }
}
