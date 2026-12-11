"""Compile existing Android resources and Java against API 35 without signing or installing an APK."""
from pathlib import Path
import os
import subprocess
import tempfile
import shutil

root = Path(__file__).resolve().parents[1]
tool = Path(os.environ['ANDROID_BUILD_TOOLS']) / ('aapt2.exe' if os.name == 'nt' else 'aapt2')
platform = Path(os.environ['ANDROID_JAR'])
javac = Path(os.environ['JAVA_HOME']) / 'bin' / 'javac'
cache = root / '.build'
cache.mkdir(exist_ok=True)
with tempfile.TemporaryDirectory(dir=cache) as tmp:
    out = Path(tmp)
    resources = out / 'resources.zip'
    resource_dir = out / 'res'
    shutil.copytree(root / 'android-native/res', resource_dir)
    icon_dir = resource_dir / 'mipmap-xxxhdpi'
    icon_dir.mkdir(exist_ok=True)
    shutil.copyfile(root / 'assets/fakulteti-online-logo-192.png', icon_dir / 'ic_launcher.png')
    subprocess.run([tool,'compile','--dir',resource_dir,'-o',resources],check=True)
    subprocess.run([tool,'link','-I',platform,'--manifest',root/'android-native/AndroidManifest.xml','--java',out,'-o',out/'unsigned.apk',resources],check=True)
    classes = out/'classes'
    classes.mkdir()
    sources = [*sorted((root/'android-native/src').rglob('*.java')),*sorted(out.rglob('R.java'))]
    subprocess.run([javac,'--release','17','-encoding','UTF-8','-classpath',platform,'-d',classes,*sources],check=True)
    print('PASS compiled Android manifest, resources and',len(sources),'Java sources')
