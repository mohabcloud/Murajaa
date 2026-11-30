// functions/__/[[path]].js
// ✅ جسر Cloudflare Pages لتمرير مسارات مصادقة Firebase (/__/auth/* و /__/firebase/*) عبر نطاق murajaa.pages.dev

const FIREBASE_AUTH_ORIGIN = "https://murajaaapp-9667e.firebaseapp.com";

export async function onRequest(context) {
  const incomingUrl = new URL(context.request.url);
  const targetUrl = new URL(
    incomingUrl.pathname + incomingUrl.search,
    FIREBASE_AUTH_ORIGIN
  );

  // ✅ نسخ ترويسات الطلب مع حذف host ليضبطها Cloudflare تلقائياً على خادم Firebase
  const headers = new Headers(context.request.headers);
  headers.delete("host");

  const init = {
    method: context.request.method,
    headers,
    // ⚠️ مهم جداً: منع المتصفح/الخادم من تتبّع التوجيهات تلقائياً حتى تصل إعادة التوجيه لـ accounts.google.com للمستخدم مباشرةً
    redirect: "manual",
  };

  if (context.request.method !== "GET" && context.request.method !== "HEAD") {
    init.body = context.request.body;
  }

  const upstreamResponse = await fetch(targetUrl.toString(), init);
  const responseHeaders = new Headers(upstreamResponse.headers);

  // ✅ إعادة كتابة أي توجيه يعود إلى نطاق firebaseapp.com ليبقى على نطاق تطبيقك
  const location = responseHeaders.get("location");
  if (location && location.startsWith(FIREBASE_AUTH_ORIGIN)) {
    responseHeaders.set(
      "location",
      location.replace(FIREBASE_AUTH_ORIGIN, incomingUrl.origin)
    );
  }

  return new Response(upstreamResponse.body, {
    status: upstreamResponse.status,
    statusText: upstreamResponse.statusText,
    headers: responseHeaders,
  });
}
