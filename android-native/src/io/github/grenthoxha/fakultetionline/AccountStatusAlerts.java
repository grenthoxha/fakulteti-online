package io.github.grenthoxha.fakultetionline;

import android.app.*;
import android.app.job.*;
import android.content.*;
import android.graphics.drawable.Icon;
import org.json.*;
import java.util.*;
import java.util.function.BooleanSupplier;

/** Personal account-status notifications for every registered user, never other accounts. */
public final class AccountStatusAlerts extends JobService {
    static final int JOB=883,NOTICE=884;
    static final String PREFS="account_status_alerts_v1",CHANNEL="account_status",OPEN="fakulteti_account_alert_scope";
    private static boolean polling;
    private volatile boolean stopped;
    interface Fetcher{AdminApprovalAlerts.Reply get(String device,String token)throws Exception;}
    static SharedPreferences prefs(Context c){return c.getSharedPreferences(PREFS,Context.MODE_PRIVATE);}
    static String scope(Context c){return prefs(c).getString("device","");}
    static boolean valid(Context c){return !scope(c).isEmpty()&&prefs(c).getLong("expires",0)>System.currentTimeMillis();}
    static boolean permitted(Context c){
        NotificationManager m=c.getSystemService(NotificationManager.class);NotificationChannel channel=new NotificationChannel(CHANNEL,"Llogaria dhe qasja",NotificationManager.IMPORTANCE_HIGH);channel.enableVibration(true);m.createNotificationChannel(channel);
        return m.areNotificationsEnabled()&&m.getNotificationChannel(CHANNEL).getImportance()!=NotificationManager.IMPORTANCE_NONE;
    }
    static boolean validState(JSONObject p){return Arrays.asList("pending","approved","rejected","suspended").contains(p.optString("status"))&&p.opt("ready") instanceof Boolean&&p.optLong("version",0)>0&&(!p.optBoolean("ready")||p.optString("status").equals("approved"));}
    static synchronized void clear(Context c){c.getSystemService(JobScheduler.class).cancel(JOB);c.getSystemService(NotificationManager.class).cancel(NOTICE);prefs(c).edit().clear().apply();}
    static synchronized void sync(Context c,String payload){
        if(payload.length()>2200)return;
        try{
            JSONObject p=new JSONObject(payload),baseline=p.getJSONObject("baseline");String device=p.getString("deviceId"),token=p.getString("token");long expires=p.getLong("expires"),now=System.currentTimeMillis();
            if(!device.matches("[a-f0-9]{64}")||!token.matches("[a-f0-9]{64}")||expires<=now||expires>now+31*86400000L||!validState(baseline))return;
            boolean first=!scope(c).equals(device);if(first)clear(c);
            SharedPreferences.Editor edit=prefs(c).edit().putString("device",device).putString("token",token).putLong("expires",expires);
            if(first||prefs(c).getString("last","").isEmpty())edit.putString("last",baseline.toString());edit.apply();
            schedule(c);checkAsync(c,false);
        }catch(JSONException ignored){}
    }
    static synchronized boolean schedule(Context c){
        JobScheduler m=c.getSystemService(JobScheduler.class);if(!valid(c)||!permitted(c)){m.cancel(JOB);return false;}
        if(m.getPendingJob(JOB)!=null)return true;
        return m.schedule(new JobInfo.Builder(JOB,new ComponentName(c,AccountStatusAlerts.class)).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPeriodic(15*60000L).setPersisted(true).build())==JobScheduler.RESULT_SUCCESS;
    }
    static JSONObject state(Context c){try{return new JSONObject().put("registered",valid(c)).put("permission",permitted(c)).put("enabled",valid(c)&&permitted(c)&&c.getSystemService(JobScheduler.class).getPendingJob(JOB)!=null).put("deviceId",scope(c));}catch(JSONException ignored){return new JSONObject();}}
    static void checkAsync(Context c,boolean force){Context app=c.getApplicationContext();if(!force&&System.currentTimeMillis()-prefs(app).getLong("checked",0)<60000)return;new Thread(()->check(app,(d,t)->AdminApprovalAlerts.fetchPath("/api/account/alerts/status",d,t),()->true),"Fakulteti-account-check").start();}
    static void clearStudyNotifications(Context c){ScheduledReminders.clear(c);FacultyWidgets.clear(c);PomodoroNotifications.clear(c);AdminApprovalAlerts.clear(c);}
    static String[] message(JSONObject current){
        String status=current.optString("status");
        if(status.equals("approved"))return current.optBoolean("ready")?new String[]{"Llogaria jote është gati","Hape Fakulteti dhe vazhdo me drejtimin tënd."}:new String[]{"Llogaria jote u aprovua","Administratori po cakton drejtimin dhe vitin e studimit."};
        if(status.equals("rejected"))return new String[]{"Kërkesa nuk u aprovua","Hape Fakulteti për ta parë gjendjen e llogarisë."};
        if(status.equals("suspended"))return new String[]{"Qasja është pezulluar","Hape Fakulteti për ta parë gjendjen e llogarisë."};
        return new String[]{"Kërkesa është në shqyrtim","Administratori po e shqyrton kërkesën tënde për qasje."};
    }
    static void check(Context c,Fetcher fetcher,BooleanSupplier active){
        final String device,token;
        synchronized(AccountStatusAlerts.class){if(polling)return;if(!valid(c)){clear(c);return;}if(!permitted(c)){c.getSystemService(JobScheduler.class).cancel(JOB);return;}polling=true;device=scope(c);token=prefs(c).getString("token","");}
        try{
            AdminApprovalAlerts.Reply response=fetcher.get(device,token);
            synchronized(AccountStatusAlerts.class){
                if(!active.getAsBoolean()||!scope(c).equals(device)||!prefs(c).getString("token","").equals(token))return;
                if(response.status==401||response.status==403){try{JSONObject e=new JSONObject(response.body);if(e.has("error")){if(Arrays.asList("SESSION_REVOKED","ALERT_TOKEN_REVOKED","REQUEST_NOT_FOUND").contains(e.optString("error")))clearStudyNotifications(c);clear(c);}}catch(JSONException ignored){}return;}
                if(response.status!=200)return;
                JSONObject current=new JSONObject(response.body);if(!validState(current))return;
                JSONObject previous=new JSONObject(prefs(c).getString("last","{}"));
                if(!current.optString("status").equals("approved"))clearStudyNotifications(c);
                boolean changed=!current.optString("status").equals(previous.optString("status"))||current.optBoolean("ready")!=previous.optBoolean("ready");
                if(changed){
                    if(!permitted(c))return;
                    String[] message=message(current);Intent intent=new Intent(c,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra(OPEN,device);
                    PendingIntent open=PendingIntent.getActivity(c,NOTICE,intent,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
                    Notification publicView=new Notification.Builder(c,CHANNEL).setSmallIcon(R.drawable.ic_notification).setContentTitle("Fakulteti").setContentText("Përditësim i llogarisë").build();
                    Notification n=new Notification.Builder(c,CHANNEL).setSmallIcon(R.drawable.ic_notification).setLargeIcon(Icon.createWithResource(c,R.mipmap.ic_launcher)).setContentTitle(message[0]).setContentText(message[1]).setStyle(new Notification.BigTextStyle().bigText(message[1])).setContentIntent(open).setAutoCancel(true).setVisibility(Notification.VISIBILITY_PRIVATE).setPublicVersion(publicView).build();
                    c.getSystemService(NotificationManager.class).notify(NOTICE,n);
                }
                prefs(c).edit().putString("last",current.toString()).putLong("checked",System.currentTimeMillis()).apply();
            }
        }catch(Exception ignored){/* Retry without consuming a state transition after network or permission failures. */}
        finally{synchronized(AccountStatusAlerts.class){polling=false;}}
    }
    @Override public boolean onStartJob(JobParameters p){stopped=false;new Thread(()->{check(this,(d,t)->AdminApprovalAlerts.fetchPath("/api/account/alerts/status",d,t),()->!stopped);jobFinished(p,false);},"Fakulteti-account-job").start();return true;}
    @Override public boolean onStopJob(JobParameters p){stopped=true;return true;}
}
