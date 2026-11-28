// Android App Links verification. Set ANDROID_SHA256 (shown in the APK build summary) in Render.
export const dynamic = 'force-dynamic';
export function GET() {
  const fp = (process.env.ANDROID_SHA256 ?? '').trim();
  return Response.json([{
    relation: ['delegate_permission/common.handle_all_urls'],
    target: { namespace: 'android_app', package_name: 'com.ashrafabdalla.securex', sha256_cert_fingerprints: fp ? [fp] : [] },
  }]);
}
