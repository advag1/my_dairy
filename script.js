const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const USER_SESSION_KEY = 'weekly_planner_current_user';

let currentUser = null;
let notes = [];
let selectedColor = 'yellow';
let draggedNoteId = null;
let isRegisterMode = false;
let dayOffset = 0; // 0 = 7 ימים החל מהיום הנוכחי
let activeSelection = null; // { dateISO: 'YYYY-MM-DD', dayIndex: 0-6 }
let isShowingSuggestions = false;
let activeSuggestions = [];

// אלמנטים של התחברות
const authModal = document.getElementById('authModal');
const authTitle = document.getElementById('authTitle');
const authDesc = document.getElementById('authDesc');
const authSubmitBtn = document.getElementById('authSubmitBtn');
const authSwitchText = document.getElementById('authSwitchText');
const toggleAuthModeBtn = document.getElementById('toggleAuthModeBtn');
const loginForm = document.getElementById('loginForm');
const loginUsernameInput = document.getElementById('loginUsername');
const loginPasswordInput = document.getElementById('loginPassword');
const loginError = document.getElementById('loginError');
const userBadge = document.getElementById('userBadge');
const displayUsername = document.getElementById('displayUsername');
const displayUserId = document.getElementById('displayUserId');
const logoutBtn = document.getElementById('logoutBtn');

// אלמנטים ראשיים
const boardEl = document.getElementById('weeklyBoard');
const backlogZoneEl = document.getElementById('backlogZone');
const searchInput = document.getElementById('searchInput');
const categoryFilter = document.getElementById('categoryFilter');
const weekRangeEl = document.getElementById('weekRange');
const smartSuggestBtn = document.getElementById('smartSuggestBtn');

// הגדרות ואירועים חוזרים
const settingsModal = document.getElementById('settingsModal');
const enableNoonToggle = document.getElementById('enableNoonToggle');
const recurringForm = document.getElementById('recurringForm');
const recurringListEl = document.getElementById('recurringList');

// מודאל פתק
const modal = document.getElementById('noteModal');
const modalTitle = document.getElementById('modalTitle');
const noteForm = document.getElementById('noteForm');
const noteIdInput = document.getElementById('noteId');
const eventTitleGroup = document.getElementById('eventTitleGroup');
const eventTitleInput = document.getElementById('eventTitleInput');
const dayGroup = document.getElementById('dayGroup');
const noteDateSelect = document.getElementById('noteDateSelect');
const periodGroup = document.getElementById('periodGroup');
const notePeriodInput = document.getElementById('notePeriod');
const categoryGroup = document.getElementById('categoryGroup');
const textGroup = document.getElementById('textGroup');
const colorGroup = document.getElementById('colorGroup');
const dueDateLabel = document.getElementById('dueDateLabel');
const noteCategoryInput = document.getElementById('noteCategory');
const categoryChipsEl = document.getElementById('categoryChips');
const noteTextInput = document.getElementById('noteText');
const noteDueDateInput = document.getElementById('noteDueDate');
const noteEstimateInput = document.getElementById('noteEstimate');
const deleteNoteBtn = document.getElementById('deleteNoteBtn');

// --- התחברות והרשמה ---
toggleAuthModeBtn?.addEventListener('click', () => {
  isRegisterMode = !isRegisterMode;
  loginError?.classList.add('hidden');
  if (isRegisterMode) {
    authTitle.textContent = '✨ יצירת משתמש חדש';
    authDesc.textContent = 'בחרי שם משתמש וסיסמה קבועים:';
    authSubmitBtn.textContent = 'צרי משתמש והיכנסי';
    authSwitchText.textContent = 'כבר יש לך משתמש?';
    toggleAuthModeBtn.textContent = 'התחברי כאן';
  } else {
    authTitle.textContent = '🔒 כניסה ליומן השבועי';
    authDesc.textContent = 'הזיני את שם המשתמש והסיסמה שלך:';
    authSubmitBtn.textContent = 'התחברות';
    authSwitchText.textContent = 'עוד אין לך משתמש?';
    toggleAuthModeBtn.textContent = 'הגדירי שם משתמש וסיסמה כאן';
  }
});

function initSession() {
  const savedUser = localStorage.getItem(USER_SESSION_KEY);
  if (savedUser) {
    try {
      currentUser = JSON.parse(savedUser);
      if (!currentUser.settings) {
        currentUser.settings = {
          enableNoon: false,
          categories: ['בית ספר', 'אודיסאה', 'מבחן', 'משימת בית'],
          recurringEvents: []
        };
      }
      onUserLoggedIn();
      return;
    } catch {
      localStorage.removeItem(USER_SESSION_KEY);
    }
  }
  renderEmptyBoardStructure();
  authModal?.classList.remove('hidden');
}

loginForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  loginError?.classList.add('hidden');
  const username = loginUsernameInput?.value.trim() || '';
  const password = loginPasswordInput?.value || '';

  const endpoint = isRegisterMode ? '/api/register' : '/api/login';
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const data = await res.json();
    if (!res.ok) {
      loginError.textContent = data.error || 'שגיאה';
      loginError.classList.remove('hidden');
      return;
    }
    currentUser = data;
    localStorage.setItem(USER_SESSION_KEY, JSON.stringify(currentUser));
    loginForm.reset();
    onUserLoggedIn();
  } catch {
    loginError.textContent = 'לא ניתן להתחבר לשרת.';
    loginError.classList.remove('hidden');
  }
});

function onUserLoggedIn() {
  authModal?.classList.add('hidden');
  displayUsername.textContent = currentUser.username;
  displayUserId.textContent = currentUser.id;
  userBadge?.classList.remove('hidden');
  syncCategoryFilterOptions();
  fetchNotes();
}

logoutBtn?.addEventListener('click', () => {
  localStorage.removeItem(USER_SESSION_KEY);
  currentUser = null;
  notes = [];
  activeSelection = null;
  stopSuggestions();
  userBadge?.classList.add('hidden');
  renderBoard();
  authModal?.classList.remove('hidden');
});

// --- שמירת הגדרות משתמש בשרת ---
async function saveUserSettings(newSettings) {
  if (!currentUser) return;
  try {
    const res = await fetch(`/api/users/${currentUser.id}/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newSettings)
    });
    if (res.ok) {
      currentUser = await res.json();
      localStorage.setItem(USER_SESSION_KEY, JSON.stringify(currentUser));
      syncCategoryFilterOptions();
      renderBoard();
    }
  } catch (err) {
    console.error('שגיאה בשמירת הגדרות:', err);
  }
}

// --- תקשורת פתקים מול השרת ---
async function fetchNotes() {
  if (!currentUser) return;
  try {
    const res = await fetch(`/api/users/${currentUser.id}/notes`);
    if (res.ok) {
      notes = await res.json();
      renderBoard();
    }
  } catch (err) {
    console.error('שגיאה בטעינת פתקים:', err);
  }
}

async function createNoteOnServer(noteData) {
  if (!currentUser) return;
  try {
    const res = await fetch(`/api/users/${currentUser.id}/notes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(noteData)
    });
    if (res.ok) {
      const created = await res.json();
      notes.push(created);
      renderBoard();
    }
  } catch (err) {
    console.error('שגיאה ביצירת פתק:', err);
  }
}

async function updateNoteOnServer(noteId, updates) {
  if (!currentUser) return;
  const idx = notes.findIndex((n) => n.id === noteId);
  if (idx === -1) return;

  notes[idx] = { ...notes[idx], ...updates };
  renderBoard();

  try {
    await fetch(`/api/users/${currentUser.id}/notes/${noteId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates)
    });
  } catch (err) {
    console.error('שגיאה בעדכון פתק:', err);
  }
}

async function deleteNoteOnServer(noteId) {
  if (!currentUser) return;
  notes = notes.filter((n) => n.id !== noteId);
  renderBoard();

  try {
    await fetch(`/api/users/${currentUser.id}/notes/${noteId}`, { method: 'DELETE' });
  } catch (err) {
    console.error('שגיאה במחיקת פתק:', err);
  }
}

// --- חישוב 7 ימים רצים החל מהיום הנוכחי ---
function getRolling7Days(offsetDays = 0) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const start = new Date(today);
  start.setDate(today.getDate() + offsetDays);

  const dates = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    dates.push(d);
  }
  return dates;
}

function toISODateString(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getSundayISOFromDateISO(isoStr) {
  const [y, m, d] = isoStr.split('-').map(Number);
  const dateObj = new Date(y, m - 1, d);
  dateObj.setDate(dateObj.getDate() - dateObj.getDay());
  return toISODateString(dateObj);
}

function getDayIndexFromISO(isoStr) {
  const [y, m, d] = isoStr.split('-').map(Number);
  return new Date(y, m - 1, d).getDay();
}

function formatShortDate(dateObj) {
  return `${dateObj.getDate()}/${dateObj.getMonth() + 1}`;
}

function getNoteActualDateISO(note) {
  if (Number(note.day) === -1) return '';
  if (note.type === 'event' && note.dueDate) return note.dueDate;
  if (note.scheduledDate) return note.scheduledDate;
  if (note.weekStart) {
    const [y, m, d] = note.weekStart.split('-').map(Number);
    const dt = new Date(y, m - 1, d + Number(note.day));
    return toISODateString(dt);
  }
  return '';
}

// בדיקה אם השעה היא החל מ-14:00 כדי להעביר אוטומטית לערב
function isTimeAfternoonOrEvening(estimateStr) {
  if (!estimateStr) return false;
  const match = String(estimateStr).match(/\b(\d{1,2}):(\d{2})\b/);
  if (!match) return false;
  const hour = Number(match[1]);
  return hour >= 14 && hour <= 23;
}

function parseTimeInMinutes(str) {
  if (!str) return Infinity;
  const match = String(str).match(/\b(\d{1,2}):(\d{2})\b/);
  if (!match) return Infinity;
  return Number(match[1]) * 60 + Number(match[2]);
}

// --- ניווט בין ימים ---
document.getElementById('prevWeekBtn')?.addEventListener('click', () => {
  dayOffset -= 7;
  activeSelection = null;
  renderBoard();
});

document.getElementById('nextWeekBtn')?.addEventListener('click', () => {
  dayOffset += 7;
  activeSelection = null;
  renderBoard();
});

document.getElementById('todayWeekBtn')?.addEventListener('click', () => {
  dayOffset = 0;
  activeSelection = null;
  renderBoard();
});

function toggleSelectDay(dateISO, dayIndex) {
  if (activeSelection && activeSelection.dateISO === dateISO) {
    activeSelection = null;
  } else {
    activeSelection = { dateISO, dayIndex };
  }
  renderBoard();
}

// --- בניית מבנה הלוח ---
function renderEmptyBoardStructure() {
  if (!boardEl || !backlogZoneEl) return;

  const dates7 = getRolling7Days(dayOffset);
  const todayISO = toISODateString(new Date());
  const enableNoon = Boolean(currentUser?.settings?.enableNoon);

  if (weekRangeEl) {
    weekRangeEl.textContent = `${formatShortDate(dates7[0])} - ${formatShortDate(dates7[6])}`;
  }
  boardEl.innerHTML = '';
  backlogZoneEl.innerHTML = '';

  const mainAddBtn = document.getElementById('openNewNoteBtn');
  if (mainAddBtn) {
    mainAddBtn.textContent = activeSelection
      ? `+ הוסף ליום ${DAYS[activeSelection.dayIndex]}`
      : '+ הוסף פתק / מועד';
  }

  dates7.forEach((dateObj) => {
    const colDateISO = toISODateString(dateObj);
    const dayIndex = dateObj.getDay();
    const isToday = colDateISO === todayISO;
    const isSelected = activeSelection && activeSelection.dateISO === colDateISO;

    const col = document.createElement('section');
    col.className = `day-column ${isToday ? 'is-today' : ''} ${isSelected ? 'is-selected-day' : ''}`;
    col.innerHTML = `
      <div class="day-header" title="לחצי לבחירת יום זה כיעד ברירת מחדל">
        <span>יום ${DAYS[dayIndex]} ${isToday ? '(היום)' : ''} ${isSelected ? '📌' : ''}</span>
        <span class="day-date-sub">${formatShortDate(dateObj)}</span>
      </div>
      ${buildPeriodHTML(colDateISO, dayIndex, 'morning', '☀️ בוקר')}
      ${enableNoon ? buildPeriodHTML(colDateISO, dayIndex, 'noon', '🌤️ צהריים') : ''}
      ${buildPeriodHTML(colDateISO, dayIndex, 'evening', '🌙 ערב')}
    `;

    col.querySelector('.day-header')?.addEventListener('click', () =>
      toggleSelectDay(colDateISO, dayIndex)
    );
    boardEl.appendChild(col);
  });
}

function buildPeriodHTML(dateISO, dayIndex, period, label) {
  return `
    <div class="period-section ${period}">
      <div class="period-header">
        <span>${label}</span>
        <button type="button" class="add-mini-btn" onclick="openNewNoteModal('${dateISO}', ${dayIndex}, '${period}')" title="הוסף פתק">+</button>
      </div>
      <div class="notes-dropzone" data-date-iso="${dateISO}" data-day="${dayIndex}" data-period="${period}"></div>
    </div>
  `;
}

// --- רינדור הלוח, אירועים חוזרים, מיון וסימון בוצע למטה ---
function renderBoard() {
  renderEmptyBoardStructure();
  if (!boardEl || !backlogZoneEl) return;

  const enableNoon = Boolean(currentUser?.settings?.enableNoon);
  const recurringEvents = currentUser?.settings?.recurringEvents || [];
  const dates7 = getRolling7Days(dayOffset);
  const visibleDatesSet = new Set(dates7.map(toISODateString));

  // 1. הצגת אירועים חוזרים קבועים (כמו אודיסאה) בכל יום תואם
  dates7.forEach((dateObj) => {
    const dateISO = toISODateString(dateObj);
    const dayIndex = dateObj.getDay();

    recurringEvents.forEach((rec) => {
      if (rec.days.includes(dayIndex)) {
        let targetPeriod = rec.period || 'evening';
        if (targetPeriod === 'noon' && !enableNoon) targetPeriod = 'evening';

        const zone = document.querySelector(
          `.notes-dropzone[data-date-iso="${dateISO}"][data-period="${targetPeriod}"]`
        );
        if (zone) {
          const recEl = document.createElement('article');
          recEl.className = 'sticky-note recurring-card';
          recEl.innerHTML = `
            <div class="note-top">
              <span class="note-category" style="background:#c7d2fe; color:#3730a3;">🔁 קבוע</span>
              ${rec.time ? `<span style="font-size:0.65rem; font-weight:700; color:#4338ca;">⏱️ ${escapeHTML(rec.time)}</span>` : ''}
            </div>
            <div class="note-body" style="font-weight:700; color:#312e81;">${escapeHTML(rec.title)}</div>
          `;
          zone.appendChild(recEl);
        }
      }
    });
  });

  // 2. סינון ומיון משימות
  const query = (searchInput?.value || '').trim().toLowerCase();
  const selectedCat = categoryFilter?.value || 'all';

  const filteredNotes = notes.filter((note) => {
    const matchesSearch =
      !query ||
      note.text.toLowerCase().includes(query) ||
      (note.category && note.category.toLowerCase().includes(query));

    let matchesCategory = true;
    if (selectedCat !== 'all') {
      matchesCategory = note.category === selectedCat || (selectedCat === 'מבחן' && note.type === 'event');
    }
    return matchesSearch && matchesCategory;
  });

  // מיון:
  // א. משימות שבוצעו (done) יורדות הכי למטה!
  // ב. מועדים/מבחנים בראש
  // ג. לפי שעה או סדר ידני (order)
  filteredNotes.sort((a, b) => {
    if (Boolean(a.done) !== Boolean(b.done)) {
      return a.done ? 1 : -1;
    }
    const eventDiff = (b.type === 'event' ? 1 : 0) - (a.type === 'event' ? 1 : 0);
    if (eventDiff !== 0) return eventDiff;

    const orderA = a.order !== undefined ? Number(a.order) : 0;
    const orderB = b.order !== undefined ? Number(b.order) : 0;
    if (orderA !== orderB) return orderA - orderB;

    return parseTimeInMinutes(a.estimate) - parseTimeInMinutes(b.estimate);
  });

  let unscheduledCount = 0;

  filteredNotes.forEach((note) => {
    if (Number(note.day) === -1) {
      unscheduledCount++;
      backlogZoneEl.appendChild(createNoteElement(note));
      return;
    }

    const actualDateISO = getNoteActualDateISO(note);
    if (!actualDateISO || !visibleDatesSet.has(actualDateISO)) return;

    let targetPeriod = note.period || 'evening';
    if (targetPeriod === 'noon' && !enableNoon) targetPeriod = 'evening';

    const zone = document.querySelector(
      `.notes-dropzone[data-date-iso="${actualDateISO}"][data-period="${targetPeriod}"]`
    );
    if (zone) {
      zone.appendChild(createNoteElement(note));
    }
  });

  // 3. הצעות חכמות על הלוח
  let bannerContainer = document.getElementById('suggestionsBannerContainer');
  if (!bannerContainer) {
    bannerContainer = document.createElement('div');
    bannerContainer.id = 'suggestionsBannerContainer';
    boardEl.parentNode.insertBefore(bannerContainer, boardEl);
  }

  if (isShowingSuggestions && activeSuggestions.length > 0) {
    bannerContainer.innerHTML = `
      <div class="suggestions-active-banner">
        <span>💡 מצב הצעות פעיל: לחצי על פתק הצעה בלוח כדי לאשר אותו, או שמרי את כולם.</span>
        <div style="display:flex; gap:8px;">
          <button type="button" class="btn-primary" style="padding:4px 10px; font-size:0.76rem; background:#16a34a;" onclick="acceptAllSuggestions()">אישור הכל ושמור</button>
          <button type="button" class="logout-btn" style="color:#b91c1c; border-color:#fca5a5;" onclick="stopSuggestions()">הפסק הצעות</button>
        </div>
      </div>
    `;
    bannerContainer.style.display = 'block';

    activeSuggestions.forEach((sug) => {
      let targetPeriod = sug.period || 'evening';
      if (targetPeriod === 'noon' && !enableNoon) targetPeriod = 'evening';

      const zone = document.querySelector(
        `.notes-dropzone[data-date-iso="${sug.scheduledDate}"][data-period="${targetPeriod}"]`
      );
      if (zone) {
        const sugCard = createNoteElement({
          id: 'sug-' + sug.noteId,
          type: 'task',
          text: `${sug.text}\n(💡 ${sug.reason})`,
          category: 'הצעה חכמה'
        });
        sugCard.className = 'sticky-note suggested-card';
        sugCard.addEventListener('click', (e) => {
          e.stopPropagation();
          acceptSuggestion(sug);
        });
        zone.appendChild(sugCard);
      }
    });
  } else {
    bannerContainer.style.display = 'none';
  }

  if (smartSuggestBtn && !isShowingSuggestions) {
    if (unscheduledCount > 0) {
      smartSuggestBtn.classList.remove('hidden');
      smartSuggestBtn.textContent = `✨ הצע שיבוץ (${unscheduledCount})`;
    } else {
      smartSuggestBtn.classList.add('hidden');
    }
  }

  if (backlogZoneEl.children.length === 0) {
    backlogZoneEl.innerHTML = `<div class="backlog-empty">אין כרגע משימות ממתינות במחסן.</div>`;
  }

  setupDragAndDrop();
}

// --- יצירת אלמנט פתק או מועד ---
function createNoteElement(note) {
  const isEvent = note.type === 'event';
  const actualDateISO = getNoteActualDateISO(note);

  // בדיקה האם המשימה שובצה לתאריך מאוחר מתאריך ההגשה שלה (איחור)
  const isOverdue = Boolean(
    !isEvent &&
    !note.done &&
    note.dueDate &&
    actualDateISO &&
    actualDateISO > note.dueDate
  );

  const card = document.createElement('article');
  if (isEvent) {
    card.className = `sticky-note event-card ${note.done ? 'done' : ''}`;
  } else {
    card.className = `sticky-note color-${note.color || 'yellow'} ${note.done ? 'done' : ''} ${isOverdue ? 'overdue-note' : ''}`;
  }

  card.draggable = true;
  card.dataset.id = note.id;

  const formattedDue = note.dueDate
    ? note.dueDate.split('-').reverse().slice(0, 2).join('/')
    : '';

  // מועד / מבחן מוצג בשורה אחת ברורה ומובחנת
  if (isEvent) {
    card.innerHTML = `
      <div class="event-inline-row">
        <div class="event-inline-title" title="${escapeHTML(note.text)}">
          <span class="event-tag-pill">🎯 מועד/מבחן</span>
          <span>${escapeHTML(note.text)}</span>
        </div>
        <div class="note-actions">
          ${note.estimate ? `<span style="font-size:0.65rem; color:#9f1239; font-weight:700;">${escapeHTML(note.estimate)}</span>` : ''}
          <input type="checkbox" class="note-check" ${note.done ? 'checked' : ''} title="בוצע" />
          <button type="button" class="note-edit-btn" title="ערוך">✎</button>
        </div>
      </div>
    `;
  } else {
    card.innerHTML = `
      <div class="note-top">
        <div style="display:flex; align-items:center; gap:4px; flex-wrap:wrap;">
          <span class="note-category">${escapeHTML(note.category || 'כללי')}</span>
          ${isOverdue ? `<span class="overdue-badge">⚠️ אחרי ההגשה!</span>` : ''}
        </div>
        <div class="note-actions">
          <button type="button" class="order-btn move-up-btn" title="הזז למעלה">▲</button>
          <button type="button" class="order-btn move-down-btn" title="הזז למטה">▼</button>
          <input type="checkbox" class="note-check" ${note.done ? 'checked' : ''} title="סמן כבוצע (ירד למטה)" />
          <button type="button" class="note-edit-btn" title="ערוך">✎</button>
        </div>
      </div>
      <div class="note-body">${escapeHTML(note.text)}</div>
      ${
        formattedDue || note.estimate
          ? `<div class="note-footer">
              ${formattedDue ? `<span>📅 הגשה: ${formattedDue}</span>` : '<span></span>'}
              ${note.estimate ? `<span>⏱️ ${escapeHTML(note.estimate)}</span>` : ''}
            </div>`
          : ''
      }
    `;
  }

  card.querySelector('.note-check')?.addEventListener('change', (e) => {
    e.stopPropagation();
    updateNoteOnServer(note.id, { done: e.target.checked });
  });

  card.querySelector('.note-edit-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    openEditNoteModal(note);
  });

  card.querySelector('.move-up-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    reorderNote(note, -1);
  });

  card.querySelector('.move-down-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    reorderNote(note, 1);
  });

  card.addEventListener('dblclick', () => openEditNoteModal(note));

  card.addEventListener('dragstart', () => {
    draggedNoteId = note.id;
    setTimeout(() => (card.style.opacity = '0.5'), 0);
  });

  card.addEventListener('dragend', () => {
    draggedNoteId = null;
    card.style.opacity = '1';
  });

  return card;
}

// --- שינוי סדר משימות בתוך אותה משבצת ---
async function reorderNote(targetNote, direction) {
  const actualDate = getNoteActualDateISO(targetNote);
  const siblings = notes
    .filter((n) => {
      if (Number(targetNote.day) === -1) return Number(n.day) === -1;
      return getNoteActualDateISO(n) === actualDate && (n.period || 'evening') === (targetNote.period || 'evening');
    })
    .sort((a, b) => (a.order || 0) - (b.order || 0));

  const idx = siblings.findIndex((n) => n.id === targetNote.id);
  const swapIdx = idx + direction;
  if (swapIdx < 0 || swapIdx >= siblings.length) return;

  const otherNote = siblings[swapIdx];
  const orderA = targetNote.order || idx * 10;
  const orderB = otherNote.order || swapIdx * 10;

  await updateNoteOnServer(targetNote.id, { order: orderB === orderA ? orderB + direction : orderB });
  await updateNoteOnServer(otherNote.id, { order: orderA });
}

// --- Drag & Drop ---
function setupDragAndDrop() {
  document.querySelectorAll('.notes-dropzone').forEach((zone) => {
    zone.addEventListener('dragover', (e) => {
      e.preventDefault();
      zone.classList.add('drag-over');
    });

    zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));

    zone.addEventListener('drop', (e) => {
      e.preventDefault();
      zone.classList.remove('drag-over');
      if (!draggedNoteId) return;

      const targetDay = Number(zone.dataset.day);
      const targetDateISO = targetDay === -1 ? '' : zone.dataset.dateIso;
      const targetPeriod = targetDay === -1 ? 'unscheduled' : zone.dataset.period;
      const draggedNote = notes.find((n) => n.id === draggedNoteId);

      const updates = {
        scheduledDate: targetDateISO,
        weekStart: targetDateISO ? getSundayISOFromDateISO(targetDateISO) : '',
        day: targetDay,
        period: targetPeriod
      };

      if (draggedNote && draggedNote.type === 'event' && targetDateISO) {
        updates.dueDate = targetDateISO;
      }

      updateNoteOnServer(draggedNoteId, updates);
    });
  });
}

// --- הצעות שיבוץ חכמות ---
smartSuggestBtn?.addEventListener('click', async () => {
  if (!currentUser) return;
  if (isShowingSuggestions) {
    stopSuggestions();
    return;
  }

  try {
    const res = await fetch(`/api/users/${currentUser.id}/suggest`);
    if (!res.ok) return;
    activeSuggestions = await res.json();
    if (activeSuggestions.length > 0) {
      isShowingSuggestions = true;
      smartSuggestBtn.textContent = '⏹️ הפסק הצעות';
      renderBoard();
    }
  } catch (err) {
    console.error(err);
  }
});

function stopSuggestions() {
  isShowingSuggestions = false;
  activeSuggestions = [];
  renderBoard();
}

async function acceptSuggestion(sug) {
  await updateNoteOnServer(sug.noteId, {
    weekStart: sug.weekStart,
    scheduledDate: sug.scheduledDate,
    day: sug.day,
    period: sug.period
  });
  activeSuggestions = activeSuggestions.filter((s) => s.noteId !== sug.noteId);
  if (activeSuggestions.length === 0) stopSuggestions();
  else renderBoard();
}

async function acceptAllSuggestions() {
  for (const sug of [...activeSuggestions]) {
    await updateNoteOnServer(sug.noteId, {
      weekStart: sug.weekStart,
      scheduledDate: sug.scheduledDate,
      day: sug.day,
      period: sug.period
    });
  }
  stopSuggestions();
}

window.acceptAllSuggestions = acceptAllSuggestions;
window.stopSuggestions = stopSuggestions;

// --- הגדרות ואירועים חוזרים ---
document.getElementById('settingsBtn')?.addEventListener('click', () => {
  enableNoonToggle.checked = Boolean(currentUser?.settings?.enableNoon);
  renderRecurringList();
  settingsModal?.classList.remove('hidden');
});

document.getElementById('closeSettingsBtn')?.addEventListener('click', () => {
  settingsModal?.classList.add('hidden');
});

enableNoonToggle?.addEventListener('change', () => {
  saveUserSettings({ enableNoon: enableNoonToggle.checked });
});

recurringForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const title = document.getElementById('recTitle').value.trim();
  const time = document.getElementById('recTime').value.trim();
  const period = document.getElementById('recPeriod').value;
  const checkedDays = Array.from(document.querySelectorAll('#recDaysGroup input:checked')).map((cb) =>
    Number(cb.value)
  );

  if (!title || checkedDays.length === 0) {
    alert('יש להזין שם אירוע ולבחור לפחות יום אחד.');
    return;
  }

  const currentRec = currentUser?.settings?.recurringEvents || [];
  const updatedRec = [
    ...currentRec,
    { id: Date.now().toString(), title, time, period, days: checkedDays }
  ];

  await saveUserSettings({ recurringEvents: updatedRec });
  recurringForm.reset();
  renderRecurringList();
});

function renderRecurringList() {
  if (!recurringListEl) return;
  const list = currentUser?.settings?.recurringEvents || [];
  recurringListEl.innerHTML = '';

  list.forEach((rec) => {
    const daysNames = rec.days.map((d) => DAYS[d]).join(', ');
    const item = document.createElement('div');
    item.style.cssText =
      'display:flex; justify-content:space-between; align-items:center; background:#eef2ff; padding:6px 10px; border-radius:6px; font-size:0.8rem;';
    item.innerHTML = `
      <span><strong>${escapeHTML(rec.title)}</strong> (${daysNames} ${rec.time ? '• ' + escapeHTML(rec.time) : ''})</span>
      <button type="button" class="btn-danger" style="padding:2px 7px; font-size:0.72rem;">הסר</button>
    `;
    item.querySelector('button').addEventListener('click', async () => {
      const filtered = list.filter((r) => r.id !== rec.id);
      await saveUserSettings({ recurringEvents: filtered });
      renderRecurringList();
    });
    recurringListEl.appendChild(item);
  });
}

// --- כפתורי קטגוריות ---
function syncCategoryFilterOptions() {
  if (!categoryFilter) return;
  const cats = currentUser?.settings?.categories || ['בית ספר', 'אודיסאה', 'מבחן', 'משימת בית'];
  const prevVal = categoryFilter.value;
  categoryFilter.innerHTML = `<option value="all">כל הקטגוריות</option>`;
  cats.forEach((c) => {
    const opt = document.createElement('option');
    opt.value = c;
    opt.textContent = c;
    categoryFilter.appendChild(opt);
  });
  if (Array.from(categoryFilter.options).some((o) => o.value === prevVal)) {
    categoryFilter.value = prevVal;
  }
}

function renderCategoryChips(selectedCat) {
  if (!categoryChipsEl) return;
  const cats = currentUser?.settings?.categories || ['בית ספר', 'אודיסאה', 'מבחן', 'משימת בית'];
  categoryChipsEl.innerHTML = '';

  cats.forEach((cat) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `cat-chip ${selectedCat === cat ? 'selected' : ''}`;
    btn.textContent = cat;
    btn.addEventListener('click', () => {
      noteCategoryInput.value = cat;
      renderCategoryChips(cat);
    });
    categoryChipsEl.appendChild(btn);
  });
}

document.getElementById('addCategoryChipBtn')?.addEventListener('click', async () => {
  const input = document.getElementById('newCategoryInput');
  const val = input.value.trim();
  if (!val) return;

  const cats = currentUser?.settings?.categories || [];
  if (!cats.includes(val)) {
    await saveUserSettings({ categories: [...cats, val] });
  }
  noteCategoryInput.value = val;
  input.value = '';
  renderCategoryChips(val);
});

// --- מילוי תפריט ימים במודאל ---
function populateDateSelect(selectedDateISO) {
  if (!noteDateSelect) return;
  noteDateSelect.innerHTML = `<option value="-1">📥 עוד לא הוחלט (מחסן משימות)</option>`;

  // מציג 21 ימים קדימה החל מהיום
  const days21 = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  for (let i = -2; i < 21; i++) {
    const d = new Date(today);
    d.setDate(today.getDate() + i);
    days21.push(d);
  }

  days21.forEach((d) => {
    const iso = toISODateString(d);
    const opt = document.createElement('option');
    opt.value = iso;
    opt.textContent = `יום ${DAYS[d.getDay()]} (${formatShortDate(d)})`;
    noteDateSelect.appendChild(opt);
  });

  if (selectedDateISO === '-1' || !selectedDateISO) {
    noteDateSelect.value = '-1';
  } else {
    noteDateSelect.value = selectedDateISO;
  }
}

function updateFormVisibility() {
  const checkedRadio = document.querySelector('input[name="noteType"]:checked');
  const isEvent = checkedRadio?.value === 'event';
  const isUnscheduled = noteDateSelect?.value === '-1';
  const enableNoon = Boolean(currentUser?.settings?.enableNoon);

  // הסתרת אפשרות צהריים אם כבויה בהגדרות
  const noonOpt = notePeriodInput?.querySelector('option[value="noon"]');
  if (noonOpt) noonOpt.hidden = !enableNoon;

  if (isEvent) {
    eventTitleGroup?.classList.remove('hidden');
    eventTitleInput.required = true;
    dayGroup?.classList.add('hidden');
    categoryGroup?.classList.add('hidden');
    textGroup?.classList.add('hidden');
    noteTextInput.required = false;
    colorGroup?.classList.add('hidden');

    periodGroup.style.visibility = 'visible';
    dueDateLabel.textContent = 'תאריך המבחן / המועד *';
    noteDueDateInput.required = true;
  } else {
    eventTitleGroup?.classList.add('hidden');
    eventTitleInput.required = false;
    dayGroup?.classList.remove('hidden');
    categoryGroup?.classList.remove('hidden');
    textGroup?.classList.remove('hidden');
    noteTextInput.required = true;
    colorGroup?.classList.remove('hidden');

    periodGroup.style.visibility = isUnscheduled ? 'hidden' : 'visible';
    dueDateLabel.textContent = 'תאריך יעד / הגשה';
    noteDueDateInput.required = false;
  }
}

document.querySelectorAll('input[name="noteType"]').forEach((r) =>
  r.addEventListener('change', updateFormVisibility)
);
noteDateSelect?.addEventListener('change', updateFormVisibility);

function openNewNoteModal(dateISO = null, dayIndex = null, period = 'evening') {
  const targetDateISO =
    dateISO !== null ? dateISO : (activeSelection ? activeSelection.dateISO : toISODateString(new Date()));

  modalTitle.textContent =
    targetDateISO === '-1' || targetDateISO === '' ? 'הוספת משימה למחסן' : 'הוספת פתק / מועד';

  noteForm.reset();
  noteIdInput.value = '';
  populateDateSelect(targetDateISO === '' ? '-1' : targetDateISO);
  // ברירת מחדל: ערב!
  notePeriodInput.value = period === 'unscheduled' ? 'evening' : (period || 'evening');
  document.querySelector('input[name="noteType"][value="task"]').checked = true;

  const defaultCat = currentUser?.settings?.categories?.[0] || 'בית ספר';
  noteCategoryInput.value = defaultCat;
  renderCategoryChips(defaultCat);
  selectColor('yellow');
  updateFormVisibility();
  deleteNoteBtn.classList.add('hidden');
  modal.classList.remove('hidden');
  noteTextInput.focus();
}

window.openNewNoteModal = openNewNoteModal;

function openEditNoteModal(note) {
  const isEvent = note.type === 'event';
  modalTitle.textContent = isEvent ? 'עריכת מועד / מבחן' : 'עריכת פתק';
  noteIdInput.value = note.id;

  const actualDate = Number(note.day) === -1 ? '-1' : getNoteActualDateISO(note);
  populateDateSelect(actualDate);
  notePeriodInput.value = note.period === 'unscheduled' ? 'evening' : (note.period || 'evening');
  document.querySelector(`input[name="noteType"][value="${isEvent ? 'event' : 'task'}"]`).checked = true;

  if (isEvent) {
    eventTitleInput.value = note.text || '';
  } else {
    noteCategoryInput.value = note.category || '';
    renderCategoryChips(note.category || '');
    noteTextInput.value = note.text || '';
  }

  noteDueDateInput.value = note.dueDate || '';
  noteEstimateInput.value = note.estimate || '';
  selectColor(note.color || 'yellow');
  updateFormVisibility();
  deleteNoteBtn.classList.remove('hidden');
  modal.classList.remove('hidden');
}

function closeModal() {
  modal?.classList.add('hidden');
}

function selectColor(color) {
  selectedColor = color;
  document.querySelectorAll('.color-swatch').forEach((btn) => {
    btn.classList.toggle('selected', btn.dataset.color === color);
  });
}

function escapeHTML(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

document.getElementById('openNewNoteBtn')?.addEventListener('click', () => openNewNoteModal(null, null, 'evening'));
document.getElementById('addBacklogBtn')?.addEventListener('click', () => openNewNoteModal('-1', -1, 'unscheduled'));
document.getElementById('closeModalBtn')?.addEventListener('click', closeModal);
document.getElementById('cancelModalBtn')?.addEventListener('click', closeModal);

document.querySelectorAll('.color-swatch').forEach((btn) => {
  btn.addEventListener('click', () => selectColor(btn.dataset.color));
});

noteForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = noteIdInput.value || '';
  const isEvent = document.querySelector('input[name="noteType"]:checked')?.value === 'event';
  const dueDateVal = noteDueDateInput.value || '';
  const estimateVal = noteEstimateInput.value.trim();

  let chosenDateISO = noteDateSelect.value;
  if (isEvent && dueDateVal) {
    chosenDateISO = dueDateVal;
  }

  const isUnscheduled = chosenDateISO === '-1';
  const finalDay = isUnscheduled ? -1 : getDayIndexFromISO(chosenDateISO);
  const finalWeekStart = isUnscheduled ? '' : getSundayISOFromDateISO(chosenDateISO);

  // אם השעה היא החל מ-14:00 -> מעביר אוטומטית לערב!
  let finalPeriod = isUnscheduled ? 'unscheduled' : notePeriodInput.value;
  if (!isUnscheduled && isTimeAfternoonOrEvening(estimateVal)) {
    finalPeriod = 'evening';
  }

  const payload = {
    type: isEvent ? 'event' : 'task',
    scheduledDate: isUnscheduled ? '' : chosenDateISO,
    weekStart: finalWeekStart,
    day: finalDay,
    period: finalPeriod,
    category: isEvent ? 'מבחן' : (noteCategoryInput.value.trim() || 'כללי'),
    text: isEvent ? eventTitleInput.value.trim() : noteTextInput.value.trim(),
    color: selectedColor,
    dueDate: dueDateVal,
    estimate: estimateVal
  };

  if (id) {
    await updateNoteOnServer(id, payload);
  } else {
    await createNoteOnServer({ ...payload, done: false });
  }

  closeModal();
});

deleteNoteBtn?.addEventListener('click', async () => {
  const id = noteIdInput.value;
  if (id) {
    await deleteNoteOnServer(id);
    closeModal();
  }
});

searchInput?.addEventListener('input', renderBoard);
categoryFilter?.addEventListener('change', renderBoard);

initSession();