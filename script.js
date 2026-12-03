const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const USER_SESSION_KEY = 'weekly_planner_current_user';

let currentUser = null;
let notes = [];
let selectedColor = 'yellow';
let draggedNoteId = null;
let isRegisterMode = false;
let dayOffset = -1; 
let activeSelection = null;
let isShowingSuggestions = false;
let activeSuggestions = [];
let previousCompletedCount = -1;
let lastCelebratedDate = '';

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
const logoutBtn = document.getElementById('logoutBtn');

const boardEl = document.getElementById('weeklyBoard');
const backlogZoneEl = document.getElementById('backlogZone');
const searchInput = document.getElementById('searchInput');
const categoryFilter = document.getElementById('categoryFilter');
const weekRangeEl = document.getElementById('weekRange');
const smartSuggestBtn = document.getElementById('smartSuggestBtn');

const settingsModal = document.getElementById('settingsModal');
const enableNoonToggle = document.getElementById('enableNoonToggle');
const recurringListEl = document.getElementById('recurringList');

const modal = document.getElementById('noteModal');
const modalTitle = document.getElementById('modalTitle');
const noteForm = document.getElementById('noteForm');
const noteIdInput = document.getElementById('noteId');
const eventTitleGroup = document.getElementById('eventTitleGroup');
const eventTitleInput = document.getElementById('eventTitleInput');
const isRecurringGroup = document.getElementById('isRecurringGroup');
const isRecurringCheckbox = document.getElementById('isRecurringCheckbox');
const recurringDaysSelection = document.getElementById('recurringDaysSelection');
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
const newCategoryInput = document.getElementById('newCategoryInput');
const noteTextInput = document.getElementById('noteText');
const noteDueDateInput = document.getElementById('noteDueDate');
const noteEstimateInput = document.getElementById('noteEstimate');
const deleteNoteBtn = document.getElementById('deleteNoteBtn');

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
    
    if (res.ok) {
      const data = await res.json();
      currentUser = data;
    } else {
      throw new Error('Server error');
    }
  } catch {
    currentUser = {
      id: 'local_user_' + username,
      username: username,
      settings: {
        enableNoon: false,
        categories: ['בית ספר', 'אודיסאה', 'מבחן', 'משימת בית'],
        recurringEvents: []
      }
    };
  }

  localStorage.setItem(USER_SESSION_KEY, JSON.stringify(currentUser));
  loginForm.reset();
  onUserLoggedIn();
});

function onUserLoggedIn() {
  authModal?.classList.add('hidden');
  if (displayUsername) displayUsername.textContent = currentUser.username;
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

async function saveUserSettings(newSettings) {
  if (!currentUser) return;
  currentUser.settings = { ...currentUser.settings, ...newSettings };
  localStorage.setItem(USER_SESSION_KEY, JSON.stringify(currentUser));
  syncCategoryFilterOptions();
  renderBoard();

  try {
    await fetch(`/api/users/${currentUser.id}/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newSettings)
    });
  } catch (err) {
    console.error('שגיאה בשמירת הגדרות לשרת:', err);
  }
}

async function fetchNotes() {
  if (!currentUser) return;
  try {
    const res = await fetch(`/api/users/${currentUser.id}/notes`);
    if (res.ok) {
      notes = await res.json();
      renderBoard();
    } else {
      loadNotesFromLocalStorage();
    }
  } catch {
    loadNotesFromLocalStorage();
  }
}

function loadNotesFromLocalStorage() {
  const savedNotes = localStorage.getItem(`notes_${currentUser.id}`);
  if (savedNotes) {
    try {
      notes = JSON.parse(savedNotes);
    } catch {
      notes = [];
    }
  } else {
    notes = [];
  }
  renderBoard();
}

function saveNotesToLocalStorage() {
  if (!currentUser) return;
  localStorage.setItem(`notes_${currentUser.id}`, JSON.stringify(notes));
}

async function createNoteOnServer(noteData) {
  if (!currentUser) return;
  const newNote = { ...noteData, id: 'note_' + Date.now() };
  notes.push(newNote);
  saveNotesToLocalStorage();
  renderBoard();

  try {
    await fetch(`/api/users/${currentUser.id}/notes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(noteData)
    });
  } catch (err) {
    console.error('שגיאה ביצירת פתק בשרת:', err);
  }
}

async function updateNoteOnServer(noteId, updates) {
  if (!currentUser) return;
  const idx = notes.findIndex((n) => n.id === noteId);
  if (idx === -1) return;

  notes[idx] = { ...notes[idx], ...updates };
  saveNotesToLocalStorage();
  renderBoard();

  try {
    await fetch(`/api/users/${currentUser.id}/notes/${noteId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates)
    });
  } catch (err) {
    console.error('שגיאה בעדכון פתק בשרת:', err);
  }
}

async function deleteNoteOnServer(noteId) {
  if (!currentUser) return;
  notes = notes.filter((n) => n.id !== noteId);
  saveNotesToLocalStorage();
  renderBoard();

  try {
    await fetch(`/api/users/${currentUser.id}/notes/${noteId}`, { method: 'DELETE' });
  } catch (err) {
    console.error('שגיאה במחיקת פתק בשרת:', err);
  }
}

function getRolling7Days(offsetDays = -1) {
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

// פונקציית הקאונטר והפעלת הקונפטי החגיגי
function updateCompletedCounter() {
  const counterEl = document.getElementById('completedCountNumber');
  if (!counterEl) return;

  const dates7 = getRolling7Days(dayOffset);
  const visibleDatesSet = new Set(dates7.map(toISODateString));
  const todayISO = toISODateString(new Date());

  const weekTasks = notes.filter((note) => {
    if (note.type === 'event') return false;
    const actualDate = getNoteActualDateISO(note);
    return actualDate && visibleDatesSet.has(actualDate);
  });

  const totalInWeek = weekTasks.length;
  const completedInWeek = weekTasks.filter(note => note.done).length;

  counterEl.textContent = completedInWeek;

  const todayTasks = weekTasks.filter(note => getNoteActualDateISO(note) === todayISO);
  const totalToday = todayTasks.length;
  const completedToday = todayTasks.filter(note => note.done).length;

  if (previousCompletedCount !== -1 && completedInWeek > previousCompletedCount) {
    const milestones = [1, 5, 10, 20, 50, 100];
    if (milestones.includes(completedInWeek)) {
      triggerFullScreenConfetti();
    }
  }

  // בדיקה אם סיימת את כל המשימות של היום
  if (totalToday > 0 && completedToday === totalToday && lastCelebratedDate !== todayISO) {
    lastCelebratedDate = todayISO;
    triggerFullScreenConfetti();
  }

  // בדיקה אם סיימת את כל משימות השבוע
  if (totalInWeek > 0 && completedInWeek === totalInWeek) {
    triggerFullScreenConfetti();
  }

  previousCompletedCount = completedInWeek;
}

function triggerFullScreenConfetti() {
  if (typeof confetti === 'function') {
    var duration = 2.5 * 1000;
    var animationEnd = Date.now() + duration;
    var defaults = { startVelocity: 40, spread: 360, ticks: 60, zIndex: 9999 };

    function randomInRange(min, max) {
      return Math.random() * (max - min) + min;
    }

    var interval = setInterval(function() {
      var timeLeft = animationEnd - Date.now();
      if (timeLeft <= 0) {
        return clearInterval(interval);
      }
      var particleCount = 50 * (timeLeft / duration);
      // ירי של קונפטי משני צדי המסך התחתונים כלפי מעלה
      confetti(Object.assign({}, defaults, { particleCount, origin: { x: randomInRange(0.1, 0.25), y: 0.95 } }));
      confetti(Object.assign({}, defaults, { particleCount, origin: { x: randomInRange(0.75, 0.9), y: 0.95 } }));
    }, 250);
  } else {
    // אנימציית גיבוי משופרת שיוצאת משני צדי תחתית המסך ומתעופפת למעלה
    const corners = ['10%', '90%'];
    corners.forEach((startX) => {
      for (let i = 0; i < 40; i++) {
        const piece = document.createElement('div');
        piece.style.position = 'fixed';
        piece.style.left = startX;
        piece.style.bottom = '0px';
        piece.style.width = Math.random() * 9 + 6 + 'px';
        piece.style.height = Math.random() * 9 + 6 + 'px';
        piece.style.backgroundColor = ['#2563eb', '#16a34a', '#f59e0b', '#e11d48', '#8b5cf6', '#38bdf8'][Math.floor(Math.random() * 6)];
        piece.style.borderRadius = '50%';
        piece.style.zIndex = '99999';
        piece.style.pointerEvents = 'none';
        piece.style.transition = 'all 1.8s cubic-bezier(0.1, 0.8, 0.3, 1)';
        document.body.appendChild(piece);

        const angle = (startX === '10%') ? (Math.random() * 50 + 20) : (Math.random() * 50 + 110);
        const distance = Math.random() * 400 + 300;
        const targetX = Math.cos((angle * Math.PI) / 180) * distance;
        const targetY = -1 * (Math.sin((angle * Math.PI) / 180) * distance + 200);

        setTimeout(() => {
          piece.style.transform = `translate(${targetX}px, ${targetY}px) rotate(${Math.random() * 720}deg) scale(${Math.random() * 0.5 + 0.8})`;
          piece.style.opacity = '0';
        }, 40);

        setTimeout(() => piece.remove(), 1900);
      }
    });
  }
}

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
  dayOffset = -1;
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

function renderBoard() {
  renderEmptyBoardStructure();
  if (!boardEl || !backlogZoneEl) return;

  const enableNoon = Boolean(currentUser?.settings?.enableNoon);
  const recurringEvents = currentUser?.settings?.recurringEvents || [];
  const dates7 = getRolling7Days(dayOffset);
  const visibleDatesSet = new Set(dates7.map(toISODateString));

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
  updateCompletedCounter();
}

function createNoteElement(note) {
  const isEvent = note.type === 'event';
  const actualDateISO = getNoteActualDateISO(note);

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
    card.innerHTML = `
      <div class="event-inline-row">
        <span class="event-inline-title" title="${escapeHTML(note.text)}">${escapeHTML(note.text)}</span>
        <div class="note-actions">
          ${note.estimate ? `<span style="font-size:0.68rem; color:#9f1239; font-weight:700;">${escapeHTML(note.estimate)}</span>` : ''}
          <input type="checkbox" class="note-check" ${note.done ? 'checked' : ''} title="בוצע" />
          <button type="button" class="note-edit-btn" title="ערוך">✎</button>
        </div>
      </div>
    `;
  } else {
    card.className = `sticky-note color-${note.color || 'yellow'} ${note.done ? 'done' : ''} ${isOverdue ? 'overdue-note' : ''}`;
    card.innerHTML = `
      <div class="note-top">
        <div style="display:flex; align-items:center; gap:4px; flex-wrap:wrap;">
          <span class="note-category">${escapeHTML(note.category || 'כללי')}</span>
          ${isOverdue ? `<span class="overdue-badge">⚠️ אחרי ההגשה!</span>` : ''}
        </div>
        <div class="note-actions">
          <button type="button" class="order-btn move-up-btn" title="הזז למעלה">▲</button>
          <button type="button" class="order-btn move-down-btn" title="הזז למטה">▼</button>
          <input type="checkbox" class="note-check" ${note.done ? 'checked' : ''} title="סמן כבוצע" />
          <button type="button" class="note-edit-btn" title="ערוך">✎</button>
        </div>
      </div>
      <div class="note-body">${escapeHTML(note.text)}</div>
      ${
        note.dueDate || note.estimate
          ? `<div class="note-footer">
              ${note.dueDate ? `<span>📅 הגשה: ${note.dueDate.split('-').reverse().slice(0, 2).join('/')}</span>` : '<span></span>'}
              ${note.estimate ? `<span>⏱️ ${escapeHTML(note.estimate)}</span>` : ''}
            </div>`
          : ''
      }
    `;
  }

  card.draggable = true;
  card.dataset.id = note.id;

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

function renderRecurringList() {
  if (!recurringListEl) return;
  const list = currentUser?.settings?.recurringEvents || [];
  recurringListEl.innerHTML = '';

  if (list.length === 0) {
    recurringListEl.innerHTML = '<div style="font-size:0.8rem; color:#64748b;">אין עדיין אירועים או משימות קבועות. ניתן לסמן כל פריט כחוזר בעת יצירתו!</div>';
    return;
  }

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
  const val = newCategoryInput?.value.trim() || '';
  if (!val) return;

  const cats = currentUser?.settings?.categories || [];
  if (!cats.includes(val)) {
    await saveUserSettings({ categories: [...cats, val] });
  }
  noteCategoryInput.value = val;
  newCategoryInput.value = '';
  renderCategoryChips(val);
});

function populateDateSelect(selectedDateISO) {
  if (!noteDateSelect) return;
  noteDateSelect.innerHTML = `<option value="-1">📥 עוד לא הוחלט (מחסן משימות)</option>`;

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
  const enableNoon = Boolean(currentUser?.settings?.enableNoon);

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
    dueDateLabel.textContent = 'תאריך התחלה / תוקף';
    noteDueDateInput.required = false;
  } else {
    eventTitleGroup?.classList.add('hidden');
    eventTitleInput.required = false;
    dayGroup?.classList.remove('hidden');
    categoryGroup?.classList.remove('hidden');
    textGroup?.classList.remove('hidden');
    noteTextInput.required = true;
    colorGroup?.classList.remove('hidden');

    periodGroup.style.visibility = 'visible';
    dueDateLabel.textContent = 'תאריך יעד / הגשה';
    noteDueDateInput.required = false;
  }
}

document.querySelectorAll('input[name="noteType"]').forEach((r) =>
  r.addEventListener('change', updateFormVisibility)
);
noteDateSelect?.addEventListener('change', updateFormVisibility);

isRecurringCheckbox?.addEventListener('change', () => {
  if (isRecurringCheckbox.checked) {
    recurringDaysSelection.classList.remove('hidden');
  } else {
    recurringDaysSelection.classList.add('hidden');
  }
});

function openNewNoteModal(dateISO = null, dayIndex = null, period = 'evening') {
  const targetDateISO =
    dateISO !== null ? dateISO : (activeSelection ? activeSelection.dateISO : toISODateString(new Date()));

  modalTitle.textContent =
    targetDateISO === '-1' || targetDateISO === '' ? 'הוספת משימה למחסן' : 'הוספת פתק / מועד';

  noteForm.reset();
  noteIdInput.value = '';
  populateDateSelect(targetDateISO === '' ? '-1' : targetDateISO);
  notePeriodInput.value = period === 'unscheduled' ? 'evening' : (period || 'evening');
  document.querySelector('input[name="noteType"][value="task"]').checked = true;
  if (isRecurringCheckbox) isRecurringCheckbox.checked = false;
  recurringDaysSelection?.classList.add('hidden');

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
  if (isRecurringCheckbox) isRecurringCheckbox.checked = false;
  recurringDaysSelection?.classList.add('hidden');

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
  const isRecurring = isRecurringCheckbox?.checked;

  if (isRecurring) {
    const checkedDays = Array.from(document.querySelectorAll('#modalRecDaysGroup input:checked')).map((cb) =>
      Number(cb.value)
    );
    const title = isEvent ? eventTitleInput.value.trim() : noteTextInput.value.trim();

    if (!title || checkedDays.length === 0) {
      alert('יש להזין את תוכן המשימה/אירוע ולבחור לפחות יום אחד בשבוע שבו הוא חוזר.');
      return;
    }

    const currentRec = currentUser?.settings?.recurringEvents || [];
    const updatedRec = [
      ...currentRec,
      {
        id: Date.now().toString(),
        title,
        time: estimateVal,
        period: notePeriodInput.value,
        days: checkedDays
      }
    ];

    await saveUserSettings({ recurringEvents: updatedRec });
    closeModal();
    return;
  }

  let chosenDateISO = noteDateSelect.value;
  if (isEvent && dueDateVal) {
    chosenDateISO = dueDateVal;
  }

  const isUnscheduled = chosenDateISO === '-1';
  const finalDay = isUnscheduled ? -1 : getDayIndexFromISO(chosenDateISO);
  const finalWeekStart = isUnscheduled ? '' : getSundayISOFromDateISO(chosenDateISO);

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