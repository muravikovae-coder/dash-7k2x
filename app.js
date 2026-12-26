/* МАСТОЛ · Центр управления ИИ-агентами.
   Грузит только data/manifest.json — быстро; отчёты лениво в модалке. */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const grid = $("grid"), stamp = $("stamp"), toast = $("toast");
  const modal = $("modal"), modalFrame = $("modalFrame"), modalTitle = $("modalTitle");
  const refreshAll = $("refreshAll");
  let MANIFEST = null, TAB = "daily", MP = "both", prevKpis = {};

  const COLORS = { cyan: "#22d3ee", violet: "#a78bfa", amber: "#fbbf24", pink: "#f472b6" };
  const AGENT_COLORS = { ok: "var(--green)", warn: "var(--amber)", wait: "var(--grey)" };
  const AGENT_ST = { ok: "норма", warn: "решение", wait: "ожидает" };

  const fmt = (v) => {
    if (v === null || v === undefined) return "—";
    if (typeof v !== "number") return String(v);
    if (Math.abs(v) >= 1e6) return (v / 1e6).toLocaleString("ru-RU", { maximumFractionDigits: 2 }) + " млн";
    return Math.abs(v) >= 1000
      ? Math.round(v).toLocaleString("ru-RU")
      : (Number.isInteger(v) ? String(v) : v.toLocaleString("ru-RU", { maximumFractionDigits: 1 }));
  };
  const fmtFull = (v) => typeof v === "number" ? Math.round(v).toLocaleString("ru-RU") : (v ?? "—");

  function showToast(msg) {
    toast.textContent = msg;
    toast.classList.add("show");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => toast.classList.remove("show"), 2600);
  }

  /* ---- спарклайн SVG ---- */
  function spark(data, color) {
    if (!data || data.length < 2) return "";
    const w = 220, h = 44, pad = 3;
    const min = Math.min(...data), max = Math.max(...data), span = max - min || 1;
    const pts = data.map((v, i) => [
      pad + i * (w - 2 * pad) / (data.length - 1),
      h - pad - (v - min) / span * (h - 2 * pad)
    ]);
    const line = pts.map(p => p.map(n => n.toFixed(1)).join(",")).join(" ");
    const gid = "g" + color.replace("#", "");
    const last = pts[pts.length - 1];
    return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
      <defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="${color}" stop-opacity=".35"/>
        <stop offset="1" stop-color="${color}" stop-opacity="0"/>
      </linearGradient></defs>
      <polygon points="${pad},${h} ${line} ${w - pad},${h}" fill="url(#${gid})"/>
      <polyline points="${line}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
      <circle cx="${last[0]}" cy="${last[1]}" r="3" fill="${color}"/>
    </svg>`;
  }

  /* ---- hero ---- */
  function heroLink(k) {
    const l = (k.label || "").toLowerCase();
    if (l.includes("дрр") || l.includes("реклама")) return "wb_ads_leak.html";
    if (l.includes("потери")) return "reports.html";
    return "rnp.html";
  }
  function renderHero() {
    const el = $("hero");
    const hero = MANIFEST.hero;
    const list = Array.isArray(hero) ? hero : (hero[MP] || hero.both || []);
    el.innerHTML = list.map(k => {
      const c = COLORS[k.color] || COLORS.cyan;
      return `<div class="hkpi ${k.color}" data-link="${heroLink(k)}" title="Нажмите — подробности">
        <span class="more">детали →</span>
        <div class="lbl">${k.label}</div>
        <div class="val" style="color:${c}">${fmt(k.value)}<span class="u"> ${k.unit || ""}</span></div>
        <div class="sub">${k.sub || ""}</div>
        ${spark(k.spark, c)}
      </div>`;
    }).join("");
  }
  $("hero").addEventListener("click", (e) => {
    const k = e.target.closest(".hkpi");
    if (k && k.dataset.link) location.href = k.dataset.link;
  });

  /* ---- «Горит»: действия Директора ---- */
  function renderFire() {
    const box = $("firebox"), list = MANIFEST.director_actions || [];
    if (!box) return;
    if (!list.length) { box.style.display = "none"; return; }
    box.style.display = "";
    $("fireDate").textContent = MANIFEST.director_date
      ? "по сводке Директора от " + String(MANIFEST.director_date).split("-").reverse().join(".") : "";
    $("fire").innerHTML = list.map(a => `
      <div class="fire-row" data-rid="${a.rid || ""}">
        <div class="fire-sum">−${fmtFull(Math.round(a.sum || 0))} ₽</div>
        <div class="fire-txt">${a.text}</div>
        ${a.agent ? `<span class="fire-agent">${a.agent}</span>` : ""}
        ${a.rid ? '<span class="fire-go">→</span>' : ""}
      </div>`).join("");
  }
  $("fire").addEventListener("click", (e) => {
    const row = e.target.closest(".fire-row");
    if (!row || !row.dataset.rid) return;
    const rid = row.dataset.rid;
    const inDaily = (MANIFEST.daily || []).some(r => r.id === rid);
    const inWeekly = (MANIFEST.weekly || []).some(r => r.id === rid);
    const need = inDaily ? "daily" : inWeekly ? "weekly" : null;
    if (need && need !== TAB) {
      document.querySelectorAll(".tab").forEach(x => x.classList.toggle("active", x.dataset.tab === need));
      TAB = need;
      render();
    }
    const card = $("card-" + rid);
    if (card) {
      card.scrollIntoView({ behavior: "smooth", block: "center" });
      card.style.boxShadow = "0 0 0 2px rgba(248,113,113,.8)";
      setTimeout(() => card.style.boxShadow = "", 1800);
    } else {
      showToast("Карточка этого отчёта — на вкладке «Ежедневные»");
    }
  });

  /* ---- агенты ---- */
  function renderAgents() {
    const list = MANIFEST.agents || [];
    $("agentsActive").textContent = `${MANIFEST.agents_active || 0} В РАБОТЕ`;
    $("agents").innerHTML = list.map((a, i) => `
      <div class="agent" data-rid="${a.rid || ""}" title="${a.rid ? "Перейти к отчёту" : ""}">
        <div class="ava c${i % 6}">${a.code}</div>
        <div>
          <div class="a-name">${a.name}</div>
          <div class="a-role">${a.role}</div>
        </div>
        <div class="a-stat">
          ${a.stat !== null && a.stat !== undefined ? `<div class="v">${fmtFull(a.stat)}</div>` : ""}
          <span class="st ${a.status}">${AGENT_ST[a.status]}</span>
        </div>
      </div>`).join("");
    $("tasksToday").textContent = MANIFEST.tasks_today !== null && MANIFEST.tasks_today !== undefined
      ? fmtFull(MANIFEST.tasks_today) : "—";
  }

  /* ---- консоль ---- */
  function renderConsole() {
    $("console").innerHTML = (MANIFEST.console || []).map((l, i) => `
      <div class="cline">
        <span class="who" style="color:${Object.values(COLORS)[i % 4]}">${l.agent}</span>
        <span class="sep">›</span>
        <span class="txt">${l.text}</span>
      </div>`).join("");
  }

  /* ---- расписание агентов + кнопка обновления ---- */
  let WORKER = "https://mastol-pult.netlify.app/api/push";
  fetch("push_config.json").then(r => r.ok ? r.json() : null).then(c => {
    if (c && c.worker_url) WORKER = c.worker_url;
  }).catch(() => {});

  function renderSchedule() {
    const box = $("schedule");
    if (!box) return;
    box.innerHTML = (MANIFEST.schedule || []).map(s => `
      <div class="cline srow">
        <span class="s-ico">${s.icon}</span>
        <span class="s-name">${s.name}</span>
        <span class="s-when">${s.when}</span>
        <span class="s-last">${s.last ? "обновлён " + s.last.split("-").reverse().join(".") : "ещё не запускался"}</span>
        ${s.runnable ? `<button class="runbtn" data-a="${s.id}" title="Поставить обновление в очередь">⟳</button>` : ""}
      </div>`).join("");
  }

  document.addEventListener("click", async (e) => {
    const b = e.target.closest(".runbtn");
    if (!b || b.disabled) return;
    b.disabled = true; b.textContent = "⏳";
    try {
      const r = await fetch(WORKER + "/run", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agent: b.dataset.a })
      });
      if (!r.ok) throw new Error("HTTP " + r.status);
      b.textContent = "✓";
      showToast("В очереди: агент обновит данные в течение часа");
    } catch (err) {
      b.disabled = false; b.textContent = "⟳";
      showToast("Не удалось поставить в очередь: " + err.message);
    }
  });

  /* ---- карточки отчётов ---- */
  function deltaHtml(k) {
    if (k.delta === undefined || k.delta === null) return "";
    const d = k.delta;
    if (d === 0) return '<span class="delta flat">0</span>';
    const arrow = d > 0 ? "▲" : "▼";
    const good = (k.better || "up") === "down" ? d < 0 : d > 0;
    const pct = k.delta_pct !== null && k.delta_pct !== undefined ? ` ${Math.abs(k.delta_pct)}%` : "";
    return `<span class="delta ${good ? "good" : "bad"}">${arrow} ${fmt(Math.abs(d))}${k.unit ? " " + k.unit : ""}${pct}</span>`;
  }

  function cardHtml(r) {
    const kpis = (r.kpis || [])
      .filter(k => MP === "both" || !k.mp || k.mp === MP)
      .map(k => `
      <div class="kpi">
        <span class="kpi-label">${k.label}</span>
        ${deltaHtml(k)}
        <span class="kpi-val">${fmt(k.value)}${k.unit ? `<span class="unit">${k.unit}</span>` : ""}</span>
      </div>`).join("");
    const warn = r.warn ? `<div class="warnline">⚠ ${r.warn}</div>` : "";
    const note = r.note ? `<div class="note">${r.note}</div>` : "";
    const openBtn = r.html
      ? `<button class="btn btn-cyan" data-open="${r.id}">Открыть отчёт</button>`
      : `<button class="btn btn-cyan" disabled title="HTML-отчёт ещё не сформирован">Отчёта нет</button>`;
    return `<div class="card" data-card="${r.id}" id="card-${r.id}">
      <div class="card-top">
        <div class="card-ico">${r.icon || "📄"}</div>
        <div>
          <div class="card-title">${r.title}</div>
          <div class="card-date">Данные на: ${r.updated || "—"}</div>
        </div>
      </div>
      ${warn}
      <div class="kpis">${kpis || '<div class="note" style="border:0;padding:0">Сводка внутри отчёта</div>'}</div>
      ${note}
      <div class="card-actions">
        ${openBtn}
        <button class="btn btn-ghost btn-mini" data-reload="${r.id}" title="Обновить данные">⟳</button>
      </div>
    </div>`;
  }

  function skeletons(n) {
    grid.innerHTML = Array.from({ length: n }, () => '<div class="skel"></div>').join("");
  }

  function mpFilter(list) {
    return (list || []).filter(r => MP === "both" || !r.mp || r.mp === "both" || r.mp === MP);
  }

  function render() {
    if (!MANIFEST) return;
    const list = mpFilter(MANIFEST[TAB]);
    $("cntD").textContent = mpFilter(MANIFEST.daily).length;
    $("cntW").textContent = mpFilter(MANIFEST.weekly).length;
    grid.innerHTML = list.map(cardHtml).join("") || '<div class="note">Отчётов пока нет.</div>';
    // подсветка изменившихся дельт
    list.forEach(r => (r.kpis || []).forEach(k => {
      const key = r.id + "|" + k.label;
      if (prevKpis[key] !== undefined && prevKpis[key] !== k.value) {
        const card = grid.querySelector(`[data-card="${r.id}"]`);
        if (!card) return;
        card.querySelectorAll(".kpi").forEach(row => {
          if (row.querySelector(".kpi-label").textContent === k.label) {
            const b = row.querySelector(".delta");
            if (b) b.classList.add("flash");
          }
        });
      }
    }));
  }

  function renderAll() { renderHero(); renderFire(); renderAgents(); render(); renderConsole(); renderSchedule(); }

  function snapshotKpis() {
    const snap = {};
    if (!MANIFEST) return snap;
    ["daily", "weekly"].forEach(s => (MANIFEST[s] || []).forEach(r =>
      (r.kpis || []).forEach(k => { snap[r.id + "|" + k.label] = k.value; })));
    return snap;
  }

  async function load(silent) {
    if (!silent) {
      skeletons(TAB === "daily" ? 8 : 2);
      $("hero").innerHTML = Array.from({ length: 4 }, () => '<div class="skel" style="height:130px"></div>').join("");
    }
    const t0 = performance.now();
    const res = await fetch("data/manifest.json?_=" + Date.now(), { cache: "no-store" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const fresh = await res.json();
    prevKpis = snapshotKpis();
    MANIFEST = fresh;
    stamp.textContent = MANIFEST.generated_at || "—";
    renderAll();
    return performance.now() - t0;
  }

  refreshAll.addEventListener("click", async () => {
    refreshAll.classList.add("loading");
    refreshAll.disabled = true;
    try {
      const ms = await load(true);
      const cur = snapshotKpis();
      const changes = Object.keys(prevKpis).filter(k => cur[k] !== undefined && cur[k] !== prevKpis[k]).length;
      showToast(changes
        ? `Обновлено за ${Math.round(ms)} мс · изменилось показателей: ${changes}`
        : `Данные актуальны · загрузка ${Math.round(ms)} мс`);
    } catch (e) {
      showToast("Не удалось загрузить манифест: " + e.message);
    } finally {
      refreshAll.classList.remove("loading");
      refreshAll.disabled = false;
    }
  });

  /* переключатель площадок */
  $("mpseg").addEventListener("click", (e) => {
    const b = e.target.closest(".mp");
    if (!b) return;
    document.querySelectorAll(".mp").forEach(x => x.classList.remove("active"));
    b.classList.add("active");
    MP = b.dataset.mp;
    renderHero();
    render();
  });

  document.querySelectorAll(".tab").forEach(t => t.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach(x => x.classList.remove("active"));
    t.classList.add("active");
    TAB = t.dataset.tab;
    render();
  }));

  /* клик по агенту → его отчётная карточка */
  $("agents").addEventListener("click", (e) => {
    const a = e.target.closest(".agent");
    if (!a || !a.dataset.rid) return;
    const rid = a.dataset.rid;
    const inDaily = (MANIFEST.daily || []).some(r => r.id === rid);
    const inWeekly = (MANIFEST.weekly || []).some(r => r.id === rid);
    const need = inDaily ? "daily" : inWeekly ? "weekly" : null;
    if (need && need !== TAB) {
      document.querySelectorAll(".tab").forEach(x => x.classList.toggle("active", x.dataset.tab === need));
      TAB = need;
      render();
    }
    const card = $("card-" + rid);
    if (card) {
      card.scrollIntoView({ behavior: "smooth", block: "center" });
      card.style.boxShadow = "0 0 0 2px rgba(34,211,238,.7)";
      setTimeout(() => card.style.boxShadow = "", 1600);
    }
  });

  grid.addEventListener("click", async (e) => {
    const open = e.target.closest("[data-open]");
    const reload = e.target.closest("[data-reload]");
    if (open) {
      const r = (MANIFEST[TAB] || []).find(x => x.id === open.dataset.open);
      if (!r || !r.html) return;
      modalTitle.textContent = r.title + " · " + (r.updated || "");
      modalFrame.src = r.html;
      modal.classList.add("open");
      document.body.style.overflow = "hidden";
    }
    if (reload) {
      reload.disabled = true;
      try { await load(true); showToast("Карточка обновлена"); }
      catch (err) { showToast("Ошибка обновления: " + err.message); }
    }
  });

  function closeModal() {
    modal.classList.remove("open");
    modalFrame.src = "about:blank";
    document.body.style.overflow = "";
  }
  $("modalClose").addEventListener("click", closeModal);
  modal.addEventListener("click", (e) => { if (e.target === modal) closeModal(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); });

  // предвыбор площадки из URL (?mp=wb|ozon) — удобно для прямых ссылок
  const qMp = new URLSearchParams(location.search).get("mp");
  if (["both", "wb", "ozon"].includes(qMp)) {
    MP = qMp;
    document.querySelectorAll(".mp").forEach(x => x.classList.toggle("active", x.dataset.mp === MP));
  }

  load().catch(e => {
    grid.innerHTML = `<div class="note">Не удалось загрузить данные: ${e.message}. Проверьте, что сборщик отчётов отработал.</div>`;
  });
})();
