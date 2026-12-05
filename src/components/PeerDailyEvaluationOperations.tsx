import { useCallback,useEffect,useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import "./PeerDailyEvaluationOperations.css";

type ReminderSlot={key:"slot_1"|"slot_2"|"slot_3";time:string;enabled:boolean};
type ReminderSettings={timezone:string;can_edit:boolean;slots:ReminderSlot[]};
type Activity={
 evaluation_date:string;
 total_evaluators:number;
 completed_evaluators:number;
 in_progress_evaluators:number;
 not_started_evaluators:number;
 not_completed_evaluators:number;
 total_required_ratings:number;
 completed_ratings:number;
 pending_ratings:number;
 status:"Not Started Today"|"In Progress"|"Completed Today"|"Not Completed Today";
};
type Notification={id:string;title:string;message:string;action_key:string;created_at:string;read_at:string|null};
type Props={client:SupabaseClient|null;teamId:string;onRateTeammates?:()=>void};

const DEFAULT_SLOTS:ReminderSlot[]=[
 {key:"slot_1",time:"12:00",enabled:true},
 {key:"slot_2",time:"15:00",enabled:true},
 {key:"slot_3",time:"21:00",enabled:true}
];
const errorText=(e:unknown)=>e&&typeof e==="object"&&"message" in e?String((e as {message:unknown}).message):"Daily Evaluation activity could not be loaded.";
const VAPID_PUBLIC_KEY=import.meta.env.VITE_WEB_PUSH_VAPID_PUBLIC_KEY??"";
const vapidKeyBytes=(value:string)=>{const padding="=".repeat((4-value.length%4)%4);const raw=atob(value.replace(/-/g,"+").replace(/_/g,"/")+padding);return Uint8Array.from([...raw].map(char=>char.charCodeAt(0))).buffer;};

export default function PeerDailyEvaluationOperations({client,teamId,onRateTeammates}:Props){
 const [settings,setSettings]=useState<ReminderSettings>({timezone:"Asia/Kolkata",can_edit:false,slots:DEFAULT_SLOTS});
 const [activity,setActivity]=useState<Activity|null>(null);
 const [notifications,setNotifications]=useState<Notification[]>([]);
 const [loading,setLoading]=useState(true);
 const [saving,setSaving]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [pushEnabled,setPushEnabled]=useState(false);
 const [pushBusy,setPushBusy]=useState(false);

 const load=useCallback(async()=>{
  if(!client||!teamId){setLoading(false);return;}
  setLoading(true);setError("");
  const failures:string[]=[];
  try{
   const [settingsResult,activityResult,notificationResult]=await Promise.allSettled([
    client.rpc("peer_evolution_get_reminder_settings",{p_team_id:teamId}),
    client.rpc("peer_evolution_get_activity",{p_team_id:teamId}),
    client.rpc("peer_evolution_get_my_notifications",{p_team_id:teamId,p_limit:20})
   ]);
   if(settingsResult.status==="rejected"){
    failures.push("Reminder settings: "+errorText(settingsResult.reason));
   }else if(settingsResult.value.error){
    failures.push("Reminder settings: "+errorText(settingsResult.value.error));
   }else{
    const next=settingsResult.value.data as ReminderSettings|null;
    setSettings({...((next??{timezone:"Asia/Kolkata",can_edit:false}) as ReminderSettings),slots:Array.isArray(next?.slots)?next.slots:DEFAULT_SLOTS});
   }
   if(activityResult.status==="rejected"){
    failures.push("Completion activity: "+errorText(activityResult.reason));
    setActivity(null);
   }else if(activityResult.value.error){
    failures.push("Completion activity: "+errorText(activityResult.value.error));
    setActivity(null);
   }else{
    setActivity(activityResult.value.data as Activity);
   }
   if(notificationResult.status==="rejected"){
    failures.push("In-app reminders: "+errorText(notificationResult.reason));
    setNotifications([]);
   }else if(notificationResult.value.error){
    failures.push("In-app reminders: "+errorText(notificationResult.value.error));
    setNotifications([]);
   }else{
    setNotifications(Array.isArray(notificationResult.value.data)?notificationResult.value.data as Notification[]:[]);
   }
   if(failures.length)setError(failures.join(" · "));
  }catch(e){
   setError(errorText(e));
  }finally{setLoading(false);}
 },[client,teamId]);

 useEffect(()=>{void load();},[load]);

 useEffect(()=>{
  let disposed=false;
  setPushEnabled(false);
  if(!client||!teamId||!("serviceWorker" in navigator)||!("PushManager" in window))return;
  void navigator.serviceWorker.ready.then(async registration=>{
   const subscription=await registration.pushManager.getSubscription();
   if(disposed)return;
   if(!subscription){setPushEnabled(false);return;}
   // A browser subscription is origin-scoped, not team-scoped. Re-register it
   // for this signed-in user's active team; otherwise the UI can say Push is
   // enabled while the server has no endpoint for this team/user pair.
   const result=await client.functions.invoke("peer-evolution-push",{
    body:{action:"subscribe",team_id:teamId,subscription:subscription.toJSON()}
   });
   if(disposed)return;
   if(result.error){
    setPushEnabled(false);
    setError("Web Push is not registered for this team: "+errorText(result.error));
    return;
   }
   setPushEnabled(true);
  }).catch(e=>{
   if(!disposed){
    setPushEnabled(false);
    setError("Web Push registration could not be checked: "+errorText(e));
   }
  });
  return()=>{disposed=true;};
 },[client,teamId]);

 const enablePush=async()=>{
  if(!client||!teamId)return;
  if(!VAPID_PUBLIC_KEY){setError("Web Push setup is not configured for this deployment.");return;}
  if(!("serviceWorker" in navigator)||!("PushManager" in window)||!("Notification" in window)){setError("This browser does not support Web Push.");return;}
  setPushBusy(true);setError("");setNotice("");
  try{
   let permission=Notification.permission;
   if(permission==="default")permission=await Notification.requestPermission();
   if(permission!=="granted")throw new Error("Allow notifications in your browser settings to enable Web Push.");
   const registration=await navigator.serviceWorker.ready;
   let subscription=await registration.pushManager.getSubscription();
   if(!subscription)subscription=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:vapidKeyBytes(VAPID_PUBLIC_KEY)});
   const result=await client.functions.invoke("peer-evolution-push",{body:{action:"subscribe",team_id:teamId,subscription:subscription.toJSON()}});
   if(result.error)throw result.error;
   setPushEnabled(true);
   setNotice("Web Push is enabled on this device. In-app reminders remain available as fallback.");
  }catch(e){setError(errorText(e));}
  finally{setPushBusy(false);}
 };

 const disablePush=async()=>{
  if(!client||!teamId)return;
  setPushBusy(true);setError("");setNotice("");
  try{
   const registration=await navigator.serviceWorker.ready;
   const subscription=await registration.pushManager.getSubscription();
   if(subscription){
    const result=await client.functions.invoke("peer-evolution-push",{body:{action:"unsubscribe",team_id:teamId,endpoint:subscription.endpoint}});
    if(result.error)throw result.error;
    await subscription.unsubscribe();
   }
   setPushEnabled(false);
   setNotice("Web Push has been disabled on this device.");
  }catch(e){setError(errorText(e));}
  finally{setPushBusy(false);}
 };

 const updateSlot=(key:ReminderSlot["key"],patch:Partial<ReminderSlot>)=>{
  setSettings(current=>({...current,slots:current.slots.map(slot=>slot.key===key?{...slot,...patch}:slot)}));
 };
 const save=async()=>{
  if(!client||!settings.can_edit)return;
  if(settings.slots.length!==3||new Set(settings.slots.map(slot=>slot.time)).size!==3){
   setError("Choose three different reminder times.");
   return;
  }
  setSaving(true);setError("");setNotice("");
  try{
   const [one,two,three]=settings.slots;
   const result=await client.rpc("peer_evolution_update_reminder_settings",{
    p_team_id:teamId,
    p_slot_1_time:one.time,
    p_slot_1_enabled:one.enabled,
    p_slot_2_time:two.time,
    p_slot_2_enabled:two.enabled,
    p_slot_3_time:three.time,
    p_slot_3_enabled:three.enabled
   });
   if(result.error)throw result.error;
   setSettings(result.data as ReminderSettings);
   setNotice("Reminder schedule saved. Times are interpreted in Indian Standard Time.");
  }catch(e){setError(errorText(e));}
  finally{setSaving(false);}
 };

 const markRead=async(id:string)=>{
  if(!client)return;
  const result=await client.rpc("peer_evolution_mark_notification_read",{p_notification_id:id});
  if(result.error){setError(errorText(result.error));return;}
  setNotifications(rows=>rows.map(row=>row.id===id?{...row,read_at:new Date().toISOString()}:row));
 };

 return <section className="peer-evolution-operations">
  <header className="peer-evolution-operations-head">
   <div><span>TEAM ACCOUNTABILITY</span><h3>Reminders & Completion Activity</h3><p>Completion metadata only. Ratings, scores and feedback remain private.</p></div>
   <button type="button" onClick={()=>void load()} disabled={loading}>Refresh</button>
  </header>
  {error&&<p className="peer-operations-error" role="alert">{error}</p>}
  {notice&&<p className="peer-operations-notice" role="status">{notice}</p>}
  <section className="peer-operations-card">
   <div className="peer-operations-title"><div><b>DAILY EVALUATION REMINDERS</b><small>Timezone: Indian Standard Time (Asia/Kolkata)</small></div><span>{settings.can_edit?"TEAM OWNER":"VIEW ONLY"}</span></div>
   <div className="peer-operations-slots">
    {settings.slots.map((slot,index)=><div className="peer-operations-slot" key={slot.key}>
     <label><span>REMINDER {index+1}</span><input aria-label={`Reminder ${index+1} time IST`} type="time" value={slot.time} disabled={!settings.can_edit||saving} onChange={e=>updateSlot(slot.key,{time:e.target.value})}/></label>
     <label className="peer-operations-switch"><span>{slot.enabled?"ENABLED":"DISABLED"}</span><input type="checkbox" role="switch" checked={slot.enabled} disabled={!settings.can_edit||saving} onChange={e=>updateSlot(slot.key,{enabled:e.target.checked})}/></label>
    </div>)}
   </div>
   {settings.can_edit?<button className="peer-operations-save" type="button" onClick={()=>void save()} disabled={saving}>{saving?"Saving…":"Save reminder schedule"}</button>:<p className="peer-operations-muted">Only the Team Owner can change reminder times or enabled slots.</p>}
   <div className="peer-operations-push-control"><div><b>WEB PUSH</b><small>{VAPID_PUBLIC_KEY?"Enable browser notifications on this device.":"VAPID configuration is required before Web Push can be enabled."}</small></div>{VAPID_PUBLIC_KEY?<button type="button" onClick={()=>void(pushEnabled?disablePush():enablePush())} disabled={pushBusy}>{pushBusy?"Updating…":pushEnabled?"Disable push on this device":"Enable push on this device"}</button>:<span>SETUP REQUIRED</span>}</div>
   <p className="peer-operations-policy">Reminders continue after partial submissions. They stop only when every required N−1 teammate rating is submitted for the day. No early-stop option exists.</p>
  </section>

  <section className="peer-operations-card">
   <div className="peer-operations-title"><div><b>DAILY EVALUATION ACTIVITY</b><small>{activity?.evaluation_date??"Today's IST evaluation day"} · anonymous team progress</small></div><span>{activity?.total_evaluators??0} EVALUATORS</span></div>
   {loading?<p className="peer-operations-muted">Loading completion activity…</p>:!activity||activity.total_evaluators===0?<p className="peer-operations-muted">No evaluation activity is available for today.</p>:
    <div className="peer-operations-aggregate">
     <div className="peer-operations-aggregate-status"><span>TEAM STATUS</span><b>{activity.status}</b></div>
     <div className="peer-operations-aggregate-progress"><i style={{width:activity.total_required_ratings?`${activity.completed_ratings/activity.total_required_ratings*100}%`:"0%"}}/></div>
     <div className="peer-operations-aggregate-count"><strong>{activity.completed_ratings}/{activity.total_required_ratings}</strong><span>ratings completed · {activity.pending_ratings} pending</span></div>
     <div className="peer-operations-aggregate-grid">
      <div><b>{activity.completed_evaluators}</b><span>Completed</span></div>
      <div><b>{activity.in_progress_evaluators}</b><span>In Progress</span></div>
      <div><b>{activity.not_started_evaluators}</b><span>Not Started</span></div>
      <div><b>{activity.not_completed_evaluators}</b><span>Not Completed</span></div>
     </div>
    </div>}
   <p className="peer-operations-privacy">Privacy protection: only team-wide totals are shown. No evaluator, recipient, player slot, pair, rating, score, evidence, feedback or submission identity is exposed.</p>
  </section>

  <section className="peer-operations-card">
   <div className="peer-operations-title"><div><b>MY REMINDERS</b><small>Web Push is available when configured; private in-app reminders are the fallback</small></div><span>{notifications.filter(item=>!item.read_at).length} UNREAD</span></div>
   {!notifications.length?<p className="peer-operations-muted">No reminders yet.</p>:<div className="peer-operations-notifications">{notifications.map(item=><article key={item.id} className={item.read_at?"read":""}><div><b>{item.title}</b><small>{new Date(item.created_at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} IST</small></div><p>{item.message}</p><div className="peer-operations-notification-actions">{item.action_key==="rate_teammates"&&<button type="button" onClick={()=>{onRateTeammates?.();void markRead(item.id);}}>Rate Teammates</button>}{!item.read_at&&<button type="button" onClick={()=>void markRead(item.id)}>Mark read</button>}</div></article>)}</div>}
  </section>
 </section>;
}
