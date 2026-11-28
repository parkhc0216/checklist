/* 영수증 체크리스트 — 앱 설치용 서비스 워커
   앱을 열면 휴대폰에 저장해 둔 화면을 바로 띄우고(빠르게 열림),
   그 사이 인터넷에서 새 내용을 받아 저장해 둬요. 새 내용은 다음에 열 때 보여요.

   안전장치: 사이트가 멈춰서('Site not available' 등) 다른 페이지가 와도
   진짜 체크리스트 화면이 아니면 저장하지 않아요. 그래서 포스기 앱은 저장해 둔 화면으로 계속 열리고 인쇄돼요. */
var CACHE = "receipt-checklist-v5";
var ASSETS = ["./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./icon-maskable-512.png"];
var MARK = 'name="receipt-checklist-app"';          /* index.html 안에만 있는 표시 */

/* 진짜 체크리스트 화면인지 확인 */
function isApp(res) {
  if (!res || !res.ok || res.redirected) return Promise.resolve(false);
  if (!/text\/html/i.test(res.headers.get("content-type") || "")) return Promise.resolve(false);
  return res.clone().text().then(function (t) { return t.indexOf(MARK) >= 0; }, function () { return false; });
}
/* 아이콘·앱 정보 파일 자리에 안내 페이지(HTML)가 오면 저장하지 않음 */
function isAsset(res) {
  if (!res || !res.ok || res.redirected) return false;
  return !/text\/html/i.test(res.headers.get("content-type") || "");
}

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return fetch("./", { cache: "no-store" }).then(function (res) {
      return isApp(res).then(function (ok) {
        if (!ok) throw new Error("not the app");    /* 이상한 페이지면 새 버전 설치를 멈추고 예전 것을 그대로 씀 */
        return c.put("./", res);
      });
    }).then(function () {
      return Promise.all(ASSETS.map(function (u) {
        return fetch(u, { cache: "no-store" }).then(function (r) { if (isAsset(r)) return c.put(u, r); }, function () {});
      }));
    });
  }));
  self.skipWaiting();
});

self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (e) {
  var req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;

  /* 앱 화면(페이지)은 주소가 / 이든 /index.html 이든 같은 칸에 저장 */
  var nav = req.mode === "navigate";
  if (nav) {
    /* 이 앱 자기 화면만 맡고, 같은 주소 아래 다른 페이지·다른 앱은 건드리지 않음 */
    var base = new URL("./", self.registration.scope).pathname;
    if (url.pathname !== base && url.pathname !== base + "index.html") return;
  }
  var key = nav ? "./" : req;

  /* 뒤에서 새 내용 받아 오기 → 진짜 앱 파일일 때만 저장 */
  var fresh = fetch(req).then(function (res) {
    var check = nav ? isApp(res) : Promise.resolve(isAsset(res));
    return check.then(function (ok) {
      if (!ok) return res;
      var copy = res.clone();
      return caches.open(CACHE).then(function (c) { return c.put(key, copy); }).then(function () { return res; });
    });
  });

  /* 저장된 게 있으면 바로 보여 주고, 없을 때만 인터넷 응답을 기다림 */
  e.respondWith(
    caches.open(CACHE)
      .then(function (c) { return c.match(key); })
      .then(function (hit) { return hit || fresh; })
      .catch(function () { return caches.match("./"); })
  );
  e.waitUntil(fresh.then(function () {}, function () {}));
});
