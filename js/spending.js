// ── spending.js ─────────────────────────────────────────────

function loadSpending(){
  try{
    const raw = localStorage.getItem('pt_spending');
    if(raw){ spendingData = JSON.parse(raw); spLoaded = true; return; }
  }catch(e){}
  // First load — seed with bundled data
  spendingData = SP_SEED.slice();
  spLoaded = true;
  saveSpending();
}
function saveSpending(){
  localStorage.setItem('pt_spending', JSON.stringify(spendingData));
}
let spendingData = [];
let spLoaded = false;      // true once spendingData has been read from storage
let spInited = false;      // true once the Spending tab has been initialised

// State
let spFY = null;           // selected FY (null = latest)
let spPeriod = 'fy';       // 'fy' | 'r12' (rolling 12 months) | 'all' | 'custom'
let spFrom = '', spTo = '';// custom range, YYYY-MM-DD (either may be blank = open-ended)
let spView = 'cats';       // 'cats' (by category) | 'txns' (all transactions, flat ledger)
let spSortAll = {col:'date', dir:-1};  // all-transactions ledger sort (newest first)
let spAllLimit = 500;      // ledger rows rendered before "Show more"
const SP_VIEW_KEY = 'pt_sp_view';      // UI-only; listed in BACKUP_IGNORED_KEYS
let spCard = '';            // selected card ('' = all, '__none__' = rows with no card, e.g. CSV imports)
let spCatFilter = null;    // selected category (money out)
let spInCatFilter = null;  // selected category (money in)
let spSortOut = {col:'amount', dir:-1};  // money out category sort
let spSortIn  = {col:'amount', dir:-1};  // money in category sort
let spSortTxn = {col:'date',   dir:-1};  // transaction sort

// __BANK_TRANSFER__ = card repayment seen from the bank side (alert email). The card side
// already records the payment as __TRANSFERS__, so this is shown greyed and left out of totals.
const SP_EXCLUDE = new Set(['__TRANSFERS__', '__BANK_TRANSFER__']);
const SP_MONEY_IN = new Set(['__REFUND__', '__OTHER_INCOME__', '__PAY__']);
const SP_IN_LABEL = {'__REFUND__':'Refunds', '__OTHER_INCOME__':'Other Income', '__PAY__':'Pay',
                     '__BANK_TRANSFER__':'Card payment (bank)'};

// Category emoji map
const SP_CAT_ICON = {
  'Groceries':'🛒', 'Restaurants & Takeaway':'🍽️', 'Other Shopping':'🛍️',
  'Fuel':'⛽', 'Phone & Internet':'📱', 'Clothing & Accessories':'👗',
  'Flights':'✈️', 'Homeware & Home Improvements':'🏡', 'Government':'🏛️',
  'Education':'📚', 'Medical':'💊', 'Insurance':'🛡️', 'Attractions & Events':'🎟️',
  'Cafe & Coffee':'☕', 'Public Transport':'🚌', 'Fees':'🏦',
  'Parking & Tolls':'🅿️', 'Accommodation':'🏨', 'Travel Expenses & Holidays':'🌏',
  'Alcohol':'🍷', 'Personal Care & Beauty':'💅', 'Gym & Fitness':'💪',
  'Electronics & Technology':'💻', 'Utilities':'💡', 'Vehicle Expenses':'🚗',
  'Services':'🔧',
  'Refunds':'↩️', 'Other Income':'💰', 'Pay':'💼',
  'Direct Debits':'🧾', 'Card payment (bank)':'💳',
};

function initSpending(){
  loadSpending();
  spLoadView();
  const fys = [...new Set(spendingData.map(d=>d.fy))].filter(f=>f!=null).sort((a,b)=>b-a);
  if(!spFY || !fys.includes(spFY)) spFY = fys[0];
  renderSpFYBar();
  renderSpending();
  spInited = true;
  syncBankAlerts(false);
}

// ── Period selection (FY / rolling 12 months / all time / custom) ────────
function spLoadView(){
  try{
    const v = JSON.parse(localStorage.getItem(SP_VIEW_KEY) || 'null');
    if(!v) return;
    if(['fy','r12','all','custom'].includes(v.period)) spPeriod = v.period;
    if(typeof v.fy === 'number') spFY = v.fy;
    if(typeof v.from === 'string') spFrom = v.from;
    if(typeof v.to === 'string') spTo = v.to;
    if(v.view === 'cats' || v.view === 'txns') spView = v.view;
  }catch(e){}
}
function spSaveView(){
  try{ localStorage.setItem(SP_VIEW_KEY, JSON.stringify({period:spPeriod, fy:spFY, from:spFrom, to:spTo, view:spView})); }catch(e){}
}

// Rolling 12 months = the 12 months ending today, inclusive (29 Nov 2025 → 28 Nov 2026 on 28 Nov 2026).
function spRange(){
  if(spPeriod === 'r12'){
    const e = new Date();
    const st = new Date(e.getFullYear()-1, e.getMonth(), e.getDate());
    if(st.getMonth() === e.getMonth()) st.setDate(st.getDate()+1);   // 29 Feb start rolls to 1 Mar by itself
    return {from: localDateStr(st), to: localDateStr(e)};
  }
  if(spPeriod === 'custom'){
    let f = spFrom || '0000-01-01', t = spTo || '9999-12-31';
    if(f > t) [f, t] = [t, f];
    return {from: f, to: t};
  }
  return null;
}
function spPeriodMatch(d){
  if(spPeriod === 'all') return true;
  if(spPeriod === 'fy')  return d.fy === spFY;
  const r = spRange();
  return d.date >= r.from && d.date <= r.to;
}
function spFmtDate(s){
  const d = new Date(s + 'T00:00:00');
  return isNaN(d) ? s : d.toLocaleDateString('en-AU', {day:'numeric', month:'short', year:'numeric'});
}
function spPeriodLabel(){
  if(spPeriod === 'fy')  return 'FY' + spFY;
  if(spPeriod === 'r12') return 'Last 12 months';
  if(spPeriod === 'all') return 'All time';
  const r = spRange();
  if(!spFrom && !spTo) return 'All time';
  return (spFrom ? spFmtDate(r.from) : 'Start') + ' – ' + (spTo ? spFmtDate(r.to) : 'today');
}
// Range the current selection covers — used to pre-fill the custom pickers.
function spEffectiveRange(){
  if(spPeriod === 'fy' && spFY) return {from:`${spFY-1}-07-01`, to:`${spFY}-06-30`};
  if(spPeriod === 'r12' || spPeriod === 'custom') return spRange();
  const ds = spendingData.map(d => d.date).sort();
  return {from: ds[0] || '', to: ds[ds.length-1] || ''};
}
function setSpPeriod(p){
  if(p === 'custom' && spPeriod !== 'custom'){
    const r = spEffectiveRange(); spFrom = r.from; spTo = r.to;
  }
  spPeriod = p; spCatFilter = null; spInCatFilter = null; spAllLimit = 500;
  spSaveView(); renderSpFYBar(); renderSpending();
}
function setSpRange(){
  spFrom = $('sp-from')?.value || ''; spTo = $('sp-to')?.value || '';
  spCatFilter = null; spInCatFilter = null; spAllLimit = 500;
  spSaveView(); renderSpending();
}
function setSpView(v){
  spView = v; spAllLimit = 500;
  spSaveView(); renderSpFYBar(); renderSpending();
}

// ── Card filter (cards come from Odoo journals; CSV rows have no card) ──
function spCardMatch(d){
  if(!spCard) return true;
  return spCard === '__none__' ? !d.card : d.card === spCard;
}
function setSpCard(v){
  spCard = v; spCatFilter = null; spInCatFilter = null;
  renderSpCardFilter(); renderSpending();
}
function renderSpCardFilter(){
  const sel = $('sp-card');
  if(!sel) return;
  const cards = [...new Set(spendingData.map(d => d.card).filter(Boolean))].sort();
  const hasNone = spendingData.some(d => !d.card);
  if(spCard && spCard !== '__none__' && !cards.includes(spCard)) spCard = '';
  if(spCard === '__none__' && !hasNone) spCard = '';
  // Only worth showing once there is something to choose between.
  sel.style.display = (cards.length + (hasNone && cards.length ? 1 : 0)) >= 2 ? '' : 'none';
  sel.innerHTML = '<option value="">All cards</option>'
    + cards.map(c => `<option value="${escHtml(c)}"${spCard===c?' selected':''}>${escHtml(c)}</option>`).join('')
    + (hasNone && cards.length ? `<option value="__none__"${spCard==='__none__'?' selected':''}>Bank & CSV imports</option>` : '');
}

function renderSpFYBar(){
  const fys = [...new Set(spendingData.map(d=>d.fy))].filter(f=>f!=null).sort((a,b)=>b-a);
  renderSpCardFilter();
  const bar = $('sp-fy-bar');
  if(!bar) return;
  const pill = (act, fn, label) => `<button class="fpill${act?' active':''}" onclick="${fn}">${label}</button>`;
  bar.innerHTML = pill(spPeriod==='r12', "setSpPeriod('r12')", 'Last 12M')
    + fys.map(fy => pill(spPeriod==='fy' && spFY===fy, `setSpFY(${fy})`, 'FY'+fy)).join('')
    + pill(spPeriod==='all', "setSpPeriod('all')", 'All')
    + pill(spPeriod==='custom', "setSpPeriod('custom')", 'Custom');
  const rng = $('sp-range');
  if(rng){
    rng.style.display = spPeriod === 'custom' ? 'flex' : 'none';
    if($('sp-from')) $('sp-from').value = spFrom;
    if($('sp-to'))   $('sp-to').value   = spTo;
  }
  const vb = $('sp-view-bar');
  if(vb) vb.innerHTML = pill(spView==='cats', "setSpView('cats')", 'By category')
                      + pill(spView==='txns', "setSpView('txns')", 'All transactions')
                      + pill(false, "syncBankAlerts(true)", '⟳ Bank');
}

function setSpFY(fy){
  spFY = fy; spPeriod = 'fy'; spCatFilter = null; spInCatFilter = null; spAllLimit = 500;
  spSaveView(); renderSpFYBar(); renderSpending();
}

function getSpData(){
  const search = ($('sp-search')?.value||'').toLowerCase();
  return spendingData.filter(d => {
    if(!spPeriodMatch(d)) return false;
    if(!spCardMatch(d)) return false;
    if(search && !d.merchant.toLowerCase().includes(search) && !d.details.toLowerCase().includes(search)) return false;
    return true;
  });
}

function renderSpending(){
  const data = getSpData();

  // ── Summary cards ───────────────────────────────────────────────
  const transfers = spendingData.filter(d=>spPeriodMatch(d)&&d.category==='__TRANSFERS__'&&spCardMatch(d));
  const totalSpent   = transfers.reduce((s,d)=>s+d.amount,0); // positive = payment into CC
  const totalOut = data.filter(d=>d.amount<0&&!SP_MONEY_IN.has(d.category)&&!SP_EXCLUDE.has(d.category))
                       .reduce((s,d)=>s+(-d.amount),0);
  const totalIn  = data.filter(d=>d.amount>0&&!SP_EXCLUDE.has(d.category))
                       .reduce((s,d)=>s+d.amount,0);
  // Income that arrived as bank alerts (pay + other credits) has its own card; it is kept out of
  // Money In / Net Spend here so it doesn't swamp them. It is still listed under Money In below.
  const totalInNoPay = data.filter(d=>d.amount>0&&!SP_EXCLUDE.has(d.category)&&!spIsAlertIncome(d))
                           .reduce((s,d)=>s+d.amount,0);
  const net = totalInNoPay - totalOut;

  $('sp-cards').innerHTML = [
    {l:'Total Paid (Credit Card)', v:'$'+totalSpent.toLocaleString('en-AU',{minimumFractionDigits:0,maximumFractionDigits:0}), s:'neg', sub:spPeriodLabel()+' card payments made', big:true, tint:'var(--debt-red)'},
    {l:'Total Categorised Spend',  v:'$'+totalOut.toLocaleString('en-AU',{minimumFractionDigits:0,maximumFractionDigits:0}), s:'neg', sub:'All money out', tint:'var(--debt-coral)'},
    {l:'Money In (Refunds etc.)', v:'$'+totalInNoPay.toLocaleString('en-AU',{minimumFractionDigits:0,maximumFractionDigits:0}),  s:'pos', sub:'Refunds + credits, excl. alert income', tint:'var(--cat-income)'},
    {l:'Net Spend',                 v:'$'+(Math.abs(net)).toLocaleString('en-AU',{minimumFractionDigits:0,maximumFractionDigits:0}), s:net>=0?'pos':'neg', sub:net>=0?'Net ahead':'Net out', tint:(net>=0?'var(--asset-teal)':'var(--debt-brick)')},
  ].concat(spIncomeCards(data)).map((c,i)=>`<div class="card${c.cls?' '+c.cls:''}" style="${cardTint(c.tint)}" id="sp-card-${i}">
    <div class="card-label">${c.l}</div>
    <div class="card-value ${c.s}" id="sp-kpi-${i}" style="${c.big?'font-size:22px':''}">${c.v}</div>
    <div class="card-sub${c.subCls?' '+c.subCls:''}">${c.sub}</div>
  </div>`).join('');

  // Animate badges when FY changes (like portfolio dashboard)
  const prev = window.__spKpiPrev || (window.__spKpiPrev = {});
  const vals = [totalSpent||0, totalOut||0, totalInNoPay||0, net||0];
  const keys = ['sp-kpi-0','sp-kpi-1','sp-kpi-2','sp-kpi-3'];
  keys.forEach((id,i)=>{
    const el = $(id); if(!el) return;
    const target = vals[i];
    const fmt = v => '$'+Math.abs(v||0).toLocaleString('en-AU',{minimumFractionDigits:0,maximumFractionDigits:0});
    if(prev[id] !== undefined && Math.abs((prev[id]||0)-(target||0)) > 0.005){
      el.dataset.rawVal = String(prev[id]);
      animateValue(el, target, {format: fmt, flash: true});
      prev[id] = target;
    } else {
      prev[id] = target; el.dataset.rawVal = String(target); el.textContent = fmt(target);
    }
  });

  // ── View switch: flat ledger vs category breakdown ─────────────
  const ledger = spView === 'txns';
  if($('sp-out-sec')) $('sp-out-sec').style.display = ledger ? 'none' : '';
  if($('sp-in-sec'))  $('sp-in-sec').style.display  = ledger ? 'none' : '';
  if($('sp-all-sec')) $('sp-all-sec').style.display = ledger ? '' : 'none';
  if(ledger){ renderSpAllTxns(data); return; }

  // ── Money Out ───────────────────────────────────────────────────
  $('sp-out-total').textContent = '$'+totalOut.toLocaleString('en-AU',{minimumFractionDigits:2,maximumFractionDigits:2});

  if(spCatFilter){
    renderSpTxnTable(data, spCatFilter, false);
    $('sp-cat-list').style.display='none';
    $('sp-txn-wrap').style.display='';
  } else {
    $('sp-cat-list').style.display='';
    $('sp-txn-wrap').style.display='none';
    renderSpCatList(data);
  }

  // ── Money In ────────────────────────────────────────────────────
  const inData = data.filter(d=>d.amount>0&&SP_MONEY_IN.has(d.category));
  $('sp-in-total').textContent = '$'+totalIn.toLocaleString('en-AU',{minimumFractionDigits:2,maximumFractionDigits:2});

  if(spInCatFilter){
    renderSpTxnTable(data, spInCatFilter, true);
    $('sp-in-list').style.display='none';
    $('sp-in-txn-wrap').style.display='';
  } else {
    $('sp-in-list').style.display='';
    $('sp-in-txn-wrap').style.display='none';
    renderSpInCatList(inData);
  }
}

function renderSpCatList(data){
  // Build category totals
  const catTotals = {};
  const catCounts = {};
  data.forEach(d=>{
    if(d.amount>=0||SP_MONEY_IN.has(d.category)||SP_EXCLUDE.has(d.category)) return;
    catTotals[d.category] = (catTotals[d.category]||0) + (-d.amount);
    catCounts[d.category] = (catCounts[d.category]||0) + 1;
  });

  let cats = Object.entries(catTotals);
  // Sort
  if(spSortOut.col==='category') cats.sort((a,b)=>spSortOut.dir*(a[0].localeCompare(b[0])));
  else cats.sort((a,b)=>spSortOut.dir*(a[1]-b[1]));

  const grandTotal = cats.reduce((s,[,v])=>s+v,0);

  // Header row
  const hdrStyle = 'font-family:var(--mono);font-size:10px;color:var(--text3);letter-spacing:.08em;padding:6px 10px;cursor:pointer;user-select:none;white-space:nowrap';
  const sortArrow = (col) => spSortOut.col===col ? (spSortOut.dir===-1?' ▼':' ▲') : '';

  $('sp-cat-list').innerHTML = `
    <div style="display:grid;grid-template-columns:28px 1fr 80px 80px 120px 36px;gap:0;border-bottom:1px solid var(--border);margin-bottom:4px">
      <div style="${hdrStyle}"></div>
      <div style="${hdrStyle}" onclick="spSortCat('category')">CATEGORY${sortArrow('category')}</div>
      <div style="${hdrStyle};text-align:right" onclick="spSortCat('count')">TXNS${sortArrow('count')}</div>
      <div style="${hdrStyle};text-align:right" onclick="spSortCat('pct')">% OF TOTAL${sortArrow('pct')}</div>
      <div style="${hdrStyle};text-align:right" onclick="spSortCat('amount')">AMOUNT${sortArrow('amount')}</div>
      <div style="${hdrStyle}"></div>
    </div>
    ${cats.map(([cat,amt])=>{
      const pct = grandTotal>0?(amt/grandTotal*100):0;
      const icon = SP_CAT_ICON[cat]||'•';
      const cnt = catCounts[cat]||0;
      return `<div style="display:grid;grid-template-columns:28px 1fr 80px 80px 120px 36px;gap:0;
                border-bottom:1px solid var(--border);transition:background .1s"
              class="sp-cat-row" onclick="selectSpCat('${cat.replace(/'/g,"\\'")}')"
              onmouseover="this.style.background='var(--surface2)'" onmouseout="this.style.background=''">
        <div style="padding:10px 4px 10px 10px;font-size:15px">${icon}</div>
        <div style="padding:10px 8px;font-family:var(--sans);font-size:13px;color:var(--text)">
          ${cat}
          <div style="margin-top:3px;background:var(--border);border-radius:2px;height:3px;width:100%;max-width:200px">
            <div style="background:var(--red);height:3px;border-radius:2px;width:${Math.min(100,pct)}%"></div>
          </div>
        </div>
        <div style="padding:10px 8px;text-align:right;font-family:var(--mono);font-size:12px;color:var(--text3)">${cnt}</div>
        <div style="padding:10px 8px;text-align:right;font-family:var(--mono);font-size:12px;color:var(--text3)">${pct.toFixed(1)}%</div>
        <div style="padding:10px 8px;text-align:right;font-family:var(--mono);font-size:13px;font-weight:600;color:var(--red)">
          ${n2(amt)}
        </div>
        <div style="padding:10px 8px;text-align:center;color:var(--text3);font-size:12px">›</div>
      </div>`;
    }).join('')}
    <div style="display:grid;grid-template-columns:28px 1fr 80px 80px 120px 36px;gap:0;border-top:2px solid var(--border);padding:8px 0;font-weight:700">
      <div></div>
      <div style="padding:8px 8px;font-family:var(--mono);font-size:12px;color:var(--text2)">TOTAL (${cats.length} categories)</div>
      <div style="padding:8px 8px;text-align:right;font-family:var(--mono);font-size:12px;color:var(--text3)">${cats.reduce((s,[,_],i)=>s+(catCounts[cats[i][0]]||0),0)}</div>
      <div style="padding:8px 8px;text-align:right;font-family:var(--mono);font-size:12px;color:var(--text3)">100%</div>
      <div style="padding:8px 8px;text-align:right;font-family:var(--mono);font-size:13px;color:var(--red)">${n2(grandTotal)}</div>
      <div></div>
    </div>`;
}

function renderSpInCatList(inData){
  const catTotals = {};
  const catCounts = {};
  inData.forEach(d=>{
    const lbl = SP_IN_LABEL[d.category]||d.category;
    catTotals[lbl] = (catTotals[lbl]||0) + d.amount;
    catCounts[lbl] = (catCounts[lbl]||0) + 1;
  });

  let cats = Object.entries(catTotals);
  if(spSortIn.col==='category') cats.sort((a,b)=>spSortIn.dir*(a[0].localeCompare(b[0])));
  else cats.sort((a,b)=>spSortIn.dir*(a[1]-b[1]));

  const hdrStyle = 'font-family:var(--mono);font-size:10px;color:var(--text3);letter-spacing:.08em;padding:6px 10px;cursor:pointer;user-select:none';
  const sortArrow = (col) => spSortIn.col===col?(spSortIn.dir===-1?' ▼':' ▲'):'';

  $('sp-in-list').innerHTML = `
    <div style="display:grid;grid-template-columns:28px 1fr 80px 120px 36px;gap:0;border-bottom:1px solid var(--border);margin-bottom:4px">
      <div style="${hdrStyle}"></div>
      <div style="${hdrStyle}" onclick="spSortInCat('category')">CATEGORY${sortArrow('category')}</div>
      <div style="${hdrStyle};text-align:right" onclick="spSortInCat('count')">TXNS${sortArrow('count')}</div>
      <div style="${hdrStyle};text-align:right" onclick="spSortInCat('amount')">AMOUNT${sortArrow('amount')}</div>
      <div style="${hdrStyle}"></div>
    </div>
    ${cats.map(([cat,amt])=>{
      const icon = SP_CAT_ICON[cat]||'↩️';
      const cnt = catCounts[cat]||0;
      const rawCat = Object.keys(SP_IN_LABEL).find(k=>SP_IN_LABEL[k]===cat)||cat;
      return `<div style="display:grid;grid-template-columns:28px 1fr 80px 120px 36px;gap:0;
                border-bottom:1px solid var(--border);cursor:pointer;transition:background .1s"
              onclick="selectSpInCat('${rawCat}')"
              onmouseover="this.style.background='var(--surface2)'" onmouseout="this.style.background=''">
        <div style="padding:10px 4px 10px 10px;font-size:15px">${icon}</div>
        <div style="padding:10px 8px;font-family:var(--sans);font-size:13px;color:var(--text)">${cat}</div>
        <div style="padding:10px 8px;text-align:right;font-family:var(--mono);font-size:12px;color:var(--text3)">${cnt}</div>
        <div style="padding:10px 8px;text-align:right;font-family:var(--mono);font-size:13px;font-weight:600;color:var(--green)">${n2(amt)}</div>
        <div style="padding:10px 8px;text-align:center;color:var(--text3);font-size:12px">›</div>
      </div>`;
    }).join('')}`;
}

function spSortCat(col){
  if(spSortOut.col===col) spSortOut.dir*=-1;
  else { spSortOut.col=col; spSortOut.dir = col==='category'?1:-1; }
  renderSpending();
}

function spSortInCat(col){
  if(spSortIn.col===col) spSortIn.dir*=-1;
  else { spSortIn.col=col; spSortIn.dir = col==='category'?1:-1; }
  renderSpending();
}

function selectSpCat(cat){
  spCatFilter = cat; renderSpending();
}
function clearSpendingCat(){
  spCatFilter = null; renderSpending();
}
function selectSpInCat(cat){
  spInCatFilter = cat; renderSpending();
}
function clearSpendingInCat(){
  spInCatFilter = null; renderSpending();
}

function renderSpTxnTable(data, cat, isIn){
  const txns = data.filter(d=>d.category===cat);
  const bodyId = isIn?'sp-in-txn-body':'sp-txn-body';
  const headId = isIn?'sp-in-txn-head':'sp-txn-head';
  const titleId = isIn?'sp-in-txn-title':'sp-txn-title';
  const label = SP_IN_LABEL[cat]||(SP_CAT_ICON[cat]||'')+' '+cat;
  const total = txns.reduce((s,d)=>s+(isIn?d.amount:-d.amount),0);
  $(titleId).textContent = label+' — '+n2(total);

  // Sort
  let sorted = [...txns];
  const s = spSortTxn;
  sorted.sort((a,b)=>{
    if(s.col==='date')    return s.dir*(a.date.localeCompare(b.date));
    if(s.col==='amount')  return s.dir*(Math.abs(a.amount)-Math.abs(b.amount));
    if(s.col==='merchant')return s.dir*(a.merchant.localeCompare(b.merchant));
    return 0;
  });

  const arrow = col => spSortTxn.col===col?(spSortTxn.dir===-1?' ▼':' ▲'):'';
  const thStyle = 'cursor:pointer;user-select:none';

  $(headId).innerHTML = `
    <th style="${thStyle}" onclick="sortSpTxn('date')">Date${arrow('date')}</th>
    <th style="${thStyle}" onclick="sortSpTxn('merchant')">Merchant${arrow('merchant')}</th>
    <th style="text-align:right;${thStyle}" onclick="sortSpTxn('amount')">Amount${arrow('amount')}</th>`;

  $(bodyId).innerHTML = sorted.map(d=>`<tr>
    <td style="color:var(--text3);font-size:12px">${d.date}</td>
    <td>${escHtml(d.merchant)}</td>
    <td style="text-align:right;font-family:var(--mono);${isIn?'color:var(--green)':'color:var(--red)'}">${n2(Math.abs(d.amount))}</td>
  </tr>`).join('');
}

// ── SPENDING CSV IMPORT ───────────────────────────────────────────────

// Category mapping: bank label → internal label
const SP_CAT_MAP = {
  'Groceries':'Groceries',
  'Restaurants & takeaway':'Restaurants & Takeaway',
  'Restaurants & Takeaway':'Restaurants & Takeaway',
  'Other shopping':'Other Shopping',
  'Other Shopping':'Other Shopping',
  'Fuel':'Fuel',
  'Phone & internet':'Phone & Internet',
  'Phone & Internet':'Phone & Internet',
  'Clothing & accessories':'Clothing & Accessories',
  'Clothing & Accessories':'Clothing & Accessories',
  'Flights':'Flights',
  'Homeware':'Homeware & Home Improvements',
  'Home improvements':'Homeware & Home Improvements',
  'Home Improvements':'Homeware & Home Improvements',
  'Homeware & Home Improvements':'Homeware & Home Improvements',
  'Government':'Government',
  'Education':'Education',
  'Medical':'Medical',
  'Insurance':'Insurance',
  'Attractions & events':'Attractions & Events',
  'Attractions & Events':'Attractions & Events',
  'Cafe & coffee':'Cafe & Coffee',
  'Cafe & Coffee':'Cafe & Coffee',
  'Public transport':'Public Transport',
  'Public Transport':'Public Transport',
  'Fees':'Fees',
  'Parking & tolls':'Parking & Tolls',
  'Parking & Tolls':'Parking & Tolls',
  'Accommodation':'Accommodation',
  'Travel expenses':'Travel Expenses & Holidays',
  'Travel Expenses & Holidays':'Travel Expenses & Holidays',
  'Alcohol':'Alcohol',
  'Personal care':'Personal Care & Beauty',
  'Personal Care & Beauty':'Personal Care & Beauty',
  'Gym & fitness':'Gym & Fitness',
  'Gym & Fitness':'Gym & Fitness',
  'Electronics & technology':'Electronics & Technology',
  'Electronics & Technology':'Electronics & Technology',
  'Utilities':'Utilities',
  'Vehicle expenses':'Vehicle Expenses',
  'Vehicle Expenses':'Vehicle Expenses',
  'Services':'Services',
  'Donations':'Other Shopping',
  'Hobbies':'Other Shopping',
  'Gifts':'Other Shopping',
  'Refund':'__REFUND__',
  'Other income':'__OTHER_INCOME__',
  'Other Income':'__OTHER_INCOME__',
  'Internal transfers':'__TRANSFERS__',
  'Internal Transfers':'__TRANSFERS__',
};

function spDateToFY(dateStr){
  // Accepts YYYY-MM-DD or DD Mon YY or DD/MM/YYYY or DD/MM/YY
  let d = null;
  if(/^\d{4}-\d{2}-\d{2}$/.test(dateStr)){
    d = new Date(dateStr);
  } else if(/^\d{2} [A-Za-z]{3} \d{2,4}$/.test(dateStr)){
    d = new Date(dateStr.replace(/(\d{2}) ([A-Za-z]{3}) (\d{2})$/, (m,dd,mon,yy)=>`${dd} ${mon} 20${yy}`));
    if(isNaN(d)) d = new Date(dateStr);
  } else if(/^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(dateStr)){
    const [dd,mm,yy] = dateStr.split('/');
    const yyyy = yy.length===2 ? '20'+yy : yy;
    d = new Date(`${yyyy}-${mm.padStart(2,'0')}-${dd.padStart(2,'0')}`);
  } else {
    d = new Date(dateStr);
  }
  if(!d || isNaN(d)) return null;
  return d.getMonth() >= 6 ? d.getFullYear()+1 : d.getFullYear();
}

function spNormaliseDate(dateStr){
  // Returns YYYY-MM-DD.
  // new Date('05 Jan 2026') is LOCAL midnight; .toISOString() converts to UTC, which in
  // Brisbane (UTC+10) is the PREVIOUS day — every such row imported one day early, and 1 July
  // rows landed on 30 June (the wrong FY). localDateStr() reads the local calendar date.
  if(/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  if(/^\d{2} [A-Za-z]{3} \d{2}$/.test(dateStr)){
    const d = new Date(dateStr.replace(/(\d{2} [A-Za-z]{3} )(\d{2})$/, '$120$2'));
    if(!isNaN(d)) return localDateStr(d);
  }
  if(/^\d{2} [A-Za-z]{3} \d{4}$/.test(dateStr)){
    const d = new Date(dateStr);
    if(!isNaN(d)) return localDateStr(d);
  }
  if(/^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(dateStr)){
    let [p1,p2,yy] = dateStr.split('/');
    const yyyy = yy.length===2 ? '20'+yy : yy;
    let dd = p1, mm = p2;
    // If p2 > 12 it cannot be a month — must be MM/DD (US format): swap
    if(parseInt(p2,10) > 12){ dd = p2; mm = p1; }
    // Validate — if month still > 12 after swap, fall through to native parser
    if(parseInt(mm,10) > 12){
      const d = new Date(dateStr);
      return isNaN(d) ? null : localDateStr(d);
    }
    return `${yyyy}-${mm.padStart(2,'0')}-${dd.padStart(2,'0')}`;
  }
  const d = new Date(dateStr);
  return isNaN(d) ? null : localDateStr(d);
}

// Detect bank format and parse accordingly
// Returns array of {date, fy, amount, category, merchant, details} or null if unrecognised
function parseSpendingCSV(text){
  const lines = text.split(/\r?\n/).filter(l=>l.trim());
  if(lines.length < 2) return null;

  const hdr = lines[0].toLowerCase();
  const cols = lines[0].split(',').map(c=>c.trim().replace(/^"|"$/g,'').toLowerCase());

  // ── FORMAT A: Current bank (Date, Amount, Account Number, , Transaction Type, Transaction Details, Category, Merchant Name)
  if(cols.includes('transaction type') && cols.includes('transaction details') && cols.includes('category')){
    return parseFormatA(lines);
  }

  // ── FORMAT B: Generic (Date, Description/Merchant, Amount, Category?)
  if(cols.includes('date') && (cols.includes('description') || cols.includes('merchant') || cols.includes('details'))){
    return parseFormatGeneric(lines, cols);
  }

  // ── FORMAT C: Try generic with first 3 cols = date, description, amount
  if((cols[0]||'').includes('date') && (cols[2]||'').includes('amount') || (cols[1]||'').includes('amount')){
    return parseFormatGeneric(lines, cols);
  }

  // Last resort: try generic
  return parseFormatGeneric(lines, cols);
}

function parseFormatA(lines){
  // Date,Amount,Account Number,,Transaction Type,Transaction Details,Category,Merchant Name
  const results = [];
  for(let i=1; i<lines.length; i++){
    const parts = splitCSVLine(lines[i]);
    if(parts.length < 6) continue;
    const dateRaw = (parts[0]||'').trim();
    const amtRaw  = (parts[1]||'').trim();
    const catRaw  = (parts[6]||'').trim();
    const merch   = (parts[7]||'').trim() || (parts[5]||'').trim().slice(0,40);
    const details = (parts[5]||'').trim();
    const amt = parseFloat(amtRaw);
    if(!dateRaw || isNaN(amt)) continue;
    const date = spNormaliseDate(dateRaw);
    if(!date) continue;
    const fy = spDateToFY(date);
    if(!fy) continue;
    // Same fallback as parseFormatGeneric: an unrecognised category on a
    // positive-amount row must fall back to __OTHER_INCOME__, not
    // 'Other Shopping' — otherwise it still counts toward the Money In
    // total card (any amount>0, any category) but never appears in any
    // category breakdown (Money In list only shows __REFUND__/
    // __OTHER_INCOME__ rows), so it's silently uncategorised money.
    const category = SP_CAT_MAP[catRaw] || (amt>0 ? '__OTHER_INCOME__' : 'Other Shopping');
    results.push({date, fy, amount:amt, category, merchant:merch||details.slice(0,40), details});
  }
  return results;
}

function parseFormatGeneric(lines, cols){
  // Try to find date, amount, description/merchant, category columns
  const ci = name => {
    const idx = cols.findIndex(c=>c.includes(name));
    return idx >= 0 ? idx : -1;
  };
  const iDate   = ci('date');
  const iAmt    = cols.findIndex(c=>c.includes('amount') || c.includes('debit') || c.includes('credit'));
  const iMerch  = cols.findIndex(c=>c.includes('merchant') || c.includes('description') || c.includes('details') || c.includes('narration') || c.includes('narrative'));
  const iCat    = ci('categor');
  if(iDate<0 || iAmt<0) return null;

  const results = [];
  for(let i=1; i<lines.length; i++){
    const parts = splitCSVLine(lines[i]);
    const dateRaw = (parts[iDate]||'').trim();
    const amtRaw  = (parts[iAmt]||'').replace(/[$,]/g,'').trim();
    const merch   = iMerch>=0 ? (parts[iMerch]||'').trim() : dateRaw;
    const catRaw  = iCat>=0 ? (parts[iCat]||'').trim() : '';
    const amt = parseFloat(amtRaw);
    if(!dateRaw || isNaN(amt) || amt===0) continue;
    const date = spNormaliseDate(dateRaw);
    if(!date) continue;
    const fy = spDateToFY(date);
    if(!fy) continue;
    const category = SP_CAT_MAP[catRaw] || (amt>0 ? '__OTHER_INCOME__' : 'Other Shopping');
    results.push({date, fy, amount:amt, category, merchant:merch.slice(0,60), details:merch});
  }
  return results;
}

function splitCSVLine(line){
  // Handles quoted fields with commas inside
  const result = [];
  let cur = '', inQ = false;
  for(let i=0; i<line.length; i++){
    const ch = line[i];
    if(ch==='"'){ inQ=!inQ; }
    else if(ch===',' && !inQ){ result.push(cur); cur=''; }
    else { cur+=ch; }
  }
  result.push(cur);
  return result;
}

function isDupSpend(rec, existing){
  return existing.some(e=>
    e.date === rec.date &&
    Math.abs(e.amount - rec.amount) < 0.01 &&
    e.merchant.slice(0,20) === rec.merchant.slice(0,20)
  );
}

function importSpendingCSV(input){
  const file = input.files[0];
  if(!file) return;
  const status = $('sp-import-status');
  status.style.display='';
  status.style.color='var(--text3)';
  status.textContent = 'Reading '+file.name+'…';

  const reader = new FileReader();
  reader.onload = e => {
    const text = e.target.result;
    const parsed = parseSpendingCSV(text);
    if(!parsed || parsed.length===0){
      status.style.color='var(--red)';
      status.textContent = '✗ Could not parse CSV — check format. Expected columns: Date, Amount, Category, Merchant/Description.';
      input.value='';
      return;
    }
    // Dedup against existing
    let added=0, skipped=0;
    for(const rec of parsed){
      if(isDupSpend(rec, spendingData)){ skipped++; }
      else { spendingData.push(rec); added++; }
    }
    saveSpending();
    // Update FY to show the imported data's FY
    const fys = [...new Set(spendingData.map(d=>d.fy))].filter(f=>f!=null).sort((a,b)=>b-a);
    spFY = fys[fys.length-1]; spPeriod = 'fy';
    spCatFilter=null; spInCatFilter=null;
    renderSpFYBar();
    renderSpending();
    status.style.color='var(--green)';
    status.textContent = `✓ Imported ${added} transactions from ${file.name}${skipped?' ('+skipped+' duplicates skipped)':''}`;
    input.value='';
  };
  reader.readAsText(file);
}

function clearSpendingData(){
  if(!confirm('Delete ALL spending data? This cannot be undone.')) return;
  spendingData=[];
  localStorage.removeItem('pt_spending');
  spFY=null; spCatFilter=null; spInCatFilter=null;
  renderSpFYBar(); renderSpending();
  notify('Spending data cleared.','ok');
}


// ── All transactions (flat ledger, every row in the selected period) ───
function renderSpAllTxns(data){
  const s = spSortAll;
  const hasCard = spendingData.some(d => d.card);
  const lbl = d => d.category === '__TRANSFERS__' ? 'Card payment' : (SP_IN_LABEL[d.category] || d.category);
  const rows = [...data].sort((a,b)=>{
    if(s.col==='date')     return s.dir*a.date.localeCompare(b.date);
    if(s.col==='amount')   return s.dir*(Math.abs(a.amount)-Math.abs(b.amount));
    if(s.col==='merchant') return s.dir*a.merchant.localeCompare(b.merchant);
    if(s.col==='category') return s.dir*lbl(a).localeCompare(lbl(b));
    if(s.col==='card')     return s.dir*(a.card||'').localeCompare(b.card||'');
    return 0;
  });
  const out = rows.filter(d=>d.amount<0&&!SP_MONEY_IN.has(d.category)&&!SP_EXCLUDE.has(d.category)).reduce((t,d)=>t-d.amount,0);
  const inn = rows.filter(d=>d.amount>0&&!SP_EXCLUDE.has(d.category)).reduce((t,d)=>t+d.amount,0);
  const hasTransfers = rows.some(d=>SP_EXCLUDE.has(d.category));
  $('sp-all-total').textContent = `${rows.length} transactions · Out ${n2(out)} · In ${n2(inn)}${hasTransfers?' (excl. card payments)':''}`;

  const arrow = col => s.col===col ? (s.dir===-1?' ▼':' ▲') : '';
  const th = (col, label, right) => `<th style="cursor:pointer;user-select:none;${right?'text-align:right;':''}" onclick="sortSpAll('${col}')">${label}${arrow(col)}</th>`;
  $('sp-all-head').innerHTML = th('date','Date') + th('merchant','Merchant') + th('category','Category')
    + (hasCard ? th('card','Card') : '') + th('amount','Amount',true);

  const shown = rows.slice(0, spAllLimit);
  $('sp-all-body').innerHTML = shown.length ? shown.map(d=>{
    const xfer = SP_EXCLUDE.has(d.category);
    const col = xfer ? 'var(--text3)' : (d.amount < 0 ? 'var(--red)' : 'var(--green)');
    return `<tr${xfer?' style="opacity:.6"':''}>
      <td style="color:var(--text3);font-size:12px;white-space:nowrap">${d.date}</td>
      <td>${escHtml(d.merchant)}</td>
      <td style="font-size:12px;color:var(--text2)">${SP_CAT_ICON[lbl(d)]||''} ${escHtml(lbl(d))}</td>
      ${hasCard ? `<td style="font-size:12px;color:var(--text3)">${escHtml(d.card||'')}</td>` : ''}
      <td style="text-align:right;font-family:var(--mono);color:${col};white-space:nowrap">${d.amount<0?'−':'+'}${n2(Math.abs(d.amount))}</td>
    </tr>`;
  }).join('') : `<tr><td colspan="${hasCard?5:4}" style="color:var(--text3);text-align:center;padding:16px">No transactions in ${escHtml(spPeriodLabel())}</td></tr>`;

  const more = rows.length - shown.length;
  $('sp-all-more').innerHTML = more > 0
    ? `<button class="btn" onclick="spAllLimit+=500;renderSpending()" style="font-size:11px;padding:4px 12px">Show more (${more} remaining)</button>` : '';
}

function sortSpAll(col){
  if(spSortAll.col===col) spSortAll.dir*=-1;
  else { spSortAll.col=col; spSortAll.dir = (col==='date'||col==='amount') ? -1 : 1; }
  renderSpending();
}

function sortSpTxn(col){
  if(spSortTxn.col===col) spSortTxn.dir*=-1;
  else { spSortTxn.col=col; spSortTxn.dir = col==='date'?-1:(col==='amount'?-1:1); }
  renderSpending();
}


// ── Income (bank alerts only) and net savings rate ─────────────────────
// Income = pay + other credits that arrived as bank alert emails. Alerts only exist from the first
// one onwards, so spend is counted from that same date; otherwise months with card spend but no
// income data would drag the savings rate down.
function spIsAlertIncome(d){
  return d.src === 'bank-alert' && d.amount > 0 && (d.category === '__PAY__' || d.category === '__OTHER_INCOME__');
}
function spBankStart(){
  let m = '';
  for(const d of spendingData) if(d.src === 'bank-alert' && (!m || d.date < m)) m = d.date;
  return m;
}
let spIncomeGroups = {};   // who -> {who, label, rows, total, since}; rebuilt on every render, read by the badge popup

// Match an alert's person name ("Lumia") to one of the app's own owner keys, or '' if it isn't one.
function spPersonKey(person){
  if(!person || typeof getAllPersons !== 'function') return '';
  const p = String(person).toLowerCase();
  return getAllPersons().find(k => String(k).toLowerCase() === p
    || (typeof getPersonLabel === 'function' && String(getPersonLabel(k)).toLowerCase() === p)) || '';
}

// Same pill as the Holdings table's Owner column. --bc feeds the hover glow in app.css.
function spOwnerBadge(who, label){
  const known = who !== 'other' && typeof getPersonColour === 'function';
  const col = known ? getPersonColour(who) : 'var(--text2)';
  const bg  = known && typeof getPersonColourAlpha === 'function' ? getPersonColourAlpha(who, '22') : 'rgba(255,255,255,.06)';
  const open = `showIncomePopup('${who}')`;
  return `<span class="sp-ob" role="button" tabindex="0" title="Click to see transactions" onclick="${open}" `
    + `onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();${open}}" `
    + `style="--bc:${col};font-size:10px;padding:0 5px;border-radius:10px;background:${bg};color:${col}">${escHtml(label)}</span>`;
}

// Click a badge: list the income behind that number (same period and start date as the card, so totals agree).
// Clicking the same badge again, or ✕, closes it — same behaviour as the Biggest Movers popup.
function showIncomePopup(who){
  const id = 'sp-income-' + who;
  if(document.getElementById(id)){ closeHudPopup(id); return; }
  const g = spIncomeGroups[who];
  if(!g) return;
  const fmt2 = n => '$' + n.toLocaleString('en-AU', {minimumFractionDigits:2, maximumFractionDigits:2});
  const rows = g.rows.slice().sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0);   // newest first
  const body = rows.map(d => {
    const when = new Date(d.date + 'T00:00:00').toLocaleDateString('en-AU', {day:'numeric', month:'short', year:'numeric'});
    return `<tr>
      <td style="padding:6px 12px 6px 0;color:var(--text3);font-family:var(--mono);white-space:nowrap">${when}</td>
      <td style="padding:6px 12px 6px 0">${escHtml(d.merchant)}<span style="margin-left:6px;font-size:10px;color:var(--text3)">${d.category === '__PAY__' ? 'Pay' : 'Credit'}</span></td>
      <td class="pos" style="padding:6px 0;text-align:right;font-family:var(--mono);font-weight:600;white-space:nowrap">+${fmt2(d.amount)}</td>
    </tr>`;
  }).join('');
  const closeBtn = `<button onclick="closeHudPopup('${id}')" style="background:none;border:none;color:var(--text3);cursor:pointer;font-size:22px;line-height:1">✕</button>`;
  openHudPopup(id, `
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">
      <div style="font-size:18px;font-weight:700;color:var(--text)">Income — ${escHtml(g.label)}</div>
      ${closeBtn}
    </div>
    <div style="font-size:13px;color:var(--text3);margin-bottom:10px;font-family:var(--mono)">${escHtml(g.since)} · ${rows.length} transaction${rows.length === 1 ? '' : 's'} · ${fmt2(g.total)}</div>
    <div style="max-height:60vh;overflow:auto"><table style="width:100%;border-collapse:collapse;font-size:14px">${body}</table></div>
  `, {width:'520px', fontSize:'14px'});
}

function spIncomeCards(data){
  const start = spBankStart();
  if(!start) return [];                                   // no alerts synced yet: no extra cards
  const fmt0 = n => '$' + Math.round(n).toLocaleString('en-AU');
  spIncomeGroups = {};
  const none = why => [
    {l:'Income (bank alerts)', v:'—', s:'pos', sub:why, tint:'var(--cat-income)'},
    {l:'Net Savings Rate',     v:'—', s:'pos', sub:why, tint:'var(--asset-teal)'},
  ];
  if(spCard) return none('Choose all cards to see this');

  const win = data.filter(d => d.date >= start);
  const incRows = win.filter(spIsAlertIncome);
  if(!incRows.length) return none('No alert income in this period');

  const income = incRows.reduce((s,d) => s + d.amount, 0);
  const out = win.filter(d=>d.amount<0&&!SP_MONEY_IN.has(d.category)&&!SP_EXCLUDE.has(d.category))
                 .reduce((s,d) => s - d.amount, 0);
  const offsets = win.filter(d=>d.amount>0&&!SP_EXCLUDE.has(d.category)&&!spIsAlertIncome(d))
                     .reduce((s,d) => s + d.amount, 0);          // refunds etc. reduce net spend
  const netSpend = out - offsets;
  const saved = income - netSpend;
  const rate = saved / income;

  // One group per owner (matched to the app's own persons), plus "Other" for credits with no owner.
  const persons = typeof getAllPersons === 'function' ? getAllPersons().map(k => String(k).replace(/[^A-Za-z0-9_-]/g, '')) : [];
  const groups = {};
  incRows.forEach(d => {
    const key = spPersonKey(d.person);
    const who = key ? String(key).replace(/[^A-Za-z0-9_-]/g, '') : 'other';
    const label = key ? (typeof getPersonLabel === 'function' ? getPersonLabel(key) : key) : 'Other';
    const g = groups[who] || (groups[who] = {who, label, rows: [], total: 0});
    g.rows.push(d); g.total += d.amount;
  });
  const rank = w => w === 'other' ? 999 : (persons.indexOf(w) < 0 ? 500 : persons.indexOf(w));
  const order = Object.keys(groups).sort((x, y) => rank(x) - rank(y));
  const split = '<div style="display:flex;flex-wrap:wrap;gap:5px 10px;margin-top:6px">' + order.map(w =>
    `<span style="display:inline-flex;align-items:center;gap:5px;white-space:nowrap">${spOwnerBadge(w, groups[w].label)}`
    + `<span style="color:var(--text2)">${fmt0(groups[w].total)}</span></span>`).join('') + '</div>';
  const earliest = data.reduce((m, d) => (!m || d.date < m) ? d.date : m, '');
  const since = earliest && earliest < start
    ? 'since ' + new Date(start + 'T00:00:00').toLocaleDateString('en-AU', {day:'numeric', month:'short'}) : 'from bank alerts';

  const money = n => (n < 0 ? '-' : '') + '$' + Math.round(Math.abs(n)).toLocaleString('en-AU');
  const sign = saved >= 0 ? 'pos' : 'neg';          // .pos / .neg are the app's green / red

  order.forEach(w => { groups[w].since = since; });
  spIncomeGroups = groups;

  return [
    {l:'Income (bank alerts)', v:fmt0(income), s:'pos', sub:since + split, tint:'var(--cat-income)'},
    {l:'Net Savings Rate',
     v:(rate*100).toFixed(1) + '% <span style="font-size:.72em">(' + money(saved) + ')</span>',
     s:sign, subCls:sign, cls:'sp-save-' + sign,      // sp-save-* tint lives in app.css, like .pfc-pos / .pfc-neg
     sub:fmt0(income) + ' in − ' + fmt0(netSpend) + ' net spend',
     tint:saved >= 0 ? 'var(--green)' : 'var(--red)'},
  ];
}

// ── BANK ALERT SYNC (Qudos alert emails → Gmail → Apps Script → Worker → here) ──
// Rules: first match wins, tested against the alert's payer/payee name.
// dir 'out' = money leaving the account, 'in' = money arriving. Edit freely:
//   __BANK_TRANSFER__ = card repayment (greyed, not counted as spending)
//   __PAY__           = pay / salary
// Anything unmatched falls back to: credit → Other Income, debit → "Direct Debits".
const SP_BANK_RULES = [
  { match: /LATITUDE/i,         dir: 'out', category: '__BANK_TRANSFER__' },
  { match: /^NAB\b/i,           dir: 'out', category: '__BANK_TRANSFER__' },
  { match: /SUNSTATE AIRLINE/i, dir: 'in',  category: '__PAY__' },
  { match: /^CMB\b/i,           dir: 'in',  category: '__PAY__' },
];

const BANK_LAST_KEY = 'pt_bank_last';   // ms timestamp of the last successful sync (UI-only)
let bankSyncBusy = false;

// Uses the same Worker URL (Settings) and sync token as the Odoo sync, so there is nothing new to enter.
function bankBase(){
  const u = (typeof getWorkerURL === 'function' ? getWorkerURL() : localStorage.getItem('cf_worker_url')) || '';
  return u.replace(/\/+$/, '');
}

function spBankClassify(it){
  const name = it.counterparty || '';
  for(const r of SP_BANK_RULES){
    if(r.dir === it.direction && r.match.test(name)) return r.category;
  }
  // Fall back to what the Apps Script decided from its own rules
  if(it.direction === 'in'  && it.category === 'pay')            return '__PAY__';
  if(it.direction === 'out' && it.category === 'card-repayment') return '__BANK_TRANSFER__';
  return it.direction === 'in' ? '__OTHER_INCOME__' : 'Direct Debits';
}

function spBankRow(it){
  const amt = Math.abs(Number(it.amount));
  const who = it.person ? ' (' + it.person + ')' : '';
  const row = {
    date: it.date,
    fy: spDateToFY(it.date),
    amount: it.direction === 'in' ? amt : -amt,
    category: spBankClassify(it),
    merchant: it.counterparty || 'Bank alert',
    details: (it.kind === 'direct-credit' ? 'Direct credit' : 'Direct debit') + ' · bank alert' + who,
    bankId: it.id,
    src: 'bank-alert'
  };
  if(it.person) row.person = it.person;
  return row;
}

// Adds new alerts and re-applies the rules to ones already stored (so editing
// SP_BANK_RULES and syncing again fixes old rows). Never touches non-alert rows.
function spMergeBankRows(items){
  const byId = new Map();
  spendingData.forEach((d, i) => { if(d.bankId) byId.set(d.bankId, i); });
  let added = 0, updated = 0, skipped = 0, unrecognised = 0;
  for(const it of items){
    if(!it || !it.id || !it.date){ skipped++; continue; }
    if(it.kind === 'unrecognised' || (it.direction !== 'in' && it.direction !== 'out')){ unrecognised++; continue; }
    const amt = Number(it.amount);
    if(!(amt > 0)){ skipped++; continue; }
    const row = spBankRow(it);
    if(row.fy == null){ skipped++; continue; }
    const i = byId.get(it.id);
    if(i == null){ spendingData.push(row); added++; continue; }
    const old = spendingData[i];
    if(old.category !== row.category || Math.abs(old.amount - row.amount) > 0.005
       || old.merchant !== row.merchant || old.date !== row.date || old.person !== row.person){
      spendingData[i] = row; updated++;
    }
  }
  return {added, updated, skipped, unrecognised};
}

async function syncBankAlerts(manual){
  if(bankSyncBusy) return;
  const status = $('sp-import-status');
  const say = (msg, color) => { if(status){ status.style.display=''; status.style.color=color; status.textContent=msg; } };

  const base = bankBase();
  if(!base){ if(manual) say('✗ Set your Cloudflare Worker URL in Settings first.', 'var(--red)'); return; }
  let token = localStorage.getItem('pt_odoo_token') || '';
  if(!token){
    if(!manual) return;                    // never pop a prompt unless the user asked
    if(typeof odooSetToken !== 'function' || !odooSetToken()) return;
    token = localStorage.getItem('pt_odoo_token') || '';
  }
  const last = Number(localStorage.getItem(BANK_LAST_KEY) || 0);
  if(!manual && Date.now() - last < 10*60*1000) return;   // at most every 10 minutes in the background

  bankSyncBusy = true;
  try{
    if(manual) say('Syncing bank alerts…', 'var(--text3)');
    const r = await fetch(`${base}/?bankTxns=1&key=${encodeURIComponent(token)}`);
    let j = null;
    try{ j = await r.json(); }catch(e){}
    if(r.status === 401){ if(manual) say('✗ Sync token rejected — re-enter it with SYNC ODOO.', 'var(--red)'); return; }
    if(!r.ok || !j || !j.ok) throw new Error((j && j.error) || ('HTTP ' + r.status));

    if(!spLoaded) loadSpending();          // never save before the stored data has been read
    const res = spMergeBankRows(j.rows || []);
    localStorage.setItem(BANK_LAST_KEY, String(Date.now()));
    if(res.added || res.updated){
      saveSpending();
      if(spInited){ renderSpFYBar(); renderSpending(); }
    }
    const parts = [];
    if(res.added) parts.push(res.added + ' new');
    if(res.updated) parts.push(res.updated + ' updated');
    if(res.unrecognised) parts.push(res.unrecognised + ' alert' + (res.unrecognised>1?'s':'') + ' in an unrecognised format skipped');
    if(manual || res.added || res.updated){
      const msg = parts.length ? '✓ Bank alerts: ' + parts.join(', ') : '✓ Bank alerts: up to date';
      say(msg, 'var(--green)');
      if(res.added || res.updated) notify(msg, 'ok');
    }
  }catch(e){
    if(manual) say('✗ Bank sync failed: ' + e.message, 'var(--red)');
    else console.warn('Bank alert sync failed:', e);
  }finally{
    bankSyncBusy = false;
  }
}

// Sync again whenever the app comes back to the foreground (iOS PWA)
document.addEventListener('visibilitychange', () => { if(!document.hidden) syncBankAlerts(false); });


// ── BACKUP & RESTORE ──────────────────────────────────────────────────

const BACKUP_VERSION = 1;
let _pendingRestore = null;