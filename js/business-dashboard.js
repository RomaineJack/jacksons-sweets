/* Jackson's Sweets private operations dashboard. No public site changes. */
(function () {
"use strict";
const $ = id => document.getElementById(id);
if (!$("dashboardWrapper")) return;
const money = n => (Number(n)||0).toLocaleString("en-US",{style:"currency",currency:"USD"});
const text = (v,fallback="") => String(v ?? fallback);
const dateInET = () => {
 const p = new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
 const get = k => p.find(x=>x.type===k).value;
 return [get("year"),get("month"),get("day")].join("-");
};
const addDays=(s,n)=>{let d=new Date(s+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
const addMonths=(s,n)=>{const [y,m]=s.split("-").map(Number);const d=new Date(Date.UTC(y,m-1+n,1,12));return d.toISOString().slice(0,7)+"-01";};
const dayLabel=s=>new Date(s+"T12:00:00Z").toLocaleDateString("en-US",{timeZone:"UTC",weekday:"short",month:"short",day:"numeric",year:"numeric"});
const monthLabel=s=>new Date(s+"T12:00:00Z").toLocaleDateString("en-US",{timeZone:"UTC",month:"long",year:"numeric"});
const cleanTime=v=>v?String(v).slice(0,5):"";
const displayTime=v=>v?new Date("2000-01-01T"+cleanTime(v)+":00").toLocaleTimeString("en-US",{hour:"numeric",minute:"2-digit"}):"Time not set";
const showError=(area,error)=>{console.error(error);area.textContent=error?.message||String(error);};
const fetchRows=async(table)=>{const {data,error}=await supabaseClient.from(table).select("*");if(error)throw error;return data||[];};
let orders={custom:[],preorder:[]}, appointments=[],financials=[],payments=[],expenses=[],offlineSales=[],manualEvents=[];
let focus=dateInET(),view="month",selected=null,moneyOrder=null, expenseMode=false;

async function load() {
 try {
  const [custom,preorder,appt,totals,paid,spending,offline,events]=await Promise.all([
    fetchRows("custom_orders"),fetchRows("preorder_orders"),fetchRows("order_appointments"),
    fetchRows("order_financials"),fetchRows("order_payments"),fetchRows("business_expenses"),fetchRows("offline_sales"),fetchRows("manual_calendar_events")
  ]);
  orders={custom,preorder};appointments=appt;financials=totals;payments=paid;expenses=spending;offlineSales=offline;manualEvents=events;
  renderCalendar();renderOverview();renderTrends();renderTransactions();
 } catch(error) {
  console.error("Dashboard finance/calendar loading error",error);
  $("calendarSurface").textContent="Unable to load calendar information. Please refresh.";
  $("trendMoney").textContent="Unable to load business trends.";
  ["receivedRevenue","recordedExpenses","beforeTaxDifference"].forEach(id=>$(id).textContent="Unavailable");
  $("trendOrders").textContent="Unable to load order trends.";
  $("trendFlavors").textContent="Unable to load flavor totals.";
 }
}
function record(kind,id){return orders[kind]?.find(o=>String(o.id)===String(id));}
function apptFor(kind,id){return appointments.find(a=>a.order_kind===kind&&String(a.order_id)===String(id));}
function orderName(a){return text(record(a.order_kind,a.order_id)?.customer_name,"Customer");}
function orderSize(a){const o=record(a.order_kind,a.order_id);return o?text(o.quantity)+" cakesicles":"";}
function orderLabel(a){const tm=a.start_time?displayTime(a.start_time):"Time not set";return tm+" | "+orderName(a)+" | "+orderSize(a)+" | "+a.fulfillment;}
function activeAppointments(){
 const scheduled=appointments.filter(a=>a.state!=="canceled");
 const legacy=orders.custom.filter(o=>["confirmed","completed"].includes(o.status)&&o.event_date&&!apptFor("custom",o.id)).map(o=>({
  order_kind:"custom",order_id:o.id,scheduled_date:o.event_date,start_time:null,
  fulfillment:"Event date, pickup time unconfirmed",state:o.status,legacy:true
 }));
 return [...scheduled,...legacy];
}
function buttonFor(a){
 const b=document.createElement("button");b.type="button";b.className="calendar-appointment";
 if(a.manual){
  b.classList.add("calendar-manual-event");
  b.textContent=(a.start_time?displayTime(a.start_time):"Time not set")+" | "+a.title+" | "+a.category;
  b.title="Edit "+a.title;
  b.addEventListener("click",()=>openManualEvent(a.id));
  return b;
 }
 b.textContent=orderLabel(a);
 b.title=(a.order_kind==="custom"?"Order ":"Preorder ")+"#"+a.order_id;
 b.addEventListener("click",()=>openOriginal(a.order_kind,a.order_id));
 return b;
}
function openOriginal(kind,id){
 const sec=kind==="custom"?"orders":"preorders";
 if(typeof showDashboardSection==="function")showDashboardSection(sec);
 let selector=kind==="custom"?'.order-card[data-order-id="'+id+'"]':'.preorder-order-status[data-id="'+id+'"]';
 let element=document.querySelector(selector);
 if(element?.closest(".order-card"))element=element.closest(".order-card");
 if(element?.closest(".order-card"))element=element.closest(".order-card");
 if(element){element.scrollIntoView({behavior:"smooth",block:"center"});element.style.outline="3px solid #f72585";setTimeout(()=>element.style.outline="",2500);}
}
function renderCalendar(){
 const box=$("calendarSurface");if(!box)return;
 box.replaceChildren();
 const list=[...activeAppointments(),...manualEvents.filter(e=>e.state==="active").map(e=>({manual:true,id:e.id,scheduled_date:e.event_date,start_time:e.start_time,duration_minutes:e.duration_minutes,title:e.title,category:e.category,notes:e.notes}))];
 let from,to;
 if(view==="month"){
  const first=focus.slice(0,7)+"-01";
  const wd=new Date(first+"T12:00:00Z").getUTCDay();
  from=addDays(first,-wd);to=addDays(from,41);
 } else if(view==="week"){
  from=addDays(focus,-new Date(focus+"T12:00:00Z").getUTCDay());to=addDays(from,6);
 } else if(view==="day"){from=to=focus;} else {from=focus;to=addDays(focus,29);}
 $("calPeriod").textContent=view==="month"?monthLabel(focus):(dayLabel(from)+(from!==to?" to "+dayLabel(to):""));
 $("calDate").value=focus;$("calView").value=view;
 if(view==="month"||view==="week"){
  const grid=document.createElement("div");grid.className="calendar-month";grid.setAttribute("role","group");grid.setAttribute("aria-label","Order calendar");
  let n=view==="month"?42:7;
  for(let i=0;i<n;i++){
   const date=addDays(from,i);
   const cell=document.createElement("div");cell.className="calendar-cell";
   if(date===dateInET())cell.classList.add("today");
   if(view==="month"&&date.slice(0,7)!==focus.slice(0,7))cell.classList.add("outside");
   const label=document.createElement("span");label.className="calendar-date-label";label.textContent=dayLabel(date);cell.append(label);
   list.filter(a=>a.scheduled_date===date).sort((a,b)=>cleanTime(a.start_time).localeCompare(cleanTime(b.start_time))).forEach(a=>cell.append(buttonFor(a)));
   grid.append(cell);
  }
  box.append(grid);
 } else {
  const grid=document.createElement("div");grid.className="calendar-list";
  const dates=view==="day"?[focus]:Array.from({length:30},(_,i)=>addDays(from,i));
  let found=false;
  dates.forEach(date=>{
   const day=list.filter(a=>a.scheduled_date===date).sort((a,b)=>cleanTime(a.start_time).localeCompare(cleanTime(b.start_time)));
   if(view==="agenda"&&!day.length)return;
   if(day.length)found=true;
   const wrap=document.createElement("div");wrap.className="calendar-list-day";
   const title=document.createElement("h4");title.textContent=dayLabel(date);wrap.append(title);
   if(!day.length){const p=document.createElement("p");p.textContent="No scheduled orders";wrap.append(p);}
   day.forEach(a=>wrap.append(buttonFor(a)));grid.append(wrap);
  });
  if(!found&&view==="agenda")box.textContent="No appointments in the next 30 days.";
  else box.append(grid);
 }
}
// Calendar orders are saved to the existing custom order table, not a duplicate.
const calendarOrderModal=$("calendarOrderModal");
$("addCalendarOrder").addEventListener("click",()=>{
 $("calendarOrderForm").reset();
 $("calendarOrderDate").value=focus||dateInET();
 $("calendarOrderDuration").value="30";
 $("calendarOrderMessage").textContent="";
 calendarOrderModal.classList.add("active");
 $("calendarOrderCustomer").focus();
});
$("calendarOrderClose").addEventListener("click",()=>calendarOrderModal.classList.remove("active"));
calendarOrderModal.addEventListener("click",e=>{if(e.target===calendarOrderModal)calendarOrderModal.classList.remove("active");});
$("calendarOrderForm").addEventListener("submit",async e=>{
 e.preventDefault();
 const button=$("calendarOrderSave");
 const customer=$("calendarOrderCustomer").value.trim();
 const date=$("calendarOrderDate").value;
 const quantity=Number($("calendarOrderQuantity").value);
 const time=$("calendarOrderTime").value||null;
 const duration=time?Number($("calendarOrderDuration").value):null;
 if(!customer||!date||!Number.isInteger(quantity)||quantity<1||
    (time&&(!Number.isInteger(duration)||duration<1||duration>1440))){
  $("calendarOrderMessage").textContent="Enter a customer name, date, valid quantity and valid duration.";
  return;
 }
 button.disabled=true;
 try {
  const {data,error}=await supabaseClient.rpc("create_calendar_custom_order",{
   p_customer_name:customer,
   p_phone:$("calendarOrderPhone").value.trim(),
   p_email:$("calendarOrderEmail").value.trim(),
   p_quantity:quantity,
   p_flavor:$("calendarOrderFlavor").value.trim(),
   p_notes:$("calendarOrderNotes").value.trim(),
   p_date:date,
   p_time:time,
   p_duration:duration,
   p_fulfillment:$("calendarOrderFulfillment").value
  });
  if(error)throw error;
  calendarOrderModal.classList.remove("active");
  focus=date;
  await refreshOrders();
  await load();
 }catch(error){showError($("calendarOrderMessage"),error);}
 finally{button.disabled=false;}
});
// Standalone business events remain separate from customer orders.
let editingManualEventId=null;
function openManualEvent(id){
 const existing=id==null?null:manualEvents.find(e=>String(e.id)===String(id));
 editingManualEventId=existing?.id??null;
 $("manualEventHeading").textContent=existing?"Edit Calendar Event":"Add Calendar Event";
 $("manualEventForm").reset();
 $("manualEventTitle").value=existing?.title||"";
 $("manualEventCategory").value=existing?.category||"Other";
 $("manualEventDate").value=existing?.event_date||focus||dateInET();
 $("manualEventStart").value=cleanTime(existing?.start_time);
 $("manualEventDuration").value=existing?.duration_minutes||60;
 $("manualEventNotes").value=existing?.notes||"";
 $("deleteManualEvent").hidden=!existing;
 $("manualEventMessage").textContent="";
 $("manualEventModal").classList.add("active");
 $("manualEventTitle").focus();
}
$("addManualEvent").addEventListener("click",()=>openManualEvent(null));
$("manualEventClose").addEventListener("click",()=>$("manualEventModal").classList.remove("active"));
$("manualEventModal").addEventListener("click",event=>{
 if(event.target===$("manualEventModal"))$("manualEventModal").classList.remove("active");
});
$("manualEventForm").addEventListener("submit",async event=>{
 event.preventDefault();
 const title=$("manualEventTitle").value.trim();
 const date=$("manualEventDate").value;
 const start=$("manualEventStart").value||null;
 const duration=start?Number($("manualEventDuration").value):null;
 if(!title||!date||(start&&(!Number.isInteger(duration)||duration<1||duration>1440))){
  $("manualEventMessage").textContent="Enter an event name, date and valid time duration.";
  return;
 }
 const payload={
  title,category:$("manualEventCategory").value,event_date:date,
  start_time:start,duration_minutes:duration,notes:$("manualEventNotes").value.trim()||null,
  state:"active"
 };
 const save=$("saveManualEvent");save.disabled=true;
 try{
  const result=editingManualEventId===null
   ? await supabaseClient.from("manual_calendar_events").insert(payload)
   : await supabaseClient.from("manual_calendar_events").update(payload).eq("id",editingManualEventId);
  if(result.error)throw result.error;
  $("manualEventModal").classList.remove("active");
  focus=date;
  await load();
 }catch(error){showError($("manualEventMessage"),error);}
 finally{save.disabled=false;}
});
$("deleteManualEvent").addEventListener("click",async()=>{
 if(editingManualEventId===null||!window.confirm("Delete this calendar event?"))return;
 const button=$("deleteManualEvent");button.disabled=true;
 try{
  const {error}=await supabaseClient.from("manual_calendar_events").delete().eq("id",editingManualEventId);
  if(error)throw error;
  $("manualEventModal").classList.remove("active");editingManualEventId=null;
  await load();
 }catch(error){showError($("manualEventMessage"),error);}
 finally{button.disabled=false;}
});
$("calToday").addEventListener("click",()=>{focus=dateInET();renderCalendar();});
$("calPrev").addEventListener("click",()=>{focus=view==="month"?addMonths(focus,-1):addDays(focus,view==="week"?-7:view==="agenda"?-30:-1);renderCalendar();});
$("calNext").addEventListener("click",()=>{focus=view==="month"?addMonths(focus,1):addDays(focus,view==="week"?7:view==="agenda"?30:1);renderCalendar();});
$("calDate").addEventListener("change",e=>{if(e.target.value)focus=e.target.value;renderCalendar();});
$("calView").addEventListener("change",e=>{view=e.target.value;renderCalendar();});
function modal(el,open){el.classList.toggle("active",open);}
function openSchedule(kind,id){
 const order=record(kind,id);if(!order)return;
 selected={kind,id};const a=apptFor(kind,id);
 $("scheduleHeading").textContent="Schedule "+(kind==="custom"?"Order":"Preorder")+" #"+id;
 $("scheduleOrderInfo").textContent=order.customer_name+" | "+order.quantity+" cakesicles";
 $("scheduleDate").value=a?.scheduled_date|| (kind==="custom"?order.event_date:"") || "";
 $("scheduleTime").value=cleanTime(a?.start_time);
 $("scheduleDuration").value=a?.duration_minutes||30;
 $("scheduleFulfillment").value=a?.fulfillment||"pickup";
 $("scheduleMessage").textContent="";
 modal($("scheduleModal"),true);
}
$("scheduleClose").onclick=()=>modal($("scheduleModal"),false);
$("scheduleModal").addEventListener("click",e=>{if(e.target===$("scheduleModal"))modal($("scheduleModal"),false);});
async function saveSchedule(state){
 if(!selected)return;
 const a=apptFor(selected.kind,selected.id);
 const dt=$("scheduleDate").value;
 const tm=$("scheduleTime").value || null;
 if(!dt){$("scheduleMessage").textContent="Choose a scheduled pickup or delivery date.";return;}
 const minutes=tm?Number($("scheduleDuration").value):null;
 if(tm&&(!Number.isInteger(minutes)||minutes<1||minutes>1440)){$("scheduleMessage").textContent="Enter a valid duration.";return;}
 const button=$("scheduleForm").querySelector('[type="submit"]');button.disabled=true;
 try {
  const {error}=await supabaseClient.rpc("save_order_appointment",{
   p_kind:selected.kind,p_order_id:Number(selected.id),p_date:dt,p_time:tm,
   p_duration:minutes,p_fulfillment:$("scheduleFulfillment").value,p_state:state
  });
  if(error)throw error;
  modal($("scheduleModal"),false);
  await refreshOrders();await load();
 } catch(error){showError($("scheduleMessage"),error);}
 finally {button.disabled=false;}
}
$("scheduleForm").addEventListener("submit",e=>{e.preventDefault();saveSchedule("confirmed");});
$("scheduleCancel").addEventListener("click",()=>{if(window.confirm("Cancel the scheduled order?"))saveSchedule("canceled");});
async function refreshOrders(){await Promise.all([loadCustomOrders(),loadPreorderOrders()]);}
document.addEventListener("click",e=>{
 const button=e.target.closest(".order-schedule-button,.order-money-button");
 if(!button)return;
 if(button.classList.contains("order-schedule-button"))openSchedule(button.dataset.kind,button.dataset.id);
 else openMoney(button.dataset.kind,button.dataset.id);
});
// Intercept status transitions that must update the scheduling record atomically.
document.addEventListener("change",async e=>{
 const el=e.target;
 const kind=el.matches(".order-status-select")?"custom":el.matches(".preorder-order-status")?"preorder":null;
 if(!kind)return;
 const id=kind==="custom"?el.dataset.orderId:el.dataset.id;
 const current=record(kind,id);
 if(!current)return;
 const value=el.value;
 if(value==="confirmed"){
  e.stopImmediatePropagation();el.value=current.status;openSchedule(kind,id);return;
 }
 const ap=apptFor(kind,id);
 if(ap&&(value==="declined"||value==="cancelled"||value==="completed")){
  e.stopImmediatePropagation();el.disabled=true;
  const {error}=await supabaseClient.rpc("save_order_appointment",{
   p_kind:kind,p_order_id:Number(id),p_date:ap.scheduled_date,p_time:cleanTime(ap.start_time)||null,
   p_duration:ap.duration_minutes,p_fulfillment:ap.fulfillment,
   p_state:(value==="declined"||value==="cancelled")?"canceled":"completed"
  });
  if(error){alert(error.message);el.disabled=false;el.value=current.status;return;}
  await refreshOrders();await load();return;
 }
 if(ap && ap.state==="confirmed" && value!=="confirmed"){
   e.stopImmediatePropagation();el.disabled=true;
   // Preserve the requested existing status name, while clearing the reserved slot.
   try{
    const {error}=await supabaseClient.from("order_appointments").update({state:"canceled"}).eq("order_kind",kind).eq("order_id",Number(id));
    if(error)throw error;
    const table=kind==="custom"?"custom_orders":"preorder_orders";
    const result=await supabaseClient.from(table).update({status:value}).eq("id",Number(id));
    if(result.error)throw result.error;
    await refreshOrders();await load();
   }catch(error){alert(error.message);el.disabled=false;el.value=current.status;}
 }
},true);
// Payment and refund ledger
function orderPaid(kind,id){return payments.filter(p=>p.order_kind===kind&&String(p.order_id)===String(id)).reduce((sum,p)=>sum+(p.kind==="refund"?-1:1)*Number(p.amount),0);}
function totalFor(kind,id){
 const f=financials.find(x=>x.order_kind===kind&&String(x.order_id)===String(id));
 if(f && f.agreed_total!==null)return Number(f.agreed_total);
 const o=record(kind,id);
 return kind==="preorder"&&o?.total_price!==undefined?Number(o.total_price):null;
}
function updateBalance(){
 if(!moneyOrder)return;
 const due=totalFor(moneyOrder.kind,moneyOrder.id);
 const manually=$("orderAgreedTotal").value.trim();
 const target=manually!==""?Number(manually):due;
 const paid=orderPaid(moneyOrder.kind,moneyOrder.id);
 $("orderBalance").textContent="Received after refunds: "+money(paid)+". "+(target===null?"No agreed total recorded.":"Remaining balance: "+money(Math.max(0,target-paid)));
}
function openMoney(kind,id){
 moneyOrder={kind,id};expenseMode=false;
 $("moneyHeading").textContent="Payments for "+(kind==="custom"?"Order":"Preorder")+" #"+id;
 $("moneyExpenseFields").hidden=true;$("moneyOrderFields").hidden=false;
 const total=totalFor(kind,id);
 $("orderAgreedTotal").value=total===null?"":total;
 $("moneyKind").value="payment";$("moneyAmount").value="";$("moneyDate").value="";$("moneyNote").value="";$("moneyMessage").textContent="";
 updateBalance();modal($("moneyModal"),true);
}
$("orderAgreedTotal").addEventListener("input",updateBalance);
$("moneyClose").onclick=()=>modal($("moneyModal"),false);
$("moneyModal").addEventListener("click",e=>{if(e.target===$("moneyModal"))modal($("moneyModal"),false);});
$("addExpense").addEventListener("click",()=>{
 moneyOrder=null;expenseMode=true;
 $("moneyHeading").textContent="Record Business Expense";
 $("moneyOrderFields").hidden=true;$("moneyExpenseFields").hidden=false;
 $("expenseCategory").value="";$("moneyAmount").value="";$("moneyDate").value="";$("moneyNote").value="";$("moneyMessage").textContent="";
 modal($("moneyModal"),true);
});
$("moneyForm").addEventListener("submit",async e=>{
 e.preventDefault();
 const submit=e.currentTarget.querySelector('[type="submit"]');
 const amount=Number($("moneyAmount").value),date=$("moneyDate").value;
 if(!(amount>0)||!date){$("moneyMessage").textContent="Enter a positive amount and a date.";return;}
 submit.disabled=true;
 try{
  if(expenseMode){
   const {error}=await supabaseClient.from("business_expenses").insert({
    amount,expense_date:date,category:$("expenseCategory").value.trim()||"Other",note:$("moneyNote").value.trim()||null
   });
   if(error)throw error;
  } else {
   if(!moneyOrder)throw Error("Choose an order first.");
   const {kind,id}=moneyOrder;
   const agreed=$("orderAgreedTotal").value.trim();
   if(agreed!==""){
    if(!Number.isFinite(Number(agreed))||Number(agreed)<0)throw Error("Invalid order total.");
    const {error}=await supabaseClient.from("order_financials").upsert({
     order_kind:kind,order_id:Number(id),agreed_total:Number(agreed)
    },{onConflict:"order_kind,order_id"});
    if(error)throw error;
   }
   if($("moneyKind").value==="refund" && amount>payments.filter(p=>p.order_kind===kind&&String(p.order_id)===String(id)&&p.kind==="payment").reduce((s,p)=>s+Number(p.amount),0)-payments.filter(p=>p.order_kind===kind&&String(p.order_id)===String(id)&&p.kind==="refund").reduce((s,p)=>s+Number(p.amount),0))throw Error("Refund cannot exceed recorded net payments.");
   const {error}=await supabaseClient.from("order_payments").insert({
    order_kind:kind,order_id:Number(id),amount,paid_on:date,kind:$("moneyKind").value,note:$("moneyNote").value.trim()||null
   });if(error)throw error;
  }
  modal($("moneyModal"),false);await load();
 } catch(error){showError($("moneyMessage"),error);}
 finally{submit.disabled=false;}
});
function renderOverview(){
 let received=payments.reduce((s,p)=>s+Number(p.amount)*(p.kind==="refund"?-1:1),0) + offlineSales.reduce((s,p)=>s+Number(p.amount_received),0);
 let spent=expenses.reduce((s,e)=>s+Number(e.amount),0);
 $("receivedRevenue").textContent=money(received);
 $("recordedExpenses").textContent=money(spent);
 $("beforeTaxDifference").textContent=money(received-spent);
}
function monthKey(date){
 const raw=String(date||"");
 if(raw.includes("T")){
   const parts=new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",year:"numeric",month:"2-digit"}).formatToParts(new Date(raw));
   return parts.find(p=>p.type==="year").value+"-"+parts.find(p=>p.type==="month").value;
 }
 return raw.slice(0,7);
}
function monthsAgo(n){const now=dateInET().slice(0,7)+"-01";return Array.from({length:n},(_,i)=>addMonths(now,i-n+1).slice(0,7));}
function renderTable(container,headers,rows){
 container.replaceChildren();
 if(!rows.length){container.textContent="No recorded data for this period.";return;}
 const table=document.createElement("table");table.className="trend-table";
 const thead=document.createElement("thead"),tr=document.createElement("tr");
 headers.forEach(h=>{const th=document.createElement("th");th.textContent=h;tr.append(th);});thead.append(tr);table.append(thead);
 const body=document.createElement("tbody");
 rows.forEach(row=>{const tr=document.createElement("tr");row.forEach(value=>{const td=document.createElement("td");if(value instanceof Node)td.append(value);else td.textContent=value;tr.append(td);});body.append(tr);});
 table.append(body);container.append(table);
}
function barPair(a,b,max){
 const wrap=document.createElement("div");wrap.className="trend-bars";
 for(const [val,extra] of [[a,""],[b," expense"]]){const node=document.createElement("span");node.className="trend-bar"+extra;node.style.height=(max>0?Math.max(3,(Math.abs(val)/max)*80):3)+"px";node.title=money(val);wrap.append(node);}return wrap;
}
function renderTrends(){
 const months=monthsAgo(Number($("trendRange").value));const allowed=new Set(months);
 const finance=months.map(m=>{
  const rev=payments.filter(p=>monthKey(p.paid_on)===m).reduce((s,p)=>s+Number(p.amount)*(p.kind==="refund"?-1:1),0) + offlineSales.filter(s=>monthKey(s.sold_on)===m).reduce((a,s)=>a+Number(s.amount_received),0);
  const exp=expenses.filter(x=>monthKey(x.expense_date)===m).reduce((s,x)=>s+Number(x.amount),0);
  return {m,rev,exp};
 });
 if(!finance.some(x=>x.rev||x.exp))$("trendMoney").textContent="No recorded payments or expenses in this period.";
 else{
  const max=Math.max(1,...finance.flatMap(x=>[Math.abs(x.rev),x.exp]));
  renderTable($("trendMoney"),["Month","Revenue Received","Expenses","Visual Comparison"],finance.map(x=>[x.m,money(x.rev),money(x.exp),barPair(x.rev,x.exp,max)]));
 }
 const all=[...orders.custom.map(o=>({...o,source:"Custom"})),...orders.preorder.map(o=>({...o,source:"Preorder"}))];
 const statuses=[...new Set(all.map(o=>o.status||"new"))].sort();
 const volume=months.map(m=>{
  const matching=all.filter(o=>monthKey(o.created_at)===m);
  return [m,...statuses.map(s=>String(matching.filter(o=>(o.status||"new")===s).length))];
 });
 if(!statuses.length)$("trendOrders").textContent="No orders recorded.";
 else renderTable($("trendOrders"),["Created Month",...statuses],volume);
 // Quantities are reported by flavor on existing orders, not inferred from gallery images.
 const flavorCounts=new Map();
 orders.custom.filter(o=>allowed.has(monthKey(o.created_at))&&o.status==="completed"&&o.flavor).forEach(o=>{
  const key=String(o.flavor).replace(/-/g," ").trim();
  flavorCounts.set(key,(flavorCounts.get(key)||0)+Number(o.quantity||0));
 });
 offlineSales.filter(s=>allowed.has(monthKey(s.sold_on))&&s.flavor).forEach(s=>{
  const key=String(s.flavor).trim();
  flavorCounts.set(key,(flavorCounts.get(key)||0)+Number(s.quantity||0));
 });
 const ranked=[...flavorCounts].sort((a,b)=>b[1]-a[1]);
 if(!ranked.length)$("trendFlavors").textContent="No completed custom orders with flavor quantities in this period.";
 else renderTable($("trendFlavors"),["Flavor","Completed Quantity"],ranked.map(([name,n])=>[name,String(n)]));
}
$("trendRange").addEventListener("change",renderTrends);
function renderTransactions(){
 const lines=[
  ...payments.map(p=>({date:p.paid_on,type:p.kind==="refund"?"Refund":"Payment",amount:p.kind==="refund"?-Number(p.amount):Number(p.amount),detail:p.order_kind+" #"+p.order_id+(p.note?" | "+p.note:"")})),
  ...expenses.map(e=>({date:e.expense_date,type:"Expense",amount:-Number(e.amount),detail:e.category+(e.note?" | "+e.note:"")})),
  ...offlineSales.map(s=>({date:s.sold_on,type:"In-Person Sale",amount:Number(s.amount_received),detail:s.source+(s.event_name?" | "+s.event_name:"")+" | "+s.quantity+" sold"+(s.flavor?" | "+s.flavor:"")+" | "+s.payment_method}))
 ].sort((a,b)=>b.date.localeCompare(a.date));
 renderTable($("financeTransactions"),["Date","Type","Amount","Details"],lines.map(l=>[l.date,l.type,money(l.amount),l.detail]));
}
// Private in-person sales entry. Existing online orders remain separate.
const offlineModal=$("offlineSaleModal");
$("addOfflineSale").addEventListener("click",()=>{
 $("offlineSaleForm").reset();
 $("offlineSoldOn").value=dateInET();
 $("offlineSaleMessage").textContent="";
 modal(offlineModal,true);
});
$("offlineSaleClose").addEventListener("click",()=>modal(offlineModal,false));
offlineModal.addEventListener("click",e=>{if(e.target===offlineModal)modal(offlineModal,false);});
$("offlineSaleForm").addEventListener("submit",async e=>{
 e.preventDefault();
 const button=$("offlineSubmit");
 const date=$("offlineSoldOn").value;
 const qty=Number($("offlineQuantity").value);
 const amount=Number($("offlineAmount").value);
 if(!date||!Number.isInteger(qty)||qty<1||!Number.isFinite(amount)||amount<0){
   $("offlineSaleMessage").textContent="Enter a valid date, quantity and received amount.";
   return;
 }
 button.disabled=true;
 try{
  const {error}=await supabaseClient.from("offline_sales").insert({
   sold_on:date, source:$("offlineSource").value,
   event_name:$("offlineEvent").value.trim()||null,
   flavor:$("offlineFlavor").value.trim()||null,
   quantity:qty,amount_received:amount,
   payment_method:$("offlineMethod").value,
   notes:$("offlineNotes").value.trim()||null
  });
  if(error)throw error;
  modal(offlineModal,false);
  await load();
 }catch(error){showError($("offlineSaleMessage"),error);}
 finally{button.disabled=false;}
});
const timer=setInterval(()=>{
 if($("dashboardWrapper").hidden)return;
 clearInterval(timer);load();
},250);
document.querySelectorAll('.dashboard-nav-link[data-section="calendar"],.dashboard-nav-link[data-section="trends"]').forEach(btn=>{
 btn.addEventListener("click",load);
});
})();