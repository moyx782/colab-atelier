'use strict'
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()))
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()))
// Never cache or intercept images, APIs, sign-in, uploads, or public gallery routes.
self.addEventListener('fetch',event=>{
 const req=event.request
 if(req.method!=='GET'||req.mode!=='navigate'||new URL(req.url).pathname!==new URL('manage',self.location).pathname)return
 event.respondWith(fetch(req).catch(()=>new Response(
 '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>拾光工作室</title><body style="margin:12vh 8vw;background:#101719;color:#f5f3ea;font:18px/1.7 system-ui"><h1>拾光工作室</h1><p>暂时连不上画廊。恢复网络后可重新进入后台。</p><a style="display:inline-block;padding:14px 24px;border-radius:13px;color:#101719;background:#b8efd9" href="manage?app=1">重新连接</a></body></html>',
 {headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'"}})))
})
