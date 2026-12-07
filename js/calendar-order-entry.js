/* Calendar Add Order. Independent from trends and other dashboard controls. */
(function () {
 "use strict";
 function setup() {
  const get=id=>document.getElementById(id);
  const openButton=get("addCalendarOrder");
  const modal=get("calendarOrderModal");
  const form=get("calendarOrderForm");
  const closeButton=get("calendarOrderClose");
  const saveButton=get("calendarOrderSave");
  const message=get("calendarOrderMessage");
  if(!openButton||!modal||!form||!closeButton||!saveButton||!message){
   console.error("Calendar order controls could not be initialized.");
   return;
  }
  if(openButton.dataset.calendarReady==="true")return;
  openButton.dataset.calendarReady="true";
  const today=()=>{
   const parts=new Intl.DateTimeFormat("en-US",{
    timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"
   }).formatToParts(new Date());
   const value=type=>parts.find(part=>part.type===type).value;
   return value("year")+"-"+value("month")+"-"+value("day");
  };
  function show() {
   form.reset();
   const selectedDate=get("calDate")?.value;
   get("calendarOrderDate").value=selectedDate||today();
   get("calendarOrderDuration").value="30";
   message.textContent="";
   modal.classList.add("active");
   get("calendarOrderCustomer").focus();
  }
  function close() {modal.classList.remove("active");openButton.focus();}
  openButton.addEventListener("click",show);
  closeButton.addEventListener("click",close);
  modal.addEventListener("click",event=>{if(event.target===modal)close();});
  modal.addEventListener("keydown",event=>{
   if(event.key==="Escape"){event.preventDefault();close();}
  });
  form.addEventListener("submit",async event=>{
   event.preventDefault();
   if(!form.reportValidity())return;
   const customer=get("calendarOrderCustomer").value.trim();
   const date=get("calendarOrderDate").value;
   const quantity=Number(get("calendarOrderQuantity").value);
   const start=get("calendarOrderTime").value||null;
   const duration=start?Number(get("calendarOrderDuration").value):null;
   if(!customer||!date||!Number.isInteger(quantity)||quantity<1||
    (start&&(!Number.isInteger(duration)||duration<1||duration>1440))){
    message.textContent="Enter a valid customer name, date, quantity and duration.";
    return;
   }
   if(typeof supabaseClient==="undefined"){
    message.textContent="The database connection is unavailable. Refresh the dashboard and try again.";
    return;
   }
   saveButton.disabled=true;
   saveButton.textContent="Saving...";
   message.textContent="Saving your order...";
   try {
    const {data,error}=await supabaseClient.rpc("create_calendar_custom_order",{
     p_customer_name:customer,
     p_phone:get("calendarOrderPhone").value.trim(),
     p_email:get("calendarOrderEmail").value.trim(),
     p_quantity:quantity,
     p_flavor:get("calendarOrderFlavor").value.trim(),
     p_notes:get("calendarOrderNotes").value.trim(),
     p_date:date,
     p_time:start,
     p_duration:duration,
     p_fulfillment:get("calendarOrderFulfillment").value
    });
    if(error)throw error;
    close();
    document.dispatchEvent(new CustomEvent("jacksons:calendar-order-added",{detail:{id:data,date}}));
   } catch(error) {
    console.error("Unable to add calendar order:",error);
    message.textContent=error?.message||"Unable to save this order. Check the form and retry.";
   } finally {
    saveButton.disabled=false;
    saveButton.textContent="Add Order";
   }
  });
 }
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",setup,{once:true});
 else setup();
})();
