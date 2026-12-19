// Cobranzas Fénix · service worker (v349: vive en una carpeta, ej. GitHub Pages /fenix/app/)
// v305: cada tipo de aviso tiene su dibujito blanco arriba en la barra (b-*.png) y su círculo de color en la cortina (n-*.png).
//       Android arriba solo usa la silueta: con el ícono cuadrado mostraba un cuadrado blanco. Si no se sabe el tipo, va el fénix.
// 1) Apertura: el arranque (index.html, chiquito) sale guardado al instante y se renueva por detrás.
//    La app de verdad la maneja el arranque (viene de Apps Script y queda guardada en el celu).
// 2) Notificaciones (Firebase Cloud Messaging): globito + botones. El copiloto del celu del auto
//    usa una notificación fija con "✓ Listo" y "⏭ Otro" que se contestan sin abrir la app.
// No toca los datos ni las llamadas a Google (salvo los dos botones del copiloto).
var BASE = new URL(self.registration.scope).pathname; // carpeta de la app (ej. /fenix/app/)
function _ruta(u){ u = String(u || '/'); return u.charAt(0) === '/' && u.indexOf(BASE) !== 0 ? BASE + u.slice(1) : u; }
var CACHE = 'fenix-app';
var CACHE_LIB = 'fenix-libs-1';
var CACHE_SHARE = 'fenix-share';
var CACHE_CFG = 'fenix-cfg';
self.addEventListener('install', function(e){ self.skipWaiting(); });
self.addEventListener('activate', function(e){ e.waitUntil(self.clients.claim()); });

self.addEventListener('fetch', function(e){
  var u = e.request.url;
  // compartir desde otra app (texto, captura o audio) → se guarda y abre la app con lo compartido
  if (e.request.method === 'POST' && new URL(u).pathname === BASE + 'compartir') {
    e.respondWith(e.request.formData().then(function(fd){
      var f = fd.get('img'), q = [];
      ['title','text','url'].forEach(function(k){ var v = fd.get(k); if (v) q.push(k+'='+encodeURIComponent(v)); });
      if (f && f.size) {
        return caches.open(CACHE_SHARE).then(function(c){
          return c.put('/compartida', new Response(f, {headers:{'Content-Type': f.type || 'application/octet-stream', 'X-Nombre': encodeURIComponent(f.name || '')}}));
        }).then(function(){ return Response.redirect(BASE + '?goto=shareimg'+(q.length?'&'+q.join('&'):''), 303); });
      }
      return Response.redirect(BASE+(q.length?'?'+q.join('&'):''), 303);
    }).catch(function(){ return Response.redirect(BASE, 303); }));
    return;
  }
  // herramientas (imagen, gráficos, ordenar) y letras: se guardan la primera vez y después andan sin señal
  if (e.request.method === 'GET' && /^https:\/\/(cdnjs\.cloudflare\.com|fonts\.googleapis\.com|fonts\.gstatic\.com)\//.test(u)) {
    e.respondWith(caches.open(CACHE_LIB).then(function(c){
      return c.match(e.request).then(function(r){
        if (r) return r;
        return fetch(e.request).then(function(resp){ if (resp && (resp.ok || resp.type === 'opaque')) c.put(e.request, resp.clone()); return resp; });
      });
    }));
    return;
  }
  if (e.request.mode !== 'navigate') return;
  try { if (/^\/privacidad/.test(new URL(e.request.url).pathname)) return; } catch(_) {} // v309: la política de privacidad se abre tal cual (no el arranque de Fénix)
  // v303: el arranque sale del celu al instante y se renueva por detrás. Solo se guarda si la respuesta es buena
  // (antes se guardaba cualquier cosa: una página de error de Netlify pisaba la copia buena).
  // Solo se guarda si es el arranque de verdad (una página de "sitio pausado" con código 200 no pisa la copia buena).
  var red = fetch(e.request).then(function(r){
    if (r && r.ok && r.type === 'basic') {
      r.clone().text().then(function(t){
        if (t.indexOf('__FENIX_LDR') < 0) return;
        return caches.open(CACHE).then(function(c){ return c.put('/', new Response(t, {headers: {'Content-Type': 'text/html; charset=utf-8'}})); });
      }).catch(function(){});
    }
    return r;
  });
  e.respondWith(caches.open(CACHE).then(function(c){ return c.match('/'); }).then(function(guardada){
    if (guardada) { e.waitUntil(red.catch(function(){})); return guardada; }
    return red.catch(function(){ return Response.error(); });
  }));
});

// ── Notificaciones ─────────────────────────────────────────
// v305: ícono según el tipo de aviso. Apps Script puede mandarlo en "tipo"; si no, se deduce de la pantalla que abre.
var _TIPOS = {plata:1, cobro:1, ruta:1, pasadas:1, pedido:1, aviso:1, copi:1, candado:1, alerta:1};
function _tipoDe(d){
  d = d || {};
  if (d.tipo && _TIPOS[d.tipo]) return d.tipo;
  if (d.kind === 'copi') return 'copi';
  var u = String(d.url || ''), t = String(d.title || '');
  if (t.indexOf('🔐') === 0) return 'candado';
  if (u.indexOf('goto=transferencias') >= 0) return 'plata';
  if (u.indexOf('goto=cobros') >= 0) return 'cobro';
  if (u.indexOf('goto=diagnostico') >= 0) return 'alerta';
  if (u.indexOf('goto=pasadas') >= 0) return 'pasadas';
  if (u.indexOf('goto=pedidos') >= 0) return 'pedido';
  if (u.indexOf('goto=avisocli') >= 0) return 'aviso';
  if (u.indexOf('goto=ruta') >= 0 || u.indexOf('goto=copiloto') >= 0) return 'ruta';
  return '';
}
function _ico(d){ var t = _tipoDe(d); return t ? {icon: 'n-'+t+'.png', badge: 'b-'+t+'.png'} : {icon: 'icon-192.png', badge: 'badge-96.png'}; }
function _copiNotif(d){
  var cuerpo = d.body || '';
  var ic = _ico({kind: 'copi'});
  return self.registration.showNotification(d.title || 'Fénix · copiloto', {
    body: cuerpo,
    icon: ic.icon,
    badge: ic.badge,
    tag: 'copi',
    renotify: d.sonar === '1',
    silent: d.sonar !== '1',
    requireInteraction: true,
    vibrate: d.sonar === '1' ? [60, 40, 60] : undefined,
    data: {url: _ruta(d.url || '/?goto=copiloto'), kind: 'copi', k: d.k || ''},
    actions: d.k ? [{action: 'copi-listo', title: '✓ Listo'}, {action: 'copi-otro', title: '⏭ Otro'}] : []
  });
}
self.addEventListener('push', function(e){
  var d = {};
  try { var j = e.data ? e.data.json() : {}; d = j.data || (j.notification ? {title: j.notification.title, body: j.notification.body} : j) || {}; }
  catch (err) { try { d = {body: e.data.text()}; } catch (_) {} }
  if (d.kind === 'copi') { e.waitUntil(_copiNotif(d)); return; }
  if (d.kind === 'copi-fin') { e.waitUntil(self.registration.getNotifications({tag: 'copi'}).then(function(l){ l.forEach(function(n){ n.close(); }); })); return; }
  var titulo = d.title || 'Cobranzas Fénix';
  var url = _ruta(d.url || '/');
  var acciones = [{action: 'abrir', title: 'Abrir'}];
  if (url.indexOf('goto=ruta') >= 0) acciones = [{action: 'abrir', title: '🚚 Ver ruta'}];
  if (url.indexOf('goto=pasadas') >= 0) acciones = [{action: 'abrir', title: '🕑 Ver pasadas'}];
  if (url.indexOf('goto=diagnostico') >= 0) acciones = [{action: 'abrir', title: '🔎 Revisar'}];
  if (url.indexOf('goto=pedidos') >= 0) acciones = [{action: 'abrir', title: '📩 Ver pedido'}];
  if (url.indexOf('goto=transferencias') >= 0) acciones = [{action: 'abrir', title: '💸 Ver'}];
  if (url.indexOf('goto=avisocli') >= 0) acciones = [{action: 'abrir', title: '📲 Avisar'}];
  var ic = _ico({tipo: d.tipo, url: url, title: titulo});
  e.waitUntil(self.registration.showNotification(titulo, {
    body: d.body || '',
    icon: ic.icon,
    badge: ic.badge,
    tag: d.tag || 'fenix',
    renotify: true,
    vibrate: [80, 40, 80],
    data: {url: url},
    actions: acciones
  }));
});

// Los botones del copiloto le avisan al servidor sin abrir la app (código y dirección los deja la app en el celu)
function _copiAccion(act, k){
  return caches.open(CACHE_CFG).then(function(c){ return c.match('/__cfg'); })
    .then(function(r){ return r ? r.json() : null; })
    .then(function(cfg){
      if (!cfg || !cfg.exec) throw new Error('sin datos');
      return fetch(cfg.exec, {method: 'POST', headers: {'Content-Type': 'text/plain;charset=utf-8'},
        body: JSON.stringify({accion: 'copiAccion', payload: {act: act, k: k}, pin: cfg.pin || '', dev: cfg.dev || ''})});
    })
    .then(function(r){ return r.json(); })
    .then(function(res){
      if (res && res.notif) return _copiNotif(res.notif);
      if (res && res.fin) return self.registration.getNotifications({tag: 'copi'}).then(function(l){ l.forEach(function(n){ n.close(); }); });
    })
    .catch(function(){
      return self.registration.showNotification('Fénix · copiloto', {body: 'No pude avisar (¿sin señal?). Tocá para abrir.', icon: 'n-copi.png', badge: 'b-copi.png', tag: 'copi', data: {url: _ruta('/?goto=copiloto'), kind: 'copi'}});
    });
}

self.addEventListener('notificationclick', function(e){
  var data = e.notification.data || {};
  if (data.kind === 'copi' && (e.action === 'copi-listo' || e.action === 'copi-otro')) {
    e.waitUntil(_copiAccion(e.action === 'copi-listo' ? 'listo' : 'otro', data.k || ''));
    return;
  }
  e.notification.close();
  var url = _ruta(data.url || '/');
  e.waitUntil(self.clients.matchAll({type: 'window', includeUncontrolled: true}).then(function(lista){
    for (var i = 0; i < lista.length; i++) {
      var c = lista[i];
      if ('navigate' in c && 'focus' in c) { return c.navigate(url).then(function(w){ return (w || c).focus(); }).catch(function(){ return c.focus(); }); }
    }
    return self.clients.openWindow(url);
  }));
});
