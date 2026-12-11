"""Production personal-account alerts tested with Android doubles and synthetic HTTPS replies."""
import os,subprocess,ast
from pathlib import Path
root=Path(__file__).resolve().parents[1]
tree=ast.parse((root/'tests/native-admin-alerts.py').read_text(encoding='utf-8'))
prefix=next(ast.literal_eval(n.value) for n in tree.body if isinstance(n,ast.Assign) and any(isinstance(t,ast.Name) and t.id=='prefix' for t in n.targets))
prefix=prefix[:prefix.index(' public static void main')].replace('public class ApprovalAlertTest','public class AccountAlertTest').replace('Intent opened;','Intent opened;int studyClears;')
source=(root/'android-native/src/io/github/grenthoxha/fakultetionline/AccountStatusAlerts.java').read_text(encoding='utf-8')
body=source[source.index('public final class AccountStatusAlerts'):].replace('public final class AccountStatusAlerts','static final class AccountStatusAlerts',1)
assert body.count('schedule(c);checkAsync(c,false);')==1
body=body.replace('schedule(c);checkAsync(c,false);','schedule(c);')
tests=r'''
 static class AdminApprovalAlerts{static final class Reply{final int status;final String body;Reply(int s,String b){status=s;body=b;}}static Reply fetchPath(String p,String d,String t)throws Exception{throw new IOException("not used");}static void clear(Context c){}}
 static class ScheduledReminders{static void clear(Context c){c.studyClears++;}}
 static class FacultyWidgets{static void clear(Context c){c.studyClears++;}}
 static class PomodoroNotifications{static void clear(Context c){c.studyClears++;}}
 static JSONObject access(String status,boolean ready,int version)throws Exception{return new JSONObject().put("status",status).put("ready",ready).put("version",version);}
 static String accountGrant(String device,String token,String status,boolean ready)throws Exception{return new JSONObject().put("deviceId",device).put("token",token).put("expires",System.currentTimeMillis()+30*86400000L).put("baseline",access(status,ready,1)).toString();}
 static AdminApprovalAlerts.Reply reply(String status,boolean ready,int version)throws Exception{return new AdminApprovalAlerts.Reply(200,access(status,ready,version).toString());}
 public static void main(String[] args)throws Exception{
  Context c=new Context();String device=id('a'),token=id('b');AccountStatusAlerts.sync(c,accountGrant(device,token,"pending",false));
  ok(c.jobs.job!=null&&c.jobs.job.persisted&&c.jobs.job.interval==15*60000L);AccountStatusAlerts.schedule(c);ok(c.jobs.scheduled==1);
  AccountStatusAlerts.check(c,(d,t)->reply("pending",false,1),()->true);ok(c.notifications.posts==0&&c.jobs.job!=null);
  AccountStatusAlerts.check(c,(d,t)->{ok(d.equals(device)&&t.equals(token));return reply("approved",false,2);},()->true);ok(c.notifications.posts==1);ok(c.notifications.active.get(AccountStatusAlerts.NOTICE).title.equals("Llogaria jote u aprovua"));
  AccountStatusAlerts.check(c,(d,t)->reply("approved",true,3),()->true);ok(c.notifications.posts==2&&c.notifications.active.get(AccountStatusAlerts.NOTICE).title.equals("Llogaria jote është gati"));
  Notification n=c.notifications.active.get(AccountStatusAlerts.NOTICE);ok(n.visibility==Notification.VISIBILITY_PRIVATE&&n.publicVersion.text.equals("Përditësim i llogarisë")&&n.autoCancel);ok(c.opened.extras.get(AccountStatusAlerts.OPEN).equals(device));
  c.notifications.cancel(AccountStatusAlerts.NOTICE);AccountStatusAlerts.check(c,(d,t)->reply("approved",true,4),()->true);ok(c.notifications.posts==2&&c.notifications.active.isEmpty());
  AccountStatusAlerts.sync(c,accountGrant(device,id('c'),"pending",false));AccountStatusAlerts.check(c,(d,t)->reply("approved",true,4),()->true);ok(c.notifications.posts==2);
  int cleared=c.studyClears;AccountStatusAlerts.check(c,(d,t)->reply("suspended",false,5),()->true);ok(c.notifications.posts==3&&c.studyClears>cleared&&c.jobs.job!=null);
  AccountStatusAlerts.check(c,(d,t)->reply("rejected",false,6),()->true);ok(c.notifications.posts==4);AccountStatusAlerts.check(c,(d,t)->reply("pending",false,7),()->true);ok(c.notifications.posts==5);
  AccountStatusAlerts.check(c,(d,t)->reply("pending",true,8),()->true);ok(c.notifications.posts==5); // inconsistent ready state is rejected
  AccountStatusAlerts.check(c,(d,t)->{throw new IOException("offline");},()->true);ok(AccountStatusAlerts.valid(c));
  AccountStatusAlerts.check(c,(d,t)->reply("approved",true,8),()->false);ok(c.notifications.posts==5);
  c.notifications.enabled=false;AccountStatusAlerts.check(c,(d,t)->{throw new AssertionError("no fetch without permission");},()->true);ok(c.jobs.job==null);c.notifications.enabled=true;AccountStatusAlerts.schedule(c);ok(c.jobs.job!=null);
  AccountStatusAlerts.check(c,(d,t)->{AccountStatusAlerts.sync(c,accountGrant(id('d'),id('e'),"pending",false));return reply("approved",true,9);},()->true);ok(c.notifications.posts==5&&AccountStatusAlerts.scope(c).equals(id('d')));
  AccountStatusAlerts.check(c,(d,t)->reply("approved",true,2),()->true);ok(c.notifications.posts==6&&c.opened.extras.get(AccountStatusAlerts.OPEN).equals(id('d')));
  AccountStatusAlerts.check(c,(d,t)->new AdminApprovalAlerts.Reply(403,"<html>edge unavailable</html>"),()->true);ok(AccountStatusAlerts.valid(c));
  cleared=c.studyClears;AccountStatusAlerts.check(c,(d,t)->new AdminApprovalAlerts.Reply(401,"{\"error\":\"SESSION_REVOKED\"}"),()->true);ok(AccountStatusAlerts.scope(c).isEmpty()&&c.jobs.job==null&&c.studyClears>cleared);
  AccountStatusAlerts.sync(c,accountGrant(device,token,"approved",true));AccountStatusAlerts.prefs(c).edit().putLong("expires",1).apply();AccountStatusAlerts.check(c,(d,t)->{throw new AssertionError("no expired-token fetch");},()->true);ok(c.jobs.job==null&&AccountStatusAlerts.scope(c).isEmpty());
  System.out.println("PASS: "+checks+" personal approval/readiness, deduplication, permission, account isolation and revocation checks");
 }
'''
folder=root/'.build/account-alert-tests';folder.mkdir(parents=True,exist_ok=True)
(folder/'AccountAlertTest.java').write_text(prefix+tests+body+'\n}',encoding='utf-8')
java=Path(os.environ['JAVA_HOME'])/'bin';jar=root/'.build/widget-tests/json.jar'
subprocess.run([str(java/'javac'),'--release','17','-encoding','UTF-8','-cp',str(jar),str(folder/'AccountAlertTest.java')],check=True)
subprocess.run([str(java/'java'),'-cp',str(folder)+os.pathsep+str(jar),'AccountAlertTest'],check=True)
