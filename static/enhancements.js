/* ==========================================================
   enhancements.js — Feature additions for Titanic Workshop
   - AI Workshop Assistant
   - Interactive Data Explorer
   - Excel Formula Sandbox
   - Knowledge Check Quizzes
   - Per-Module Notes (autosave)
   - Achievements + Analytics
   Depends on: existing translations dict (window.translations),
               currentLang variable, completedModules set,
               Bootstrap modal (already loaded), Papa Parse (CDN)
   ========================================================== */

(function () {
    'use strict';

    // -------- shared state --------
    const STORAGE_KEY = 'titanic_workshop_state_v2';
    const state = loadState();

    // Track which language is active. Falls back to EN if global is missing.
    function lang() {
        try { return window.currentLang || 'en'; } catch (e) { return 'en'; }
    }
    function t(en, es) {
        return lang() === 'es' ? es : en;
    }

    function loadState() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (raw) return JSON.parse(raw);
        } catch (e) { /* ignore */ }
        return {
            notes: {},               // { module1: "..." , ... }
            quizScores: {},          // { module1: 100, ... }
            quizAnswered: {},        // { module1_q1: 'a', ... }
            moduleTimeMs: {},        // { module1: 12345 }
            badges: [],              // ['intro', 'detective', ...]
            chatHistory: [],         // recent assistant turns
            lastModule: null,        // for "resume" banner
            lastVisit: null
        };
    }

    function saveState() {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
        catch (e) { console.warn('Could not save state:', e); }
    }

    // -------- titanic dataset loader (used by Data Explorer + Formula Sandbox) --------
    let datasetPromise = null;
    function loadDataset() {
        if (datasetPromise) return datasetPromise;
        datasetPromise = new Promise((resolve) => {
            if (typeof Papa === 'undefined') {
                // Fallback: parse manually
                fetch('titanic.csv').then(r => r.text()).then(txt => {
                    const lines = txt.trim().split('\n');
                    const headers = parseCsvLine(lines[0]);
                    const rows = lines.slice(1).map(line => {
                        const vals = parseCsvLine(line);
                        const obj = {};
                        headers.forEach((h, i) => obj[h] = vals[i] ?? '');
                        return obj;
                    });
                    resolve({ headers, rows });
                }).catch(() => resolve({ headers: [], rows: [] }));
                return;
            }
            Papa.parse('titanic.csv', {
                download: true,
                header: true,
                skipEmptyLines: true,
                dynamicTyping: false,
                complete: (results) => {
                    resolve({
                        headers: results.meta.fields || [],
                        rows: results.data || []
                    });
                },
                error: () => resolve({ headers: [], rows: [] })
            });
        });
        return datasetPromise;
    }

    function parseCsvLine(line) {
        const out = [];
        let cur = '', inQ = false;
        for (let i = 0; i < line.length; i++) {
            const ch = line[i];
            if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
            else if (ch === '"') { inQ = !inQ; }
            else if (ch === ',' && !inQ) { out.push(cur); cur = ''; }
            else { cur += ch; }
        }
        out.push(cur);
        return out;
    }

    // ==========================================================
    // 1) AI WORKSHOP ASSISTANT
    // ==========================================================
    function buildAIAssistant() {
        const fab = document.createElement('button');
        fab.className = 'ai-fab';
        fab.setAttribute('aria-label', 'Open AI assistant');
        fab.innerHTML = '💬<span class="ai-fab-dot"></span>';
        document.body.appendChild(fab);

        const panel = document.createElement('div');
        panel.className = 'ai-panel';
        panel.innerHTML = `
            <div class="ai-panel-header">
                <div class="ai-title">
                    <span class="ai-avatar">🚢</span>
                    <span>
                        <span data-ai-title>${t('Workshop Assistant', 'Asistente del Taller')}</span>
                        <span class="ai-status" data-ai-status>${t('Powered by Claude', 'Impulsado por Claude')}</span>
                    </span>
                </div>
                <button class="ai-close" aria-label="Close">×</button>
            </div>
            <div class="ai-context-pill" data-ai-context></div>
            <div class="ai-messages" id="aiMessages"></div>
            <div class="ai-suggestions" id="aiSuggestions"></div>
            <div class="ai-input-row">
                <input type="text" id="aiInput" data-i18n-ai-placeholder placeholder="${t('Ask anything…', 'Pregunta cualquier cosa…')}" />
                <button id="aiSendBtn" aria-label="Send">➤</button>
            </div>
        `;
        document.body.appendChild(panel);

        const messagesEl = panel.querySelector('#aiMessages');
        const input = panel.querySelector('#aiInput');
        const sendBtn = panel.querySelector('#aiSendBtn');
        const suggestionsEl = panel.querySelector('#aiSuggestions');
        const contextPill = panel.querySelector('[data-ai-context]');

        fab.addEventListener('click', () => {
            panel.classList.add('open');
            updateContext();
            if (messagesEl.children.length === 0) {
                renderWelcome();
            }
            setTimeout(() => input.focus(), 200);
        });
        panel.querySelector('.ai-close').addEventListener('click', () => panel.classList.remove('open'));

        function currentModule() {
            const modules = document.querySelectorAll('.module');
            const viewportMid = window.scrollY + window.innerHeight / 2;
            let active = null;
            modules.forEach(m => {
                const top = m.offsetTop;
                const bot = top + m.offsetHeight;
                if (viewportMid >= top && viewportMid <= bot) {
                    active = parseInt(m.id.replace('module', ''), 10);
                }
            });
            return active;
        }

        function moduleTitle(num) {
            if (!num) return null;
            const titles = {
                en: ['Welcome & Titanic Story', 'Data Detective', 'Pivot Myth Busters',
                     'Visualization', 'Dashboard Assembly', 'Data Storytelling'],
                es: ['Bienvenida e Historia', 'Detective de Datos', 'Cazadores de Mitos',
                     'Visualización', 'Ensamblaje del Dashboard', 'Narrativa de Datos']
            };
            const list = titles[lang()] || titles.en;
            return list[num - 1];
        }

        function updateContext() {
            const m = currentModule();
            if (m) {
                contextPill.innerHTML = `📍 ${t('Currently helping with', 'Ayudando con')}: <strong>${t('Module', 'Módulo')} ${m} — ${moduleTitle(m)}</strong>`;
            } else {
                contextPill.innerHTML = `💡 ${t('Ready to help with anything in the workshop', 'Listo para ayudar con cualquier cosa del taller')}`;
            }
            renderSuggestions(m);
        }

        function renderWelcome() {
            appendMessage('bot', t(
                "Hi! I'm your workshop assistant. I can explain Excel steps, troubleshoot formulas, decode pivot tables, or help you interpret what the data is saying. What's on your mind?",
                "¡Hola! Soy tu asistente del taller. Puedo explicar pasos de Excel, depurar fórmulas, decodificar tablas dinámicas o ayudarte a interpretar lo que dicen los datos. ¿En qué piensas?"
            ));
        }

        function renderSuggestions(moduleNum) {
            const baseSugg = {
                en: ["I'm stuck", "Explain this step", "Why doesn't my formula work?", "What does this pivot table mean?"],
                es: ["Estoy atascado", "Explica este paso", "¿Por qué no funciona mi fórmula?", "¿Qué significa esta tabla dinámica?"]
            };
            const moduleSugg = {
                1: { en: "Why are there missing values?", es: "¿Por qué hay valores faltantes?" },
                2: { en: "How do I handle missing ages?", es: "¿Cómo manejo edades faltantes?" },
                3: { en: "Difference between Count and Sum?", es: "¿Diferencia entre Contar y Sumar?" },
                4: { en: "Best chart for survival rates?", es: "¿Mejor gráfico para tasas de supervivencia?" },
                5: { en: "How do slicers connect to multiple pivots?", es: "¿Cómo conectan segmentadores a varias dinámicas?" },
                6: { en: "Help me write the main insight", es: "Ayúdame a escribir el insight principal" }
            };
            const list = [...baseSugg[lang()]];
            if (moduleNum && moduleSugg[moduleNum]) {
                list.unshift(moduleSugg[moduleNum][lang()]);
            }
            suggestionsEl.innerHTML = '';
            list.slice(0, 4).forEach(s => {
                const btn = document.createElement('button');
                btn.className = 'ai-suggestion';
                btn.textContent = s;
                btn.addEventListener('click', () => {
                    input.value = s;
                    handleSend();
                });
                suggestionsEl.appendChild(btn);
            });
        }

        function appendMessage(role, text) {
            const div = document.createElement('div');
            div.className = `ai-msg ai-msg-${role}`;
            // light markdown: code spans
            div.innerHTML = escapeHtml(text)
                .replace(/`([^`]+)`/g, '<code>$1</code>')
                .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
                .replace(/\n/g, '<br>');
            messagesEl.appendChild(div);
            messagesEl.scrollTop = messagesEl.scrollHeight;
        }

        function showTyping() {
            const t = document.createElement('div');
            t.className = 'ai-typing';
            t.id = 'aiTyping';
            t.innerHTML = '<span></span><span></span><span></span>';
            messagesEl.appendChild(t);
            messagesEl.scrollTop = messagesEl.scrollHeight;
        }
        function hideTyping() {
            const t = document.getElementById('aiTyping');
            if (t) t.remove();
        }

        async function handleSend() {
            const text = input.value.trim();
            if (!text) return;
            appendMessage('user', text);
            input.value = '';
            sendBtn.disabled = true;
            showTyping();

            const moduleNum = currentModule();
            const payload = {
                workshop_name: 'titanic',
                message: text,
                module_context: moduleNum,
                language: lang(),
                history: state.chatHistory.slice(-6)
            };

            try {
                const res = await fetch('/api/workshop/ai-chat', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
                if (!res.ok) throw new Error('http ' + res.status);
                const data = await res.json();
                hideTyping();
                const reply = data.reply || data.message || t(
                    "I'm not sure how to respond to that yet.",
                    "Aún no sé cómo responder a eso."
                );
                appendMessage('bot', reply);
                state.chatHistory.push({ role: 'user', content: text });
                state.chatHistory.push({ role: 'assistant', content: reply });
                saveState();
            } catch (err) {
                hideTyping();
                appendMessage('bot', t(
                    "⚠️ I couldn't reach the assistant service right now. Make sure your Flask backend has the `/api/workshop/ai-chat` endpoint configured. See BACKEND_ENDPOINTS.md for the spec.",
                    "⚠️ No pude conectar con el servicio del asistente. Asegúrate de que tu backend Flask tenga el endpoint `/api/workshop/ai-chat` configurado. Ver BACKEND_ENDPOINTS.md."
                ));
            } finally {
                sendBtn.disabled = false;
                input.focus();
            }
        }

        sendBtn.addEventListener('click', handleSend);
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') handleSend();
        });

        // Update context when user scrolls
        let scrollTick;
        window.addEventListener('scroll', () => {
            if (panel.classList.contains('open')) {
                clearTimeout(scrollTick);
                scrollTick = setTimeout(updateContext, 200);
            }
        });

        // Re-render on language switch
        document.addEventListener('languageChanged', () => {
            const titleEl = panel.querySelector('[data-ai-title]');
            const statusEl = panel.querySelector('[data-ai-status]');
            if (titleEl) titleEl.textContent = t('Workshop Assistant', 'Asistente del Taller');
            if (statusEl) statusEl.textContent = t('Powered by Claude', 'Impulsado por Claude');
            input.placeholder = t('Ask anything…', 'Pregunta cualquier cosa…');
            updateContext();
        });
    }

    function escapeHtml(s) {
        return String(s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    // ==========================================================
    // 2) INTERACTIVE DATA EXPLORER (Module 1)
    // ==========================================================
    function buildDataExplorer() {
        const host = document.getElementById('dataExplorer');
        if (!host) return;

        host.innerHTML = `
            <div class="de-toolbar">
                <h4>🔍 <span data-de-title>${t('Live Data Explorer', 'Explorador de Datos en Vivo')}</span></h4>
                <div class="de-stats">
                    <div class="de-stat"><span data-de-shown>${t('Showing', 'Mostrando')}</span>: <span class="de-stat-num" id="deShown">0</span></div>
                    <div class="de-stat"><span data-de-survive>${t('Survived', 'Sobrevivieron')}</span>: <span class="de-stat-num survive" id="deSurvived">0</span></div>
                    <div class="de-stat"><span data-de-died>${t('Did not', 'No sobrev.')}</span>: <span class="de-stat-num died" id="deDied">0</span></div>
                    <div class="de-stat"><span data-de-rate>${t('Survival rate', 'Tasa de superv.')}</span>: <span class="de-stat-num" id="deRate">—</span></div>
                </div>
            </div>
            <div class="de-filters">
                <div class="de-filter">
                    <label data-de-fsex>${t('Sex', 'Sexo')}</label>
                    <select id="deSex"><option value="">${t('All', 'Todos')}</option><option value="male">${t('Male', 'Masculino')}</option><option value="female">${t('Female', 'Femenino')}</option></select>
                </div>
                <div class="de-filter">
                    <label data-de-fclass>${t('Class', 'Clase')}</label>
                    <select id="dePclass"><option value="">${t('All', 'Todas')}</option><option value="1">1st</option><option value="2">2nd</option><option value="3">3rd</option></select>
                </div>
                <div class="de-filter">
                    <label data-de-fport>${t('Port', 'Puerto')}</label>
                    <select id="dePort"><option value="">${t('All', 'Todos')}</option><option value="C">Cherbourg</option><option value="Q">Queenstown</option><option value="S">Southampton</option></select>
                </div>
                <div class="de-filter">
                    <label data-de-fsurv>${t('Survival', 'Supervivencia')}</label>
                    <select id="deSurv"><option value="">${t('All', 'Todos')}</option><option value="1">${t('Survived', 'Sobrevivió')}</option><option value="0">${t('Died', 'Murió')}</option></select>
                </div>
                <div class="de-filter">
                    <label data-de-fage>${t('Age range', 'Rango de edad')}</label>
                    <div class="de-age-range">
                        <input type="number" id="deAgeMin" min="0" max="100" placeholder="0">
                        <span>–</span>
                        <input type="number" id="deAgeMax" min="0" max="100" placeholder="100">
                    </div>
                </div>
                <button class="de-reset-btn" id="deReset" data-de-reset>${t('Reset filters', 'Limpiar filtros')}</button>
            </div>
            <div class="de-table-wrap">
                <div class="de-loading" id="deLoading">
                    <div class="spinner"></div>
                    <div>${t('Loading 891 passengers from titanic.csv…', 'Cargando 891 pasajeros desde titanic.csv…')}</div>
                </div>
            </div>
        `;

        const tableWrap = host.querySelector('.de-table-wrap');

        let sortCol = 'PassengerId';
        let sortDir = 'asc';
        let allRows = [];
        const displayCols = ['PassengerId', 'Survived', 'Pclass', 'Sex', 'Age', 'SibSp', 'Parch', 'Fare', 'Embarked'];

        loadDataset().then(({ rows }) => {
            allRows = rows;
            host.querySelector('#deLoading').remove();

            const table = document.createElement('table');
            table.className = 'de-table';
            table.innerHTML = `
                <thead><tr>${displayCols.map(c => `<th data-col="${c}">${c}<span class="sort-ind"></span></th>`).join('')}</tr></thead>
                <tbody id="deBody"></tbody>
            `;
            tableWrap.appendChild(table);

            tableWrap.querySelectorAll('th').forEach(th => {
                th.addEventListener('click', () => {
                    const col = th.dataset.col;
                    if (sortCol === col) sortDir = sortDir === 'asc' ? 'desc' : 'asc';
                    else { sortCol = col; sortDir = 'asc'; }
                    render();
                });
            });

            ['deSex', 'dePclass', 'dePort', 'deSurv', 'deAgeMin', 'deAgeMax'].forEach(id => {
                host.querySelector('#' + id).addEventListener('input', render);
                host.querySelector('#' + id).addEventListener('change', render);
            });
            host.querySelector('#deReset').addEventListener('click', () => {
                ['deSex', 'dePclass', 'dePort', 'deSurv'].forEach(id => host.querySelector('#' + id).value = '');
                host.querySelector('#deAgeMin').value = '';
                host.querySelector('#deAgeMax').value = '';
                render();
            });

            render();
        });

        function render() {
            const sex = host.querySelector('#deSex').value;
            const pclass = host.querySelector('#dePclass').value;
            const port = host.querySelector('#dePort').value;
            const surv = host.querySelector('#deSurv').value;
            const ageMin = parseFloat(host.querySelector('#deAgeMin').value);
            const ageMax = parseFloat(host.querySelector('#deAgeMax').value);

            let filtered = allRows.filter(r => {
                if (sex && r.Sex !== sex) return false;
                if (pclass && String(r.Pclass) !== pclass) return false;
                if (port && r.Embarked !== port) return false;
                if (surv && String(r.Survived) !== surv) return false;
                const age = parseFloat(r.Age);
                if (!isNaN(ageMin) && (isNaN(age) || age < ageMin)) return false;
                if (!isNaN(ageMax) && (isNaN(age) || age > ageMax)) return false;
                return true;
            });

            // sort
            filtered.sort((a, b) => {
                const av = a[sortCol], bv = b[sortCol];
                const numA = parseFloat(av), numB = parseFloat(bv);
                let cmp;
                if (!isNaN(numA) && !isNaN(numB)) cmp = numA - numB;
                else cmp = String(av || '').localeCompare(String(bv || ''));
                return sortDir === 'asc' ? cmp : -cmp;
            });

            // render rows (cap at 200 for perf; show banner if truncated)
            const cap = 200;
            const visible = filtered.slice(0, cap);
            const tbody = host.querySelector('#deBody');
            if (!visible.length) {
                tbody.innerHTML = `<tr><td colspan="${displayCols.length}" class="de-empty">${t('No passengers match these filters.', 'Ningún pasajero coincide con estos filtros.')}</td></tr>`;
            } else {
                tbody.innerHTML = visible.map(r => {
                    const cls = String(r.Survived) === '1' ? 'de-row-survived' : 'de-row-died';
                    return `<tr class="${cls}">${displayCols.map(c => `<td>${escapeHtml(r[c] ?? '—')}</td>`).join('')}</tr>`;
                }).join('');
            }

            // stats
            const survCount = filtered.filter(r => String(r.Survived) === '1').length;
            const diedCount = filtered.length - survCount;
            host.querySelector('#deShown').textContent = filtered.length + (filtered.length > cap ? ` (${t('top','top')} ${cap})` : '');
            host.querySelector('#deSurvived').textContent = survCount;
            host.querySelector('#deDied').textContent = diedCount;
            host.querySelector('#deRate').textContent = filtered.length ? Math.round(survCount / filtered.length * 100) + '%' : '—';

            // sort indicators
            host.querySelectorAll('th').forEach(th => {
                const ind = th.querySelector('.sort-ind');
                ind.textContent = (th.dataset.col === sortCol) ? (sortDir === 'asc' ? '↑' : '↓') : '';
            });
        }
    }

    // ==========================================================
    // 3) EXCEL FORMULA SANDBOX (after Module 2)
    // ==========================================================
    function buildFormulaSandbox() {
        const host = document.getElementById('formulaSandbox');
        if (!host) return;

        host.innerHTML = `
            <div class="fs-header">
                <h4>🧪 <span>${t('Excel Formula Sandbox', 'Laboratorio de Fórmulas Excel')}</span></h4>
                <span class="fs-hint">${t('Try formulas on the real 891-row dataset', 'Prueba fórmulas en el dataset real de 891 filas')}</span>
            </div>
            <div class="fs-body">
                <div class="fs-input-side">
                    <label>${t('Type a formula (no equals sign)', 'Escribe una fórmula (sin signo igual)')}</label>
                    <input type="text" class="fs-input" id="fsInput" placeholder="AVERAGE(Age)" autocomplete="off" />
                    <div class="fs-examples" id="fsExamples"></div>
                    <div class="fs-supported">
                        <strong>${t('Supported', 'Soportadas')}:</strong>
                        <code>AVERAGE</code><code>SUM</code><code>COUNT</code><code>COUNTA</code><code>COUNTIF</code><code>MAX</code><code>MIN</code><code>MEDIAN</code><code>IF</code><code>ISBLANK</code>
                        <br><strong>${t('Columns', 'Columnas')}:</strong>
                        <code>PassengerId</code><code>Survived</code><code>Pclass</code><code>Sex</code><code>Age</code><code>SibSp</code><code>Parch</code><code>Fare</code><code>Embarked</code>
                    </div>
                </div>
                <div class="fs-result-side">
                    <div class="fs-result-label">${t('Result', 'Resultado')}</div>
                    <div class="fs-result-value" id="fsResult">—</div>
                    <div class="fs-result-explain" id="fsExplain">${t('Pick an example or type your own formula.', 'Elige un ejemplo o escribe tu fórmula.')}</div>
                    <div class="fs-data-preview" id="fsPreview"></div>
                </div>
            </div>
        `;

        const examples = [
            { f: 'AVERAGE(Age)', en: 'Average age across all rows that have a value (matches Module 2 step 2)', es: 'Edad promedio en filas con valor (paso 2 del Módulo 2)' },
            { f: 'COUNT(Age)', en: 'Counts rows with a numeric age', es: 'Cuenta filas con edad numérica' },
            { f: 'COUNTA(Age)', en: 'Counts non-blank entries — includes empty cells if any are text', es: 'Cuenta no-vacíos' },
            { f: 'COUNTIF(Survived, "1")', en: 'How many survived', es: 'Cuántos sobrevivieron' },
            { f: 'COUNTIF(Sex, "female")', en: 'How many female passengers', es: 'Cuántas mujeres' },
            { f: 'MAX(Fare)', en: 'Highest ticket fare paid', es: 'Tarifa máxima pagada' },
            { f: 'MIN(Age)', en: 'Youngest passenger age', es: 'Pasajero más joven' },
            { f: 'MEDIAN(Age)', en: 'Median age (often more reliable than the mean for skewed data)', es: 'Edad mediana (más robusta para datos sesgados)' }
        ];
        const exHost = host.querySelector('#fsExamples');
        examples.forEach(ex => {
            const chip = document.createElement('button');
            chip.className = 'fs-example-chip';
            chip.textContent = ex.f;
            chip.addEventListener('click', () => {
                host.querySelector('#fsInput').value = ex.f;
                host.querySelector('#fsExplain').textContent = t(ex.en, ex.es);
                evaluate();
            });
            exHost.appendChild(chip);
        });

        let allRows = [];
        loadDataset().then(({ rows }) => {
            allRows = rows;
            host.querySelector('#fsPreview').innerHTML =
                `<strong>${t('Loaded', 'Cargado')}:</strong> ${rows.length} ${t('rows', 'filas')} · titanic.csv`;
            evaluate();
        });

        const input = host.querySelector('#fsInput');
        input.addEventListener('input', evaluate);

        function evaluate() {
            if (!allRows.length) return;
            const expr = input.value.trim();
            const resultEl = host.querySelector('#fsResult');
            if (!expr) {
                resultEl.className = 'fs-result-value';
                resultEl.textContent = '—';
                return;
            }
            try {
                const val = runFormula(expr, allRows);
                resultEl.className = 'fs-result-value';
                if (typeof val === 'number') {
                    resultEl.textContent = Math.abs(val) < 1 || Math.abs(val) > 9999 ? val.toFixed(2) : val.toFixed(2).replace(/\.00$/, '');
                } else {
                    resultEl.textContent = String(val);
                }
            } catch (err) {
                resultEl.className = 'fs-result-value fs-error';
                resultEl.textContent = '⚠️ ' + err.message;
            }
        }
    }

    function runFormula(expr, rows) {
        // Tiny Excel-ish evaluator
        // Supports: AVERAGE, SUM, COUNT, COUNTA, COUNTIF(col, criterion), MAX, MIN, MEDIAN, IF, ISBLANK
        // Column names treated as literal arrays; criterion can be quoted string or comparison "<30" / ">=18".
        const m = expr.match(/^([A-Z]+)\s*\((.*)\)\s*$/i);
        if (!m) throw new Error('Format: FUNC(args)');
        const fn = m[1].toUpperCase();
        const rawArgs = splitArgs(m[2]);

        function colValues(name) {
            return rows.map(r => r[name]).filter(v => v !== undefined);
        }
        function numericColValues(name) {
            return colValues(name).map(v => parseFloat(v)).filter(v => !isNaN(v));
        }
        function nonBlank(name) {
            return colValues(name).filter(v => v !== null && v !== undefined && String(v).trim() !== '');
        }

        switch (fn) {
            case 'AVERAGE': {
                const col = rawArgs[0];
                const vals = numericColValues(col);
                if (!vals.length) throw new Error('No numeric values in ' + col);
                return vals.reduce((a, b) => a + b, 0) / vals.length;
            }
            case 'SUM': {
                return numericColValues(rawArgs[0]).reduce((a, b) => a + b, 0);
            }
            case 'COUNT': {
                return numericColValues(rawArgs[0]).length;
            }
            case 'COUNTA': {
                return nonBlank(rawArgs[0]).length;
            }
            case 'MAX': {
                const vals = numericColValues(rawArgs[0]);
                if (!vals.length) throw new Error('No numeric values');
                return Math.max(...vals);
            }
            case 'MIN': {
                const vals = numericColValues(rawArgs[0]);
                if (!vals.length) throw new Error('No numeric values');
                return Math.min(...vals);
            }
            case 'MEDIAN': {
                const vals = numericColValues(rawArgs[0]).sort((a, b) => a - b);
                if (!vals.length) throw new Error('No numeric values');
                const mid = Math.floor(vals.length / 2);
                return vals.length % 2 ? vals[mid] : (vals[mid - 1] + vals[mid]) / 2;
            }
            case 'COUNTIF': {
                const col = rawArgs[0];
                const crit = stripQuotes(rawArgs[1] || '');
                const values = colValues(col);
                return values.filter(v => matchCriterion(v, crit)).length;
            }
            case 'ISBLANK': {
                const col = rawArgs[0];
                return colValues(col).filter(v => v === undefined || v === null || String(v).trim() === '').length;
            }
            case 'IF': {
                throw new Error('IF works per-row in Excel; try COUNTIF/COUNTA');
            }
            default:
                throw new Error('Unknown function: ' + fn);
        }
    }
    function splitArgs(s) {
        const out = [];
        let cur = '', depth = 0, inQ = false;
        for (let i = 0; i < s.length; i++) {
            const ch = s[i];
            if (ch === '"') inQ = !inQ;
            else if (ch === '(' && !inQ) depth++;
            else if (ch === ')' && !inQ) depth--;
            if (ch === ',' && depth === 0 && !inQ) { out.push(cur.trim()); cur = ''; }
            else cur += ch;
        }
        if (cur.trim()) out.push(cur.trim());
        return out;
    }
    function stripQuotes(s) {
        if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
            return s.slice(1, -1);
        }
        return s;
    }
    function matchCriterion(val, crit) {
        const m = crit.match(/^([<>]=?|=|<>)\s*(.+)$/);
        if (m) {
            const op = m[1], rhs = m[2];
            const lhsNum = parseFloat(val), rhsNum = parseFloat(rhs);
            const numMode = !isNaN(lhsNum) && !isNaN(rhsNum);
            const L = numMode ? lhsNum : String(val);
            const R = numMode ? rhsNum : String(rhs);
            switch (op) {
                case '<': return L < R;
                case '<=': return L <= R;
                case '>': return L > R;
                case '>=': return L >= R;
                case '=': return L == R;
                case '<>': return L != R;
            }
        }
        return String(val) === String(crit);
    }

    // ==========================================================
    // 4) KNOWLEDGE CHECK QUIZZES
    // ==========================================================
    const QUIZZES = {
        1: [
            {
                q: { en: 'Looking at the Titanic dataset, which column would NOT help predict survival?',
                     es: 'En el dataset Titanic, ¿qué columna NO ayudaría a predecir supervivencia?' },
                options: { en: ['Sex', 'Age', 'PassengerId', 'Pclass'], es: ['Sexo', 'Edad', 'PassengerId', 'Pclass'] },
                correct: 2,
                why: { en: 'PassengerId is just a unique identifier — it carries no information about the passenger.',
                       es: 'PassengerId es solo un identificador único — no contiene información sobre el pasajero.' }
            },
            {
                q: { en: 'In the Survived column, what does 1 represent?', es: 'En la columna Survived, ¿qué representa 1?' },
                options: { en: ['Died', 'Survived', 'First class', 'Unknown'], es: ['Murió', 'Sobrevivió', 'Primera clase', 'Desconocido'] },
                correct: 1,
                why: { en: '1 = Yes (survived), 0 = No (did not survive).', es: '1 = Sí (sobrevivió), 0 = No.' }
            },
            {
                q: { en: 'You spot missing values in Age. What\'s the first thing a data analyst should do?',
                     es: 'Hay valores faltantes en Age. ¿Qué hace primero un analista?' },
                options: {
                    en: ['Delete those rows', 'Decide on a treatment strategy (impute, drop, flag)', 'Ignore them', 'Set them to zero'],
                    es: ['Borrar esas filas', 'Decidir una estrategia (imputar, descartar, marcar)', 'Ignorarlos', 'Ponerlos en cero']
                },
                correct: 1,
                why: { en: 'Always decide on the strategy first — silent deletion or zero-imputation can distort your analysis.',
                       es: 'Siempre decide la estrategia primero — borrar en silencio o usar cero puede distorsionar el análisis.' }
            }
        ],
        2: [
            {
                q: { en: 'After deleting Name, Ticket, and Cabin columns, which column does Age occupy?',
                     es: 'Tras borrar Name, Ticket y Cabin, ¿en qué columna queda Age?' },
                options: { en: ['Column D', 'Column E', 'Column F', 'Column G'], es: ['Columna D', 'Columna E', 'Columna F', 'Columna G'] },
                correct: 1,
                why: { en: 'Columns shift left as you delete. After all three deletions, Age lands in column E.',
                       es: 'Las columnas se desplazan a la izquierda. Después de las 3 eliminaciones, Age queda en E.' }
            },
            {
                q: { en: 'Which formula fills a missing Age cell with the average age?',
                     es: '¿Qué fórmula rellena una celda Age vacía con la edad promedio?' },
                options: {
                    en: ['=IF(E2="",AVERAGE(E:E),E2)', '=IF(ISBLANK(E2),AVERAGE(E:E),E2)', '=AVERAGE(IF(ISBLANK(E2),E:E))', '=FILL(E2, AVERAGE)'],
                    es: ['=IF(E2="",AVERAGE(E:E),E2)', '=IF(ISBLANK(E2),AVERAGE(E:E),E2)', '=AVERAGE(IF(ISBLANK(E2),E:E))', '=FILL(E2, AVERAGE)']
                },
                correct: 1,
                why: { en: 'ISBLANK() is the cleanest test for missing cells; the IF returns the original value otherwise.',
                       es: 'ISBLANK() es el test más limpio para celdas vacías; el IF devuelve el valor original si no.' }
            },
            {
                q: { en: 'Why convert CSV to XLSX before cleaning?',
                     es: '¿Por qué convertir CSV a XLSX antes de limpiar?' },
                options: {
                    en: ['CSV cannot be edited', 'XLSX preserves formulas, formatting, and multiple sheets', 'XLSX is faster to open', 'CSV loses data on save'],
                    es: ['CSV no se puede editar', 'XLSX preserva fórmulas, formato y múltiples hojas', 'XLSX abre más rápido', 'CSV pierde datos al guardar']
                },
                correct: 1,
                why: { en: 'CSV is plain text — no formulas, no formatting, no multiple sheets. XLSX retains everything you build.',
                       es: 'CSV es texto plano — sin fórmulas, formato, ni hojas múltiples. XLSX retiene todo.' }
            }
        ],
        3: [
            {
                q: { en: 'Which area of the PivotTable Fields do you drag a category like Sex into for row labels?',
                     es: '¿A qué área de los Campos de Tabla Dinámica arrastras una categoría como Sex para etiquetas de fila?' },
                options: { en: ['Filters', 'Rows', 'Columns', 'Values'], es: ['Filtros', 'Filas', 'Columnas', 'Valores'] },
                correct: 1,
                why: { en: 'Rows = the dimension that becomes your row labels in the pivot.',
                       es: 'Filas = la dimensión que se convierte en etiquetas de fila.' }
            },
            {
                q: { en: 'To show survival as a % instead of a count, you would use:',
                     es: 'Para mostrar supervivencia como % en vez de conteo, usas:' },
                options: {
                    en: ['Format Cells → Percentage', 'Show Values As → % of Row Total', 'Insert → Chart', 'Subtotal'],
                    es: ['Formato de Celdas → Porcentaje', 'Mostrar Valores Como → % del Total de Fila', 'Insertar → Gráfico', 'Subtotal']
                },
                correct: 1,
                why: { en: 'Show Values As percentages restructures the pivot output without changing the underlying data.',
                       es: 'Mostrar Valores Como reestructura la salida sin cambiar los datos subyacentes.' }
            },
            {
                q: { en: 'A pivot table shows 74% female vs 19% male survival. The correct narrative is:',
                     es: 'Una tabla dinámica muestra 74% supervivencia femenina vs 19% masculina. La narrativa correcta es:' },
                options: {
                    en: ['Most survivors were women', 'A woman aboard had a much higher chance of surviving than a man', 'Women caused men to die', 'All men died'],
                    es: ['La mayoría de sobrevivientes eran mujeres', 'Una mujer a bordo tenía mucha mayor probabilidad de sobrevivir que un hombre', 'Las mujeres causaron muertes de hombres', 'Todos los hombres murieron']
                },
                correct: 1,
                why: { en: 'The 74% is a rate (probability conditional on being female), not a share of total survivors. Watch your phrasing.',
                       es: 'El 74% es una tasa (probabilidad condicional a ser mujer), no la fracción del total. Cuidado con la redacción.' }
            }
        ],
        4: [
            {
                q: { en: 'Which chart type is best for comparing survival rates across 3 ticket classes?',
                     es: '¿Qué tipo de gráfico es mejor para comparar tasas de supervivencia en 3 clases?' },
                options: { en: ['Pie chart', 'Line chart', 'Clustered column chart', 'Scatter plot'], es: ['Gráfico de pastel', 'Gráfico de línea', 'Columnas agrupadas', 'Dispersión'] },
                correct: 2,
                why: { en: 'Bars/columns are best for comparing magnitudes across discrete categories. Pies make comparison harder.',
                       es: 'Las barras/columnas son mejores para comparar magnitudes en categorías discretas. Los pasteles dificultan la comparación.' }
            },
            {
                q: { en: 'Why prefer 100% stacked bar over pie for survived vs. died by class?',
                     es: '¿Por qué preferir barras apiladas al 100% sobre pastel para sobrevivieron vs murieron por clase?' },
                options: {
                    en: ['Stacked bars use less ink', 'Stacked bars let you compare proportions across multiple categories side by side',
                         'Pies are deprecated', 'Stacked bars are 3D by default'],
                    es: ['Las barras usan menos tinta', 'Permiten comparar proporciones entre categorías lado a lado',
                         'Los pasteles están obsoletos', 'Son 3D por defecto']
                },
                correct: 1,
                why: { en: 'A single pie shows one category; 100% stacked bars show proportions across several categories at once — the comparison is the whole point.',
                       es: 'Un pastel muestra una categoría; las barras 100% apiladas muestran proporciones a través de varias a la vez.' }
            },
            {
                q: { en: 'A chart title like "Pclass vs Survived" should be replaced with:',
                     es: 'Un título como "Pclass vs Survived" debería reemplazarse con:' },
                options: {
                    en: ['"Data Visualization"', '"First-class passengers were nearly 3× more likely to survive"', '"Survival Rate"', '"Chart 1"'],
                    es: ['"Visualización de Datos"', '"Pasajeros de 1ra clase tenían casi 3× más chance de sobrevivir"', '"Tasa de Supervivencia"', '"Gráfico 1"']
                },
                correct: 1,
                why: { en: 'A title should state the INSIGHT, not the variables — that\'s the storytelling layer of data viz.',
                       es: 'Un título debe expresar el INSIGHT, no las variables — esa es la capa narrativa de la visualización.' }
            }
        ],
        5: [
            {
                q: { en: 'A slicer doesn\'t update some of your pivots. The most likely cause:',
                     es: 'Un segmentador no actualiza algunas dinámicas. La causa más probable:' },
                options: {
                    en: ['Wrong Excel version', 'Report Connections not enabled for those pivots',
                         'Charts deleted', 'Source data changed'],
                    es: ['Versión incorrecta de Excel', 'Conexiones de informe no habilitadas para esas dinámicas',
                         'Gráficos eliminados', 'Datos fuente cambiaron']
                },
                correct: 1,
                why: { en: 'Right-click the slicer → Report Connections → check every pivot you want it to control.',
                       es: 'Clic derecho en el segmentador → Conexiones de Informe → marca cada dinámica a controlar.' }
            },
            {
                q: { en: 'Best layout zone for KPI tiles (Total Passengers, Survival Rate) on a dashboard?',
                     es: 'Mejor zona del dashboard para tarjetas KPI (Total, Tasa de Supervivencia)?' },
                options: { en: ['Bottom', 'Left side', 'Top, full width', 'Hidden tab'], es: ['Abajo', 'Lateral izquierdo', 'Arriba, ancho completo', 'Pestaña oculta'] },
                correct: 2,
                why: { en: 'Top is the primary scan zone — KPIs anchor the dashboard so users orient instantly.',
                       es: 'Arriba es la zona de escaneo principal — los KPIs anclan el dashboard al inicio.' }
            },
            {
                q: { en: 'You want a cell that always shows the survival rate from your Rates pivot. Use:',
                     es: 'Quieres una celda que siempre muestre la tasa de supervivencia de tu dinámica Rates. Usas:' },
                options: { en: ['=GETPIVOTDATA', 'Direct cell reference =Rates!$B$5', 'Copy/paste text', 'Comment'], es: ['=GETPIVOTDATA', 'Referencia directa =Rates!$B$5', 'Copiar/pegar texto', 'Comentario'] },
                correct: 1,
                why: { en: 'A direct cell reference like =Rates!$B$5 is the simple approach used in the workshop. GETPIVOTDATA also works but is more complex.',
                       es: 'Una referencia directa como =Rates!$B$5 es lo usado en el taller. GETPIVOTDATA también sirve pero es más complejo.' }
            }
        ],
        6: [
            {
                q: { en: 'The 5-stage data story arc starts with:', es: 'El arco narrativo de datos de 5 etapas comienza con:' },
                options: { en: ['Climax', 'Setup', 'Resolution', 'Conflict'], es: ['Clímax', 'Configuración', 'Resolución', 'Conflicto'] },
                correct: 1,
                why: { en: 'Setup establishes context, then Conflict, Investigation, Climax, Resolution.',
                       es: 'La Configuración establece el contexto; luego Conflicto, Investigación, Clímax, Resolución.' }
            },
            {
                q: { en: 'Mapping the dashboard to HR: "Survived" becomes:',
                     es: 'Mapeando el dashboard a RRHH: "Survived" se convierte en:' },
                options: { en: ['Hired', 'Retained', 'Promoted', 'Trained'], es: ['Contratado', 'Retenido', 'Promovido', 'Capacitado'] },
                correct: 1,
                why: { en: 'Retention is the survival analog in HR analytics.',
                       es: 'La retención es el análogo de supervivencia en analítica de RRHH.' }
            },
            {
                q: { en: 'The strongest data story leads with:',
                     es: 'La historia de datos más fuerte comienza con:' },
                options: {
                    en: ['Methodology', 'The headline insight in plain language', 'Raw numbers', 'A disclaimer'],
                    es: ['Metodología', 'El hallazgo principal en lenguaje claro', 'Números crudos', 'Un descargo']
                },
                correct: 1,
                why: { en: 'Lead with the insight; explain the method second. Methodology-first stories lose the audience.',
                       es: 'Lidera con el insight; explica el método después. Los relatos de metodología-primero pierden a la audiencia.' }
            }
        ]
    };

    function buildQuizzes() {
        for (let m = 1; m <= 6; m++) {
            const host = document.getElementById(`quiz-module${m}`);
            if (!host) continue;
            renderQuiz(m, host);
        }
    }

    function renderQuiz(moduleNum, host) {
        const quiz = QUIZZES[moduleNum];
        host.innerHTML = `
            <div class="quiz-header">
                <h4>📝 ${t('Knowledge Check', 'Verificación de Conocimiento')} — ${t('Module', 'Módulo')} ${moduleNum}</h4>
                <div class="quiz-progress">${t('Answer all questions to test your understanding', 'Responde todas para evaluar tu comprensión')}</div>
            </div>
            <div class="quiz-body" id="quizBody${moduleNum}"></div>
            <div class="quiz-footer">
                <div class="quiz-score" id="quizScore${moduleNum}">${t('Not submitted yet', 'Sin enviar aún')}</div>
                <div style="display:flex; gap:8px;">
                    <button class="quiz-retake" id="quizRetake${moduleNum}" style="display:none;">${t('Retake', 'Reintentar')}</button>
                    <button class="quiz-submit" id="quizSubmit${moduleNum}">${t('Submit', 'Enviar')}</button>
                </div>
            </div>
        `;

        const body = host.querySelector(`#quizBody${moduleNum}`);
        const selected = {};

        quiz.forEach((item, qi) => {
            const q = document.createElement('div');
            q.className = 'quiz-question';
            const opts = item.options[lang()] || item.options.en;
            q.innerHTML = `
                <div class="quiz-q-text"><span class="quiz-q-num">${qi + 1}</span>${item.q[lang()] || item.q.en}</div>
                <div class="quiz-options">
                    ${opts.map((o, oi) => `
                        <button class="quiz-option" data-q="${qi}" data-o="${oi}">
                            <span class="quiz-letter">${String.fromCharCode(65 + oi)}</span>
                            <span>${o}</span>
                        </button>
                    `).join('')}
                </div>
                <div class="quiz-feedback" id="qFb${moduleNum}_${qi}"></div>
            `;
            body.appendChild(q);
        });

        body.querySelectorAll('.quiz-option').forEach(btn => {
            btn.addEventListener('click', () => {
                if (btn.classList.contains('disabled')) return;
                const q = btn.dataset.q;
                selected[q] = parseInt(btn.dataset.o, 10);
                body.querySelectorAll(`.quiz-option[data-q="${q}"]`).forEach(b => b.classList.remove('selected'));
                btn.classList.add('selected');
            });
        });

        const submitBtn = host.querySelector(`#quizSubmit${moduleNum}`);
        const retakeBtn = host.querySelector(`#quizRetake${moduleNum}`);
        const scoreEl = host.querySelector(`#quizScore${moduleNum}`);

        submitBtn.addEventListener('click', () => {
            let correct = 0;
            quiz.forEach((item, qi) => {
                const picked = selected[qi];
                const fb = host.querySelector(`#qFb${moduleNum}_${qi}`);
                body.querySelectorAll(`.quiz-option[data-q="${qi}"]`).forEach(b => {
                    b.classList.add('disabled');
                    if (parseInt(b.dataset.o, 10) === item.correct) b.classList.add('correct');
                    if (parseInt(b.dataset.o, 10) === picked && picked !== item.correct) b.classList.add('wrong');
                });
                if (picked === item.correct) correct++;
                fb.classList.add('visible');
                fb.innerHTML = `<strong>${t('Why', 'Por qué')}:</strong> ${item.why[lang()] || item.why.en}`;
            });
            const pct = Math.round(correct / quiz.length * 100);
            state.quizScores[`module${moduleNum}`] = pct;
            saveState();
            scoreEl.innerHTML = `${t('Score', 'Puntaje')}: <span class="quiz-score-pct">${correct}/${quiz.length} (${pct}%)</span>`;
            submitBtn.style.display = 'none';
            retakeBtn.style.display = 'inline-block';
            // Trigger badge checks
            checkBadges();
            renderAnalytics();
        });

        retakeBtn.addEventListener('click', () => renderQuiz(moduleNum, host));

        // restore previous score
        if (state.quizScores[`module${moduleNum}`] != null) {
            scoreEl.innerHTML = `${t('Best score', 'Mejor puntaje')}: <span class="quiz-score-pct">${state.quizScores[`module${moduleNum}`]}%</span>`;
        }
    }

    // ==========================================================
    // 5) PER-MODULE NOTES
    // ==========================================================
    function buildNotes() {
        for (let m = 1; m <= 6; m++) {
            const host = document.getElementById(`notes-module${m}`);
            if (!host) continue;
            const key = `module${m}`;
            host.innerHTML = `
                <div class="notes-header">
                    <h4>📓 ${t('My Notes for', 'Mis Notas para')} ${t('Module', 'Módulo')} ${m}</h4>
                    <div class="notes-status"><span class="save-dot"></span><span class="save-text">${t('Saved', 'Guardado')}</span></div>
                </div>
                <textarea class="notes-textarea" id="notes${m}" placeholder="${t('Type insights, questions, or aha moments here. Auto-saves as you type.', 'Anota insights, preguntas o momentos clave. Se guarda automáticamente.')}"></textarea>
            `;
            const ta = host.querySelector(`#notes${m}`);
            const dot = host.querySelector('.save-dot');
            const txt = host.querySelector('.save-text');
            ta.value = state.notes[key] || '';

            let saveTimer;
            ta.addEventListener('input', () => {
                dot.classList.add('saving');
                txt.textContent = t('Saving…', 'Guardando…');
                clearTimeout(saveTimer);
                saveTimer = setTimeout(() => {
                    state.notes[key] = ta.value;
                    saveState();
                    dot.classList.remove('saving');
                    txt.textContent = t('Saved', 'Guardado');
                    checkBadges();
                }, 600);
            });
        }
    }

    // ==========================================================
    // 6) ACHIEVEMENTS + ANALYTICS
    // ==========================================================
    const BADGES = [
        { id: 'intro_master',   icon: '🚢', name: { en: 'Setting Sail',        es: 'Zarpando' },               desc: { en: 'Completed Module 1',         es: 'Completó Módulo 1' } },
        { id: 'cleaner',        icon: '🧹', name: { en: 'Data Janitor',        es: 'Limpiador de Datos' },     desc: { en: 'Completed Module 2',         es: 'Completó Módulo 2' } },
        { id: 'pivot_wizard',   icon: '🌀', name: { en: 'Pivot Wizard',        es: 'Mago de Tablas Dinámicas' }, desc: { en: 'Completed Module 3',       es: 'Completó Módulo 3' } },
        { id: 'viz_artist',     icon: '🎨', name: { en: 'Viz Artist',          es: 'Artista Visual' },         desc: { en: 'Completed Module 4',         es: 'Completó Módulo 4' } },
        { id: 'dashboard_arch', icon: '🛠️', name: { en: 'Dashboard Architect', es: 'Arquitecto de Dashboard' }, desc: { en: 'Completed Module 5',         es: 'Completó Módulo 5' } },
        { id: 'storyteller',    icon: '📖', name: { en: 'Data Storyteller',    es: 'Narrador de Datos' },      desc: { en: 'Completed Module 6',         es: 'Completó Módulo 6' } },
        { id: 'sharp_shooter',  icon: '🎯', name: { en: 'Sharp Shooter',       es: 'Tirador Certero' },        desc: { en: 'Scored 100% on any quiz',    es: '100% en cualquier quiz' } },
        { id: 'perfect_six',    icon: '💎', name: { en: 'Perfect Six',         es: 'Seis Perfecto' },          desc: { en: '100% on all 6 quizzes',      es: '100% en los 6 quizzes' } },
        { id: 'deep_thinker',   icon: '🧠', name: { en: 'Deep Thinker',        es: 'Pensador Profundo' },      desc: { en: 'Notes in every module',      es: 'Notas en cada módulo' } },
        { id: 'completionist',  icon: '🏆', name: { en: 'Workshop Champion',   es: 'Campeón del Taller' },     desc: { en: 'Finished all 6 modules',     es: 'Completó los 6 módulos' } }
    ];

    function checkBadges() {
        const newBadges = [];
        const completed = window.completedModules || new Set();

        const moduleBadges = ['intro_master', 'cleaner', 'pivot_wizard', 'viz_artist', 'dashboard_arch', 'storyteller'];
        moduleBadges.forEach((b, idx) => {
            if (completed.has(idx + 1) && !state.badges.includes(b)) newBadges.push(b);
        });

        const anyPerfect = Object.values(state.quizScores).some(s => s === 100);
        if (anyPerfect && !state.badges.includes('sharp_shooter')) newBadges.push('sharp_shooter');

        const allPerfect = [1, 2, 3, 4, 5, 6].every(m => state.quizScores[`module${m}`] === 100);
        if (allPerfect && !state.badges.includes('perfect_six')) newBadges.push('perfect_six');

        const allNotes = [1, 2, 3, 4, 5, 6].every(m => state.notes[`module${m}`] && state.notes[`module${m}`].trim().length > 20);
        if (allNotes && !state.badges.includes('deep_thinker')) newBadges.push('deep_thinker');

        if (completed.size === 6 && !state.badges.includes('completionist')) newBadges.push('completionist');

        if (newBadges.length) {
            state.badges.push(...newBadges);
            saveState();
            renderBadges();
            newBadges.forEach((id, i) => {
                setTimeout(() => showBadgeToast(BADGES.find(b => b.id === id)), i * 1500);
            });
        }
    }

    function showBadgeToast(badge) {
        if (!badge) return;
        const toast = document.createElement('div');
        toast.className = 'badge-toast';
        toast.innerHTML = `
            <span class="bt-icon">${badge.icon}</span>
            <div class="bt-text">
                <strong>${t('Badge Unlocked!', '¡Insignia Desbloqueada!')}</strong>
                <span>${badge.name[lang()] || badge.name.en}</span>
            </div>
        `;
        document.body.appendChild(toast);
        confettiBurst();
        setTimeout(() => toast.classList.add('show'), 50);
        setTimeout(() => {
            toast.classList.remove('show');
            setTimeout(() => toast.remove(), 500);
        }, 3500);
    }

    function confettiBurst() {
        const colors = ['#F18F01', '#14B8A6', '#60A5FA', '#C084FC', '#4ade80', '#f87171'];
        const burst = document.createElement('div');
        burst.className = 'confetti-burst';
        for (let i = 0; i < 30; i++) {
            const piece = document.createElement('div');
            piece.className = 'confetti-piece';
            piece.style.background = colors[i % colors.length];
            const angle = Math.random() * Math.PI * 2;
            const dist = 80 + Math.random() * 140;
            piece.style.setProperty('--cx', `${Math.cos(angle) * dist}px`);
            piece.style.setProperty('--cy', `${Math.sin(angle) * dist - 60}px`);
            piece.style.animationDelay = (Math.random() * 0.2) + 's';
            burst.appendChild(piece);
        }
        document.body.appendChild(burst);
        setTimeout(() => burst.remove(), 1800);
    }

    function renderBadges() {
        const host = document.getElementById('badgesGrid');
        if (!host) return;
        host.innerHTML = BADGES.map(b => {
            const earned = state.badges.includes(b.id);
            return `
                <div class="badge-card ${earned ? 'earned' : ''}">
                    <span class="badge-icon">${b.icon}</span>
                    <div class="badge-name">${b.name[lang()] || b.name.en}</div>
                    <div class="badge-desc">${b.desc[lang()] || b.desc.en}</div>
                </div>
            `;
        }).join('');
    }

    function renderAnalytics() {
        // Metrics
        const completed = window.completedModules || new Set();
        const totalQuiz = Object.values(state.quizScores).reduce((a, b) => a + b, 0);
        const avgQuiz = Object.keys(state.quizScores).length ? Math.round(totalQuiz / Object.keys(state.quizScores).length) : 0;
        const totalSec = Math.round(Object.values(state.moduleTimeMs).reduce((a, b) => a + b, 0) / 1000);
        const minutes = Math.floor(totalSec / 60);
        const noteWordCount = Object.values(state.notes).reduce((a, txt) => a + (txt ? txt.split(/\s+/).filter(Boolean).length : 0), 0);

        const grid = document.getElementById('analyticsMetrics');
        if (grid) {
            grid.innerHTML = `
                <div class="metric-card">
                    <div class="metric-icon">📦</div>
                    <div class="metric-value">${completed.size}<span style="font-size:1.3rem; color:#94a3b8;">/6</span></div>
                    <div class="metric-label">${t('Modules Completed', 'Módulos Completados')}</div>
                </div>
                <div class="metric-card">
                    <div class="metric-icon">📝</div>
                    <div class="metric-value accent">${avgQuiz}%</div>
                    <div class="metric-label">${t('Average Quiz Score', 'Puntaje Promedio')}</div>
                </div>
                <div class="metric-card">
                    <div class="metric-icon">⏱️</div>
                    <div class="metric-value">${minutes}<span style="font-size:1.3rem; color:#94a3b8;">m</span></div>
                    <div class="metric-label">${t('Total Time', 'Tiempo Total')}</div>
                </div>
                <div class="metric-card">
                    <div class="metric-icon">🏆</div>
                    <div class="metric-value success">${state.badges.length}<span style="font-size:1.3rem; color:#94a3b8;">/${BADGES.length}</span></div>
                    <div class="metric-label">${t('Badges Earned', 'Insignias Ganadas')}</div>
                </div>
                <div class="metric-card">
                    <div class="metric-icon">✍️</div>
                    <div class="metric-value">${noteWordCount}</div>
                    <div class="metric-label">${t('Words in Notes', 'Palabras en Notas')}</div>
                </div>
            `;
        }

        // Module time grid
        const tg = document.getElementById('moduleTimeGrid');
        if (tg) {
            tg.innerHTML = '';
            for (let m = 1; m <= 6; m++) {
                const ms = state.moduleTimeMs[`module${m}`] || 0;
                const min = Math.floor(ms / 60000);
                const sec = Math.floor((ms % 60000) / 1000);
                const cls = completed.has(m) ? 'completed' : '';
                tg.innerHTML += `
                    <div class="module-time-cell ${cls}">
                        <div class="mt-label">${t('Module', 'Módulo')} ${m}</div>
                        <div class="mt-value">${min}:${String(sec).padStart(2, '0')}</div>
                    </div>
                `;
            }
        }

        renderBadges();
    }

    // Time tracking per module — uses IntersectionObserver
    function startTimeTracking() {
        const modules = document.querySelectorAll('.module');
        const startedAt = {};
        const io = new IntersectionObserver((entries) => {
            entries.forEach(e => {
                const id = e.target.id;
                if (e.isIntersecting) {
                    if (!startedAt[id]) startedAt[id] = performance.now();
                } else if (startedAt[id]) {
                    const elapsed = performance.now() - startedAt[id];
                    state.moduleTimeMs[id] = (state.moduleTimeMs[id] || 0) + elapsed;
                    delete startedAt[id];
                    saveState();
                }
            });
        }, { threshold: 0.35 });
        modules.forEach(m => io.observe(m));

        // Save on unload + periodically (every 10s)
        function flushAll() {
            const now = performance.now();
            Object.keys(startedAt).forEach(id => {
                state.moduleTimeMs[id] = (state.moduleTimeMs[id] || 0) + (now - startedAt[id]);
                startedAt[id] = now;
            });
            saveState();
        }
        setInterval(() => { flushAll(); renderAnalytics(); }, 10000);
        window.addEventListener('beforeunload', flushAll);
    }

    // ==========================================================
    // RESUME BANNER
    // ==========================================================
    function buildResumeBanner() {
        if (!state.lastModule || state.lastModule < 1) return;
        const banner = document.getElementById('resumeBanner');
        if (!banner) return;
        const m = state.lastModule;
        banner.classList.remove('hidden');
        banner.innerHTML = `
            <div class="rb-text">
                <strong>${t('Welcome back!', '¡Bienvenido de nuevo!')}</strong>
                <p>${t('Pick up where you left off — Module', 'Continúa donde lo dejaste — Módulo')} ${m}</p>
            </div>
            <button class="rb-action" id="rbAction">${t('Resume Module', 'Reanudar Módulo')} ${m}</button>
        `;
        banner.querySelector('#rbAction').addEventListener('click', () => {
            const target = document.getElementById('module' + m);
            if (target) target.scrollIntoView({ behavior: 'smooth' });
        });
    }

    function trackLastModule() {
        const modules = document.querySelectorAll('.module');
        const io = new IntersectionObserver((entries) => {
            entries.forEach(e => {
                if (e.isIntersecting) {
                    const num = parseInt(e.target.id.replace('module', ''), 10);
                    state.lastModule = num;
                    state.lastVisit = Date.now();
                    saveState();
                }
            });
        }, { threshold: 0.5 });
        modules.forEach(m => io.observe(m));
    }

    // ==========================================================
    // ENHANCED STORY GENERATOR (overrides Module 6's generateStory)
    // ==========================================================
    function buildEnhancedStory() {
        // override the existing window.generateStory
        const originalGenerate = window.generateStory;
        window.generateStory = function () {
            const out = document.getElementById('generatedStory');
            if (!out) {
                if (originalGenerate) return originalGenerate();
                return;
            }
            const headlines = Array.from(document.querySelectorAll('.insight-builder input[type="text"]')).map(i => i.value.trim());
            const notes6 = state.notes.module6 || '';

            out.classList.remove('hidden');
            out.className = 'story-output-enhanced';
            out.innerHTML = `
                <h4>📖 ${t('Your Data Story', 'Tu Historia de Datos')}</h4>
                <div class="story-section">
                    <h5>${t('1. Setup', '1. Configuración')}</h5>
                    <p>${t('On April 15, 1912, 2,224 souls boarded the "unsinkable" Titanic. By morning, only 706 would survive.',
                          'El 15 de abril de 1912, 2,224 almas abordaron el "insumergible" Titanic. Para la mañana, solo 706 sobrevivirían.')}</p>
                </div>
                <div class="story-section">
                    <h5>${t('2. Conflict', '2. Conflicto')}</h5>
                    <p>${t('There were lifeboats for only 1,178. Survival came down to who reached them first — and who was let aboard.',
                          'Había botes salvavidas para solo 1,178. La supervivencia dependía de quién los alcanzaba primero — y a quién se permitía abordar.')}</p>
                </div>
                <div class="story-section">
                    <h5>${t('3. Investigation', '3. Investigación')}</h5>
                    <p>${headlines[0] || t('My primary finding: gender was the single strongest predictor of survival.',
                                            'Mi hallazgo principal: el género fue el predictor más fuerte de supervivencia.')}</p>
                </div>
                <div class="story-section">
                    <h5>${t('4. Climax', '4. Clímax')}</h5>
                    <p>${headlines[1] || t('Surprising insight: a woman in 3rd class had better survival odds than a man in 1st class.',
                                            'Insight sorprendente: una mujer en 3ra clase tenía mejor probabilidad que un hombre en 1ra.')}</p>
                    <p style="margin-top:8px;">${headlines[2] || ''}</p>
                </div>
                <div class="story-section">
                    <h5>${t('5. Resolution', '5. Resolución')}</h5>
                    <p>${headlines[3] || t('Recommendation: equitable evacuation protocols and adequate capacity for everyone aboard.',
                                            'Recomendación: protocolos equitativos de evacuación y capacidad adecuada para todos a bordo.')}</p>
                </div>
                ${notes6 ? `
                <div class="story-section">
                    <h5>${t('Your reflections', 'Tus reflexiones')}</h5>
                    <p>${escapeHtml(notes6).replace(/\n/g, '<br>')}</p>
                </div>` : ''}
                <div class="story-meta">
                    ${t('Generated from your headlines and Module 6 notes.', 'Generado desde tus titulares y notas del Módulo 6.')}
                    ${Object.keys(state.quizScores).length ? `· ${t('Quiz average', 'Promedio de quizzes')}: ${Math.round(Object.values(state.quizScores).reduce((a, b) => a + b, 0) / Object.keys(state.quizScores).length)}%` : ''}
                </div>
                <button class="story-copy-btn" id="storyCopyBtn">📋 ${t('Copy to clipboard', 'Copiar al portapapeles')}</button>
            `;
            out.querySelector('#storyCopyBtn').addEventListener('click', () => {
                const text = out.innerText;
                navigator.clipboard.writeText(text).then(() => {
                    const b = out.querySelector('#storyCopyBtn');
                    b.textContent = '✓ ' + t('Copied', 'Copiado');
                    setTimeout(() => b.innerHTML = `📋 ${t('Copy to clipboard', 'Copiar al portapapeles')}`, 2000);
                });
            });
        };
    }

    // ==========================================================
    // LANGUAGE-SWITCH RE-RENDER
    // ==========================================================
    function hookLanguageSwitch() {
        // Patch the existing setLanguage to fire a custom event we can listen to
        const original = window.setLanguage;
        if (typeof original === 'function') {
            window.setLanguage = function (l) {
                original(l);
                document.dispatchEvent(new CustomEvent('languageChanged', { detail: l }));
            };
        }

        document.addEventListener('languageChanged', () => {
            // Re-render features that have language-dependent content
            buildDataExplorer();
            buildFormulaSandbox();
            buildQuizzes();
            buildNotes();
            buildResumeBanner();
            renderAnalytics();
        });
    }

    // ==========================================================
    // BOOTSTRAP
    // ==========================================================
    function init() {
        // Inject Papa Parse (defer non-blocking)
        if (typeof Papa === 'undefined') {
            const s = document.createElement('script');
            s.src = 'https://cdn.jsdelivr.net/npm/papaparse@5.4.1/papaparse.min.js';
            s.async = true;
            s.onload = () => {
                buildDataExplorer();
                buildFormulaSandbox();
            };
            document.head.appendChild(s);
        } else {
            buildDataExplorer();
            buildFormulaSandbox();
        }

        buildAIAssistant();
        buildQuizzes();
        buildNotes();
        buildResumeBanner();
        renderAnalytics();
        startTimeTracking();
        trackLastModule();
        buildEnhancedStory();
        hookLanguageSwitch();

        // After existing JS has loaded progress, recompute badges
        setTimeout(() => {
            checkBadges();
            renderAnalytics();
        }, 1500);

        // Refresh analytics whenever a checkpoint changes
        document.addEventListener('change', (e) => {
            if (e.target.matches('.checkpoint input[type="checkbox"]')) {
                setTimeout(() => { checkBadges(); renderAnalytics(); }, 300);
            }
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
