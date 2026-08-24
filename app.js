(function(){
  // ---------- State ----------
  let items = []; // {id, title, date:'YYYY-MM-DD', time:'HH:MM'|null, type:'event'|'deadline', source:'manual'|'google'}
  let currentView = 'agenda';
  let currentFilter = 'today';
  let gridCursor = new Date(); gridCursor.setDate(1);
  let selectedDay = null;
  let modalType = 'event';

  const todayStr = () => fmtDate(new Date());
  function fmtDate(d){ return d.toISOString().slice(0,10); }
  function pad(n){ return n.toString().padStart(2,'0'); }
  const DEADLINE_RX = /deadline|due|expires|submission|submit by/i;
  const WEEKDAYS = ['S','M','T','W','T','F','S'];
  const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  let uid = 1;

  // ---------- DOM refs ----------
  const agendaView = document.getElementById('agendaView');
  const gridView = document.getElementById('gridView');
  const calendarGrid = document.getElementById('calendarGrid');
  const monthLabel = document.getElementById('monthLabel');
  const dayPanel = document.getElementById('dayPanel');
  const dayPanelHeading = document.getElementById('dayPanelHeading');
  const dayPanelList = document.getElementById('dayPanelList');
  const subLabel = document.getElementById('subLabel');
  const statusPill = document.getElementById('statusPill');
  const statusText = document.getElementById('statusText');

  // ---------- Filtering ----------
  function inFilter(item){
    const d = item.date;
    const t = todayStr();
    if(currentFilter === 'today') return d === t;
    if(currentFilter === 'week'){
      const now = new Date(t); const item_d = new Date(d);
      const diff = (item_d - now) / 86400000;
      return diff >= 0 && diff < 7;
    }
    return true; // all
  }

  function sortedItems(list){
    return [...list].sort((a,b)=>{
      if(a.date !== b.date) return a.date.localeCompare(b.date);
      const ta = a.time || '99:99', tb = b.time || '99:99';
      return ta.localeCompare(tb);
    });
  }

  // ---------- Rendering: Agenda ----------
  function renderAgenda(){
    const list = sortedItems(items.filter(inFilter));
    agendaView.innerHTML = '';
    if(list.length === 0){
      agendaView.innerHTML = '<div class="empty-state">Nothing here. Add an item or widen the filter.</div>';
      return;
    }
    const groups = {};
    list.forEach(it => { (groups[it.date] = groups[it.date] || []).push(it); });

    Object.keys(groups).forEach(date => {
      const group = document.createElement('div');
      group.className = 'day-group';
      const heading = document.createElement('div');
      heading.className = 'day-heading' + (date === todayStr() ? ' today' : '');
      const dObj = new Date(date + 'T00:00:00');
      heading.innerHTML = `<span>${dObj.toLocaleDateString(undefined,{weekday:'short', month:'short', day:'numeric'})}</span><span class="line"></span>`;
      group.appendChild(heading);

      groups[date].forEach(it => group.appendChild(eventCard(it)));
      agendaView.appendChild(group);
    });
  }

  function eventCard(it){
    const card = document.createElement('div');
    const overdue = it.type === 'deadline' && it.date < todayStr();
    card.className = 'event-card' + (it.type === 'deadline' ? ' deadline' : '') + (overdue ? ' overdue' : '');
    card.innerHTML = `
      <div class="event-left">
        <div class="event-time">${it.time ? formatTime(it.time) : 'ALL-DAY'}</div>
        <div class="event-title">${escapeHtml(it.title)}</div>
      </div>
      <div class="event-actions">
        ${it.type === 'deadline' ? `<span class="event-tag">${overdue ? 'overdue' : 'deadline'}</span>` : ''}
        <button class="icon-btn" title="Toggle type" data-action="toggle" data-id="${it.id}">⇄</button>
        ${it.source === 'manual' ? `<button class="icon-btn" title="Delete" data-action="delete" data-id="${it.id}">✕</button>` : ''}
      </div>`;
    return card;
  }

  function formatTime(t){
    const [h,m] = t.split(':').map(Number);
    const ampm = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${h12}:${pad(m)} ${ampm}`;
  }

  function escapeHtml(s){
    return s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }

  agendaView.addEventListener('click', handleCardAction);
  dayPanelList.addEventListener('click', handleCardAction);
  function handleCardAction(e){
    const btn = e.target.closest('button[data-action]');
    if(!btn) return;
    const id = Number(btn.dataset.id);
    const item = items.find(i => i.id === id);
    if(!item) return;
    if(btn.dataset.action === 'toggle'){
      item.type = item.type === 'deadline' ? 'event' : 'deadline';
    } else if(btn.dataset.action === 'delete'){
      items = items.filter(i => i.id !== id);
    }
    renderAll();
  }

  // ---------- Rendering: Grid ----------
  function renderGrid(){
    monthLabel.textContent = `${MONTHS[gridCursor.getMonth()]} ${gridCursor.getFullYear()}`;
    calendarGrid.innerHTML = '';
    WEEKDAYS.forEach(w => {
      const lbl = document.createElement('div');
      lbl.className = 'weekday-label';
      lbl.textContent = w;
      calendarGrid.appendChild(lbl);
    });

    const year = gridCursor.getFullYear(), month = gridCursor.getMonth();
    const firstDay = new Date(year, month, 1);
    const startOffset = firstDay.getDay();
    const daysInMonth = new Date(year, month+1, 0).getDate();
    const daysInPrevMonth = new Date(year, month, 0).getDate();

    const cells = [];
    for(let i = startOffset - 1; i >= 0; i--){
      cells.push({ day: daysInPrevMonth - i, outside:true, date: new Date(year, month-1, daysInPrevMonth - i) });
    }
    for(let d = 1; d <= daysInMonth; d++){
      cells.push({ day:d, outside:false, date: new Date(year, month, d) });
    }
    while(cells.length % 7 !== 0 || cells.length < 42){
      const nextIdx = cells.length - (startOffset + daysInMonth) + 1;
      cells.push({ day: nextIdx, outside:true, date: new Date(year, month+1, nextIdx) });
    }

    cells.forEach(c => {
      const dateStr = fmtDate(c.date);
      const cell = document.createElement('div');
      cell.className = 'day-cell' + (c.outside ? ' outside' : '') + (dateStr === todayStr() ? ' today' : '') + (dateStr === selectedDay ? ' selected' : '');
      const dayItems = items.filter(i => i.date === dateStr);
      cell.innerHTML = `<div class="day-num">${c.day}</div><div class="day-dots">${dayItems.slice(0,6).map(i=>`<span class="dot${i.type==='deadline'?' deadline':''}"></span>`).join('')}</div>`;
      cell.addEventListener('click', () => { selectedDay = dateStr; renderGrid(); showDayPanel(dateStr); });
      calendarGrid.appendChild(cell);
    });
  }

  function showDayPanel(dateStr){
    dayPanel.style.display = 'block';
    const dObj = new Date(dateStr + 'T00:00:00');
    dayPanelHeading.textContent = dObj.toLocaleDateString(undefined,{weekday:'long', month:'long', day:'numeric', year:'numeric'});
    const dayItems = sortedItems(items.filter(i => i.date === dateStr));
    dayPanelList.innerHTML = '';
    if(dayItems.length === 0){
      dayPanelList.innerHTML = '<div class="empty-state">No items this day.</div>';
      return;
    }
    dayItems.forEach(it => dayPanelList.appendChild(eventCard(it)));
  }

  function renderAll(){
    renderAgenda();
    renderGrid();
    if(selectedDay) showDayPanel(selectedDay);
    subLabel.textContent = WORKER_URL
      ? `${items.filter(i=>i.source==='google').length} synced · ${items.filter(i=>i.source==='manual').length} manual`
      : '— manual entries only, connect Google Calendar to sync —';
  }

  // ---------- View / filter toggles ----------
  document.querySelectorAll('.view-toggle button').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.view-toggle button').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentView = btn.dataset.view;
      agendaView.style.display = currentView === 'agenda' ? 'flex' : 'none';
      gridView.style.display = currentView === 'grid' ? 'block' : 'none';
    });
  });

  document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentFilter = btn.dataset.filter;
      renderAgenda();
    });
  });

  // ---------- Grid nav ----------
  document.getElementById('prevMonth').addEventListener('click', () => { gridCursor.setMonth(gridCursor.getMonth()-1); renderGrid(); });
  document.getElementById('nextMonth').addEventListener('click', () => { gridCursor.setMonth(gridCursor.getMonth()+1); renderGrid(); });

  // ---------- Modal ----------
  const modalOverlay = document.getElementById('modalOverlay');
  document.getElementById('addBtn').addEventListener('click', openModal);
  document.getElementById('cancelModal').addEventListener('click', closeModal);
  modalOverlay.addEventListener('click', e => { if(e.target === modalOverlay) closeModal(); });

  function openModal(){
    modalOverlay.style.display = 'flex';
    document.getElementById('dateInput').value = todayStr();
    document.getElementById('titleInput').value = '';
    document.getElementById('timeInput').value = '';
    setModalType('event');
    document.getElementById('titleInput').focus();
  }
  function closeModal(){ modalOverlay.style.display = 'none'; }

  const typeEventBtn = document.getElementById('typeEventBtn');
  const typeDeadlineBtn = document.getElementById('typeDeadlineBtn');
  function setModalType(t){
    modalType = t;
    typeEventBtn.classList.toggle('active', t==='event');
    typeDeadlineBtn.classList.toggle('active', t==='deadline');
  }
  typeEventBtn.addEventListener('click', () => setModalType('event'));
  typeDeadlineBtn.addEventListener('click', () => setModalType('deadline'));

  document.getElementById('saveItem').addEventListener('click', () => {
    const title = document.getElementById('titleInput').value.trim();
    const date = document.getElementById('dateInput').value;
    const time = document.getElementById('timeInput').value || null;
    if(!title || !date) return;
    items.push({ id: uid++, title, date, time, type: modalType, source:'manual' });
    closeModal();
    renderAll();
  });

  // ---------- Setup guide ----------
  const setupGuide = document.getElementById('setupGuide');
  document.getElementById('setupToggle').addEventListener('click', () => {
    setupGuide.classList.toggle('open');
  });
  // ---------- Backend sync (Cloudflare Worker) ----------
  let WORKER_URL = '';
  let SHARED_KEY = '';
  const connectBtn = document.getElementById('connectBtn');

  try{
    WORKER_URL = localStorage.getItem('agenda_worker_url') || '';
    SHARED_KEY = localStorage.getItem('agenda_shared_key') || '';
    document.getElementById('workerUrlInput').value = WORKER_URL;
    document.getElementById('sharedKeyInput').value = SHARED_KEY;
  }catch(e){}

  document.getElementById('saveWorkerConfig').addEventListener('click', () => {
    WORKER_URL = document.getElementById('workerUrlInput').value.trim().replace(/\/$/, '');
    SHARED_KEY = document.getElementById('sharedKeyInput').value.trim();
    try{
      localStorage.setItem('agenda_worker_url', WORKER_URL);
      localStorage.setItem('agenda_shared_key', SHARED_KEY);
    }catch(e){}
    fetchFromWorker();
  });

  connectBtn.addEventListener('click', () => {
    if(!WORKER_URL || !SHARED_KEY){ setupGuide.classList.add('open'); return; }
    fetchFromWorker();
  });

  async function fetchFromWorker(){
    if(!WORKER_URL || !SHARED_KEY){ statusText.textContent = 'Not connected'; return; }
    statusText.textContent = 'Syncing…';
    try{
      const res = await fetch(`${WORKER_URL}/events?key=${encodeURIComponent(SHARED_KEY)}`);
      const data = await res.json();
      if(data.error){ throw new Error(data.error); }
      const google_events = (data.items || []).map(ev => {
        const startRaw = ev.start.dateTime || ev.start.date;
        const date = startRaw.slice(0,10);
        const time = ev.start.dateTime ? startRaw.slice(11,16) : null;
        const title = ev.summary || '(untitled)';
        const type = DEADLINE_RX.test(title) ? 'deadline' : 'event';
        return { id: uid++, title, date, time, type, source:'google' };
      });
      items = items.filter(i => i.source !== 'google').concat(google_events);
      statusPill.classList.add('connected');
      statusText.textContent = `Connected · ${google_events.length} synced`;
      renderAll();
    }catch(err){
      statusPill.classList.remove('connected');
      statusText.textContent = 'Sync error — check worker URL / key';
      console.error(err);
    }
  }

  // Auto-sync on load, then every 5 minutes
  window.addEventListener('load', () => {
    if(WORKER_URL && SHARED_KEY) fetchFromWorker();
  });
  setInterval(() => { if(WORKER_URL && SHARED_KEY) fetchFromWorker(); }, 5 * 60 * 1000);

  // ---------- Init ----------
  renderAll();
})();
