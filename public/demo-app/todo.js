window.createTodoEditor = ({ ico, setSwitch, onRender = () => {} }) => {
  const $ = selector => document.querySelector(selector);
  const todoForm = $('#todo-form');
  const todoText = $('#todo-text');
  const todoList = $('#todo-list');
  const todoStatus = $('#todo-status');
  const stickyToggle = $('#todo-sticky-toggle');
  const stickyOpen = $('#todo-sticky-open');
  let tasks;
  let tasksLoading;
  let taskAdding = false;
  let stickySettings;
  let stickyLoading;

  function applySticky(settings) {
    if (stickySettings?.enabled === settings.enabled) return;
    stickySettings = settings;
    setSwitch(stickyToggle, settings.enabled);
    renderTasks();
  }

  function loadSticky() {
    if (stickySettings || stickyLoading) return;
    stickyLoading = Platform.getSticky().then(settings => {
      if (!stickySettings) applySticky(settings);
    }).catch(() => renderTasks('Could not load Sticky Notes. Reopen Todo to retry.'))
      .finally(() => { stickyLoading = null; });
  }

  stickyToggle.addEventListener('click', async () => {
    const enabled = !stickySettings.enabled;
    stickyToggle.disabled = true;
    if (stickyOpen) stickyOpen.disabled = true;
    try {
      if (!enabled) await Platform.stickyWindow('hide');
      applySticky(await Platform.setSticky({ enabled }));
    } catch {
      setSwitch(stickyToggle, stickySettings.enabled);
      renderTasks('Could not change Sticky Notes. Try again.');
    } finally {
      stickyToggle.disabled = false;
      if (stickyOpen) stickyOpen.disabled = false;
    }
  });

  stickyOpen?.addEventListener('click', async () => {
    stickyOpen.disabled = true;
    try { await Platform.stickyWindow('show'); }
    catch { renderTasks(Platform.preview ? 'Allow pop-ups to open Sticky Notes.' : 'Could not open Sticky Notes. Try again.'); }
    finally { stickyOpen.disabled = false; }
  });

  Platform.on('sticky_changed', applySticky);
  Platform.on('tasks_changed', list => { tasks = list; renderTasks(); });

  function renderTasks(message) {
    if (stickyOpen) {
      const hideOpen = !stickySettings?.enabled || !tasks?.some(task => task.pinned);
      const openHadFocus = document.activeElement === stickyOpen;
      stickyOpen.hidden = hideOpen;
      if (hideOpen && openHadFocus) stickyToggle.focus({ preventScroll: true });
    }
    const active = document.activeElement;
    const activeRow = todoList.contains(active) ? active.closest('li') : null;
    const activeIndex = activeRow ? [...todoList.children].indexOf(activeRow) : -1;
    const scrollTop = todoList.scrollTop;
    todoList.replaceChildren();
    for (const task of tasks || []) {
      const row = document.createElement('li');
      row.dataset.taskId = task.id;
      const label = document.createElement('label');
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.dataset.action = 'done';
      checkbox.checked = task.done;
      const caption = document.createElement('span');
      caption.textContent = task.text;
      label.append(checkbox, caption);
      const actions = document.createElement('div');
      actions.className = 'todo-task-actions';
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.dataset.action = 'delete';
      remove.className = 'nb';
      remove.setAttribute('aria-label', 'Delete task: ' + task.text);
      remove.innerHTML = ico('x', 14);
      checkbox.onchange = () => updateTask({ id: task.id, action: 'done', value: checkbox.checked });
      remove.onclick = () => updateTask({ id: task.id, action: 'delete' });
      if (stickySettings?.enabled) {
        const pin = document.createElement('button');
        pin.type = 'button';
        pin.className = 'nb todo-pin';
        pin.dataset.action = 'pinned';
        pin.setAttribute('aria-label', 'Pin task to Sticky Notes: ' + task.text);
        pin.setAttribute('aria-pressed', String(Boolean(task.pinned)));
        pin.title = task.pinned ? 'Unpin from Sticky Notes' : 'Pin to Sticky Notes';
        pin.innerHTML = ico(task.pinned ? 'pinOff' : 'pin', 15);
        pin.onclick = () => updateTask({ id: task.id, action: 'pinned', value: !task.pinned });
        actions.append(pin);
      }
      actions.append(remove);
      row.append(label, actions);
      todoList.append(row);
    }
    todoList.scrollTop = scrollTop;
    if (activeRow) {
      const row = [...todoList.children].find(item => item.dataset.taskId === activeRow.dataset.taskId) ||
        todoList.children[Math.min(activeIndex, todoList.children.length - 1)];
      (row?.querySelector(`[data-action="${active.dataset.action}"]`) || todoText).focus({ preventScroll: true });
    }
    todoForm.querySelector('button').disabled = !tasks || taskAdding;
    todoStatus.textContent = message ?? (tasks?.length ? '' : 'No tasks yet');
    onRender(tasks ?? []);
  }

  function loadTasks() {
    if (tasks || tasksLoading) return tasksLoading;
    tasksLoading = Platform.getTasks().then(saved => {
      if (!tasks) {
        tasks = Array.isArray(saved) ? saved : [];
        renderTasks();
      }
    }).catch(() => renderTasks('Could not load your tasks. Reopen Todo to retry.'))
      .finally(() => { tasksLoading = null; });
    return tasksLoading;
  }

  function open() {
    if (!tasks) renderTasks('Loading tasks…');
    loadTasks();
    loadSticky();
  }

  async function updateTask(change) {
    try {
      await Platform.updateTask(change);
      return true;
    } catch {
      renderTasks('Could not save your tasks. Try again.');
      return false;
    }
  }

  todoForm.addEventListener('submit', async event => {
    event.preventDefault();
    const text = todoText.value.trim();
    if (!text || !tasks || taskAdding) return;
    if (tasks.length >= 200) {
      renderTasks('Remove a task before adding another.');
      return;
    }
    taskAdding = true;
    const submit = todoForm.querySelector('button');
    submit.disabled = true;
    try {
      if (await updateTask({ id: crypto.randomUUID(), action: 'add', text })) {
        if (todoText.value.trim() === text) todoText.value = '';
        todoList.scrollTop = 0;
      }
    } finally {
      taskAdding = false;
      submit.disabled = false;
    }
  });
  return { loadTasks, open, renderTasks };
};
