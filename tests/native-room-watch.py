"""Production room-watch receiver: isolated queue, verified owner, updates, permission and taps."""
import ast,os,subprocess
from pathlib import Path
root=Path(__file__).resolve().parents[1]
tree=ast.parse((root/'tests/native-reminders.py').read_text(encoding='utf-8'))
prefix=next(ast.literal_eval(n.value) for n in tree.body if isinstance(n,ast.Assign) and any(isinstance(t,ast.Name) and t.id=='prefix' for t in n.targets))
prefix=prefix[:prefix.index(' static int checks;')].replace('public class ReminderTest','public class RoomWatchTest')
prefix=prefix.replace('SharedPreferences p=new SharedPreferences();','Map<String,SharedPreferences> stores=new HashMap<>();')
prefix=prefix.replace('return p;}','return stores.computeIfAbsent(n,k->new SharedPreferences());}')
prefix=prefix.replace('int getImportance(){return importance;}}','void enableVibration(boolean b){}int getImportance(){return importance;}}')
prefix+='''
 static class AdminApprovalAlerts{
  static SharedPreferences prefs(Context c){return c.getSharedPreferences("admin",0);}
  static boolean valid(Context c){return prefs(c).getLong("expires",0)>System.currentTimeMillis();}
  static String scope(Context c){return prefs(c).getString("device","");}
 }
 static int checks;static void ok(boolean value){checks++;if(!value)throw new AssertionError("check "+checks);}
 static String device="a".repeat(64),token="b".repeat(64);
 static void admin(Context c,boolean verified){AdminApprovalAlerts.prefs(c).edit().putString("device",device).putString("token",token).putString("verified_token",verified?token:"").putLong("expires",System.currentTimeMillis()+86400000).putLong("checked",System.currentTimeMillis()).apply();}
 static JSONObject job(String id,long at)throws Exception{return new JSONObject().put("id",id).put("title","Hyrje në psikologji").put("detail","10:00 · Arta Gashi · Salla 02").put("at",at);}
 static String payload(String scope,JSONArray jobs)throws Exception{return new JSONObject().put("schema",1).put("scope",scope).put("deviceId",device).put("enabled",true).put("expires",System.currentTimeMillis()+86400000).put("jobs",jobs).toString();}
 public static void main(String[] args)throws Exception{
  Context c=new Context();long now=System.currentTimeMillis();String a="reminder:roomwatch:a",b="reminder:roomwatch:b";
  RoomWatchReminders.sync(c,payload("owner",new JSONArray().put(job(a,now+60000))));ok(c.alarm.due==0&&RoomWatchReminders.scope(c).isEmpty());
  admin(c,false);RoomWatchReminders.sync(c,payload("owner",new JSONArray().put(job(a,now+60000))));ok(c.alarm.due==0);ok(!RoomWatchReminders.authorized(c));
  admin(c,true);RoomWatchReminders.reschedule(c);ok(c.alarm.due==now+60000);ok(RoomWatchReminders.state(c).getBoolean("enabled"));
  RoomWatchReminders.sync(c,payload("owner",new JSONArray().put(job(a,now+120000))));ok(c.alarm.due==now+120000);
  RoomWatchReminders.sync(c,payload("owner",new JSONArray()));ok(c.alarm.due==0);
  RoomWatchReminders.sync(c,payload("owner",new JSONArray().put(job(a,now-100))));new RoomWatchReminders().onReceive(c,new Intent().setAction(RoomWatchReminders.TICK));ok(c.notifications.posts==1);ok(c.opened.extras.get("scope").equals("owner")&&c.opened.extras.get("item").equals(a));
  new RoomWatchReminders().onReceive(c,new Intent().setAction(RoomWatchReminders.TICK));ok(c.notifications.posts==1);
  RoomWatchReminders.sync(c,payload("owner",new JSONArray().put(job(a,now-100))));ok(c.alarm.due==0);
  RoomWatchReminders.sync(c,payload("owner",new JSONArray().put(job(b,now+60000))));c.alarm.due=0;new RoomWatchReminders().onReceive(c,new Intent().setAction("android.intent.action.BOOT_COMPLETED"));ok(c.alarm.due==now+60000);
  c.alarm.exact=false;RoomWatchReminders.reschedule(c);ok(c.alarm.inexactCalls>0);
  c.notifications.enabled=false;RoomWatchReminders.reschedule(c);ok(c.alarm.due==0);c.notifications.enabled=true;
  RoomWatchReminders.sync(c,payload("owner",new JSONArray().put(job("reminder:exam:not-watch",now+60000))));ok(RoomWatchReminders.jobs(c).getJSONObject(0).getString("id").equals(b));
  c.getSharedPreferences("personal",0).edit().putString("scope","student").apply();RoomWatchReminders.clear(c);ok(c.notifications.active.isEmpty()&&RoomWatchReminders.scope(c).isEmpty());ok(c.getSharedPreferences("personal",0).getString("scope","").equals("student"));
  RoomWatchReminders.sync(c,payload("owner",new JSONArray().put(job(b,now+60000))));AdminApprovalAlerts.prefs(c).edit().putString("verified_token","wrong").apply();new RoomWatchReminders().onReceive(c,new Intent().setAction(RoomWatchReminders.TICK));ok(RoomWatchReminders.scope(c).isEmpty()&&c.alarm.due==0);
  admin(c,true);RoomWatchReminders.sync(c,payload("owner",new JSONArray().put(job(b,now+60000))));AdminApprovalAlerts.prefs(c).edit().putLong("checked",now-9*3600000L).apply();RoomWatchReminders.reschedule(c);ok(c.alarm.due==0);
  admin(c,true);RoomWatchReminders.reschedule(c);ok(c.alarm.due==now+60000);
  System.out.println("PASS: "+checks+" native room-watch verification, scheduling, isolation, tap, permission and revocation checks");
 }
'''
source=(root/'android-native/src/io/github/grenthoxha/fakultetionline/RoomWatchReminders.java').read_text(encoding='utf-8')
body=source[source.index('public final class RoomWatchReminders'):].replace('public final class RoomWatchReminders','static final class RoomWatchReminders',1)
folder=root/'.build/room-watch-tests';folder.mkdir(parents=True,exist_ok=True)
(folder/'RoomWatchTest.java').write_text(prefix+body+'\n}',encoding='utf-8')
java=Path(os.environ['JAVA_HOME'])/'bin';jar=root/'.build/widget-tests/json.jar'
subprocess.run([str(java/'javac'),'--release','17','-encoding','UTF-8','-cp',str(jar),str(folder/'RoomWatchTest.java')],check=True)
subprocess.run([str(java/'java'),'-cp',str(folder)+os.pathsep+str(jar),'RoomWatchTest'],check=True)
