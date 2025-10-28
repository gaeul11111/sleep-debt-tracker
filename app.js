const RECOMMENDED_SLEEP = 8; // 시간 단위
const ALERT_THRESHOLD = 50; // 누적 부채 시간
// 부채 심각도 기준(시간)
const DEBT_LEVELS = { good: 0, warn: 2, bad: 4 }; // 구간: 0~2, 2~4, 4h+

const qs = (sel) => document.querySelector(sel);
const qsa = (sel) => Array.from(document.querySelectorAll(sel));

const storage = {
  key: 'sleep-tracker',
  load() {
    try {
      const raw = localStorage.getItem(this.key);
      return raw ? JSON.parse(raw) : { records: [], totalDebt: 0 };
    } catch (_) {
      return { records: [], totalDebt: 0 };
    }
  },
  save(data) {
    localStorage.setItem(this.key, JSON.stringify(data));
  },
  clear() {
    localStorage.removeItem(this.key);
  }
};

function parseTimeToHours(timeStr) {
  const [h, m] = timeStr.split(':').map(Number);
  return h + (m || 0) / 60;
}

function calculateSleepDebt(startIso, endIso) {
  const start = new Date(startIso);
  const end = new Date(endIso);
  if (!(start instanceof Date) || isNaN(start.getTime()) || !(end instanceof Date) || isNaN(end.getTime())) {
    return 0;
  }
  const hours = (end - start) / (1000 * 60 * 60);
  const debt = Math.max(0, RECOMMENDED_SLEEP - hours);
  return debt;
}

function formatHoursToKorean(hoursFloat) {
  const sign = hoursFloat < 0 ? '-' : '';
  const abs = Math.abs(hoursFloat);
  const h = Math.floor(abs);
  const m = Math.round((abs - h) * 60);
  return `${sign}${h}시간 ${m}분`;
}

function toDisplayDate(isoOrDate) {
  const d = new Date(isoOrDate);
  const y = d.getFullYear();
  const m = `${d.getMonth() + 1}`.padStart(2, '0');
  const day = `${d.getDate()}`.padStart(2, '0');
  return `${y}.${m}.${day}`;
}

function toDisplayTime(isoOrDate) {
  const d = new Date(isoOrDate);
  const h = `${d.getHours()}`.padStart(2, '0');
  const m = `${d.getMinutes()}`.padStart(2, '0');
  return `${h}:${m}`;
}

function getDebtClass(debt) {
  if (debt >= DEBT_LEVELS.bad) return 'bad';
  if (debt >= DEBT_LEVELS.warn) return 'warn';
  return 'good';
}

function getDebtBarPercent(debt) {
  // 0~8h 범위로 정규화
  const pct = Math.max(0, Math.min(100, Math.round((debt / RECOMMENDED_SLEEP) * 100)));
  return pct;
}

function showAlertIfNeeded(totalDebt) {
  if (totalDebt >= ALERT_THRESHOLD) {
    setTimeout(() => {
      alert('잠깐! 수면 부채가 50시간을 넘었습니다. 오늘 밤 11시 취침 알림을 설정할까요?');
    }, 100);
  }
}

function renderList(records) {
  const container = qs('#records');
  container.innerHTML = '';
  const tpl = qs('#recordItemTpl');
  records.forEach((r) => {
    const node = tpl.content.cloneNode(true);
    const debtClass = getDebtClass(r.sleepDebt);
    node.querySelector('.debt-bar span').style.width = `${getDebtBarPercent(r.sleepDebt)}%`;
    node.querySelector('.date').textContent = `📅 ${toDisplayDate(r.startDateTime)} ~ ${toDisplayDate(r.endDateTime)}`;
    node.querySelector('.feeling').textContent = r.feeling;
    node.querySelector('.feeling').classList.add('chip');
    node.querySelector('.time').textContent = `⏰ ${toDisplayTime(r.startDateTime)} ~ ${toDisplayTime(r.endDateTime)}`;
    node.querySelector('.eff').textContent = `효율: ${r.efficiency}/10`;
    const debtEl = node.querySelector('.item-row.debt');
    debtEl.textContent = `💤 수면 부채: ${formatHoursToKorean(r.sleepDebt)}`;
    debtEl.classList.add('chip', debtClass);
    container.appendChild(node);
  });
}

function updateTotalDebt(total) {
  const el = qs('#totalDebt');
  const valueEl = el.querySelector('.value');
  if (Number.isNaN(total) || !Number.isFinite(total)) total = 0;
  valueEl.textContent = `${formatHoursToKorean(total)}`;
  el.classList.remove('good','warn','bad');
  el.classList.add(getDebtClass(total));
}

function sortRecords(records, sortBy) {
  const copy = [...records];
  switch (sortBy) {
    case 'date_asc':
      copy.sort((a, b) => new Date(a.startDateTime) - new Date(b.startDateTime));
      break;
    case 'efficiency_desc':
      copy.sort((a, b) => b.efficiency - a.efficiency);
      break;
    case 'debt_desc':
      copy.sort((a, b) => b.sleepDebt - a.sleepDebt);
      break;
    default:
      copy.sort((a, b) => new Date(b.startDateTime) - new Date(a.startDateTime));
  }
  return copy;
}

function exportCsv(records) {
  const header = ['date','startTime','endTime','feeling','efficiency','sleepDebt'];
  const rows = records.map(r => [r.date, r.startTime, r.endTime, r.feeling, r.efficiency, r.sleepDebt]);
  const csv = [header, ...rows].map(r => r.join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'sleep-tracker.csv';
  a.click();
  URL.revokeObjectURL(url);
}

function main() {
  // 스키마 마이그레이션: 과거 {date,startTime,endTime} -> {startDateTime,endDateTime}
  const data = storage.load();
  if (Array.isArray(data.records)) {
    let migrated = false;
    data.records = data.records.map(r => {
      if (r.startDateTime && r.endDateTime) return r;
      if (r.date && r.startTime && r.endTime) {
        const startDateTime = `${r.date}T${r.startTime}`;
        const endDateTime = `${r.date}T${r.endTime}`;
        const sleepDebt = calculateSleepDebt(startDateTime, endDateTime);
        migrated = true;
        return { startDateTime, endDateTime, efficiency: r.efficiency, feeling: r.feeling, sleepDebt };
      }
      return r;
    });
    if (migrated) {
      data.totalDebt = data.records.reduce((acc, r) => acc + (r.sleepDebt || 0), 0);
      storage.save(data);
    }
  }
  updateTotalDebt(data.totalDebt || 0);
  const sortSelect = qs('#sortBy');
  renderList(sortRecords(data.records, sortSelect.value || 'date_asc'));
  showAlertIfNeeded(data.totalDebt || 0);

  const eff = qs('#efficiency');
  const effOut = qs('#efficiencyOutput');
  eff.addEventListener('input', () => {
    effOut.textContent = `${eff.value}/10`;
  });

  qs('#recordForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const startDateTime = qs('#startDateTime').value;
    const endDateTime = qs('#endDateTime').value;
    const efficiency = Number(qs('#efficiency').value);
    const feeling = qs('#feeling').value;

    if (!startDateTime || !endDateTime) {
      return alert('시작과 종료의 날짜·시간을 모두 입력해주세요.');
    }

    const start = new Date(startDateTime);
    const end = new Date(endDateTime);
    if (start.getTime() === end.getTime()) {
      return alert('시작과 종료 시간이 같을 수 없어요.');
    }
    if (end < start) {
      return alert('종료가 시작보다 빠를 수 없어요.');
    }

    const sleepDebt = calculateSleepDebt(startDateTime, endDateTime);

    const next = storage.load();
    next.records.push({ startDateTime, endDateTime, efficiency, feeling, sleepDebt });
    next.totalDebt = (next.totalDebt || 0) + sleepDebt;
    storage.save(next);

    updateTotalDebt(next.totalDebt);
    renderList(sortRecords(next.records, sortSelect.value));
    showAlertIfNeeded(next.totalDebt);

    e.target.reset();
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const toLocal = (d) => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    qs('#startDateTime').value = toLocal(new Date(now.getTime() - 6*60*60*1000));
    qs('#endDateTime').value = toLocal(now);
    eff.value = 7; eff.dispatchEvent(new Event('input'));
  });

  sortSelect.addEventListener('change', () => {
    const sdata = storage.load();
    renderList(sortRecords(sdata.records, sortSelect.value));
  });

  qs('#exportCsv').addEventListener('click', () => {
    const sdata = storage.load();
    exportCsv(sortRecords(sdata.records, sortSelect.value || 'date_asc'));
  });

  qs('#clearAll').addEventListener('click', () => {
    if (confirm('정말 모든 기록을 삭제할까요? 이 작업은 되돌릴 수 없어요.')) {
      storage.clear();
      updateTotalDebt(0);
      renderList([]);
    }
  });
}

document.addEventListener('DOMContentLoaded', main);


