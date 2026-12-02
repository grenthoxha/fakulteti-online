package io.github.grenthoxha.fakultetionline;

import android.app.*;
import android.content.*;
import android.graphics.drawable.Icon;
import android.os.Build;
import org.json.*;
import java.util.*;

/** A separate queue for the verified administrator's chosen courses/professors. */
public final class RoomWatchReminders extends BroadcastReceiver {
    static final String PREFS="room_watch_reminders_v1",CHANNEL="room_watch",TICK="io.github.grenthoxha.fakultetionline.ROOM_WATCH_TICK";
    static SharedPreferences prefs(Context c){return c.getSharedPreferences(PREFS,Context.MODE_PRIVATE);}
    static String scope(Context c){return prefs(c).getString("scope","");}
    static boolean authorized(Context c){SharedPreferences admin=AdminApprovalAlerts.prefs(c);String token=admin.getString("token","");return AdminApprovalAlerts.valid(c)&&prefs(c).getString("device","").equals(AdminApprovalAlerts.scope(c))&&!token.isEmpty()&&token.equals(admin.getString("verified_token",""))&&System.currentTimeMillis()-admin.getLong("checked",0)<8*3600000L;}
    static boolean permitted(Context c){NotificationManager m=c.getSystemService(NotificationManager.class);NotificationChannel channel=new NotificationChannel(CHANNEL,"Lëndët dhe profesorët",NotificationManager.IMPORTANCE_HIGH);channel.enableVibration(true);m.createNotificationChannel(channel);return m.areNotificationsEnabled()&&m.getNotificationChannel(CHANNEL).getImportance()!=NotificationManager.IMPORTANCE_NONE;}
    static JSONArray jobs(Context c){try{return new JSONArray(prefs(c).getString("jobs","[]"));}catch(JSONException ignored){return new JSONArray();}}
    static PendingIntent alarm(Context c){return PendingIntent.getBroadcast(c,885,new Intent(c,RoomWatchReminders.class).setAction(TICK),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);}
    static synchronized void clear(Context c){c.getSystemService(AlarmManager.class).cancel(alarm(c));NotificationManager m=c.getSystemService(NotificationManager.class);for(String id:prefs(c).getStringSet("posted",Collections.emptySet()))try{m.cancel(Integer.parseInt(id));}catch(NumberFormatException ignored){}prefs(c).edit().clear().apply();}
    static synchronized void sync(Context c,String payload){
        if(payload.length()>80000)return;
        try{
            JSONObject p=new JSONObject(payload);if(!p.optBoolean("enabled")){clear(c);return;}
            String scope=p.getString("scope"),device=p.getString("deviceId");long expires=p.getLong("expires"),now=System.currentTimeMillis();JSONArray input=p.getJSONArray("jobs"),clean=new JSONArray();
            if(p.optInt("schema")!=1||scope.isEmpty()||scope.length()>300||!device.matches("[a-f0-9]{64}")||!device.equals(AdminApprovalAlerts.scope(c))||!AdminApprovalAlerts.valid(c)||expires<=now||expires>now+16*86400000L||input.length()>80)return;
            Set<String> ids=new HashSet<>();for(int i=0;i<input.length();i++){
                JSONObject j=input.getJSONObject(i);String id=j.getString("id"),title=j.getString("title"),detail=j.getString("detail");long at=j.getLong("at");
                if(!id.startsWith("reminder:roomwatch:")||id.length()>240||!ids.add(id)||title.trim().isEmpty()||title.length()>180||detail.length()>500||at<now-600000||at>now+15*86400000L)return;
                clean.put(new JSONObject().put("id",id).put("title",title).put("detail",detail).put("at",at));
            }
            if(!scope.equals(scope(c))||!device.equals(prefs(c).getString("device","")))clear(c);
            prefs(c).edit().putString("scope",scope).putString("device",device).putString("jobs",clean.toString()).putLong("expires",expires).apply();reschedule(c);
        }catch(JSONException ignored){}
    }
    static synchronized void reschedule(Context c){
        AlarmManager m=c.getSystemService(AlarmManager.class);m.cancel(alarm(c));if(!authorized(c)||!permitted(c)||prefs(c).getLong("expires",0)<=System.currentTimeMillis())return;
        long next=Long.MAX_VALUE,now=System.currentTimeMillis();Set<String> sent=prefs(c).getStringSet("delivered",Collections.emptySet());JSONArray jobs=jobs(c);
        for(int i=0;i<jobs.length();i++){JSONObject j=jobs.optJSONObject(i);if(j!=null&&!sent.contains(j.optString("id"))&&j.optLong("at")>=now-600000)next=Math.min(next,j.optLong("at"));}
        if(next==Long.MAX_VALUE)return;long at=Math.max(now+1000,next);
        try{if(Build.VERSION.SDK_INT<31||m.canScheduleExactAlarms())m.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,at,alarm(c));else m.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,at,alarm(c));}
        catch(SecurityException denied){m.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,at,alarm(c));}
    }
    static JSONObject state(Context c){try{return new JSONObject().put("permission",permitted(c)).put("enabled",authorized(c)&&!scope(c).isEmpty()).put("count",jobs(c).length());}catch(JSONException ignored){return new JSONObject();}}
    @Override public void onReceive(Context c,Intent intent){
        if(!TICK.equals(intent.getAction())){reschedule(c);return;}
        synchronized(RoomWatchReminders.class){
            if(!authorized(c)){clear(c);return;}if(!permitted(c)||prefs(c).getLong("expires",0)<=System.currentTimeMillis())return;
            Set<String> sent=new HashSet<>(prefs(c).getStringSet("delivered",Collections.emptySet())),posted=new HashSet<>(prefs(c).getStringSet("posted",Collections.emptySet()));JSONArray jobs=jobs(c);long now=System.currentTimeMillis();
            for(int i=0;i<jobs.length();i++){JSONObject j=jobs.optJSONObject(i);if(j==null||sent.contains(j.optString("id"))||j.optLong("at")>now)continue;
                if(j.optLong("at")>=now-600000){int id=10000+Math.floorMod(j.optString("id").hashCode(),Integer.MAX_VALUE-10000);
                    Intent open=new Intent(c,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra(DemoNotifications.OPEN_ITEM,j.optString("id")).putExtra(DemoNotifications.OPEN_SCOPE,scope(c));PendingIntent action=PendingIntent.getActivity(c,id,open,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
                    try{Notification n=new Notification.Builder(c,CHANNEL).setSmallIcon(R.drawable.ic_notification).setLargeIcon(Icon.createWithResource(c,R.mipmap.ic_launcher)).setContentTitle(j.optString("title")).setContentText(j.optString("detail")).setStyle(new Notification.BigTextStyle().bigText(j.optString("detail"))).setContentIntent(action).setAutoCancel(true).setVisibility(Notification.VISIBILITY_PRIVATE).setCategory(Notification.CATEGORY_REMINDER).build();c.getSystemService(NotificationManager.class).notify(id,n);posted.add(String.valueOf(id));}catch(SecurityException denied){continue;}
                }sent.add(j.optString("id"));
            }
            if(sent.size()>400){Set<String> active=new HashSet<>();for(int i=0;i<jobs.length();i++)active.add(jobs.optJSONObject(i).optString("id"));sent.retainAll(active);}
            prefs(c).edit().putStringSet("delivered",sent).putStringSet("posted",posted).apply();reschedule(c);
        }
    }
}
