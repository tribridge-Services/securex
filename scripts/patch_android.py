"""Wires the native SECUREX module, App Links, permissions and branding into the generated RN project."""
import pathlib, re, sys

app, host = pathlib.Path(sys.argv[1]), sys.argv[2]
a = app / "android"

mp = next((a / "app/src/main/java").rglob("MainApplication.kt"))
s = mp.read_text()
if "SecureXPackage()" not in s:
    s2 = re.sub(r"(PackageList\(this\)\.packages\.apply \{)", r"\1\n              add(SecureXPackage())", s, count=1)
    assert s2 != s, "MainApplication.kt layout changed: cannot register SecureXPackage"
    mp.write_text(s2)

mf = a / "app/src/main/AndroidManifest.xml"
m = mf.read_text()
m = re.sub(r"(<manifest[^>]*>)", r'\1\n    <uses-permission android:name="android.permission.DETECT_SCREEN_CAPTURE" />', m, count=1)
filters = f"""
      <intent-filter android:autoVerify="true">
        <action android:name="android.intent.action.VIEW" />
        <category android:name="android.intent.category.DEFAULT" />
        <category android:name="android.intent.category.BROWSABLE" />
        <data android:scheme="https" android:host="{host}" android:pathPrefix="/s/" />
      </intent-filter>
      <intent-filter>
        <action android:name="android.intent.action.VIEW" />
        <category android:name="android.intent.category.DEFAULT" />
        <category android:name="android.intent.category.BROWSABLE" />
        <data android:scheme="securex" android:host="s" />
      </intent-filter>
    """
assert "</activity>" in m, "AndroidManifest.xml layout changed"
m = m.replace("</activity>", filters + "</activity>", 1)
mf.write_text(m)

gp = a / "gradle.properties"
gp.write_text(gp.read_text().replace("newArchEnabled=true", "newArchEnabled=false"))

sx = a / "app/src/main/res/values/strings.xml"
sx.write_text(re.sub(r'(<string name="app_name">)[^<]*(</string>)', r"\1SECUREX\2", sx.read_text()))
print("Android project patched.")
