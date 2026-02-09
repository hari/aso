// ASO Keyword Miner — Cloudflare Worker
// Proxies Apple suggest/search + Google Play APIs, serves the mining UI

const UA = [
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15',
  'iTunes/12.13 (Macintosh; OS X 14.5)',
  'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15',
];

function ua() {
  return UA[Math.floor(Math.random() * UA.length)];
}

const STORE_FRONTS: Record<string, string> = {
  us: '143441-1,29', gb: '143444-1,29', ca: '143455-6,29',
  au: '143460-27,29', in: '143467-2,29', de: '143443-4,29',
  fr: '143442-3,29', jp: '143462-9,29',
};

function parseHints(raw: string): string[] {
  try {
    const j = JSON.parse(raw);
    if (j.hints) return j.hints.map((h: { term?: string }) => h.term || '').filter(Boolean);
    if (Array.isArray(j)) return j.map(String);
    return [];
  } catch {
    const out: string[] = [];
    const re = /<key>term<\/key>\s*<string>([^<]+)<\/string>/g;
    let m;
    while ((m = re.exec(raw))) out.push(m[1]);
    if (out.length === 0) {
      const re2 = /<string>([^<]{2,50})<\/string>/g;
      while ((m = re2.exec(raw))) out.push(m[1]);
    }
    return out;
  }
}

export default {
  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);

    if (url.pathname === '/favicon.ico') {
      return new Response(null, { status: 204 });
    }

    // Apple autocomplete suggestions
    if (url.pathname === '/api/suggest') {
      const term = url.searchParams.get('term');
      const cc = url.searchParams.get('country') || 'us';
      if (!term) return Response.json({ suggestions: [] });
      try {
        const sf = STORE_FRONTS[cc] || STORE_FRONTS.us;
        const r = await fetch(
          'https://search.itunes.apple.com/WebObjects/MZSearchHints.woa/wa/hints?term=' + encodeURIComponent(term) + '&media=software',
          { headers: { 'User-Agent': ua(), 'X-Apple-Store-Front': sf } }
        );
        if (!r.ok) return Response.json({ suggestions: [], status: r.status });
        return Response.json({ suggestions: parseHints(await r.text()) });
      } catch (e) {
        return Response.json({ suggestions: [], error: String(e) }, { status: 502 });
      }
    }

    // iTunes search API
    if (url.pathname === '/api/search') {
      const term = url.searchParams.get('term');
      if (!term) return Response.json({ resultCount: 0, results: [] });
      const cc = url.searchParams.get('country') || 'us';
      const lim = url.searchParams.get('limit') || '25';
      try {
        const r = await fetch(
          'https://itunes.apple.com/search?media=software&term=' + encodeURIComponent(term) + '&country=' + cc + '&limit=' + lim,
          { headers: { 'User-Agent': ua() } }
        );
        if (!r.ok) return Response.json({ resultCount: 0, results: [], status: r.status }, { status: r.status });
        return new Response(r.body, { headers: { 'Content-Type': 'application/json' } });
      } catch (e) {
        return Response.json({ resultCount: 0, results: [], error: String(e) }, { status: 502 });
      }
    }

    // Google suggest cross-reference (checks if keyword has general search volume)
    if (url.pathname === '/api/gplay') {
      const term = url.searchParams.get('term');
      if (!term) return Response.json({ suggestions: [] });
      try {
        const r = await fetch(
          'https://suggestqueries.google.com/complete/search?client=firefox&q=' + encodeURIComponent(term + ' app'),
          { headers: { 'User-Agent': ua() } }
        );
        if (!r.ok) return Response.json({ suggestions: [] });
        const data = await r.json() as [string, string[]];
        return Response.json({ suggestions: data[1] || [] });
      } catch {
        return Response.json({ suggestions: [] });
      }
    }

    return new Response(HTML, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  },
};

// ─── UI ────────────────────────────────────────────────────────────────────────

const HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark">
<title>ASO Keyword Miner</title>
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{background:#0d1117;color:#c9d1d9;font-family:-apple-system,'Segoe UI',sans-serif;font-size:14px}
#app{max-width:1200px;margin:0 auto;padding:20px}
h1{font-size:20px;color:#58a6ff;font-weight:600}
.sub{color:#8b949e;font-size:12px;margin-top:4px}
.ctrl{display:flex;gap:8px;margin-top:16px;flex-wrap:wrap;align-items:center}
input,select{background:#0d1117;border:1px solid #30363d;color:#c9d1d9;padding:8px 12px;border-radius:6px;font-size:13px}
input:focus,select:focus{outline:none;border-color:#58a6ff}
input{flex:1;min-width:200px}
.btn{background:#238636;color:#fff;border:none;padding:8px 20px;border-radius:6px;cursor:pointer;font-size:13px;font-weight:500}
.btn:hover{background:#2ea043}
.btn.stop{background:#da3633}
.btn.stop:hover{background:#f85149}
.sec{background:transparent;border:1px solid #30363d;color:#c9d1d9;padding:8px 16px;border-radius:6px;cursor:pointer;font-size:13px}
.sec:hover{border-color:#58a6ff}
.sec.warn{border-color:#da3633;color:#f85149}
.sec.warn:hover{background:#da363320}
.stats{display:flex;gap:28px;margin-top:20px;padding:16px 0;border-bottom:1px solid #21262d;flex-wrap:wrap}
.stats>div{min-width:65px}
.stats small{color:#8b949e;font-size:11px;text-transform:uppercase;letter-spacing:.5px}
.stats>div>div{font-size:24px;font-weight:600;font-variant-numeric:tabular-nums}
.gs>div{color:#bc8cff}
#cur{font-size:12px;color:#8b949e;margin-top:6px;font-family:'SF Mono',monospace}
.log{margin-top:10px;padding:8px 12px;background:#161b22;border:1px solid #21262d;border-radius:6px;height:80px;overflow-y:auto;font-size:12px;font-family:'SF Mono','Fira Code',monospace}
.log div{padding:1px 0}
.ts{color:#484f58}
.log b{color:#58a6ff;font-weight:500}
.gm{color:#bc8cff;font-weight:700}
.err{color:#f85149}
.bo{color:#d29922}
.bar{display:flex;justify-content:space-between;align-items:center;margin-top:16px}
.tabs{display:flex;gap:0}
.tab{background:none;border:none;color:#8b949e;padding:8px 16px;cursor:pointer;font-size:13px;border-bottom:2px solid transparent}
.tab.on{color:#c9d1d9;border-bottom-color:#58a6ff}
.tab:hover{color:#c9d1d9}
#cnt{color:#8b949e;font-size:11px}
.tw{margin-top:4px;overflow-x:auto}
table{width:100%;border-collapse:collapse}
th{text-align:left;padding:10px 8px;font-size:11px;text-transform:uppercase;letter-spacing:.5px;color:#8b949e;border-bottom:1px solid #21262d;cursor:pointer;user-select:none;white-space:nowrap}
th:hover{color:#c9d1d9}
th.sorted{color:#58a6ff}
td{padding:8px;border-bottom:1px solid #161b22;font-size:13px;white-space:nowrap}
tr:hover{background:#161b22}
tr.sel{background:#1c2333}
.lo{color:#3fb950}.md{color:#d29922}.hi{color:#f85149}
.gem{background:#bc8cff;color:#0d1117;padding:2px 8px;border-radius:10px;font-size:10px;font-weight:700}
.xstore{background:#238636;color:#fff;padding:2px 6px;border-radius:10px;font-size:10px;font-weight:600;margin-left:4px}
.empty{text-align:center;padding:60px 0;color:#484f58}
.detail{margin-top:12px;padding:16px;background:#161b22;border:1px solid #21262d;border-radius:6px;display:none}
.detail h3{font-size:14px;color:#58a6ff;margin-bottom:8px}
.detail-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:8px}
.detail-grid div{font-size:12px}
.detail-grid small{color:#8b949e}
.saved{color:#3fb950;font-size:11px;opacity:0;transition:opacity .3s}
.saved.show{opacity:1}
</style>
</head>
<body>
<div id="app">
  <h1>ASO Keyword Miner</h1>
  <p class="sub">Discover low-competition App Store keywords. Client-side mining proxied through Cloudflare Workers.</p>

  <div class="ctrl">
    <input id="seeds" type="text" placeholder="Extra seeds, comma-separated (optional)">
    <select id="cc">
      <option value="us">US</option><option value="gb">UK</option><option value="ca">CA</option>
      <option value="au">AU</option><option value="in">IN</option><option value="de">DE</option>
      <option value="fr">FR</option><option value="jp">JP</option>
    </select>
    <select id="spd">
      <option value="1500">Normal</option><option value="2500">Careful</option><option value="800">Fast</option>
    </select>
    <button class="btn" id="go" onclick="toggle()">Start Mining</button>
    <button class="sec" onclick="doExport('csv')">CSV</button>
    <button class="sec" onclick="doExport('jsonl')">JSONL</button>
    <button class="sec warn" onclick="doReset()">Reset</button>
    <span class="saved" id="sv">Saved</span>
  </div>

  <div class="stats">
    <div><small>Queue</small><div id="sQ">0</div></div>
    <div><small>Processed</small><div id="sD">0</div></div>
    <div><small>Keywords</small><div id="sK">0</div></div>
    <div class="gs"><small>Gems</small><div id="sG">0</div></div>
    <div><small>Speed</small><div id="sS">&mdash;</div></div>
    <div><small>Elapsed</small><div id="sE">&mdash;</div></div>
  </div>
  <div id="cur">Ready</div>

  <div class="log" id="log"></div>

  <div class="detail" id="det"></div>

  <div class="bar">
    <div class="tabs">
      <button class="tab" id="tA" onclick="setTab('all')">All</button>
      <button class="tab on" id="tL" onclick="setTab('long')">Long-tail (3+w)</button>
      <button class="tab" id="tG" onclick="setTab('gems')">Gems</button>
    </div>
    <input id="flt" type="text" placeholder="Filter keywords..." oninput="renderTbl()" style="flex:0;min-width:160px;padding:4px 8px;font-size:12px">
    <small id="cnt"></small>
  </div>

  <div class="tw">
    <table>
      <thead><tr>
        <th onclick="doSort('keyword')" id="h_keyword">Keyword</th>
        <th onclick="doSort('wordCount')" id="h_wordCount">Words</th>
        <th onclick="doSort('difficulty')" id="h_difficulty">Difficulty</th>
        <th onclick="doSort('potential')" id="h_potential">Potential</th>
        <th onclick="doSort('resultCount')" id="h_resultCount">Results</th>
        <th onclick="doSort('topApp')" id="h_topApp">Top App</th>
        <th onclick="doSort('topAppRatings')" id="h_topAppRatings">Ratings</th>
        <th>Gem</th>
      </tr></thead>
      <tbody id="tb"></tbody>
    </table>
  </div>
  <p class="empty" id="emp">Hit &ldquo;Start Mining&rdquo; to begin discovering keywords</p>
</div>

<script>
// === State ===
var Q=[], seen=new Set(), KW=new Map(), run=false, ct='long';
var sf='potential', sd=-1, t0=null, nd=0;
var errStreak=0, gpCache={};

var SUFFIXES=['app','free','pro','ai','maker','tracker','best','easy','game','online','tool','manager','planner','editor','viewer',
  'for beginners','for kids','for students','for couples','for women','for seniors','for teens',
  'without ads','without internet','without subscription',
  'with friends','with photos','with voice',
  'no login','no wifi','no ads',
  'offline','simple','daily','weekly','monthly',
  '2026','new','lite','premium','plus',
  'reminder','scanner','converter','generator','organizer','calculator','simulator','finder','checker'];
var PREFIXES=['best','top','free','easy','simple','my','daily','quick','smart','super','mini','tiny','fast','auto','instant'];

// === Helpers ===
function N(v,lo,hi){return Math.max(0,Math.min(1,(v-lo)/(hi-lo)))}

function enq(p){
  p=p.toLowerCase().trim().replace(/[^a-z0-9 ]/g,'');
  if(p.length<1||p.length>40||seen.has(p)||Q.indexOf(p)>=0)return;
  Q.push(p);
}

function log(m){
  var el=document.getElementById('log');
  var d=document.createElement('div');
  d.innerHTML='<span class="ts">'+new Date().toLocaleTimeString()+'</span> '+m;
  el.appendChild(d);el.scrollTop=el.scrollHeight;
  while(el.children.length>150)el.removeChild(el.firstChild);
}

function esc(s){var d=document.createElement('div');d.textContent=s||'';return d.innerHTML}

function fmtTime(ms){
  var s=Math.floor(ms/1000);
  var m=Math.floor(s/60);s=s%60;
  var h=Math.floor(m/60);m=m%60;
  if(h>0)return h+'h '+m+'m';
  if(m>0)return m+'m '+s+'s';
  return s+'s';
}

// === Persistence ===
var saveTimer=null;
function save(){
  if(saveTimer)return;
  saveTimer=setTimeout(function(){
    saveTimer=null;
    try{
      var data={
        kw:Array.from(KW.entries()),
        q:Q.slice(0,5000),
        seen:Array.from(seen).slice(0,20000),
        nd:nd,t0:t0,cc:document.getElementById('cc').value
      };
      localStorage.setItem('aso_state',JSON.stringify(data));
      var el=document.getElementById('sv');
      el.className='saved show';
      setTimeout(function(){el.className='saved'},1500);
    }catch(e){}
  },2000);
}

function load(){
  try{
    var raw=localStorage.getItem('aso_state');
    if(!raw)return false;
    var data=JSON.parse(raw);
    if(data.kw){data.kw.forEach(function(e){KW.set(e[0],e[1])})}
    if(data.q){Q=data.q}
    if(data.seen){seen=new Set(data.seen)}
    if(data.nd){nd=data.nd}
    if(data.t0){t0=data.t0}
    if(data.cc){document.getElementById('cc').value=data.cc}
    log('Restored '+KW.size+' keywords, '+Q.length+' in queue');
    ui();
    return KW.size>0||Q.length>0;
  }catch(e){return false}
}

function doReset(){
  if(!confirm('Clear all mined data and start fresh?'))return;
  run=false;Q=[];seen=new Set();KW=new Map();nd=0;t0=null;errStreak=0;gpCache={};
  localStorage.removeItem('aso_state');
  document.getElementById('go').textContent='Start Mining';
  document.getElementById('go').className='btn';
  document.getElementById('cur').textContent='Ready';
  document.getElementById('det').style.display='none';
  log('State cleared.');
  ui();
}

// === API ===
function sug(term){
  var cc=document.getElementById('cc').value;
  return fetch('/api/suggest?term='+encodeURIComponent(term)+'&country='+cc)
    .then(function(r){if(!r.ok)throw new Error(r.status);return r.json()})
    .then(function(d){errStreak=0;return d.suggestions||[]})
    .catch(function(e){return[]});
}

function srch(term){
  var cc=document.getElementById('cc').value;
  return fetch('/api/search?term='+encodeURIComponent(term)+'&country='+cc+'&limit=50')
    .then(function(r){
      if(r.status===429){errStreak++;throw new Error('429')}
      if(!r.ok)throw new Error(r.status);
      errStreak=0;return r.json();
    })
    .catch(function(e){
      if(String(e).indexOf('429')>=0)log('<span class="err">Rate limited (429)</span>');
      return null;
    });
}

function gplay(term){
  if(gpCache[term]!==undefined)return Promise.resolve(gpCache[term]);
  return fetch('/api/gplay?term='+encodeURIComponent(term))
    .then(function(r){return r.json()})
    .then(function(d){
      var found=(d.suggestions||[]).some(function(s){return s.toLowerCase().indexOf(term.toLowerCase())>=0});
      gpCache[term]=found;return found;
    })
    .catch(function(){gpCache[term]=false;return false});
}

// === Scoring ===
function score(kw,data,crossStore){
  var res=data.results||[];
  var rc=data.resultCount||res.length;
  var top=res[0];
  var tr=top?(top.userRatingCount||0):0;
  var t10=res.slice(0,10);
  var nm=0;
  for(var i=0;i<t10.length;i++){if(t10[i].trackName.toLowerCase().indexOf(kw.toLowerCase())>=0)nm++}
  var nmr=t10.length>0?nm/t10.length:0;
  var t5=res.slice(0,5);
  var arS=0;for(var i=0;i<t5.length;i++)arS+=(t5[i].averageUserRating||0);
  var ar=t5.length>0?arS/t5.length:0;
  var cats={};for(var i=0;i<t10.length;i++){var c=t10[i].primaryGenreName;if(c)cats[c]=1}
  var cs=Object.keys(cats).length;

  // Vulnerability check: top app has <1000 ratings AND <4.0 stars
  var vulnerable=top&&tr<1000&&(top.averageUserRating||5)<4.0;

  var diff=(0.30*N(rc,0,200)+0.25*N(tr,0,100000)+0.20*nmr+0.15*N(ar,1,5)+0.10*(1-N(cs,1,10)))*100;
  var wc=kw.split(/\\s+/).length;
  var mod=/\\b(free|best|top|pro|lite|2024|2025|2026|ai|app|tracker|maker|easy|simple|online|offline|without|beginner|kids|daily)\\b/i.test(kw);
  var isLongTail=wc>=3||kw.length>=15;
  // Long-tail focused scoring: heavily reward word count + length, penalize short generic terms
  var pot=(
    0.25*(1-diff/100)+
    0.30*N(wc,2,6)+
    0.10*(mod?1:0)+
    0.15*N(kw.length,10,40)+
    0.10*(crossStore?1:0)+
    0.10*(vulnerable?1:0)
  )*100;
  // Penalize single-word keywords hard
  if(wc<=1)pot=pot*0.3;
  if(wc===2)pot=pot*0.7;
  var d=Math.round(diff),p=Math.round(pot);
  return{keyword:kw,difficulty:d,potential:p,resultCount:rc,wordCount:wc,
    topApp:top?top.trackName:'',topAppRatings:tr,
    topAppRating:top?(top.averageUserRating||0).toFixed(1):'-',
    nameMatchRatio:Math.round(nmr*100),avgRating:ar.toFixed(1),
    categorySpread:cs,crossStore:crossStore,vulnerable:vulnerable,isLongTail:isLongTail,
    isGem:isLongTail&&((d<=35&&p>=35)||d<=20)};
}

// === Mining ===
function proc(prefix){
  document.getElementById('cur').textContent='Mining: '+prefix;
  return Promise.all([sug(prefix),srch(prefix)]).then(function(r){
    var suggestions=r[0],searchData=r[1];

    // Process suggestions — always queue multi-word ones, expand aggressively
    for(var i=0;i<suggestions.length;i++){
      var s=suggestions[i].toLowerCase().trim();
      if(!s)continue;
      enq(s);
      // Queue individual words for further expansion
      var ws=s.split(/\\s+/);
      for(var j=0;j<ws.length;j++){if(ws[j].length>=2&&ws[j].length<=20)enq(ws[j])}
      // If suggestion is 2+ words, also expand with suffixes
      if(ws.length>=2&&ws.length<=3){
        for(var k=0;k<SUFFIXES.length;k++)enq(s+' '+SUFFIXES[k]);
      }
    }

    if(!searchData||!searchData.results||searchData.results.length===0){nd++;return}

    // Cross-store check (non-blocking, updates score later)
    gplay(prefix).then(function(xstore){
      var sc=score(prefix,searchData,xstore);
      KW.set(prefix,sc);

      if(sc.isGem){
        var extra=xstore?' <span class="xstore">iOS+Android</span>':'';
        log('<span class="gm">GEM</span> <b>'+esc(prefix)+'</b> diff:'+sc.difficulty+' pot:'+sc.potential+' ('+sc.wordCount+'w)'+extra);
      }

      // Aggressive long-tail expansion
      var pwc=prefix.split(/\\s+/).length;
      // Single words: add all suffixes AND prefixes
      if(pwc===1){
        for(var i=0;i<SUFFIXES.length;i++)enq(prefix+' '+SUFFIXES[i]);
        for(var i=0;i<PREFIXES.length;i++)enq(PREFIXES[i]+' '+prefix);
      }
      // Two words: add suffixes to go 3+ words
      if(pwc===2){
        for(var i=0;i<SUFFIXES.length;i++)enq(prefix+' '+SUFFIXES[i]);
        for(var i=0;i<PREFIXES.length;i++)enq(PREFIXES[i]+' '+prefix);
      }
      // Three words: add a few high-value suffixes
      if(pwc===3&&sc.difficulty<=40){
        var shortSuf=['free','app','2026','offline','pro','ai'];
        for(var i=0;i<shortSuf.length;i++)enq(prefix+' '+shortSuf[i]);
      }
    });

    // Extract full app names as long-tail seeds (not just individual words)
    var apps=searchData.results.slice(0,10);
    for(var i=0;i<apps.length;i++){
      var name=apps[i].trackName.toLowerCase().replace(/[^a-z0-9\\s]/g,'').replace(/\\s+/g,' ').trim();
      if(name.split(' ').length>=2)enq(name);
      var ws=name.split(/\\s+/);
      for(var j=0;j<ws.length;j++){if(ws[j].length>=3&&ws[j].length<=15)enq(ws[j])}
    }

    nd++;
  });
}

function mineLoop(){
  if(!run||Q.length===0){
    if(Q.length===0&&run)log('Queue empty — done.');
    run=false;
    document.getElementById('go').textContent='Start Mining';
    document.getElementById('go').className='btn';
    document.getElementById('cur').textContent=Q.length===0?'Done':'Paused';
    save();
    return;
  }

  // Backoff on consecutive errors
  if(errStreak>=3){
    var bo=Math.min(30000*Math.pow(2,errStreak-3),300000);
    log('<span class="bo">Backing off '+Math.round(bo/1000)+'s ('+errStreak+' errors)</span>');
    document.getElementById('cur').textContent='Backing off...';
    setTimeout(function(){if(run)mineLoop()},bo);
    return;
  }

  var p=Q.shift();
  if(seen.has(p)){mineLoop();return}
  seen.add(p);
  proc(p).catch(function(e){log('<span class="err">'+e+'</span>')}).then(function(){
    ui();
    if(nd%25===0)save();
    var delay=parseInt(document.getElementById('spd').value)||1500;
    setTimeout(mineLoop,delay+Math.random()*500);
  });
}

function toggle(){
  if(run){
    run=false;
    document.getElementById('go').textContent='Resume';
    document.getElementById('go').className='btn';
    document.getElementById('cur').textContent='Paused ('+Q.length+' in queue)';
    log('Paused.');
    save();
    return;
  }
  if(Q.length===0&&KW.size===0){
    var seedStr=document.getElementById('seeds').value.trim();
    if(seedStr){var parts=seedStr.split(',');for(var i=0;i<parts.length;i++)enq(parts[i].trim())}
    // Core nouns — these get expanded with SUFFIXES and PREFIXES during mining
    var nouns=['photo','music','video','health','fitness','food','money','weather','travel',
      'social','edit','scan','track','learn','sleep','chat','read','draw','cook','plan',
      'note','timer','budget','habit','water','step','recipe','crypto','stock','news',
      'radio','podcast','calendar','reminder','journal','meditation','yoga','diet',
      'parking','battery','qr','pdf','remote','keyboard','workout','task','expense',
      'invoice','password','file','voice','screen','alarm','color','font','map','route',
      'flight','hotel','car','pet','plant','baby','pregnancy','period','fasting',
      'language','math','spelling','typing','writing','coding','chess','puzzle',
      'wallpaper','ringtone','emoji','sticker','meme','gif','quote','bible',
      'prayer','horoscope','tarot','dream','white noise','asmr','lofi'];
    for(var i=0;i<nouns.length;i++)enq(nouns[i]);
    // Also seed with high-value 2-word combos that'll become 3+ word long-tails
    var combos=['photo editor','video maker','music player','habit tracker','expense tracker',
      'workout planner','meal planner','sleep tracker','water reminder','step counter',
      'budget planner','task manager','note taking','file manager','qr scanner',
      'pdf reader','voice recorder','screen recorder','alarm clock','weather forecast',
      'flight tracker','pet care','plant care','baby tracker','period tracker',
      'fasting timer','language learning','math solver','typing practice','daily planner',
      'calorie counter','password manager','time tracker','meditation timer','yoga poses',
      'recipe finder','route planner','car maintenance','journal diary','prayer times'];
    for(var i=0;i<combos.length;i++)enq(combos[i]);
    // Still seed a-z for autocomplete discovery
    for(var i=97;i<=122;i++)enq(String.fromCharCode(i));
    t0=Date.now();nd=0;
  }
  run=true;
  if(!t0)t0=Date.now();
  document.getElementById('go').textContent='Pause';
  document.getElementById('go').className='btn stop';
  log('Mining started...');
  mineLoop();
}

// === UI ===
function ui(){
  document.getElementById('sQ').textContent=Q.length;
  document.getElementById('sD').textContent=nd;
  document.getElementById('sK').textContent=KW.size;
  var g=0;KW.forEach(function(v){if(v.isGem)g++});
  document.getElementById('sG').textContent=g;
  if(t0&&nd>0){
    var elapsed=Date.now()-t0;
    var m=elapsed/60000;
    var speed=nd/m;
    document.getElementById('sS').textContent=speed.toFixed(1)+'/m';
    document.getElementById('sE').textContent=fmtTime(elapsed);
    if(Q.length>0&&speed>0){
      var eta=Q.length/speed*60000;
      document.getElementById('sE').textContent=fmtTime(elapsed)+' (ETA: '+fmtTime(eta)+')';
    }
  }
  renderTbl();
}

var sortHeaders=['keyword','wordCount','difficulty','potential','resultCount','topApp','topAppRatings'];
function doSort(f){
  if(sf===f)sd*=-1;else{sf=f;sd=-1}
  for(var i=0;i<sortHeaders.length;i++){
    var el=document.getElementById('h_'+sortHeaders[i]);
    if(el)el.className=sortHeaders[i]===sf?'sorted':'';
  }
  renderTbl();
}

function setTab(t){
  ct=t;
  document.getElementById('tA').className=t==='all'?'tab on':'tab';
  document.getElementById('tL').className=t==='long'?'tab on':'tab';
  document.getElementById('tG').className=t==='gems'?'tab on':'tab';
  renderTbl();
}

var selKw=null;
function showDetail(keyword){
  var d=KW.get(keyword);
  if(!d){document.getElementById('det').style.display='none';return}
  selKw=keyword;
  var el=document.getElementById('det');
  el.style.display='block';
  var v=d.vulnerable?'<span class="lo">Yes — top app vulnerable</span>':'<span class="hi">No</span>';
  var xs=d.crossStore?'<span class="lo">Yes (iOS + Android)</span>':'<span class="md">iOS only</span>';
  el.innerHTML='<h3>'+esc(d.keyword)+'</h3><div class="detail-grid">'
    +'<div><small>Difficulty</small><br><span class="'+(d.difficulty<=20?'lo':d.difficulty<=40?'md':'hi')+'">'+d.difficulty+'/100</span></div>'
    +'<div><small>Potential</small><br><span class="'+(d.potential>=60?'lo':d.potential>=40?'md':'hi')+'">'+d.potential+'/100</span></div>'
    +'<div><small>Search Results</small><br>'+d.resultCount+'</div>'
    +'<div><small>Top App</small><br>'+esc(d.topApp||'-')+'</div>'
    +'<div><small>Top App Ratings</small><br>'+(d.topAppRatings?d.topAppRatings.toLocaleString():'-')+'</div>'
    +'<div><small>Top App Stars</small><br>'+d.topAppRating+'</div>'
    +'<div><small>Name Match %</small><br>'+d.nameMatchRatio+'%</div>'
    +'<div><small>Avg Rating (top 5)</small><br>'+d.avgRating+'</div>'
    +'<div><small>Category Spread</small><br>'+d.categorySpread+' categories</div>'
    +'<div><small>Cross-Store</small><br>'+xs+'</div>'
    +'<div><small>Opportunity</small><br>'+v+'</div>'
    +'<div><small>Gem?</small><br>'+(d.isGem?'<span class="gem">GEM</span>':'No')+'</div>'
    +'</div>';
}

function renderTbl(){
  var rows=[];KW.forEach(function(v){rows.push(v)});
  if(ct==='gems')rows=rows.filter(function(r){return r.isGem});
  if(ct==='long')rows=rows.filter(function(r){return r.wordCount>=3||r.keyword.length>=15});
  var flt=(document.getElementById('flt').value||'').toLowerCase();
  if(flt)rows=rows.filter(function(r){return r.keyword.indexOf(flt)>=0||r.topApp.toLowerCase().indexOf(flt)>=0});
  rows.sort(function(a,b){
    var av=a[sf],bv=b[sf];
    if(av==null)av='';if(bv==null)bv='';
    if(typeof av==='number')return(av-bv)*sd;
    return String(av).localeCompare(String(bv))*sd;
  });
  var tb=document.getElementById('tb'),emp=document.getElementById('emp');
  if(rows.length===0){tb.innerHTML='';emp.style.display='';document.getElementById('cnt').textContent='';return}
  emp.style.display='none';
  var n=Math.min(rows.length,500);
  document.getElementById('cnt').textContent=n<rows.length?'Showing '+n+'/'+rows.length:rows.length+' keywords';
  var h='';
  for(var i=0;i<n;i++){
    var r=rows[i];
    var dc=r.difficulty<=20?'lo':r.difficulty<=40?'md':'hi';
    var pc=r.potential>=60?'lo':r.potential>=40?'md':'hi';
    var cls=r.keyword===selKw?' class="sel"':'';
    var xs=r.crossStore?' <span class="xstore">+GP</span>':'';
    h+='<tr'+cls+' onclick="showDetail(\\\''+r.keyword.replace(/'/g,"\\\\'")+'\\\')">'
      +'<td>'+esc(r.keyword)+xs+'</td><td>'+(r.wordCount||1)+'</td><td class="'+dc+'">'+r.difficulty+'</td><td class="'+pc+'">'+r.potential+'</td>'
      +'<td>'+r.resultCount+'</td><td>'+esc((r.topApp||'-').substring(0,28))+'</td>'
      +'<td>'+(r.topAppRatings?r.topAppRatings.toLocaleString():'-')+'</td>'
      +'<td>'+(r.isGem?'<span class="gem">GEM</span>':'')+'</td></tr>';
  }
  tb.innerHTML=h;
}

// === Export ===
function doExport(fmt){
  var rows=[];KW.forEach(function(v){rows.push(v)});
  if(!rows.length){alert('No data');return}
  var cc=document.getElementById('cc').value;
  var ts=Date.now();

  if(fmt==='jsonl'){
    var lines=rows.map(function(r){return JSON.stringify(r)});
    var blob=new Blob([lines.join('\\n')],{type:'application/jsonl'});
    var a=document.createElement('a');
    a.href=URL.createObjectURL(blob);
    a.download='aso_'+cc+'_'+ts+'.jsonl';
    a.click();
    return;
  }

  var hdr=['keyword','wordCount','difficulty','potential','resultCount','topApp','topAppRatings','nameMatchRatio','avgRating','categorySpread','crossStore','vulnerable','isLongTail','isGem'];
  var csv=[hdr.join(',')];
  for(var i=0;i<rows.length;i++){
    var r=rows[i],line=[];
    for(var j=0;j<hdr.length;j++){
      var v=r[hdr[j]];
      if(typeof v==='string')line.push('"'+v.replace(/"/g,'""')+'"');
      else line.push(v);
    }
    csv.push(line.join(','));
  }
  var blob=new Blob([csv.join('\\n')],{type:'text/csv'});
  var a=document.createElement('a');
  a.href=URL.createObjectURL(blob);
  a.download='aso_'+cc+'_'+ts+'.csv';
  a.click();
}

// === Init: restore saved state ===
if(load()){
  document.getElementById('go').textContent=Q.length>0?'Resume':'Start Mining';
  if(Q.length>0)document.getElementById('cur').textContent='Paused ('+Q.length+' in queue)';
}
</script>
</body>
</html>`;
