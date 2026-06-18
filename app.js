const API_BASE = "https://api.todoist.com/api/v1";
const TOKEN_KEY = "randoist.todoistToken";
const SESSION_KEY = "randoist.activeSession";
const HIDDEN_TASKS_KEY = "randoist.hiddenTaskIds";
const TASK_FILTER = "today | overdue";
const TASK_REFRESH_INTERVAL_MS = 5 * 60 * 1000;
const TIMER_TASK_POLL_INTERVAL_MS = 5 * 1000;
const TIMER_TASK_TIME_DRIFT_MS = 1000;
const DURATION_STEP_MINUTES = 5;
const ROLL_ANIMATION_FRAMES = 14;
const ROLL_FRAME_MS = 36;

const state = {
  token: "",
  showAuthPanel: false,
  tasks: [],
  hiddenTaskIds: new Set(),
  selectedTask: null,
  session: null,
  notifyTimer: null,
  autoTimer: null,
  tickTimer: null,
  timerTaskPollTimer: null,
  rollTimer: null,
  taskRefreshTimer: null,
  isStartingTimer: false,
  isCheckingTimerTask: false,
  isCompleting: false,
  taskLoadId: 0,
  loadingTaskLoadId: null,
  isOffline: "onLine" in navigator ? !navigator.onLine : false,
  statusMessage: "",
  statusTone: ""
};

const els = {
  app: document.querySelector("#app"),
  loadingOverlay: document.querySelector("#loadingOverlay"),
  masthead: document.querySelector("#masthead"),
  status: document.querySelector("#status"),
  skipConfirmModal: document.querySelector("#skipConfirmModal"),
  confirmSkipButton: document.querySelector("#confirmSkipButton"),
  cancelSkipButton: document.querySelector("#cancelSkipButton"),
  authPanel: document.querySelector("#authPanel"),
  authStatus: document.querySelector("#authStatus"),
  tokenInput: document.querySelector("#tokenInput"),
  saveTokenButton: document.querySelector("#saveTokenButton"),
  logoutButton: document.querySelector("#logoutButton"),
  rollButton: document.querySelector("#rollButton"),
  dieButton: document.querySelector("#dieButton"),
  dieFace: document.querySelector("#dieFace"),
  selectedPanel: document.querySelector("#selectedPanel"),
  selectedTask: document.querySelector("#selectedTask"),
  selectedMeta: document.querySelector("#selectedMeta"),
  skipTaskButton: document.querySelector("#skipTaskButton"),
  taskLink: document.querySelector("#taskLink"),
  durationInput: document.querySelector("#durationInput"),
  decreaseDurationButton: document.querySelector("#decreaseDurationButton"),
  increaseDurationButton: document.querySelector("#increaseDurationButton"),
  startTimerButton: document.querySelector("#startTimerButton"),
  timerPanel: document.querySelector("#timerPanel"),
  timerTask: document.querySelector("#timerTask"),
  notifyAt: document.querySelector("#notifyAt"),
  autoAt: document.querySelector("#autoAt"),
  timeLeft: document.querySelector("#timeLeft"),
  timerProgress: document.querySelector("#timerProgress"),
  responseActions: document.querySelector("#responseActions"),
  extendTimerButton: document.querySelector("#extendTimerButton"),
  completeTimerButton: document.querySelector("#completeTimerButton"),
  notDoneButton: document.querySelector("#notDoneButton"),
  cancelTimerButton: document.querySelector("#cancelTimerButton"),
  taskList: document.querySelector("#taskList"),
  demoButton: document.querySelector("#demoButton")
};

init();

function init() {
  state.token = (localStorage.getItem(TOKEN_KEY) || "").trim();
  state.hiddenTaskIds = loadHiddenTaskIds();
  state.session = state.token ? loadSession() : null;
  state.statusMessage = els.status.textContent.trim();
  if (!state.token) {
    localStorage.removeItem(SESSION_KEY);
  }
  bindEvents();
  registerServiceWorker();
  renderStatus();
  renderAuth();
  renderTasks();
  renderSelected();
  renderSession();
  scheduleSession();
  if (state.token) {
    startTaskAutoRefresh({ immediate: true });
  }
}

function bindEvents() {
  els.saveTokenButton.addEventListener("click", saveToken);
  els.logoutButton.addEventListener("click", logOut);
  els.rollButton.addEventListener("click", rollTask);
  els.dieButton.addEventListener("click", rollTask);
  els.dieButton.addEventListener("animationend", event => {
    if (event.animationName === "dice-shake") {
      els.dieButton.classList.remove("rolling");
    }
  });
  els.decreaseDurationButton.addEventListener("click", () => adjustDuration(-DURATION_STEP_MINUTES));
  els.increaseDurationButton.addEventListener("click", () => adjustDuration(DURATION_STEP_MINUTES));
  els.durationInput.addEventListener("change", normalizeDurationInput);
  els.durationInput.addEventListener("blur", normalizeDurationInput);
  els.skipTaskButton.addEventListener("click", openSkipConfirmModal);
  els.confirmSkipButton.addEventListener("click", skipSelectedTask);
  els.cancelSkipButton.addEventListener("click", closeSkipConfirmModal);
  els.skipConfirmModal.addEventListener("click", event => {
    if (event.target === els.skipConfirmModal) {
      closeSkipConfirmModal();
    }
  });
  els.startTimerButton.addEventListener("click", startTimer);
  els.extendTimerButton.addEventListener("click", extendTimer);
  els.completeTimerButton.addEventListener("click", completeCurrentTask);
  els.notDoneButton.addEventListener("click", keepTaskActive);
  els.cancelTimerButton.addEventListener("click", cancelTimer);
  els.taskList.addEventListener("click", handleTaskListClick);
  els.demoButton?.addEventListener("click", loadDemoTasks);
  document.addEventListener("visibilitychange", handleVisibilityChange);
  window.addEventListener("online", handleNetworkStatusChange);
  window.addEventListener("offline", handleNetworkStatusChange);
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !els.skipConfirmModal.hidden) {
      closeSkipConfirmModal();
    }
  });
  window.addEventListener("focus", refreshActiveSessionFromTodoist);
  window.addEventListener("pageshow", refreshActiveSessionFromTodoist);
}

function handleNetworkStatusChange() {
  state.isOffline = "onLine" in navigator ? !navigator.onLine : false;
  renderStatus();

  if (state.isOffline) {
    stopTaskAutoRefresh();
  } else if (state.token) {
    startTaskAutoRefresh({ immediate: true });
  }
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) {
    return;
  }

  navigator.serviceWorker.register("./sw.js").catch(error => {
    console.warn("Service worker registration failed:", error);
  });
}

function saveToken() {
  const token = els.tokenInput.value.trim();
  if (!token) {
    setStatus("Paste a Todoist API token before saving.", "warn");
    return;
  }

  state.token = token;
  state.showAuthPanel = false;
  localStorage.setItem(TOKEN_KEY, token);
  els.tokenInput.value = "";
  renderAuth();
  scheduleSession();
  startTaskAutoRefresh({ immediate: true });
}

function logOut() {
  state.token = "";
  state.showAuthPanel = false;
  state.tasks = [];
  state.selectedTask = null;
  state.session = null;
  state.isStartingTimer = false;
  state.isCheckingTimerTask = false;
  state.isCompleting = false;
  state.taskLoadId += 1;
  state.loadingTaskLoadId = null;

  stopTaskAutoRefresh();
  clearSessionTimers();
  window.clearInterval(state.rollTimer);
  state.rollTimer = null;
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(SESSION_KEY);
  els.loadingOverlay.hidden = true;
  els.tokenInput.value = "";
  els.dieFace.textContent = "?";
  closeSkipConfirmModal();
  setStatus("Logged out. Add a Todoist API token to start.", "good");
  renderAuth();
  renderTasks();
  renderSelected();
  renderSession();
}

function getToken() {
  return state.token || localStorage.getItem(TOKEN_KEY) || "";
}

function startTaskAutoRefresh({ immediate = false } = {}) {
  stopTaskAutoRefresh();

  if (!state.token || document.hidden) {
    return;
  }

  if (immediate) {
    void loadTasks({ preserveSelected: true });
  }

  state.taskRefreshTimer = window.setInterval(() => {
    if (!document.hidden && state.token) {
      void loadTasks({ preserveSelected: true, quiet: true });
    }
  }, TASK_REFRESH_INTERVAL_MS);
}

function stopTaskAutoRefresh() {
  window.clearInterval(state.taskRefreshTimer);
  state.taskRefreshTimer = null;
}

async function loadTasks({ preserveSelected = false, quiet = false } = {}) {
  const token = getToken();
  if (!token) {
    setStatus("Add a Todoist API token first.", "warn");
    return;
  }

  const loadId = state.taskLoadId + 1;
  state.taskLoadId = loadId;
  state.token = token;
  if (!quiet) {
    setTaskLoading(true, loadId);
    setStatus("");
  }

  try {
    const rawTasks = await fetchAllTasksByFilter(TASK_FILTER, token);
    if (state.taskLoadId !== loadId || state.token !== token) {
      return;
    }

    const selectedId = preserveSelected ? state.selectedTask?.id : "";
    state.tasks = uniqueTasks(rawTasks).filter(isAllDayOpenTask).sort(sortTasks);
    state.selectedTask = selectedId ? state.tasks.find(task => task.id === selectedId) || null : null;
    renderTasks();
    renderSelected();
    if (!quiet) {
      setStatus("");
    }
  } catch (error) {
    if (state.taskLoadId === loadId) {
      setStatus(error.message, "bad");
    }
  } finally {
    if (!quiet) {
      setTaskLoading(false, loadId);
    }
  }
}

async function fetchAllTasksByFilter(query, token) {
  const tasks = [];
  let cursor = "";

  do {
    const params = new URLSearchParams({
      query,
      limit: "200"
    });

    if (cursor) {
      params.set("cursor", cursor);
    }

    const data = await todoistFetch(`/tasks/filter?${params.toString()}`, {}, token);
    tasks.push(...(data.results || []));
    cursor = data.next_cursor || "";
  } while (cursor);

  return tasks;
}

async function getActiveTaskById(taskId) {
  try {
    return await todoistFetch(`/tasks/${encodeURIComponent(taskId)}`);
  } catch (error) {
    if (error.status === 404) {
      return null;
    }

    throw error;
  }
}

async function todoistFetch(path, options = {}, token = getToken()) {
  if (!token) {
    throw new Error("Missing Todoist API token.");
  }

  if (state.isOffline) {
    throw new Error("You are offline. Reconnect to sync with Todoist.");
  }

  const headers = new Headers(options.headers || {});
  headers.set("Authorization", `Bearer ${token}`);

  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers
  });

  if (!response.ok) {
    const error = new Error(await formatApiError(response));
    error.status = response.status;
    throw error;
  }

  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

async function formatApiError(response) {
  const fallback = `Todoist returned ${response.status}.`;

  try {
    const data = await response.json();
    return data.error || data.error_tag || fallback;
  } catch {
    return fallback;
  }
}

function uniqueTasks(tasks) {
  const byId = new Map();
  for (const task of tasks) {
    if (task && task.id) {
      byId.set(task.id, task);
    }
  }
  return [...byId.values()];
}

function isAllDayOpenTask(task) {
  const dueDate = task?.due?.date || "";
  return Boolean(dueDate) && !dueDate.includes("T") && !task.checked && !task.is_deleted;
}

function sortTasks(a, b) {
  const dateCompare = (a.due?.date || "").localeCompare(b.due?.date || "");
  if (dateCompare !== 0) {
    return dateCompare;
  }
  return (a.content || "").localeCompare(b.content || "");
}

function loadDemoTasks() {
  const today = getLocalDateString();
  const yesterday = shiftDate(today, -1);
  const tomorrow = shiftDate(today, 1);

  state.tasks = [
    makeDemoTask("demo-1", "Clean kitchen counter", yesterday),
    makeDemoTask("demo-2", "File receipts", today),
    makeDemoTask("demo-3", "Water desk plants", today),
    makeDemoTask("demo-4", "This one has a time and is filtered out", `${today}T16:30:00`),
    makeDemoTask("demo-5", "Not due today and filtered out", tomorrow)
  ].filter(task => {
    return isAllDayOpenTask(task) && (task.due.date <= today);
  });

  state.selectedTask = null;
  renderTasks();
  renderSelected();
  setStatus("Loaded demo tasks.", "good");
}

function makeDemoTask(id, content, dueDate) {
  return {
    id,
    content,
    priority: 1,
    project_id: "demo",
    due: {
      date: dueDate,
      string: dueDate,
      is_recurring: false
    }
  };
}

function rollTask() {
  const selectableTasks = getSelectableTasks();
  if (!state.tasks.length) {
    setStatus("Wait for tasks to load before rolling.", "warn");
    return;
  }

  if (!selectableTasks.length) {
    setStatus("All tasks are hidden from selection.", "warn");
    return;
  }

  window.clearInterval(state.rollTimer);
  els.dieButton.classList.remove("rolling");
  void els.dieButton.offsetWidth;
  els.dieButton.classList.add("rolling");

  const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const totalFrames = reduceMotion ? 1 : ROLL_ANIMATION_FRAMES;
  const frameDuration = reduceMotion ? 1 : ROLL_FRAME_MS;
  let frames = 0;
  state.rollTimer = window.setInterval(() => {
    frames += 1;
    els.dieFace.textContent = String(randomInteger(1, selectableTasks.length));
    if (frames >= totalFrames) {
      window.clearInterval(state.rollTimer);
      const index = randomIndex(selectableTasks.length);
      state.selectedTask = selectableTasks[index];
      els.dieFace.textContent = String(index + 1);
      renderSelected();
      renderTasks();
      setStatus("Task selected.", "good");
    }
  }, frameDuration);
}

function randomIndex(length) {
  if (length <= 0) {
    return 0;
  }

  const values = new Uint32Array(1);
  const max = 0x100000000;
  const limit = max - (max % length);

  do {
    crypto.getRandomValues(values);
  } while (values[0] >= limit);

  return values[0] % length;
}

function randomInteger(min, max) {
  return min + randomIndex(max - min + 1);
}

async function startTimer() {
  if (state.isStartingTimer) {
    return;
  }

  if (!state.selectedTask) {
    setStatus("Roll a task first.", "warn");
    return;
  }

  state.isStartingTimer = true;
  renderSelected();

  try {
    const minutes = normalizeDurationInput();

    await ensureNotificationPermission();

    const now = Date.now();
    const durationMs = Math.round(minutes * 60 * 1000);
    const task = compactTask(state.selectedTask);
    const session = {
      task,
      durationMs,
      startedAt: now,
      notifyAt: now + durationMs,
      autoCompleteAt: now + durationMs * 2,
      promptedAt: null,
      respondedAt: null,
      todoistTimerTaskId: "",
      todoistTimerTaskUrl: "",
      todoistTimerReminderId: ""
    };

    if (!isDemoTask(task)) {
      setStatus("Creating Todoist timer task and reminder...");
      try {
        const timerTask = await createTodoistTimerTask(task, session.notifyAt, minutes);
        if (!timerTask?.id) {
          throw new Error("Todoist did not return a timer task ID.");
        }
        session.todoistTimerTaskId = timerTask?.id || "";
        session.todoistTimerTaskUrl = timerTask?.url || "";
        session.todoistTimerReminderId = await createTodoistTimerReminder(timerTask.id, session.notifyAt);
        if (!session.todoistTimerReminderId) {
          throw new Error("Todoist did not return a reminder ID.");
        }
      } catch (error) {
        await closeTodoistTimerTaskQuietly(session.todoistTimerTaskId);
        setStatus(`Could not create Todoist timer task or reminder: ${error.message}`, "bad");
        return;
      }
    }

    state.session = session;
    saveSession();
    renderSession();
    scheduleSession();
    setStatus(session.todoistTimerReminderId ? "Timer started. Todoist reminder scheduled." : "Timer started.", "good");
  } finally {
    state.isStartingTimer = false;
    renderSelected();
  }
}

async function extendTimer() {
  if (!state.session) {
    return;
  }

  const now = Date.now();
  const extensionMs = DURATION_STEP_MINUTES * 60 * 1000;
  const nextNotifyAt = Math.max(state.session.notifyAt, now) + extensionMs;
  const nextAutoCompleteAt = Math.max(state.session.autoCompleteAt, nextNotifyAt) + extensionMs;

  state.session.durationMs += extensionMs;
  state.session.notifyAt = nextNotifyAt;
  state.session.autoCompleteAt = nextAutoCompleteAt;
  state.session.promptedAt = null;
  state.session.respondedAt = null;

  saveSession();
  scheduleSession();

  if (!state.session.todoistTimerTaskId) {
    setStatus(`Extended timer by ${DURATION_STEP_MINUTES} minutes.`, "good");
    return;
  }

  const timerTaskId = state.session.todoistTimerTaskId;
  const reminderId = state.session.todoistTimerReminderId;
  const notifyAt = state.session.notifyAt;
  setStatus("Updating Todoist timer task and reminder...");

  try {
    await updateTodoistTimerTask(timerTaskId, notifyAt);
    if (reminderId) {
      await updateTodoistTimerReminder(reminderId, notifyAt);
    } else {
      state.session.todoistTimerReminderId = await createTodoistTimerReminder(timerTaskId, notifyAt);
      if (!state.session.todoistTimerReminderId) {
        throw new Error("Todoist did not return a reminder ID.");
      }
      saveSession();
    }
    setStatus(`Extended timer by ${DURATION_STEP_MINUTES} minutes. Todoist reminder rescheduled.`, "good");
  } catch (error) {
    setStatus(`Extended locally, but Todoist reminder was not rescheduled: ${error.message}`, "bad");
  }
}

function adjustDuration(delta) {
  const current = normalizeDuration(Number(els.durationInput.value));
  els.durationInput.value = String(normalizeDuration(current + delta));
}

function normalizeDurationInput() {
  const minutes = normalizeDuration(Number(els.durationInput.value));
  els.durationInput.value = String(minutes);
  return minutes;
}

function normalizeDuration(value) {
  if (!Number.isFinite(value)) {
    return DURATION_STEP_MINUTES;
  }

  return Math.max(DURATION_STEP_MINUTES, Math.round(value / DURATION_STEP_MINUTES) * DURATION_STEP_MINUTES);
}

async function ensureNotificationPermission() {
  if (!("Notification" in window)) {
    return false;
  }

  if (Notification.permission === "granted") {
    return true;
  }

  if (Notification.permission === "default") {
    const permission = await Notification.requestPermission();
    return permission === "granted";
  }

  return false;
}

function scheduleSession() {
  clearSessionTimers();

  if (!state.session) {
    renderSession();
    return;
  }

  const now = Date.now();
  if (state.session.respondedAt) {
    clearSession();
    return;
  }

  if (now >= state.session.autoCompleteAt) {
    void autoCompleteCurrentTask();
    return;
  }

  if (now >= state.session.notifyAt) {
    promptForCompletion();
  } else {
    state.notifyTimer = window.setTimeout(promptForCompletion, state.session.notifyAt - now);
  }

  state.autoTimer = window.setTimeout(autoCompleteCurrentTask, state.session.autoCompleteAt - now);
  state.tickTimer = window.setInterval(renderSession, 1000);
  if (state.session.todoistTimerTaskId && !isDemoTask(state.session.task)) {
    state.timerTaskPollTimer = window.setInterval(checkTodoistTimerTaskCompletion, TIMER_TASK_POLL_INTERVAL_MS);
    void checkTodoistTimerTaskCompletion();
  }
  renderSession();
}

function clearSessionTimers() {
  window.clearTimeout(state.notifyTimer);
  window.clearTimeout(state.autoTimer);
  window.clearInterval(state.tickTimer);
  window.clearInterval(state.timerTaskPollTimer);
  state.notifyTimer = null;
  state.autoTimer = null;
  state.tickTimer = null;
  state.timerTaskPollTimer = null;
}

function promptForCompletion() {
  if (!state.session || state.session.respondedAt) {
    return;
  }

  if (!state.session.promptedAt) {
    state.session.promptedAt = Date.now();
    saveSession();
    showDesktopNotification(state.session.task);
  }

  renderSession();
  setStatus("Time is up. Complete it or keep it active.", "warn");
}

function showDesktopNotification(task) {
  if (!("Notification" in window) || Notification.permission !== "granted") {
    return;
  }

  const notification = new Notification("Is it done?", {
    body: task.content,
    tag: "randoist-current-task",
    requireInteraction: true
  });

  notification.onclick = () => {
    window.focus();
    notification.close();
  };
}

async function completeCurrentTask() {
  if (!state.session || state.isCompleting) {
    return;
  }

  await closeTaskFromSession("Task completed in Todoist.");
}

async function autoCompleteCurrentTask() {
  if (!state.session || state.isCompleting || state.session.respondedAt) {
    return;
  }

  await closeTaskFromSession("No response received. Task auto-completed in Todoist.");
}

async function closeTaskFromSession(successMessage) {
  const session = state.session;
  const task = session.task;

  if (isDemoTask(task)) {
    removeTask(task.id);
    clearSession();
    setStatus(`${successMessage} Demo task removed.`, "good");
    return;
  }

  state.isCompleting = true;
  setStatus("Completing task in Todoist...");

  try {
    await todoistFetch(`/tasks/${encodeURIComponent(task.id)}/close`, {
      method: "POST"
    });
    await closeTodoistTimerTaskQuietly(session.todoistTimerTaskId);
    removeTask(task.id);
    clearSession();
    setStatus(successMessage, "good");
  } catch (error) {
    setStatus(error.message, "bad");
    renderSession();
  } finally {
    state.isCompleting = false;
    if (state.session) {
      renderSession();
    }
  }
}

async function checkTodoistTimerTaskCompletion() {
  const session = state.session;
  const timerTaskId = session?.todoistTimerTaskId;
  if (!timerTaskId || state.isCompleting || state.isCheckingTimerTask || document.hidden) {
    return;
  }

  state.isCheckingTimerTask = true;

  try {
    const timerTask = await getActiveTaskById(timerTaskId);
    const currentSession = state.session;
    if (!currentSession || currentSession.todoistTimerTaskId !== timerTaskId || state.isCompleting) {
      return;
    }

    if (!timerTask || timerTask.checked || timerTask.is_deleted) {
      await closeTaskFromSession("Timer task checked off. Original task completed in Todoist.");
      return;
    }

    await syncSessionTimeFromTodoistTimerTask(timerTask, currentSession);
  } catch (error) {
    console.warn("Failed to check Todoist timer task:", error);
  } finally {
    state.isCheckingTimerTask = false;
  }
}

async function syncSessionTimeFromTodoistTimerTask(timerTask, session) {
  const nextNotifyAt = getTimedTodoistDueTimestamp(timerTask);
  if (!nextNotifyAt || Math.abs(nextNotifyAt - session.notifyAt) < TIMER_TASK_TIME_DRIFT_MS) {
    return;
  }

  const previousNotifyAt = session.notifyAt;
  session.notifyAt = nextNotifyAt;
  session.autoCompleteAt = nextNotifyAt + session.durationMs;
  session.promptedAt = null;
  session.respondedAt = null;
  saveSession();
  scheduleSession();

  try {
    if (session.todoistTimerReminderId) {
      await updateTodoistTimerReminder(session.todoistTimerReminderId, nextNotifyAt);
    }
    setStatus(`Timer moved from ${formatTime(previousNotifyAt)} to ${formatTime(nextNotifyAt)}.`, "good");
  } catch (error) {
    setStatus(`Timer moved, but Todoist reminder was not updated: ${error.message}`, "bad");
  }
}

function keepTaskActive() {
  if (!state.session) {
    return;
  }

  const timerTaskId = state.session.todoistTimerTaskId;
  state.session.respondedAt = Date.now();
  saveSession();
  const task = state.session.task;
  clearSession();
  void closeTodoistTimerTaskQuietly(timerTaskId);
  state.selectedTask = state.tasks.find(item => item.id === task.id) || task;
  renderSelected();
  setStatus("Task left active.", "good");
}

function cancelTimer() {
  if (!state.session) {
    return;
  }

  const timerTaskId = state.session.todoistTimerTaskId;
  clearSession();
  void closeTodoistTimerTaskQuietly(timerTaskId);
  setStatus("Timer canceled.", "warn");
}

function clearSession() {
  clearSessionTimers();
  state.session = null;
  localStorage.removeItem(SESSION_KEY);
  renderSession();
}

function saveSession() {
  if (state.session) {
    localStorage.setItem(SESSION_KEY, JSON.stringify(state.session));
  }
}

function loadSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    localStorage.removeItem(SESSION_KEY);
    return null;
  }
}

function compactTask(task) {
  return {
    id: task.id,
    content: task.content || "Untitled task",
    url: task.url || "",
    project_id: task.project_id || "",
    priority: task.priority || 1,
    due: {
      date: task.due?.date || "",
      string: task.due?.string || task.due?.date || ""
    }
  };
}

function isDemoTask(task) {
  return Boolean(task?.id?.startsWith("demo-"));
}

async function createTodoistTimerTask(task, notifyAt, minutes) {
  const payload = {
    content: `Randoist timer: ${task.content}`,
    description: buildTimerTaskDescription(task, minutes),
    due_datetime: formatTodoistDateTime(notifyAt)
  };

  if (task.project_id) {
    payload.project_id = task.project_id;
  }

  return todoistFetch("/tasks", {
    method: "POST",
    body: JSON.stringify(payload)
  });
}

async function createTodoistTimerReminder(taskId, notifyAt) {
  const tempId = makeUuid();
  const command = makeTodoistSyncCommand("reminder_add", {
    item_id: taskId,
    type: "absolute",
    due: {
      date: formatTodoistReminderDateTime(notifyAt)
    }
  }, tempId);

  const data = await todoistSync([command]);
  return data.temp_id_mapping?.[tempId] || "";
}

async function updateTodoistTimerTask(taskId, notifyAt) {
  return todoistFetch(`/tasks/${encodeURIComponent(taskId)}`, {
    method: "POST",
    body: JSON.stringify({
      due_datetime: formatTodoistDateTime(notifyAt)
    })
  });
}

async function updateTodoistTimerReminder(reminderId, notifyAt) {
  const command = makeTodoistSyncCommand("reminder_update", {
    id: reminderId,
    due: {
      date: formatTodoistReminderDateTime(notifyAt)
    }
  });

  await todoistSync([command]);
}

async function closeTodoistTimerTaskQuietly(taskId) {
  if (!taskId) {
    return;
  }

  try {
    await todoistFetch(`/tasks/${encodeURIComponent(taskId)}/close`, {
      method: "POST"
    });
  } catch (error) {
    console.warn("Failed to close Todoist timer task:", error);
  }
}

async function todoistSync(commands) {
  const data = await todoistFetch("/sync", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: new URLSearchParams({
      commands: JSON.stringify(commands)
    })
  });

  for (const command of commands) {
    const status = data.sync_status?.[command.uuid];
    if (status !== "ok") {
      throw new Error(formatSyncError(status));
    }
  }

  return data;
}

function makeTodoistSyncCommand(type, args, tempId = "") {
  const command = {
    type,
    uuid: makeUuid(),
    args
  };

  if (tempId) {
    command.temp_id = tempId;
  }

  return command;
}

function formatSyncError(status) {
  if (!status) {
    return "Todoist sync command failed.";
  }

  if (typeof status === "string") {
    return status;
  }

  return status.error || status.error_tag || JSON.stringify(status);
}

function buildTimerTaskDescription(task, minutes) {
  const details = [
    "Created by Randoist as a timer check-in.",
    `Timer length: ${minutes} minutes.`
  ];

  const url = task.url || `https://app.todoist.com/app/task/${encodeURIComponent(task.id)}`;
  if (url) {
    details.push(`Original task: ${url}`);
  }

  return details.join("\n");
}

function formatTodoistDateTime(timestamp) {
  return new Date(timestamp).toISOString().replace(/\.\d{3}Z$/, "Z");
}

function formatTodoistReminderDateTime(timestamp) {
  return new Date(timestamp).toISOString().replace(/\.\d{3}Z$/, ".000000Z");
}

function getTimedTodoistDueTimestamp(task) {
  const due = task?.due || {};
  const value = due.datetime || due.date || "";
  if (!value || !value.includes("T")) {
    return null;
  }

  const timestamp = Date.parse(value);
  return Number.isNaN(timestamp) ? null : timestamp;
}

function makeUuid() {
  if (crypto.randomUUID) {
    return crypto.randomUUID();
  }

  const values = crypto.getRandomValues(new Uint8Array(16));
  values[6] = (values[6] & 0x0f) | 0x40;
  values[8] = (values[8] & 0x3f) | 0x80;
  const hex = [...values].map(value => value.toString(16).padStart(2, "0"));
  return `${hex.slice(0, 4).join("")}-${hex.slice(4, 6).join("")}-${hex.slice(6, 8).join("")}-${hex.slice(8, 10).join("")}-${hex.slice(10).join("")}`;
}

function removeTask(taskId) {
  state.tasks = state.tasks.filter(task => task.id !== taskId);
  state.hiddenTaskIds.delete(taskId);
  saveHiddenTaskIds();
  if (state.selectedTask?.id === taskId) {
    state.selectedTask = null;
  }
  renderTasks();
  renderSelected();
}

function handleVisibilityChange() {
  if (!document.hidden) {
    refreshActiveSessionFromTodoist();
    startTaskAutoRefresh({ immediate: true });
  } else {
    stopTaskAutoRefresh();
  }
}

function refreshActiveSessionFromTodoist() {
  if (document.hidden) {
    return;
  }

  scheduleSession();

  if (state.session?.todoistTimerTaskId && !isDemoTask(state.session.task)) {
    void checkTodoistTimerTaskCompletion();
  }
}

function renderAuth() {
  const hasToken = Boolean(state.token);
  els.app.classList.toggle("locked", !hasToken);
  els.masthead.hidden = !hasToken;
  els.logoutButton.hidden = !hasToken;
  els.authPanel.hidden = hasToken && !state.showAuthPanel;
  els.tokenInput.placeholder = hasToken ? "Saved token active" : "Paste personal API token";
}

function renderTasks() {
  const selectableTasks = getSelectableTasks();
  els.rollButton.disabled = selectableTasks.length === 0;
  els.dieButton.disabled = selectableTasks.length === 0;

  if (!state.tasks.length) {
    els.taskList.innerHTML = '<li class="empty">No tasks loaded.</li>';
    els.dieFace.textContent = "?";
    return;
  }

  const selectedId = state.selectedTask?.id;
  const fragment = document.createDocumentFragment();
  getTasksWithHiddenLast().forEach(task => {
    const isHidden = state.hiddenTaskIds.has(task.id);
    const item = document.createElement("li");
    if (isHidden) {
      item.classList.add("hidden-from-selection");
    }
    if (task.id === selectedId) {
      item.classList.add("picked");
    }

    const visibilityButton = document.createElement("button");
    visibilityButton.type = "button";
    visibilityButton.className = "visibility-toggle";
    visibilityButton.dataset.taskId = task.id;
    visibilityButton.setAttribute("aria-pressed", String(isHidden));
    visibilityButton.setAttribute("aria-label", isHidden ? "Include task in selection" : "Hide task from selection");
    visibilityButton.innerHTML = getEyeIconMarkup(isHidden);

    const content = document.createElement("span");
    content.className = "task-list-content";

    const title = document.createElement("span");
    title.textContent = task.content || "Untitled task";

    const meta = document.createElement("span");
    meta.className = "meta";
    meta.textContent = taskMeta(task);

    content.append(title, meta);
    item.append(content, visibilityButton);
    fragment.append(item);
  });

  els.taskList.innerHTML = "";
  els.taskList.append(fragment);
}

function getSelectableTasks() {
  return state.tasks.filter(task => !state.hiddenTaskIds.has(task.id));
}

function getTasksWithHiddenLast() {
  return [
    ...state.tasks.filter(task => !state.hiddenTaskIds.has(task.id)),
    ...state.tasks.filter(task => state.hiddenTaskIds.has(task.id))
  ];
}

function handleTaskListClick(event) {
  const button = event.target.closest(".visibility-toggle");
  if (!button) {
    return;
  }

  const taskId = button.dataset.taskId;
  if (!taskId) {
    return;
  }

  toggleTaskSelectionVisibility(taskId);
}

function toggleTaskSelectionVisibility(taskId) {
  if (state.hiddenTaskIds.has(taskId)) {
    state.hiddenTaskIds.delete(taskId);
    setStatus("Task included in selection.", "good");
  } else {
    state.hiddenTaskIds.add(taskId);
    if (state.selectedTask?.id === taskId) {
      state.selectedTask = null;
      els.dieFace.textContent = "?";
    }
    setStatus("Task hidden from selection.", "good");
  }

  saveHiddenTaskIds();
  renderTasks();
  renderSelected();
}

function loadHiddenTaskIds() {
  try {
    const ids = JSON.parse(localStorage.getItem(HIDDEN_TASKS_KEY) || "[]");
    return new Set(Array.isArray(ids) ? ids.filter(id => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}

function saveHiddenTaskIds() {
  localStorage.setItem(HIDDEN_TASKS_KEY, JSON.stringify([...state.hiddenTaskIds]));
}

function getEyeIconMarkup(isHidden) {
  const slash = isHidden
    ? '<path d="M3 3l18 18" />'
    : "";

  return `
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z" />
      <circle cx="12" cy="12" r="3" />
      ${slash}
    </svg>
  `;
}

function renderSelected() {
  if (!state.selectedTask) {
    els.app.classList.remove("task-selected");
    els.selectedPanel.hidden = true;
    closeSkipConfirmModal();
    return;
  }

  els.app.classList.toggle("task-selected", !state.session);
  els.selectedPanel.hidden = false;
  els.selectedTask.textContent = state.selectedTask.content || "Untitled task";
  els.selectedMeta.textContent = taskMeta(state.selectedTask);
  els.startTimerButton.disabled = state.isStartingTimer;
  els.startTimerButton.textContent = state.isStartingTimer ? "Starting..." : "Start";

  if (isDemoTask(state.selectedTask)) {
    els.taskLink.hidden = true;
    els.taskLink.removeAttribute("href");
  } else {
    els.taskLink.hidden = false;
    els.taskLink.href = state.selectedTask.url || `https://app.todoist.com/app/task/${encodeURIComponent(state.selectedTask.id)}`;
  }
}

function openSkipConfirmModal() {
  els.skipConfirmModal.hidden = false;
  els.cancelSkipButton.focus();
}

function closeSkipConfirmModal() {
  els.skipConfirmModal.hidden = true;
}

function skipSelectedTask() {
  closeSkipConfirmModal();
  state.selectedTask = null;
  els.dieFace.textContent = "?";
  setStatus("Skipped selected task.", "good");
  renderTasks();
  renderSelected();
}

function renderSession() {
  if (!state.session || !state.token) {
    els.app.classList.remove("timer-active");
    els.timerPanel.hidden = true;
    renderSelected();
    document.title = "Randoist";
    return;
  }

  const now = Date.now();
  const session = state.session;
  const totalMs = session.autoCompleteAt - session.startedAt;
  const elapsedMs = Math.max(0, now - session.startedAt);
  const remainingMs = Math.max(0, session.autoCompleteAt - now);
  const progress = Math.min(100, Math.round((elapsedMs / totalMs) * 100));

  els.app.classList.add("timer-active");
  els.app.classList.remove("task-selected");
  els.timerPanel.hidden = false;
  els.timerTask.textContent = session.task.content;
  els.notifyAt.textContent = formatTime(session.notifyAt);
  els.autoAt.textContent = formatTime(session.autoCompleteAt);
  els.timeLeft.textContent = formatDuration(remainingMs);
  els.timerProgress.value = progress;
  els.responseActions.hidden = now < session.notifyAt;
  els.extendTimerButton.disabled = state.isCompleting;
  els.completeTimerButton.disabled = state.isCompleting;
  els.cancelTimerButton.disabled = state.isCompleting;
  document.title = `${formatDuration(remainingMs)} - Randoist`;
}

function taskMeta(task) {
  const dueDate = task.due?.date || "";
  const dateLabel = dueDate ? formatDueDate(dueDate) : "No date";
  const age = dueDate && dueDate < getLocalDateString() ? "overdue" : "today";
  return `${dateLabel} · ${age} · priority ${task.priority || 1}`;
}

function formatDueDate(dateString) {
  if (!dateString || dateString.includes("T")) {
    return dateString || "No date";
  }

  const [year, month, day] = dateString.split("-").map(Number);
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric"
  }).format(new Date(year, month - 1, day));
}

function formatTime(timestamp) {
  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit"
  }).format(new Date(timestamp));
}

function formatDuration(ms) {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}h ${String(minutes).padStart(2, "0")}m`;
  }

  return `${minutes}m ${String(seconds).padStart(2, "0")}s`;
}

function getLocalDateString() {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 10);
}

function shiftDate(isoDate, days) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + days);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 10);
}

function setStatus(message, tone = "") {
  state.statusMessage = message;
  state.statusTone = tone;
  renderStatus();
}

function renderStatus() {
  const message = state.isOffline ? "You are offline. Reconnect to sync with Todoist." : state.statusMessage;
  const tone = state.isOffline ? "warn" : state.statusTone;
  const hasMessage = Boolean(message);
  els.status.textContent = message;
  els.status.hidden = !hasMessage;
  els.status.className = `status ${tone}`.trim();
  if (els.authStatus) {
    els.authStatus.textContent = message;
    els.authStatus.hidden = !hasMessage;
    els.authStatus.className = `status ${tone}`.trim();
  }
}

function setTaskLoading(isLoading, loadId) {
  if (isLoading) {
    state.loadingTaskLoadId = loadId;
    els.loadingOverlay.hidden = false;
    return;
  }

  if (state.loadingTaskLoadId !== loadId) {
    return;
  }

  state.loadingTaskLoadId = null;
  els.loadingOverlay.hidden = true;
}
