let stocks = [];
let chart;

const money = n => n == null ? "—" : "$" + Number(n).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2});
const num = n => n == null ? "—" : Number(n).toLocaleString(undefined,{maximumFractionDigits:2});
const pct = n => n == null ? "—" : (n >= 0 ? "+" : "") + Number(n).toFixed(2) + "%";
const gradeClass = g => g==="A+"?"aplus":g==="A"?"a":g==="B"?"b":"pass";

async function loadData(){
  const status = document.getElementById("status");
  const errorBox = document.getElementById("errorBox");
  errorBox.classList.add("hidden");
  status.textContent = "Fetching market data...";
  try {
    const res = await fetch("/api/analyze");
    const json = await res.json();
    if(!res.ok) throw new Error(json.error || "Could not load scanner.");
    stocks = json.data;
    render();
    const first = stocks.findIndex(s=>!s.error);
    if(first >= 0) selectStock(first);
    status.textContent = `Updated ${new Date(json.updatedAt).toLocaleString()}${json.cached ? " · cached" : ""}. Auto-refresh every 60 seconds.`;
  } catch(err) {
    status.textContent = "Setup required.";
    errorBox.textContent = err.message;
    errorBox.classList.remove("hidden");
  }
}

function render(){
  const cards = document.getElementById("cards");
  const table = document.getElementById("stockTable");
  cards.innerHTML = "";
  table.innerHTML = "";
  let aplus = 0;

  stocks.forEach((s,i)=>{
    if(s.error){
      cards.innerHTML += `<article class="card"><div class="ticker">${s.ticker}</div><p class="bad">${s.error}</p></article>`;
      return;
    }
    if(s.grade==="A+") aplus++;
    const changeClass = s.changePercent >= 0 ? "green" : "red";
    cards.innerHTML += `
      <article class="card" onclick="selectStock(${i})">
        <div class="card-top"><div><div class="ticker">${s.ticker}</div><div class="theme">${s.theme}</div></div><span class="grade ${gradeClass(s.grade)}">${s.grade}</span></div>
        <div class="score">${s.score}/100</div>
        <div class="price">${money(s.price)} <span class="${changeClass}">${pct(s.changePercent)}</span></div>
        <div class="checks">
          ${checkLine("Bullish trend", s.checks.trend)}
          ${checkLine("Above 9 EMA", s.checks.above9)}
          ${checkLine("Above 21 EMA", s.checks.above21)}
          ${checkLine("POC above price", s.checks.pocAbove)}
          ${checkLine("Bullish theme", s.checks.themeBullish)}
        </div>
      </article>`;

    table.innerHTML += `<tr>
      <td><b>${s.ticker}</b></td><td><span class="grade ${gradeClass(s.grade)}">${s.grade}</span></td><td><b>${s.score}</b></td>
      <td>${money(s.price)}</td><td class="${changeClass}">${pct(s.changePercent)}</td>
      <td>${money(s.ema9)}</td><td>${money(s.ema21)}</td><td>${money(s.poc)}</td>
      <td class="${s.checks.trend?'ok':'bad'}">${s.checks.trend?'Pass':'Fail'}</td>
      <td class="${s.checks.themeBullish?'ok':'bad'}">${s.benchmark} ${pct(s.themeReturn1m)}</td>
    </tr>`;
  });
  document.getElementById("aplusCount").textContent = aplus;
}

function checkLine(label, ok){
  return `<div class="check">${label}<b class="${ok?'ok':'bad'}">${ok?'✓':'×'}</b></div>`;
}

function selectStock(i){
  const s = stocks[i];
  if(!s || s.error) return;
  document.getElementById("selectedTitle").textContent = `${s.ticker}: ${s.grade} setup — ${s.score}/100`;
  document.getElementById("selectedSummary").textContent =
    `Checks: trend ${s.checks.trend?'passed':'failed'}, 9 EMA ${s.checks.above9?'passed':'failed'}, 21 EMA ${s.checks.above21?'passed':'failed'}, POC ${s.checks.pocAbove?'passed':'failed'}, theme ${s.checks.themeBullish?'passed':'failed'}.`;

  const labels = s.candles.map(c=>c.date);
  const closes = s.candles.map(c=>c.close);
  const ema9 = labels.map(()=>s.ema9);
  const ema21 = labels.map(()=>s.ema21);
  const poc = labels.map(()=>s.poc);

  if(chart) chart.destroy();
  chart = new Chart(document.getElementById("priceChart"), {
    type:"line",
    data:{labels,datasets:[
      {label:"Close", data:closes, borderWidth:3, tension:.25},
      {label:"9 EMA", data:ema9, borderWidth:2, pointRadius:0},
      {label:"21 EMA", data:ema21, borderWidth:2, pointRadius:0},
      {label:"Volume POC", data:poc, borderWidth:2, pointRadius:0, borderDash:[6,6]}
    ]},
    options:{plugins:{legend:{labels:{color:"#dce1ea"}}},scales:{x:{ticks:{color:"#9aa3b4",maxTicksLimit:8},grid:{color:"#172033"}},y:{ticks:{color:"#9aa3b4"},grid:{color:"#172033"}}}}
  });
}

loadData();
setInterval(loadData, 60000);
