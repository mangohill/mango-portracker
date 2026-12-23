// ── Service Worker Registration ───────────────────────────────────────────────
if('serviceWorker' in navigator){
  window.addEventListener('load', () => {
    // Resolved from the app's own directory, not the site root: on GitHub Pages
    // it lives under /mango-portracker/, and a root-absolute path fails on any
    // other host (local static server, preview deploy, custom domain). Both
    // sides resolve to the same URLs either way.
    const swBase = location.href.replace(/[^/]*$/, '');
    navigator.serviceWorker.register(new URL('sw.js', swBase).href, { scope: swBase })
      .then(reg => {
        console.log('[SW] Registered, scope:', reg.scope);

        // Check for updates every time the page loads
        reg.update();

        // Listen for the new SW telling us there's an update ready
        reg.addEventListener('updatefound', () => {
          const newWorker = reg.installing;
          if(!newWorker) return;
          newWorker.addEventListener('statechange', () => {
            if(newWorker.state === 'installed' && navigator.serviceWorker.controller){
              // New version available — update the dot to amber and show a toast
              const dot = document.getElementById('logo-dot');
              if(dot){
                dot.style.background   = 'var(--gold)';
                dot.style.boxShadow    = '0 0 8px var(--gold)';
                dot.title              = 'Update available — reload to get latest version';
              }
              // Show a subtle notification banner
              const banner = document.createElement('div');
              banner.id = 'sw-update-banner';
              banner.style.cssText = [
                'position:fixed;bottom:16px;left:50%;transform:translateX(-50%)',
                'background:var(--surface);border:1px solid var(--gold)',
                'color:var(--text);font-family:var(--mono);font-size:12px',
                'padding:10px 18px;border-radius:8px;z-index:9999',
                'display:flex;align-items:center;gap:12px;box-shadow:0 4px 20px rgba(0,0,0,.4)',
              ].join(';');
              banner.innerHTML = '<span>🔄 New version available</span>'
                + '<button onclick="window.location.reload()" style="'
                + 'background:var(--gold);color:#000;border:none;border-radius:4px;'
                + 'padding:4px 12px;font-size:11px;font-family:var(--mono);cursor:pointer;font-weight:700'
                + '">Reload</button>'
                + '<button onclick="this.parentElement.remove()" style="'
                + 'background:none;border:none;color:var(--text3);cursor:pointer;font-size:16px;padding:0 4px'
                + '">✕</button>';
              document.body.appendChild(banner);
            }
          });
        });
      })
      .catch(err => console.warn('[SW] Registration failed:', err));

    // When SW sends SW_UPDATED message, note it (already handled via updatefound above)
    navigator.serviceWorker.addEventListener('message', e => {
      if(e.data && e.data.type === 'SW_UPDATED') {
        console.log('[SW] Background update complete');
      }
    });
  });
}

// ── Version Polling ────────────────────────────────────────────────────────
// The browser's own SW update check (reg.update() above) is unreliable on
// iOS Safari, especially for installed PWAs that get backgrounded rather
// than fully reloaded. This polls version.json directly (cache-busted) so
// a stale app can detect a new deploy even when the SW update event never
// fires, and prompts the same reload banner.
(function(){
  // Resolved next to this app rather than from the site root: on GitHub Pages
  // it lives under /mango-portracker/, and a root-absolute path 404s on any
  // other host (a local static server, a preview deploy, a custom domain).
  const VERSION_URL = new URL('version.json', location.href.replace(/[^/]*$/, '')).href;
  let knownVersion = null;

  function showReloadBanner(){
    if(document.getElementById('sw-update-banner')) return; // already showing
    const dot = document.getElementById('logo-dot');
    if(dot){
      dot.style.background = 'var(--gold)';
      dot.style.boxShadow  = '0 0 8px var(--gold)';
      dot.title            = 'Update available — reload to get latest version';
    }
    const banner = document.createElement('div');
    banner.id = 'sw-update-banner';
    banner.style.cssText = [
      'position:fixed;bottom:16px;left:50%;transform:translateX(-50%)',
      'background:var(--surface);border:1px solid var(--gold)',
      'color:var(--text);font-family:var(--mono);font-size:12px',
      'padding:10px 18px;border-radius:8px;z-index:9999',
      'display:flex;align-items:center;gap:12px;box-shadow:0 4px 20px rgba(0,0,0,.4)',
    ].join(';');
    banner.innerHTML = '<span>🔄 New version available</span>'
      + '<button onclick="window.location.reload()" style="'
      + 'background:var(--gold);color:#000;border:none;border-radius:4px;'
      + 'padding:4px 12px;font-size:11px;font-family:var(--mono);cursor:pointer;font-weight:700'
      + '">Reload</button>'
      + '<button onclick="this.parentElement.remove()" style="'
      + 'background:none;border:none;color:var(--text3);cursor:pointer;font-size:16px;padding:0 4px'
      + '">✕</button>';
    document.body.appendChild(banner);
  }

  async function checkVersion(){
    try{
      const res = await fetch(VERSION_URL + '?t=' + Date.now(), { cache: 'no-store' });
      if(!res.ok) return;
      const data = await res.json();
      const v = data && data.v;
      if(v == null) return;
      if(knownVersion == null){ knownVersion = v; return; } // first check just sets the baseline
      if(v !== knownVersion){
        showReloadBanner();
        // Nudge the waiting/controlling SW to activate immediately so the
        // reload actually picks up fresh assets rather than its own stale cache.
        if(navigator.serviceWorker && navigator.serviceWorker.controller){
          navigator.serviceWorker.controller.postMessage({ type: 'SKIP_WAITING' });
        }
      }
    }catch(e){ /* offline or blocked — ignore, will retry on next poll */ }
  }

  window.addEventListener('load', checkVersion);
  setInterval(checkVersion, 60000); // poll every 60s while the app is open
  document.addEventListener('visibilitychange', () => {
    if(document.visibilityState === 'visible') checkVersion();
  });
  window.addEventListener('focus', checkVersion);
})();

// ── Online / offline indicator ───────────────────────────────────────────
function updateConnStatus(){
  const dot = document.getElementById('logo-dot');
  if(!dot) return;
  if(navigator.onLine){
    dot.classList.remove('offline');
    dot.title = 'Online';
  } else {
    dot.classList.add('offline');
    dot.title = 'Offline — price fetching unavailable';
  }
}
window.addEventListener('online',  updateConnStatus);
window.addEventListener('offline', updateConnStatus);
updateConnStatus(); // set on page load

// ═══════════════════════════════════════════════════════════════
// EXPECTED DIVIDEND CHECKER
// Compares what you should have received vs what's recorded
// ═══════════════════════════════════════════════════════════════

// Calculate how many units of a symbol were held on a given date (FIFO running balance)
function unitsHeldOn(symbol, date) {
  const d = date instanceof Date ? date : new Date(date);
  // All buys/drp before this date, minus sells before this date
  const relevant = trades
    .filter(t => t.symbol === symbol && new Date(t.date) <= d)
    .sort((a, b) => a.date.localeCompare(b.date));
  let held = 0;
  for (const t of relevant) {
    const units = +t.units || 0;
    if (t.type === 'buy' || t.type === 'drp') held += units;
    else if (t.type === 'sell') held -= units;
  }
  return Math.max(0, held);
}

// Check if a dividend is already recorded in the dividends tab
function isDivRecorded(symbol, date, amount) {
  const dateStr = date instanceof Date ? date.toISOString().slice(0,10) : date;
  // Allow ±7 days for ex-date vs pay-date difference. DRP allotments can lag
  // the ex-date by several weeks at some registries; cash dividends/
  // distributions pay out much faster, so keep those tighter to avoid
  // false-matching two real, separate payments against one symbol.
  const target = new Date(dateStr);
  return dividends.some(d => {
    if (d.symbol !== symbol) return false;
    const tolerance = (d.type === 'drp' ? 45 : 30) * 24 * 60 * 60 * 1000;
    const diff = Math.abs(new Date(d.date) - target);
    return diff <= tolerance;
  });
}

// Main function: fetch dividend history and calculate expected income
async function checkExpectedDividends() {
  const workerURL = getWorkerURL();
  if (!workerURL) {
    notify('Set your Cloudflare Worker URL in Settings first.', 'err');
    return;
  }

  // Get all unique symbols that are ETF/LIC/REIT/stock type (not crypto/managed)
  const eligibleTypes = new Set(['etf','lic','reit','asx_stock','stock','managed']);
  const symbols = [...new Set(
    trades
      .filter(t => (t.type==='buy'||t.type==='drp') && eligibleTypes.has(t.assetType))
      .map(t => t.symbol)
  )];

  if (!symbols.length) {
    notify('No eligible holdings found (ETF/LIC/REIT/Stock).', 'err');
    return;
  }

  notify(`Fetching dividend history for ${symbols.length} symbol(s)…`, 'info');

  // Convert symbols to Yahoo Finance format (DHHF:AU → DHHF.AX, CMC suffix → same)
  function toYahoo(sym) {
    const m = sym.match(/^([^:]+):(\w+)$/);
    if (!m) return sym + '.AX';
    const suffix = m[2].toUpperCase();
    const exchMap = { 'AU':'AX','BS':'AX','SW':'AX','SWF':'AX','CMC':'AX','CS':'AX','COMM':'AX','NAB':'AX','ANZ':'AX' };
    return m[1] + '.' + (exchMap[suffix] || 'AX');
  }

  // Build map: yahooSym → ARRAY of original symbols
  // e.g. both "DHHF:AU" and "DHHF:CMC" → "DHHF.AX" → ["DHHF:AU","DHHF:CMC"]
  const symMap = {};
  symbols.forEach(s => {
    const y = toYahoo(s);
    if (!symMap[y]) symMap[y] = [];
    symMap[y].push(s);
  });
  const yahooSyms = [...new Set(symbols.map(toYahoo))];

  let divData;
  try {
    const url = `${workerURL}?divs=${encodeURIComponent(yahooSyms.join(','))}`;
    const r = await fetch(url);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    divData = await r.json();
  } catch(e) {
    notify('Dividend fetch failed: ' + e.message, 'err');
    return;
  }

  // Build results — each original symbol gets its own rows
  const results = [];
  for (const [yahooSym, data] of Object.entries(divData)) {
    const origSymbols = symMap[yahooSym] || [yahooSym];
    if (data.error) {
      origSymbols.forEach(s => results.push({ symbol: s, error: data.error }));
      continue;
    }
    // Process each original symbol separately using its own unit count
    for (const origSym of origSymbols) {
      const owner = getSymbolOwner(origSym);
      const ownerLabel = getPersonLabel(owner);
      for (const div of (data.dividends || [])) {
        const exDate = new Date(div.date);
        const units = unitsHeldOn(origSym, exDate);
        if (units <= 0) continue;
        const firstBuy = trades
          .filter(t => t.symbol === origSym && (t.type==='buy'||t.type==='drp'))
          .sort((a,b) => a.date.localeCompare(b.date))[0];
        if (!firstBuy || exDate < new Date(firstBuy.date)) continue;
        const expected = units * div.amount;
        const recorded = isDivRecorded(origSym, div.date, div.amount);
        results.push({
          symbol:     origSym,
          owner:      ownerLabel,
          date:       div.date,
          perUnit:    div.amount,
          units,
          expected,
          recorded,
          currency:   data.currency || 'AUD',
        });
      }
    }
  }

  window._divCheckResults = results;
  renderDivCheckResults(results);
}

function renderDivCheckResults(results, showAll) {
  const panel = $('div-check-panel');
  if (!panel) return;
  panel.style.display = 'block';

  if (!results.length) {
    panel.innerHTML = `<div class="fs"><div class="fst">Expected Dividends</div>
      <p style="color:var(--text3);font-size:13px">No dividend history found for your holdings. Check your Worker is deployed with the latest code.</p></div>`;
    return;
  }

  const skippedMap    = getExpDivSkipped();
  const missing        = results.filter(r => !r.recorded && !r.error);
  const found          = results.filter(r =>  r.recorded && !r.error);
  const errors         = results.filter(r =>  r.error);
  const visibleMissing = missing.filter(r => !skippedMap[dvChkKey(r)]);
  const skippedMissing = missing.filter(r =>  skippedMap[dvChkKey(r)]);
  const totalExp = results.filter(r => !r.error).reduce((s,r) => s + (r.expected||0), 0);
  const totalMis = missing.reduce((s,r) => s + (r.expected||0), 0);

  const fmtDate = d => new Date(d).toLocaleDateString('en-AU',{day:'2-digit',month:'short',year:'numeric'});
  const fmtAmt  = a => '$' + (+a).toFixed(4);
  const fmtTot  = a => '$' + (+a).toFixed(2);

  // Hidden by default: already-recorded rows and rows you've explicitly dismissed.
  // Toggle reveals the full list (recorded shown faded ✓, skipped shown with ↩ Restore).
  // Sorted A→Z by symbol since that's the table's first column.
  const bySymbol = (a,b) => a.symbol.localeCompare(b.symbol) || a.date.localeCompare(b.date);
  const rows = showAll
    ? [...missing, ...found].sort(bySymbol)
    : visibleMissing.sort(bySymbol);

  const hiddenCount = found.length + skippedMissing.length;

  window._missingDivs = visibleMissing; // "Add All" only ever adds what's actually visible

  panel.innerHTML = `
    <div class="fs">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;flex-wrap:wrap;gap:8px">
        <div class="fst">Expected Dividends</div>
        <button class="btn btn-r" onclick="document.getElementById('div-check-panel').style.display='none';const dp=document.getElementById('drp-tab-panel');if(dp)dp.style.display='none';">✕ Close</button>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:8px;margin-bottom:16px">
        <div style="background:var(--surface2);border-radius:5px;padding:10px 14px">
          <div style="font-size:10px;color:var(--text3);margin-bottom:4px">TOTAL EXPECTED</div>
          <div style="font-family:var(--mono);font-size:18px;font-weight:600">${fmtTot(totalExp)}</div>
        </div>
        <div style="background:var(--surface2);border-radius:5px;padding:10px 14px">
          <div style="font-size:10px;color:var(--text3);margin-bottom:4px">RECORDED</div>
          <div style="font-family:var(--mono);font-size:18px;font-weight:600;color:var(--green)">${found.length}</div>
        </div>
        <div style="background:var(--surface2);border-radius:5px;padding:10px 14px">
          <div style="font-size:10px;color:var(--text3);margin-bottom:4px">MISSING / UNRECORDED</div>
          <div style="font-family:var(--mono);font-size:18px;font-weight:600;color:var(--${missing.length?'gold':'green'})">${missing.length}</div>
          ${skippedMissing.length ? `<div style="font-size:10px;color:var(--text3);margin-top:2px">${skippedMissing.length} dismissed</div>` : ''}
        </div>
        <div style="background:var(--surface2);border-radius:5px;padding:10px 14px">
          <div style="font-size:10px;color:var(--text3);margin-bottom:4px">MISSING TOTAL</div>
          <div style="font-family:var(--mono);font-size:18px;font-weight:600;color:var(--${missing.length?'gold':'text'})">${fmtTot(totalMis)}</div>
        </div>
      </div>

      ${visibleMissing.length ? `
      <div style="margin-bottom:12px">
        <button class="btn" onclick="addAllMissingDivs()" style="background:var(--gold);color:#000;font-weight:700">
          ＋ Add All ${visibleMissing.length} Missing to Dividends Tab
        </button>
        <span style="font-size:11px;color:var(--text3);margin-left:10px">Review amounts — Yahoo ex-date may differ from pay date by ~1 week</span>
      </div>` : ''}

      ${hiddenCount ? `
      <div style="margin-bottom:12px;font-size:11px;color:var(--text3)">
        ${found.length} already recorded and ${skippedMissing.length} dismissed are hidden —
        <span style="color:var(--blue);cursor:pointer;text-decoration:underline"
              onclick="renderDivCheckResults(window._divCheckResults, ${!showAll})">${showAll ? 'hide them again' : `show all ${hiddenCount}`}</span>
      </div>` : ''}

      <div style="overflow-x:auto">
        <table style="width:100%;border-collapse:collapse;font-size:12px;font-family:var(--mono)">
          <thead>
            <tr style="border-bottom:1px solid var(--border2);color:var(--text3);font-size:11px">
              <th style="text-align:left;padding:6px 8px">Symbol</th>
              <th style="text-align:left;padding:6px 8px">Owner</th>
              <th style="text-align:left;padding:6px 8px">Ex-Date</th>
              <th style="text-align:right;padding:6px 8px">Per Unit</th>
              <th style="text-align:right;padding:6px 8px">Units Held</th>
              <th style="text-align:right;padding:6px 8px">Expected</th>
              <th style="text-align:center;padding:6px 8px">Status</th>
              <th style="text-align:center;padding:6px 8px">Action</th>
            </tr>
          </thead>
          <tbody>
            ${rows.length ? rows.map(r => {
              const key = dvChkKey(r);
              const isSkipped = !r.recorded && skippedMap[key];
              return `
            <tr style="border-bottom:1px solid var(--border);${r.recorded||isSkipped?'opacity:0.55':''}">
              <td style="padding:6px 8px;font-weight:600">${escHtml(r.symbol)}</td>
              <td style="padding:6px 8px;font-size:11px;color:var(--text3)">${r.owner||'—'}</td>
              <td style="padding:6px 8px;color:var(--text2)">${fmtDate(r.date)}</td>
              <td style="padding:6px 8px;text-align:right">${fmtAmt(r.perUnit)}</td>
              <td style="padding:6px 8px;text-align:right">${(+r.units).toFixed(4)}</td>
              <td style="padding:6px 8px;text-align:right;font-weight:600">${fmtTot(r.expected)}</td>
              <td style="padding:6px 8px;text-align:center">
                ${r.recorded
                  ? '<span style="color:var(--green);font-size:13px" title="Already in dividends tab">✓</span>'
                  : isSkipped
                  ? '<span style="color:var(--text3);font-size:13px" title="Dismissed">⏭ Dismissed</span>'
                  : '<span style="color:var(--gold);font-size:13px" title="Not found in dividends tab">⚠ Missing</span>'
                    + (isSymbolDRPEnabled(r.symbol)
                        ? ' <span style="font-size:9px;color:#c4b5fd;border:1px solid #7c3aed;border-radius:4px;padding:1px 5px;margin-left:4px" title="DRP is enabled for this symbol — adding it will drop it straight into the DRP queue below for you to confirm">↻ DRP</span>'
                        : '')}
              </td>
              <td style="padding:6px 8px;text-align:center;white-space:nowrap">
                ${r.recorded ? '—' : isSkipped
                  ? `<button class="btn" style="padding:2px 8px;font-size:11px" onclick="unskipExpDivItem('${key}');renderDivCheckResults(window._divCheckResults, ${!!showAll})">↩ Restore</button>`
                  : `<button class="btn" style="padding:2px 8px;font-size:11px"
                       onclick='addSingleMissingDiv(${JSON.stringify(r)}, ${!!showAll})'>＋ Add</button>
                     <button class="btn" style="padding:2px 8px;font-size:11px;color:var(--text3)"
                       onclick='skipExpectedDiv(${JSON.stringify(r)}, ${!!showAll})'>Skip</button>`}
              </td>
            </tr>`;}).join('') : `<tr><td colspan="8" class="empty">Nothing to show — everything's recorded or dismissed.</td></tr>`}
          </tbody>
        </table>
      </div>
      ${errors.length ? `<p style="font-size:11px;color:var(--text3);margin-top:8px">⚠ ${errors.length} symbol(s) failed: ${errors.map(e=>e.symbol).join(', ')}</p>` : ''}
    </div>
  `;
}

// Add a single missing dividend to the dividends tab
function addSingleMissingDiv(r, showAll) {
  dividends.push({
    id:         'div_' + uid(),
    date:       r.date,
    symbol:     r.symbol,
    amount:     +r.expected.toFixed(2),
    type:       'dividend',
    frankingPct: 0,
    notes:      'Auto-added from dividend history check',
    // broker only when the stock has a single one; otherwise left Unassigned for the review panel
    source:     (typeof dvAutoBroker === 'function' ? dvAutoBroker(r.symbol) : '') || undefined,
  });
  save();
  renderDivCharts(); renderDivCards();
  notify(`✓ Added ${r.symbol} ${r.date} — ${n2(+r.expected)}`, 'ok');

  // Mark it recorded in the standing results set (rather than re-fetching) and re-render
  const match = (window._divCheckResults||[]).find(x => x.symbol===r.symbol && x.date===r.date && x.perUnit===r.perUnit);
  if(match) match.recorded = true;
  renderDivCheckResults(window._divCheckResults || [], !!showAll);
  renderDividends();

  // This symbol has DRP enabled — the cash record just added is exactly what
  // processDRP() looks for, so surface it in the DRP queue immediately rather
  // than requiring a second manual "Check & Process Dividends" click.
  if(isSymbolDRPEnabled(r.symbol)) processDRP();
}

// Dismiss a "missing" expected dividend — false positive, not applicable, etc.
// Persists so it won't keep reappearing on future checks (same idea as DRP Skip).
function skipExpectedDiv(r, showAll) {
  markExpDivSkipped(r);
  notify(`${r.symbol} ${r.date} dismissed — won't be shown again.`, 'ok');
  renderDivCheckResults(window._divCheckResults || [], !!showAll);
}

// Add all missing dividends at once
function addAllMissingDivs() {
  const missing = window._missingDivs || [];
  if (!missing.length) return;
  let anyDRP = false;
  missing.forEach(r => {
    dividends.push({
      id:         'div_' + uid(),
      date:       r.date,
      symbol:     r.symbol,
      amount:     +r.expected.toFixed(2),
      type:       'dividend',
      frankingPct: 0,
      notes:      'Auto-added from dividend history check',
      source:     (typeof dvAutoBroker === 'function' ? dvAutoBroker(r.symbol) : '') || undefined,
    });
    if(isSymbolDRPEnabled(r.symbol)) anyDRP = true;
  });
  save();
  notify(`✓ Added ${missing.length} dividend records`, 'ok');
  window._missingDivs = [];
  renderDividends(); renderDivCharts(); renderDivCards();
  document.getElementById('div-check-panel').style.display = 'none';
  const _dp=document.getElementById('drp-tab-panel');if(_dp)_dp.style.display='none';

  // Any of those symbols DRP-enabled? Surface them in the DRP queue right
  // away instead of requiring a second "Check & Process Dividends" click.
  if(anyDRP) processDRP();
}


// ═══════════════════════════════════════════════════════════════
// DRP PROCESSING ENGINE
// ═══════════════════════════════════════════════════════════════

// DRP settings can be keyed per broker-suffixed lot (e.g. "DHHF:CMC") since
// that's how the symbol appears in trades, but dividend records are always
// stored against the plain underlying symbol (e.g. "DHHF") since dividends
// aren't broker-specific. Normalize everything to the base symbol so a DRP
// toggle on any lot of a holding is respected, not just suffix-free ones.
// Shared by processDRP() and anything (e.g. the Expected Dividends panel)
// that needs to know "is this symbol DRP-enabled" without re-deriving it.
function getDRPEnabledBaseSymbols(){
  const drpSettings = getDRPSettings();
  const fractionalByBase = {};
  Object.entries(drpSettings).forEach(([sym, s]) => {
    if(!s.enabled) return;
    const base = priceSymbol(sym);
    fractionalByBase[base] = fractionalByBase[base] || s.fractional || false;
  });
  return fractionalByBase;
}

function isSymbolDRPEnabled(sym){
  // The map's VALUE is the fractional flag (often false), so test for the key.
  return Object.prototype.hasOwnProperty.call(getDRPEnabledBaseSymbols(), priceSymbol(sym));
}

function processDRP(){
  const fractionalByBase = getDRPEnabledBaseSymbols();
  const enabledSyms = Object.keys(fractionalByBase);

  if(!enabledSyms.length){
    notify('No symbols have DRP enabled. Enable DRP in the Stock Ownership section above.','err');
    return;
  }

  // 6-month lookback window
  const cutoff = new Date();
  cutoff.setMonth(cutoff.getMonth() - 6);
  const cutoffStr = cutoff.toISOString().slice(0,10);

  const carry   = getDRPCarry();
  const skipped = getDRPSkipped();
  const pending = []; // items ready for user confirmation

  for(const baseSym of enabledSyms){
    const fractional = fractionalByBase[baseSym];

    // Find unprocessed dividends for this symbol in last 6 months
    // "Unprocessed" = no DRP buy trade within 7 days of the dividend date
    const symDivs = dividends
      .filter(d => priceSymbol(d.symbol) === baseSym && d.date >= cutoffStr && d.type !== 'drp' && !skipped[d.id])
      .sort((a,b) => a.date.localeCompare(b.date));

    for(const div of symDivs){
      // Check: is there already a DRP trade for this specific dividend?
      // Trades confirmed via this panel carry divId, so match on that first —
      // exact and unambiguous, unlike date proximity. Older trades created
      // before this linkage existed (or entered some other way) won't have
      // divId, so fall back to the date-window heuristic for those only.
      const divDate = new Date(div.date);
      const already = trades.some(t => {
        if(priceSymbol(t.symbol) !== baseSym || t.type !== 'drp') return false;
        if(t.divId != null) return t.divId === div.id;
        const diff = Math.abs(new Date(t.date) - divDate);
        return diff <= 45 * 24*60*60*1000; // legacy fallback — within 45 days
      });
      if(already) continue; // already processed

      // Get current market price for DRP price pre-fill
      const mktPrice = prices[baseSym] || 0;

      // Get carry-forward
      const carryAmt = carry[div.symbol] || carry[baseSym] || 0;
      const total    = +(+div.amount + carryAmt).toFixed(4);

      pending.push({
        sym:       div.symbol, // use the dividend's own (plain) symbol for the resulting DRP trade
        divId:     div.id,
        divDate:   div.date,
        divAmount: +div.amount,
        carryIn:   carryAmt,
        total,
        price:     mktPrice,   // user can override
        fractional,
        // calculated fields filled in renderDRPPanel()
      });
    }
  }

  if(!pending.length){
    const panel = $('drp-tab-panel') || $('drp-process-panel');
    if(panel){
      panel.style.display = 'block';
      const skippedCount = Object.keys(skipped).length;
      panel.innerHTML = `<div style="padding:10px 12px;background:var(--surface);border-radius:6px;border:1px solid var(--border)">
        <div style="display:flex;align-items:center;gap:8px">
          <span style="color:var(--green);font-size:16px">✓</span>
          <span style="font-size:12px;color:var(--text2)">DRP: nothing to process — all recent dividends for DRP-enabled symbols are handled.</span>
        </div>
        ${skippedCount ? `<div style="margin-top:8px;font-size:11px;color:var(--text3)">
          ${skippedCount} previously skipped —
          <span style="color:var(--blue);cursor:pointer;text-decoration:underline" onclick="toggleDRPSkippedList()">manage</span>
        </div>
        <div id="drp-skipped-list" style="display:none;margin-top:8px"></div>` : ''}
      </div>`;
    }
    return;
  }

  window._drpPending = pending;
  renderDRPPanel();
}

function toggleDRPSkippedList(){
  const el = $('drp-skipped-list');
  if(!el) return;
  if(el.style.display === 'none'){
    const skipped = getDRPSkipped();
    const entries = Object.entries(skipped).sort((a,b)=> b[1].date.localeCompare(a[1].date));
    el.innerHTML = entries.map(([divId, s])=>`
      <div style="display:flex;align-items:center;gap:10px;padding:6px 0;border-top:1px solid var(--border);font-size:11px">
        <span style="font-family:var(--mono);font-weight:700;color:var(--gold)">${escHtml(s.symbol)}</span>
        <span style="color:var(--text3)">${s.date}</span>
        <span style="color:${s.reason==='cash'?'var(--blue)':'var(--text3)'}">${s.reason==='cash'?'💵 cash payout':'⏭ skipped'}</span>
        <span style="color:var(--text3);margin-left:auto">on ${s.skippedAt}</span>
        <button class="btn" style="padding:3px 9px;font-size:11px" onclick="unskipDRPItem('${divId}');processDRP()">↩ Restore</button>
      </div>`).join('') || '<div style="color:var(--text3);font-size:11px;padding:6px 0">None</div>';
    el.style.display = 'block';
  } else {
    el.style.display = 'none';
  }
}

function calcDRPUnits(total, price, fractional){
  if(!price || price <= 0) return { units: 0, carryOut: total };
  if(fractional){
    const units = +(total / price).toFixed(6);
    return { units, carryOut: 0 };
  } else {
    const units = Math.floor(total / price);
    const carryOut = +(total - units * price).toFixed(4);
    return { units, carryOut };
  }
}

// Wraps calcDRPUnits but respects a manual units override on the pending item,
// so the user can correct for rounding differences vs. the registry's own
// calculation without fighting the auto-calc.
function getDRPCalc(p){
  if(p.unitsOverride != null && p.unitsOverride !== ''){
    const u = +p.unitsOverride;
    const carryOut = +(p.total - u * p.price).toFixed(4);
    return { units: u, carryOut, overridden: true };
  }
  return { ...calcDRPUnits(p.total, p.price, p.fractional), overridden: false };
}

// After confirming a DRP item, any other still-pending item for the SAME
// symbol was built with a carry-in snapshotted back when processDRP() first
// scanned (a single read of getDRPCarry(), before any of this batch was
// confirmed). If two dividends for one symbol are pending together, the
// second must inherit the carry-out the first just produced, not the stale
// pre-batch figure — otherwise leftover cents from partial-share rounding
// silently go missing (or get double-counted) between them.
function reflowPendingCarry(sym, carryIn){
  (window._drpPending || []).forEach(p => {
    if(p.sym !== sym) return;
    p.carryIn = carryIn;
    p.total   = +(p.divAmount + carryIn).toFixed(4);
  });
}

function renderDRPPanel(){
  const panel = $('drp-tab-panel') || $('drp-process-panel');
  if(!panel) return;
  panel.style.display = 'block';
  const pending = window._drpPending || [];
  if(!pending.length){ panel.innerHTML = ''; return; }

  const rows = pending.map((p, idx) => {
    const { units, carryOut, overridden } = getDRPCalc(p);
    const canProcess = p.price > 0 && units > 0;
    const issueDate = p.issueDate || p.divDate;
    return `
    <div style="background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:12px 14px;margin-bottom:10px"
         id="drp-item-${idx}">
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px">
        <span style="font-family:var(--mono);font-size:14px;font-weight:700;color:var(--gold)">${escHtml(p.sym)}</span>
        <span style="font-size:11px;color:var(--text3)">${p.divDate}</span>
        <span style="font-size:11px;color:var(--text3)">
          Dividend: ${n2(p.divAmount)}
          ${p.carryIn > 0.005 ? ' + ' + n2(p.carryIn) + ' carry-in' : ''}
          = <strong style="color:var(--text)">${n2(p.total)}</strong> available
        </span>
      </div>
      <div style="display:flex;align-items:flex-end;gap:10px;flex-wrap:wrap">
        <div>
          <label style="font-size:10px;color:var(--text3);display:block;margin-bottom:3px">DRP PRICE (AUD)</label>
          <input type="number" class="fi" step="any" min="0"
            value="${p.price > 0 ? p.price.toFixed(4) : ''}"
            placeholder="Enter DRP price"
            style="width:130px;padding:5px 8px;font-family:var(--mono)"
            oninput="window._drpPending[${idx}].price=parseFloat(this.value)||0;updateDRPRow(${idx})">
        </div>
        <div>
          <label style="font-size:10px;color:var(--text3);display:block;margin-bottom:3px">UNITS <span style="color:var(--text3)">(override)</span></label>
          <input type="number" class="fi" step="any" min="0"
            value="${p.unitsOverride != null ? p.unitsOverride : ''}"
            placeholder="${units>0 ? (p.fractional?units.toFixed(6):units) : 'auto'}"
            style="width:120px;padding:5px 8px;font-family:var(--mono);${overridden?'border-color:var(--gold);color:var(--gold)':''}"
            oninput="window._drpPending[${idx}].unitsOverride=this.value;updateDRPRow(${idx})">
        </div>
        <div>
          <label style="font-size:10px;color:var(--text3);display:block;margin-bottom:3px">DATE OF ISSUE</label>
          <input type="date" class="fi"
            value="${issueDate}"
            style="width:145px;padding:5px 8px;font-family:var(--mono)"
            oninput="window._drpPending[${idx}].issueDate=this.value">
        </div>
        <div style="font-family:var(--mono);font-size:12px;padding-bottom:6px">
          <div id="drp-calc-${idx}" style="color:${canProcess?'var(--text)':'var(--text3)'}">
            ${canProcess
              ? `<span style="color:${overridden?'var(--gold)':'var(--green)'}">▶ ${p.fractional ? units.toFixed(6) : units} units${overridden?' (manual)':''}</span>
                 ${carryOut > 0.005 ? '<span style="color:var(--text3)"> · carry: ' + n2(carryOut) + '</span>' : (carryOut < -0.005 ? '<span style="color:var(--red)"> · short ' + n2(-carryOut) + '</span>' : '<span style="color:var(--green)"> · fully reinvested</span>')}`
              : 'Enter price to calculate'}
          </div>
        </div>
        <div style="margin-left:auto;display:flex;gap:8px">
          ${canProcess
            ? `<button class="btn btn-g" style="padding:5px 14px;font-size:12px"
                onclick="confirmDRPItem(${idx})">✓ Confirm</button>` : ''}
          <button class="btn" style="padding:5px 10px;font-size:12px;color:var(--text2);border-color:var(--blue)"
            onclick="markDRPCashItem(${idx})" title="This one was paid out as cash instead of reinvested — won't be asked again">💵 Cash, not DRP</button>
          <button class="btn" style="padding:5px 10px;font-size:12px;color:var(--text3)"
            onclick="skipDRPItem(${idx})" title="Skip for now — won't be asked again">Skip</button>
        </div>
      </div>
    </div>`;
  }).join('');

  const hasAny = pending.some(p => p.price > 0 && getDRPCalc(p).units > 0);

  panel.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;flex-wrap:wrap;gap:8px">
      <div class="fst" style="margin:0">DRP Processing</div>
      <button class="btn btn-r" onclick="const dp=$('drp-tab-panel');if(dp){dp.style.display='none';dp.innerHTML='';}">✕ Close</button>
    </div>
    <div style="font-size:12px;color:var(--text3);margin-bottom:10px">
      <strong style="color:var(--text)">${pending.length}</strong> unprocessed dividend${pending.length!==1?'s':''} found.
      Review each, adjust the DRP price if needed, then confirm.
    </div>
    ${rows}
    ${hasAny ? `<button class="btn" onclick="confirmAllDRP()"
      style="background:var(--gold);color:#000;font-weight:700;margin-top:4px">
      ⚡ Confirm All</button>` : ''}
    ${(()=>{ const n = Object.keys(getDRPSkipped()).length; return n ? `
    <div style="margin-top:10px;font-size:11px;color:var(--text3)">
      ${n} previously skipped —
      <span style="color:var(--blue);cursor:pointer;text-decoration:underline" onclick="toggleDRPSkippedList()">manage</span>
    </div>
    <div id="drp-skipped-list" style="display:none;margin-top:8px"></div>` : ''; })()}
  `;
}

function updateDRPRow(idx){
  const p = window._drpPending[idx];
  const { units, carryOut, overridden } = getDRPCalc(p);
  const el = $(`drp-calc-${idx}`);
  if(!el) return;
  const canProcess = p.price > 0 && units > 0;
  el.innerHTML = canProcess
    ? `<span style="color:${overridden?'var(--gold)':'var(--green)'}">▶ ${p.fractional ? units.toFixed(6) : units} units${overridden?' (manual)':''}</span>
       ${carryOut > 0.005 ? '<span style="color:var(--text3)"> · carry: ' + n2(carryOut) + '</span>' : (carryOut < -0.005 ? '<span style="color:var(--red)"> · short ' + n2(-carryOut) + '</span>' : '<span style="color:var(--green)"> · fully reinvested</span>')}`
    : (p.price > 0 ? '<span style="color:var(--text3)">Price too low to buy even 1 unit</span>' : 'Enter price to calculate');

  // Re-render confirm button area
  renderDRPPanel();
}

function confirmDRPItem(idx){
  const p = window._drpPending[idx];
  if(!p){ notify('Item not found.','err'); return; }
  const { units, carryOut } = getDRPCalc(p);
  if(units <= 0){ notify('No units to buy — check the DRP price or units override.','err'); return; }
  const issueDate = p.issueDate || p.divDate;

  // Add the DRP buy trade
  trades.push({
    id:        uid(),
    type:      'drp',
    symbol:    p.sym,
    date:      issueDate,
    units:     +units.toFixed(p.fractional ? 6 : 0),
    price:     +p.price.toFixed(4),
    fees:      0,
    assetType: getSymbolAssetType(p.sym),
    divId:     p.divId, // links back to the dividend this reinvests, for exact re-scan matching
    source:    (typeof dvDrpSourceFor === 'function' ? dvDrpSourceFor(p) : undefined), // same broker as the dividend
    notes:     'DRP — auto from dividend ' + p.divDate + (issueDate !== p.divDate ? ' (issued ' + issueDate + ')' : ''),
  });

  // Update carry-forward
  const carry = getDRPCarry();
  carry[p.sym] = carryOut;
  saveDRPCarry(carry);

  save();
  renderT(); renderH(); renderR(); if(typeof renderAnalytics==='function') renderAnalytics();

  notify(`✓ DRP: ${p.sym} — ${p.fractional ? units.toFixed(6) : units} units @ ${n2(p.price)} · carry: ${n2(carryOut)}`,'ok');

  // Remove from pending, then bring any sibling item(s) for this symbol
  // up to date with the carry-out we just produced.
  window._drpPending.splice(idx, 1);
  reflowPendingCarry(p.sym, carryOut);
  renderDRPPanel();
}

function skipDRPItem(idx){
  const p = window._drpPending[idx];
  if(p) markDRPSkipped(p.divId, p.sym, p.divDate, 'manual');
  window._drpPending.splice(idx, 1);
  renderDRPPanel();
  notify('DRP item skipped — won\'t be shown again.','ok');
}

function markDRPCashItem(idx){
  const p = window._drpPending[idx];
  if(p) markDRPSkipped(p.divId, p.sym, p.divDate, 'cash');
  window._drpPending.splice(idx, 1);
  renderDRPPanel();
  notify(`✓ ${p ? p.sym : ''} marked as paid out in cash — won't be asked again.`, 'ok');
}

function confirmAllDRP(){
  const pending = [...(window._drpPending || [])];
  let confirmed = 0;
  const carry = getDRPCarry();

  for(const p of pending){
    // Same fix as reflowPendingCarry: recompute this item's total from the
    // running carry map, not the stale snapshot from when processDRP() first
    // scanned — otherwise a second same-symbol dividend in this batch won't
    // see the carry-out the first one in this loop just produced.
    const carryIn = carry[p.sym] != null ? carry[p.sym] : p.carryIn;
    const total   = +(p.divAmount + carryIn).toFixed(4);
    const { units, carryOut } = getDRPCalc({ ...p, total });
    if(p.price <= 0 || units <= 0) continue;
    const issueDate = p.issueDate || p.divDate;

    trades.push({
      id:        uid(),
      type:      'drp',
      symbol:    p.sym,
      date:      issueDate,
      units:     +units.toFixed(p.fractional ? 6 : 0),
      price:     +p.price.toFixed(4),
      fees:      0,
      assetType: getSymbolAssetType(p.sym),
      divId:     p.divId, // links back to the dividend this reinvests, for exact re-scan matching
      source:    (typeof dvDrpSourceFor === 'function' ? dvDrpSourceFor(p) : undefined), // same broker as the dividend
      notes:     'DRP — auto from dividend ' + p.divDate + (issueDate !== p.divDate ? ' (issued ' + issueDate + ')' : ''),
    });
    carry[p.sym] = carryOut;
    confirmed++;
  }

  saveDRPCarry(carry);
  save();
  window._drpPending = [];
  renderT(); renderH(); renderR(); if(typeof renderAnalytics==='function') renderAnalytics();
  renderDRPPanel();
  notify(`✓ DRP: ${confirmed} trade${confirmed!==1?'s':''} added`,'ok');
}

function getSymbolAssetType(sym){
  // Get assetType from the most recent buy/DRP trade for this symbol. Dividends are stored under the
  // plain symbol while trades may carry a broker suffix (DHHF vs DHHF:AU), so fall back to matching on
  // the underlying symbol. Default is 'asx_stock' — the app has no plain 'stock' asset type.
  const isBuy = x => x.type==='buy' || x.type==='drp';
  const newest = arr => arr.sort((a,b) => b.date.localeCompare(a.date))[0];
  let t = newest(trades.filter(x => x.symbol===sym && isBuy(x)));
  if(!t){ const base = priceSymbol(sym); t = newest(trades.filter(x => priceSymbol(x.symbol)===base && isBuy(x))); }
  return t ? t.assetType : 'asx_stock';
}


// ── Combined Check + Process button ─────────────────────────────────────────
async function checkAndProcessDividends(){
  // Hide both panels first
  const checkPanel = $('div-check-panel');
  const drpPanel   = $('drp-tab-panel');
  if(checkPanel){ checkPanel.style.display = 'none'; checkPanel.innerHTML = ''; }
  if(drpPanel)  { drpPanel.style.display   = 'none'; drpPanel.innerHTML   = ''; }

  // Run dividend check (populates div-check-panel)
  await checkExpectedDividends();

  // Run DRP processing (populates drp-tab-panel)
  processDRP();
}


// ═══════════════════════════════════════════════════════════════════════════
// MATH INPUT — +/- arithmetic on numeric fields
// Usage: type "+450" or "-200" in any .math-inp field
//   Tab/Enter → resolves and saves
//   Escape    → reverts to prior value
//   While typing: shows a preview hint below the field
// Revert button disappears after next sync pull.
// ═══════════════════════════════════════════════════════════════════════════

function mathInpInit(el){
  // Sync prior to current value on focus
  const cur = el.value || '0';
  el.dataset.prior     = cur;
  el.dataset.committed = el.dataset.committed && el.dataset.committed !== '0' ? el.dataset.committed : cur;
  // Select all text so typing '+450' replaces the whole value cleanly
  // Without this, cursor lands mid-field and '+450' appends → '1350+450' → broken
  setTimeout(() => el.select(), 0);
  mathInpHint(el);
}

function mathInpInput(el){
  const raw = el.value.trim();
  const prior = parseFloat(el.dataset.prior) || 0;

  // Detect arithmetic prefix
  const m = raw.match(/^([+\-])(\s*)([\d]*\.?[\d]*)$/);
  if(m && m[3] !== ''){
    const op  = m[1];
    const num = parseFloat(m[3]);
    if(!isNaN(num)){
      const result = op === '+' ? prior + num : prior - num;
      mathInpShowHint(el, prior, op, num, result);
      return;
    }
  }
  mathInpHint(el); // plain number or incomplete — hide hint
}

function mathInpShowHint(el, prior, op, num, result){
  let hint = document.getElementById('math-hint-' + el.id);
  if(!hint){
    hint = document.createElement('div');
    hint.id = 'math-hint-' + el.id;
    hint.style.cssText = [
      'position:absolute;z-index:200',
      'background:var(--surface)',
      'border:1px solid var(--gold)',
      'border-radius:5px',
      'padding:5px 10px',
      'font-family:var(--mono)',
      'font-size:11px',
      'color:var(--text)',
      'white-space:nowrap',
      'box-shadow:0 2px 8px rgba(0,0,0,.35)',
      'pointer-events:none',
    ].join(';');
    const wrap = el.parentElement;
    wrap.style.position = 'relative';
    wrap.appendChild(hint);
  }
  const sign = op === '+' ? '+' : '−';
  const col  = result < 0 ? 'var(--red)' : 'var(--green)';
  hint.innerHTML =
    `<span style="color:var(--text3)">$${prior.toLocaleString('en-AU',{minimumFractionDigits:2,maximumFractionDigits:2})}</span>`
    + ` <span style="color:var(--gold)">${sign}$${num.toLocaleString('en-AU',{minimumFractionDigits:2,maximumFractionDigits:2})}</span>`
    + ` = <span style="color:${col};font-weight:700">$${result.toLocaleString('en-AU',{minimumFractionDigits:2,maximumFractionDigits:2})}</span>`;
  hint.style.display = 'block';
}

function mathInpHint(el){
  const hint = document.getElementById('math-hint-' + el.id);
  if(hint) hint.style.display = 'none';
}

function mathInpCommit(el, saveFn){
  const raw    = el.value.trim();
  const prior  = parseFloat(el.dataset.prior) || 0;
  let   result = null;

  const m = raw.match(/^([+\-])\s*([\d]*\.?[\d]+)$/);
  if(m){
    const num = parseFloat(m[2]);
    if(!isNaN(num)){
      result = m[1] === '+' ? prior + num : prior - num;
      result = Math.max(0, +result.toFixed(2));
    }
  } else {
    const plain = parseFloat(raw);
    if(!isNaN(plain)) result = Math.max(0, +plain.toFixed(2));
  }

  if(result === null){
    // Can't parse — revert
    el.value = el.dataset.prior;
    mathInpHint(el);
    return;
  }

  const oldCommitted = el.dataset.committed;

  // Only do something if value actually changed
  if(result !== parseFloat(oldCommitted)){
    // Store old committed for revert button
    el.dataset.revertTo = oldCommitted;
    el.dataset.committed = String(result);
    el.dataset.prior = String(result);
    el.value = result;
    mathInpHint(el);

    // Show revert button
    mathInpShowRevert(el);
  } else {
    el.value = result;
    mathInpHint(el);
  }

  // Call the provided save function
  if(saveFn) saveFn(result);
}

function mathInpRevert(el, saveFn){
  const prev = parseFloat(el.dataset.revertTo);
  if(isNaN(prev)) return;
  el.value = prev;
  el.dataset.committed = String(prev);
  el.dataset.prior = String(prev);
  mathInpHideRevert(el);
  mathInpHint(el);
  if(saveFn) saveFn(prev);
}

function mathInpShowRevert(el){
  const id = 'math-revert-' + el.id;
  let btn = document.getElementById(id);
  if(!btn){
    btn = document.createElement('button');
    btn.id = id;
    btn.style.cssText = [
      'position:absolute;right:0;top:-18px',
      'background:var(--surface2)',
      'border:1px solid var(--border)',
      'border-radius:3px',
      'color:var(--text3)',
      'font-size:9px',
      'font-family:var(--mono)',
      'padding:1px 5px',
      'cursor:pointer',
      'white-space:nowrap',
      'z-index:201',
    ].join(';');
    const wrap = el.parentElement;
    wrap.style.position = 'relative';
    wrap.appendChild(btn);
  }
  const prev = parseFloat(el.dataset.revertTo);
  btn.textContent = '↩ revert to $' + prev.toLocaleString('en-AU',{minimumFractionDigits:2,maximumFractionDigits:2});
  btn.style.display = 'inline-block';
  // The onclick is set dynamically in the callers via data-revertfn
  btn.onclick = function(){ mathInpRevert(el, el._saveFn); };
}

function mathInpHideRevert(el){
  const btn = document.getElementById('math-revert-' + el.id);
  if(btn) btn.style.display = 'none';
}

// Called after sync pull to clear all revert buttons
function mathInpClearAllReverts(){
  document.querySelectorAll('[id^="math-revert-"]').forEach(btn => {
    btn.style.display = 'none';
  });
}


// ── Tax → Dividends drilldown ────────────────────────────────────────────────
function taxDrillDividends(personKey, fy){
  // Switch to dividends tab
  const tabEl = document.querySelector('.tab[onclick*="dividends"]');
  if(tabEl) switchTab('dividends', tabEl);

  // Set FY filter on the FY bar
  dvFYFilter = String(fy);

  // Set owner filter
  const ownerSel = $('dv-owner-filter');
  if(ownerSel){
    ownerSel.innerHTML = '<option value="">All Owners</option>' +
      getAllPersons().concat(['joint']).map(p =>
        '<option value="' + p + '"' + (p===personKey?' selected':'') + '>' + getPersonLabel(p) + '</option>'
      ).join('');
  }

  // Re-render with filters applied
  if(typeof renderFYBar==='function') renderFYBar();
  renderDividends();
  if(typeof renderDivCharts==='function') renderDivCharts();
  if(typeof renderDivCards==='function') renderDivCards();

  // Scroll dividend history into view
  setTimeout(function(){
    const tbl = document.getElementById('dv-body');
    if(tbl){
      const t = tbl.closest('table') || tbl;
      t.scrollIntoView({behavior:'smooth', block:'start'});
    }
  }, 200);

  // Flash the FY bar so the user sees what's filtered
  const fyBar = document.getElementById('dv-fy-bar');
  if(fyBar){
    fyBar.style.transition = 'background 0.3s';
    fyBar.style.background = 'rgba(255,176,0,0.15)';
    setTimeout(function(){ fyBar.style.background = ''; }, 1400);
  }
}


// ── Division 293 breakdown popup ─────────────────────────────────────────────
function showDiv293Breakdown(personKey){
  const t = (window.__div293 || {})[personKey];
  if(!t){ notify('Div293 data not available — re-open Tax tab.','err'); return; }

  const n2l = v => '$' + Number(v).toLocaleString('en-AU',{minimumFractionDigits:2,maximumFractionDigits:2});
  const pct  = v => (v*100).toFixed(1) + '%';

  const sgLabel = t.empSGManual > 0
    ? 'Employer SG (manual entry)'
    : 'Employer SG (estimated at ' + pct(t.sgRate) + ' of salary)';

  const excessAmt  = Math.max(0, t.div293Income - t.div293Threshold);
  const taxableCC  = Math.min(t.totalConcess, excessAmt);

  openHudPopup('div293-popup', `
    <div data-hud-header style="display:flex;align-items:center;justify-content:space-between;margin-bottom:16px">
      <div style="font-size:14px;font-weight:700;color:var(--text)">Division 293 Calculation — ${escHtml(t.personLabel)}</div>
      <button onclick="closeHudPopup('div293-popup')"
        style="background:none;border:none;color:var(--text3);cursor:pointer;font-size:18px;line-height:1">✕</button>
    </div>
    <table style="width:100%;border-collapse:collapse">
      <tr style="border-bottom:1px solid var(--border)">
        <td style="padding:5px 0;color:var(--text2)">Taxable Income</td>
        <td style="text-align:right;color:var(--text)">${n2l(t.taxableIncome)}</td>
      </tr>
      <tr style="border-bottom:1px solid var(--border)">
        <td style="padding:5px 0;color:var(--text2)">${sgLabel}</td>
        <td style="text-align:right;color:var(--text)">${n2l(t.empSuper)}</td>
      </tr>
      <tr style="border-bottom:1px solid var(--border)">
        <td style="padding:5px 0;color:var(--text2)">Salary Sacrifice</td>
        <td style="text-align:right;color:var(--text)">${n2l(t.sacrifice)}</td>
      </tr>
      ${t.rfb > 0 ? `
      <tr style='border-bottom:1px solid var(--border)'>
        <td style='padding:5px 0;color:var(--text2)'>Reportable Fringe Benefits</td>
        <td style='text-align:right;color:var(--text)'>${n2l(t.rfb)}</td>
      </tr>` : ''}
      ${t.totalNetInvLoss > 0 ? `
      <tr style='border-bottom:1px solid var(--border)'>
        <td style='padding:5px 0;color:var(--text2)'>Net Investment Loss (added back)</td>
        <td style='text-align:right;color:var(--text)'>${n2l(t.totalNetInvLoss)}</td>
      </tr>` : ''}
      <tr style="border-bottom:2px solid var(--border2);font-weight:700">
        <td style="padding:6px 0;color:var(--text)">Div293 Income</td>
        <td style="text-align:right;color:var(--text)">${n2l(t.div293Income)}</td>
      </tr>
      <tr style="border-bottom:1px solid var(--border)">
        <td style="padding:5px 0;color:var(--text2)">Threshold</td>
        <td style="text-align:right;color:var(--text)">$250,000.00</td>
      </tr>
      <tr style="border-bottom:1px solid var(--border)">
        <td style="padding:5px 0;color:var(--text2)">Excess over threshold</td>
        <td style="text-align:right;color:var(--text)">${n2l(excessAmt)}</td>
      </tr>
      <tr style="border-bottom:1px solid var(--border)">
        <td style="padding:5px 0;color:var(--text2)">Taxable contributions (lower of excess or total CC)</td>
        <td style="text-align:right;color:var(--text)">${n2l(taxableCC)}</td>
      </tr>
      <tr style="font-weight:700;background:rgba(255,77,77,.08)">
        <td style="padding:6px 0;color:var(--red)">Division 293 Tax (15% × ${n2l(taxableCC)})</td>
        <td style="text-align:right;color:var(--red)">${n2l(t.div293)}</td>
      </tr>
    </table>
    <div style="margin-top:12px;font-size:10px;color:var(--text3)">
      Div293 = 15% × min(total concessional contributions, income over $250k threshold)
    </div>`, {minWidth:'340px'});
}