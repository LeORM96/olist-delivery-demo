"use strict";
/* Public demo uses only additive aggregate cells. Order and seller
   grains are deliberately separate: no raw order or customer rows. */
const DeliveryAggregate = (() => {
  const METRICS = ["total_orders","delivered_orders","canceled_orders","non_delivered_orders",
    "missing_date_orders","eligible_orders","late_orders","on_time_orders","total_days_late"];
  const empty = () => Array(METRICS.length).fill(0);
  const roundRatio = (n,d,scale=1) => d ? Math.floor((n*scale*200+d)/(2*d))/100 : null;
  function finish(values, member) {
    const row = Object.fromEntries(METRICS.map((k,i)=>[k,values[i]]));
    row.late_pct=roundRatio(row.late_orders,row.eligible_orders,100);
    row.on_time_pct=roundRatio(row.on_time_orders,row.eligible_orders,100);
    row.avg_days_late=roundRatio(row.total_days_late,row.late_orders);
    if(member!==undefined)row.member=member;
    return row;
  }
  function add(to,row,offset) {for(let i=0;i<METRICS.length;i++)to[i]+=row[offset+i];}
  function addTo(map,key,row,offset) {
    if(!map.has(key))map.set(key,empty());
    add(map.get(key),row,offset);
  }
  function verifyRows(rows,width,manifest,seller=false) {
    if(!Array.isArray(rows))throw Error("Malformed aggregate data");
    for(const r of rows) {
      if(!Array.isArray(r)||r.length!==width||r.some(v=>!Number.isSafeInteger(v)||v<0)
        ||r[0]>=manifest.months.length||r[1]>=manifest.states.length
        ||(seller&&(r[2]<1||r[2]>manifest.seller_count)))throw Error("Invalid aggregate cell");
      const v=r.slice(seller?3:2);
      if(v[0]!==v[1]+v[3]||v[1]!==v[4]+v[5]||v[5]!==v[6]+v[7]||v[2]>v[3])throw Error("Inconsistent aggregate counts");
    }
  }
  function verify(bundle) {
    const {manifest,orders,sellers}=bundle;
    if(manifest.schema!==1||!Array.isArray(manifest.months)||!Array.isArray(manifest.states)
      ||orders.length!==manifest.order_cells||sellers.length!==manifest.seller_cells)
      throw Error("Aggregate snapshot is incomplete.");
    verifyRows(orders,11,manifest);
    verifyRows(sellers,12,manifest,true);
    return bundle;
  }
  function snapshot(bundle,params) {
    const {manifest,orders,sellers}=bundle;
    const filters={month_from:params.get("month_from")||"",month_to:params.get("month_to")||"",state:params.get("state")||""};
    if(filters.month_from&&filters.month_to&&filters.month_from>filters.month_to)throw Error("Start month must not be after end month");
    for(const date of [filters.month_from,filters.month_to])if(date&&!manifest.months.includes(date))throw Error("Select a valid month");
    if(filters.state&&!manifest.states.includes(filters.state))throw Error("Select a valid state");
    const matches=row=>(!filters.month_from||manifest.months[row[0]]>=filters.month_from)
      &&(!filters.month_to||manifest.months[row[0]]<=filters.month_to)
      &&(!filters.state||manifest.states[row[1]]===filters.state);
    const overall=empty(),monthly=new Map(),regions=new Map(),bySeller=new Map();
    for(const r of orders)if(matches(r)){
      add(overall,r,2);addTo(monthly,r[0],r,2);addTo(regions,r[1],r,2);
    }
    for(const r of sellers)if(matches(r))addTo(bySeller,r[2],r,3);
    const rows=(map,name)=>[...map.entries()].sort((a,b)=>a[0]-b[0]).map(([k,v])=>finish(v,name(k)));
    return {source_kind:"public_olist_aggregates",fixture_variant:null,filters,
      choices:{months:manifest.months,states:manifest.states},overall:finish(overall,"all"),
      monthly:rows(monthly,k=>manifest.months[k]),regions:rows(regions,k=>manifest.states[k]),
      sellers:rows(bySeller,k=>"Seller "+String(k).padStart(4,"0"))};
  }
  let promise;
  async function fetchJSON(name){
    const response=await fetch("./data/"+name);
    if(!response.ok)throw Error("Unable to load public aggregate data.");
    return response.json();
  }
  async function getSnapshot(params){
    if(!promise)promise=(async()=>{
      const manifest=await fetchJSON("manifest.json");
      const files=await Promise.all([fetchJSON("orders.json"),...manifest.chunks.map(fetchJSON)]);
      return verify({manifest,orders:files[0],sellers:files.slice(1).flat()});
    })().catch(error=>{promise=null;throw error;});
    return snapshot(await promise,params);
  }
  return {verify,snapshot,getSnapshot};
})();
if(typeof module!=="undefined"&&module.exports)module.exports=DeliveryAggregate;
