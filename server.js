const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = 3000;
const DB_FILE = path.join(__dirname, 'database.json');

app.use(express.json());
app.use(express.static(__dirname));

const DEFAULT_CATEGORIES = ['בית ספר', 'אודיסאה', 'מבחן', 'משימת בית'];

if (!fs.existsSync(DB_FILE)) {
  fs.writeFileSync(DB_FILE, JSON.stringify({ users: [], notes: [] }, null, 2), 'utf8');
}

function readDB() {
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const data = JSON.parse(raw);
    return {
      users: Array.isArray(data.users) ? data.users : [],
      notes: Array.isArray(data.notes) ? data.notes : []
    };
  } catch {
    return { users: [], notes: [] };
  }
}

function writeDB(data) {
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), 'utf8');
}

function generateUserId() {
  return 'USR-' + Math.floor(1000 + Math.random() * 9000);
}

function getUserSafeData(user) {
  return {
    id: user.id,
    username: user.username,
    settings: {
      enableNoon: Boolean(user.settings?.enableNoon),
      categories: Array.isArray(user.settings?.categories) && user.settings.categories.length > 0
        ? user.settings.categories
        : [...DEFAULT_CATEGORIES],
      recurringEvents: Array.isArray(user.settings?.recurringEvents)
        ? user.settings.recurringEvents
        : []
    }
  };
}

// --- API הרשמה ---
app.post('/api/register', (req, res) => {
  const { username, password } = req.body;
  if (!username || !username.trim() || !password || !password.trim()) {
    return res.status(400).json({ error: 'יש להזין שם משתמש וסיסמה' });
  }

  const cleanName = username.trim();
  const db = readDB();
  if (db.users.some((u) => u.username.toLowerCase() === cleanName.toLowerCase())) {
    return res.status(409).json({ error: 'שם המשתמש כבר תפוס' });
  }

  let newId = generateUserId();
  while (db.users.some((u) => u.id === newId)) {
    newId = generateUserId();
  }

  const newUser = {
    id: newId,
    username: cleanName,
    password: password.trim(),
    settings: {
      enableNoon: false,
      categories: [...DEFAULT_CATEGORIES],
      recurringEvents: []
    }
  };

  db.users.push(newUser);
  writeDB(db);
  res.status(201).json(getUserSafeData(newUser));
});

// --- API התחברות ---
app.post('/api/login', (req, res) => {
  const { username, password } = req.body;
  if (!username || !username.trim() || !password) {
    return res.status(400).json({ error: 'יש להזין שם משתמש וסיסמה' });
  }

  const cleanName = username.trim();
  const db = readDB();
  const userIndex = db.users.findIndex((u) => u.username.toLowerCase() === cleanName.toLowerCase());

  if (userIndex === -1) {
    return res.status(404).json({ error: 'שם משתמש לא נמצא. הירשמי תחילה.' });
  }

  const user = db.users[userIndex];
  if (!user.password) {
    db.users[userIndex].password = password;
    writeDB(db);
  } else if (user.password !== password) {
    return res.status(401).json({ error: 'סיסמה שגויה' });
  }

  res.json(getUserSafeData(db.users[userIndex]));
});

// --- API עדכון הגדרות משתמש (צהריים, קטגוריות, אירועים חוזרים) ---
app.put('/api/users/:userId/settings', (req, res) => {
  const db = readDB();
  const idx = db.users.findIndex((u) => u.id === req.params.userId);
  if (idx === -1) return res.status(404).json({ error: 'משתמש לא נמצא' });

  const currentSettings = getUserSafeData(db.users[idx]).settings;
  db.users[idx].settings = {
    ...currentSettings,
    ...req.body
  };
  writeDB(db);
  res.json(getUserSafeData(db.users[idx]));
});

// --- API פתקים + העברה אוטומטית למחסן של משימות לא מבוצעות משבועות קודמים ---
function toISODate(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

app.get('/api/users/:userId/notes', (req, res) => {
  const db = readDB();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const currentSunday = new Date(today);
  currentSunday.setDate(today.getDate() - today.getDay());
  const currentSundayISO = toISODate(currentSunday);

  let changed = false;

  db.notes.forEach((n) => {
    if (n.userId !== req.params.userId) return;
    if (Number(n.day) === -1 || n.done || n.type === 'event') return;

    // חישוב התאריך בפועל של המשימה
    let taskDateISO = n.scheduledDate || '';
    if (!taskDateISO && n.weekStart) {
      const [y, m, d] = n.weekStart.split('-').map(Number);
      const dt = new Date(y, m - 1, d + Number(n.day));
      taskDateISO = toISODate(dt);
    }

    // אם המשימה שייכת לשבוע קודם שכבר הסתיים (לפני יום ראשון הנוכחי) ולא בוצעה -> העבר למחסן
    if (taskDateISO && taskDateISO < currentSundayISO) {
      n.day = -1;
      n.weekStart = '';
      n.scheduledDate = '';
      n.period = 'unscheduled';
      changed = true;
    }
  });

  if (changed) writeDB(db);

  const userNotes = db.notes.filter((n) => n.userId === req.params.userId);
  res.json(userNotes);
});

app.post('/api/users/:userId/notes', (req, res) => {
  const db = readDB();
  if (!db.users.some((u) => u.id === req.params.userId)) {
    return res.status(404).json({ error: 'משתמש לא נמצא' });
  }

  const parsedDay = req.body.day !== undefined ? Number(req.body.day) : 0;

  const newNote = {
    id: Date.now().toString() + Math.floor(Math.random() * 100),
    userId: req.params.userId,
    type: req.body.type === 'event' ? 'event' : 'task',
    scheduledDate: parsedDay === -1 ? '' : (req.body.scheduledDate || ''),
    weekStart: parsedDay === -1 ? '' : (req.body.weekStart || ''),
    day: parsedDay,
    period: parsedDay === -1 ? 'unscheduled' : (req.body.period || 'evening'),
    category: req.body.category || '',
    text: req.body.text || '',
    color: req.body.color || 'yellow',
    dueDate: req.body.dueDate || '',
    estimate: req.body.estimate || '',
    order: req.body.order !== undefined ? Number(req.body.order) : Date.now(),
    done: Boolean(req.body.done)
  };

  db.notes.push(newNote);
  writeDB(db);
  res.status(201).json(newNote);
});

app.put('/api/users/:userId/notes/:noteId', (req, res) => {
  const db = readDB();
  const index = db.notes.findIndex((n) => n.id === req.params.noteId && n.userId === req.params.userId);
  if (index === -1) return res.status(404).json({ error: 'פתק לא נמצא' });

  db.notes[index] = {
    ...db.notes[index],
    ...req.body,
    id: req.params.noteId,
    userId: req.params.userId
  };

  writeDB(db);
  res.json(db.notes[index]);
});

app.delete('/api/users/:userId/notes/:noteId', (req, res) => {
  const db = readDB();
  db.notes = db.notes.filter((n) => !(n.id === req.params.noteId && n.userId === req.params.userId));
  writeDB(db);
  res.json({ success: true });
});

// --- API הצעות שיבוץ חכמות מהמחסן ---
app.get('/api/users/:userId/suggest', (req, res) => {
  const db = readDB();
  const user = db.users.find((u) => u.id === req.params.userId);
  const enableNoon = Boolean(user?.settings?.enableNoon);
  const userNotes = db.notes.filter((n) => n.userId === req.params.userId);

  const backlogTasks = userNotes.filter((n) => Number(n.day) === -1 && !n.done);
  if (backlogTasks.length === 0) return res.json([]);

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // העדפה לערב (כי בבוקר יש בית ספר), וצהריים אם מופעל
  const activePeriods = enableNoon ? ['evening', 'noon', 'morning'] : ['evening', 'morning'];

  const slots = [];
  for (let i = 0; i < 14; i++) {
    const d = new Date(today);
    d.setDate(today.getDate() + i);
    const dayIndex = d.getDay();
    const sunday = new Date(d);
    sunday.setDate(d.getDate() - dayIndex);

    const dateISO = toISODate(d);
    const weekStart = toISODate(sunday);

    activePeriods.forEach((period) => {
      const existing = userNotes.filter((n) => {
        if (Number(n.day) === -1 || n.done) return false;
        const nDate = n.scheduledDate || n.dueDate || '';
        return nDate === dateISO && (n.period || 'evening') === period;
      });

      // בוקר מקבל קנס עומס גבוה כי יש בית ספר
      const schoolPenalty = (period === 'morning' && dayIndex <= 5) ? 4 : 0;
      const load = existing.reduce((sum, item) => sum + (item.type === 'event' ? 2 : 1), 0) + schoolPenalty;

      slots.push({ weekStart, scheduledDate: dateISO, day: dayIndex, period, load });
    });
  }

  const sortedBacklog = [...backlogTasks].sort((a, b) => {
    if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
    if (a.dueDate) return -1;
    if (b.dueDate) return 1;
    return 0;
  });

  const suggestions = sortedBacklog.map((task) => {
    let candidateSlots = [...slots];
    let hasDeadlineMatch = false;
    if (task.dueDate) {
      const beforeDue = candidateSlots.filter((s) => s.scheduledDate <= task.dueDate);
      if (beforeDue.length > 0) {
        candidateSlots = beforeDue;
        hasDeadlineMatch = true;
      }
    }

    candidateSlots.sort((a, b) => a.load - b.load || a.scheduledDate.localeCompare(b.scheduledDate));
    const bestSlot = candidateSlots[0];

    let reason = 'זמן פנוי בערב אחרי הלימודים';
    if (hasDeadlineMatch) {
      reason += ` (לפני הגשה ${task.dueDate.split('-').reverse().slice(0, 2).join('/')})`;
    }

    bestSlot.load += 1.5;

    return {
      noteId: task.id,
      text: task.text,
      weekStart: bestSlot.weekStart,
      scheduledDate: bestSlot.scheduledDate,
      day: bestSlot.day,
      period: bestSlot.period,
      reason
    };
  });

  res.json(suggestions);
});

app.listen(PORT, () => {
  console.log(`השרת פעיל בכתובת: http://localhost:${PORT}`);
});