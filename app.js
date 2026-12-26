"use strict";
/* Read-only aggregate UI. All data values are inserted as text, never HTML,
   including user-supplied region and seller identifiers. */
const $ = id => document.getElementById(id);
const ns = "http://www.w3.org/2000/svg";
const numbers = new Intl.NumberFormat("en-US");
const num = value => value == null ? "—" : numbers.format(value);
const pct = value => value == null ? "—" : `${Number(value).toFixed(1)}%`;
const text = (id, value) => { $(id).textContent = value; };
const svg = (tag, attrs = {}, label = "") => {
  const el = document.createElementNS(ns, tag);
  for (const [key,value] of Object.entries(attrs)) el.setAttribute(key,String(value));
  if (label) el.textContent = label;
  return el;
};
const div = (tag, value, cls = "") => {
  const el = document.createElement(tag);
  el.textContent = value;
  if (cls) el.className = cls;
  return el;
};
let data = null;
let requestVersion = 0;
let sellerPage = 0;
const PAGE_SIZE = 7;

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  text("theme", theme === "dark" ? "☀" : "☾");
  $("theme").setAttribute("aria-label", theme === "dark" ? "Switch to light mode" : "Switch to dark mode");
}
let initialTheme = "light";
try { initialTheme = localStorage.getItem("delivery-theme") === "dark" ? "dark" : "light"; } catch (_) { /* private browsing */ }
applyTheme(initialTheme);
$("theme").addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  applyTheme(next);
  try { localStorage.setItem("delivery-theme", next); } catch (_) { /* preference is optional */ }
});

function fillDropdown(id, values, initialText, selected = "") {
  const menu = $(id);
  menu.replaceChildren(new Option(initialText,""), ...values.map(v => new Option(v,v)));
  if (values.includes(selected)) menu.value = selected;
}

function renderKpis() {
  const t = data.overall;
  text("total",num(t.total_orders));
  text("delivered",`${num(t.delivered_orders)} delivered · ${num(t.non_delivered_orders)} other`);
  text("on-time",pct(t.on_time_pct));
  text("on-time-detail",`${num(t.on_time_orders)} / ${num(t.eligible_orders)} eligible orders`);
  text("late",pct(t.late_pct));
  text("late-detail",`${num(t.late_orders)} / ${num(t.eligible_orders)} eligible orders`);
  text("delay", t.avg_days_late == null ? "—" : `${num(t.avg_days_late)} d`);
  const origin = data.source_kind === "synthetic_fixture";
  text("source", origin ? "● Synthetic preview" : "● Original Olist aggregates");
  text("source-note", origin ?
    (data.fixture_variant === "preview" ?
      "Synthetic preview · All records are fictional, reproducibly generated for UI demonstration. Not actual Olist performance." :
      "Synthetic verification fixture · Four-order example, not actual Olist performance.") :
    "Historical Olist public dataset · Actual aggregate counts from the imported CSVs. Only month/state and anonymous seller summaries are published; source authenticity is not independently verified.");
}

/* Chart preserves unknown values as gaps and uses a common scale. It has a
   companion HTML data table, so graphics are not the only access to metrics. */
function calendarRows() {
  const observed = data.monthly.filter(row => row.member !== "Unknown");
  if (!observed.length) return data.monthly;
  const monthIndex = value => Number(value.slice(0,4))*12+Number(value.slice(5,7))-1;
  const start = monthIndex(data.filters.month_from || observed[0].member);
  const end = monthIndex(data.filters.month_to || observed.at(-1).member);
  const byMonth = new Map(observed.map(row=>[row.member,row]));
  // Pathological date ranges are shown as observed months and labeled as
  // such rather than allocating thousands of empty columns.
  if (end-start > 600) return data.monthly;
  const rows = [];
  for(let i=start;i<=end;i++){
    const month = `${String(Math.floor(i/12)).padStart(4,"0")}-${String(i%12+1).padStart(2,"0")}`;
    rows.push(byMonth.get(month)||{member:month,total_orders:0,eligible_orders:0,on_time_pct:null,late_pct:null});
  }
  const unknown = data.monthly.find(row=>row.member==="Unknown");
  if(unknown)rows.push(unknown);
  return rows;
}
function renderChart() {
  if (!data) return;
  const allRows = calendarRows();
  const body = $("months-body");
  body.replaceChildren();
  for (const row of allRows) {
    const tr = document.createElement("tr");
    for (const val of [row.member,num(row.total_orders),num(row.eligible_orders),pct(row.on_time_pct),pct(row.late_pct)]) tr.append(div("td",val));
    body.append(tr);
  }
  if (!allRows.length) {
    const tr = document.createElement("tr"), td = div("td","No matching months");
    td.colSpan = 5; tr.append(td); body.append(tr);
  }
  const chart = $("chart"), key = $("metric").value;
  const labels = {on_time_pct:"On-time rate", late_pct:"Late delivery rate", total_orders:"Order volume"};
  const values = allRows.filter(row=>row.member !== "Unknown");
  const calendarIndex = value => Number(value.slice(0,4))*12+Number(value.slice(5,7))-1;
  const gapped = values.some((r,i)=>i>0 && calendarIndex(r.member)-calendarIndex(values[i-1].member)>1);
  text("trend-caption",gapped?"Observed purchase months (gaps omitted for very long ranges)":"Monthly performance by purchase month");
  chart.replaceChildren();
  if (!values.length || !values.some(r => r[key] != null)) {
    chart.append(div("p","No eligible dated results for this chart.","empty")); return;
  }
  const percentage = key !== "total_orders";
  const max = percentage ? 100 : Math.max(4, Math.ceil(Math.max(...values.map(r => r[key] || 0))/4)*4);
  // Match the SVG drawing size to its container instead of shrinking tiny
  // axis labels on a narrow phone. Keep room for up to six calendar ticks.
  const w = Math.max(240, Math.floor(chart.clientWidth)), h = 225, l = 48, top = 13, right = 12, bottom = 32;
  const cw = w-l-right, ch = h-top-bottom;
  const root = svg("svg",{viewBox:`0 0 ${w} ${h}`,role:"img","aria-label":`${labels[key]} by purchase month. See the monthly data table for exact values.`});
  root.append(svg("title",{},labels[key]));
  const y = v => top+ch*(1-v/max);
  const x = i => l + cw*(i+.5)/values.length;
  for(let i=0;i<=4;i++){
    const v=max*i/4, pos=y(v);
    root.append(svg("line",{x1:l,y1:pos,x2:w-right,y2:pos,class:"grid-line"}));
    root.append(svg("text",{x:l-7,y:pos+3,"text-anchor":"end",class:"axis-text"},percentage?`${v}%`:num(v)));
  }
  const tickCount = Math.max(2, Math.min(6, Math.floor(cw / 58)));
  const step = Math.max(1,Math.ceil(values.length/tickCount));
  let segment = [];
  const flush = () => {
    if (segment.length > 1) root.append(svg("polyline",{points:segment.join(" "),class:"line"}));
    segment=[];
  };
  for (const [i,row] of values.entries()) {
    if (row[key] == null) flush();
    else if (percentage) segment.push(`${x(i)},${y(row[key])}`);
    if (i%step===0 || (i===values.length-1 && values.length%step===0 && step>1)) {
      const m = row.member.slice(2);
      root.append(svg("text",{x:x(i),y:h-9,"text-anchor":"middle",class:"axis-text"},m));
    }
  }
  flush();
  for(const [i,row] of values.entries()){
    if(row[key] == null) continue;
    const value = row[key], bw=Math.max(1,Math.min(30,cw/values.length*.58));
    const mark = percentage?svg("circle",{cx:x(i),cy:y(value),r:3.5,class:"point"}):
      svg("rect",{x:x(i)-bw/2,y:y(value),width:bw,height:ch*value/max,class:"volume-bar"});
    mark.append(svg("title",{},`${row.member}: ${percentage?pct(value):num(value)} · ${num(row.eligible_orders)} eligible`));
    root.append(mark);
  }
  chart.append(root);
}

/* Coverage uses mutually exclusive outcome groups. The ring shows shares of
   total orders, not the on-time/late denominator; the center is eligibility. */
function renderCoverage() {
  const t=data.overall, ring=$("coverage-ring"), legend=$("coverage-rows");
  ring.replaceChildren();legend.replaceChildren();
  const chart=svg("svg",{viewBox:"0 0 130 130",role:"img","aria-label":`${num(t.eligible_orders)} eligible of ${num(t.total_orders)} orders`});
  const circ=2*Math.PI*49;
  chart.append(svg("circle",{cx:65,cy:65,r:49,class:"ring-bg"}));
  if(t.total_orders){
    let offset=0;
    for(const [v,kind,label] of [[t.on_time_orders,"ring-ok","On time"], [t.late_orders,"ring-late","Late"],
      [t.missing_date_orders,"ring-missing","Missing dates"], [t.non_delivered_orders,"ring-other","Non-delivered"]]){
      const length=circ*v/t.total_orders;
      if (v > 0) {
        const arc = svg("circle",{cx:65,cy:65,r:49,class:kind,"stroke-dasharray":`${length} ${circ-length}`,"stroke-dashoffset":-offset,transform:"rotate(-90 65 65)"});
        arc.append(svg("title",{},`${label}: ${num(v)} orders`));
        chart.append(arc);
      }
      offset+=length;
    }
  }
  chart.append(svg("text",{x:65,y:65,"text-anchor":"middle",class:"ring-main"},t.total_orders?pct(100*t.eligible_orders/t.total_orders):"—"));
  chart.append(svg("text",{x:65,y:80,"text-anchor":"middle",class:"ring-label"},"eligible orders"));
  ring.append(chart);
  for(const [name,key,kind] of [
    ["On time","on_time_orders",""],["Late","late_orders","late-dot"],
    ["Missing dates","missing_date_orders","missing-dot"],["Non-delivered","non_delivered_orders","other-dot"]
  ]){
    const row=div("div","","coverage-item"), label=div("span","");
    label.append(div("i","",`legend-dot ${kind}`),document.createTextNode(name));
    row.append(label,div("strong",num(t[key])));legend.append(row);
  }
}

function renderRegions() {
  const list=$("region-chart");list.replaceChildren();
  const regions=[...data.regions].sort((a,b)=>b.eligible_orders-a.eligible_orders||a.member.localeCompare(b.member));
  if(!regions.length){list.append(div("p","No matching regions.","empty"));return;}
  for(const row of regions){
    const item=div("button","","region-row");item.type="button";
    item.setAttribute("aria-label",`Filter to ${row.member}: late rate ${pct(row.late_pct)}, ${num(row.eligible_orders)} eligible orders`);
    const bar=svg("svg",{viewBox:"0 0 100 8",preserveAspectRatio:"none","aria-hidden":"true"});
    bar.append(svg("rect",{x:0,y:0,width:100,height:8,rx:3,class:"bar-bg"}));
    if(row.late_pct != null)bar.append(svg("rect",{x:0,y:0,width:row.late_pct,height:8,rx:2,class:"bar-fill"}));
    item.append(div("strong",row.member),bar,div("span",pct(row.late_pct),"region-rate"),
      div("span",`${num(row.eligible_orders)} eligible`,"region-count"));
    item.addEventListener("click",()=>{$("state").value=row.member;load();});
    list.append(item);
  }
}

/* Seller table threshold and sorting never alter the overall KPI; each row
   displays its own eligible denominator. Null rates are always sorted last. */
function renderSellers() {
  if(!data)return;
  const q=$("seller-search").value.trim().toLocaleLowerCase(), min=Number($("seller-min").value), sort=$("seller-sort").value;
  const rows=data.sellers.filter(r=>r.eligible_orders>=min&&r.member.toLocaleLowerCase().includes(q))
    .sort((a,b)=>(b[sort]??-Infinity)-(a[sort]??-Infinity)||b.eligible_orders-a.eligible_orders||a.member.localeCompare(b.member));
  const pages=Math.max(1,Math.ceil(rows.length/PAGE_SIZE));
  sellerPage=Math.min(sellerPage,pages-1);
  const from=sellerPage*PAGE_SIZE,to=Math.min(rows.length,from+PAGE_SIZE);
  const body=$("sellers-body");body.replaceChildren();
  for(const row of rows.slice(from,to)){
    const tr=document.createElement("tr");tr.append(div("td",row.member),div("td",num(row.eligible_orders)),div("td",num(row.late_orders)));
    const cell=document.createElement("td");cell.append(div("span",pct(row.late_pct),row.late_pct==null?"":"rate-pill"));
    tr.append(cell);body.append(tr);
  }
  if(!rows.length){const tr=document.createElement("tr"),cell=div("td","No sellers match.");cell.colSpan=4;tr.append(cell);body.append(tr);}
  text("page-info",rows.length?`${from+1}–${to} of ${num(rows.length)} sellers`:"0 sellers");
  $("prev").disabled=sellerPage===0;
  $("next").disabled=sellerPage>=pages-1;
}

async function load() {
  const version=++requestVersion;
  $("message").classList.remove("error");
  $("results").setAttribute("aria-busy","true");
  text("message","Loading analytics…");
  try{
    const params=new URLSearchParams(new FormData($("filters")));
    const next=await DeliveryAggregate.getSnapshot(params);
    if(version!==requestVersion)return;
    data=next;
    sellerPage=0;
    fillDropdown("from",data.choices.months,"All months",data.filters.month_from);
    fillDropdown("to",data.choices.months,"All months",data.filters.month_to);
    fillDropdown("state",data.choices.states,"All states",data.filters.state);
    $("results").hidden=false;
    renderKpis();renderChart();renderCoverage();renderRegions();renderSellers();
    text("message",data.overall.total_orders?
      `Showing ${num(data.overall.total_orders)} orders · ${num(data.overall.eligible_orders)} eligible`:
      "No orders match these filters. Choose another period or state.");
  }catch(error){
    if(version!==requestVersion)return;
    data=null;
    $("results").hidden=true;
    $("message").classList.add("error");
    text("message",error.message||"Unable to load analytics. Try again.");
    text("source","Data unavailable");text("source-note","No current analytics results to display.");
  }finally{
    if(version===requestVersion)$("results").setAttribute("aria-busy","false");
  }
}
$("filters").addEventListener("submit",e=>{e.preventDefault();load();});
// The reset button's id shadows the HTML form's native reset method.
// Clear dynamic filter choices explicitly; defaults are the unfiltered view.
$("reset").addEventListener("click",()=>{for(const id of ["from","to","state"])$(id).value="";load();});
$("metric").addEventListener("change",renderChart);
for(const id of ["seller-search","seller-min","seller-sort"])$(id).addEventListener(id==="seller-search"?"input":"change",()=>{sellerPage=0;renderSellers();});
$("prev").addEventListener("click",()=>{sellerPage=Math.max(0,sellerPage-1);renderSellers();});
$("next").addEventListener("click",()=>{sellerPage++;renderSellers();});
load();

// Relayout the actual graph when its responsive grid width changes.
let lastChartWidth = 0;
if (typeof ResizeObserver !== "undefined") new ResizeObserver(entries => {
  const width = Math.floor(entries[0].contentRect.width);
  if (width > 0 && width !== lastChartWidth) { lastChartWidth = width; renderChart(); }
}).observe($("chart"));
