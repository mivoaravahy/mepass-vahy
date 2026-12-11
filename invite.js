/*
 * MODE INVITÉ pour ME Pass Admin (Supabase).
 *
 * - Écran de connexion : bouton « Mode invité » -> code à 6 chiffres donné par l'administrateur.
 * - Invité : voit les données de l'administrateur en direct, peut AJOUTER (code 2004 demandé à l'enregistrement),
 *   ne voit aucun bouton Modifier / Supprimer. Les ajouts passent par la fonction SQL guest_add (le serveur refuse tout le reste).
 * - Administrateur : Paramètres > Invitation = code à 6 chiffres, qui change après chaque utilisation.
 *
 * Ce fichier doit être chargé AVANT sync.js (voir index.html).
 */
(function () {
  "use strict";

  var SUPABASE_URL = "https://jwrzoxbqkgzhcionvqus.supabase.co";
  var SUPABASE_KEY = "sb_publishable_JkxbaAB8qLJOntR8TmD_wQ_2zJDJmrI";
  var STORE_KEY = "coffre.data.v2", TONO_ADD_KEY = "tono_added";
  var SYNC_KEYS = [STORE_KEY, "coffre.creator.v1", TONO_ADD_KEY, "tono_deleted", "tono_edited"];
  var OWNER_K = "invite.owner", PEND_K = "invite.pending", GUEST_AUTH = "sb-invite-auth";

  var ls = window.localStorage;
  var rawSet = Storage.prototype.setItem;   // écriture directe (sans passer par la synchronisation de sync.js)
  var gc = null, ownerFallback = null, channel = null, startApp = null, applyTimer = null, flushing = false;

  // ---------- utilitaires ----------
  function T(k, o) {
    var s = typeof tr === "function" ? tr(k) : k;
    return o ? s.replace(/\{(\w+)\}/g, function (m, n) { return o[n] != null ? o[n] : m; }) : s;
  }
  function msg(m) { try { if (typeof toast === "function") toast(m); } catch (e) {} }
  function canon(v) {
    if (v === null || typeof v !== "object") return JSON.stringify(v);
    if (Array.isArray(v)) return "[" + v.map(canon).join(",") + "]";
    return "{" + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ":" + canon(v[k]); }).join(",") + "}";
  }
  function readLocal(k) { try { var r = ls.getItem(k); return r === null ? undefined : JSON.parse(r); } catch (e) { return undefined; } }
  function writeLocal(k, v) { try { rawSet.call(ls, k, JSON.stringify(v)); } catch (e) {} }
  function hasLib() { return !!(window.supabase && window.supabase.createClient); }
  function isGuest() { try { return !!ls.getItem(OWNER_K); } catch (e) { return false; } }
  window.__isGuest = isGuest;

  function guestClient() {
    if (!gc) gc = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { storageKey: GUEST_AUTH, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storage: ls }
    });
    return gc;
  }
  function ownerClient() {   // client de l'administrateur : celui de sync.js s'il est partagé, sinon un client qui réutilise la même session
    if (window.__sbClient) return window.__sbClient;
    if (!ownerFallback) ownerFallback = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: true, autoRefreshToken: false, detectSessionInUrl: false, storage: ls }
    });
    return ownerFallback;
  }
  function hasOwnerSession() {
    try { for (var i = 0; i < ls.length; i++) { var k = ls.key(i); if (k && /^sb-.*-auth-token$/.test(k)) return true; } } catch (e) {}
    return false;
  }
  function errText(e) {
    var m = String(e && e.message || e || "");
    if (/anonymous/i.test(m)) return T("Le mode invité n'est pas activé sur le serveur (Supabase : Allow anonymous sign-ins).");
    if (/fetch|network|failed|timeout/i.test(m)) return T("Pas de connexion Internet.");
    return m || T("Erreur inconnue.");
  }

  // ---------- ajouts en attente (envoyés dès que le réseau revient) ----------
  function getPend() { try { return JSON.parse(ls.getItem(PEND_K) || "[]") || []; } catch (e) { return []; } }
  function setPend(a) { try { rawSet.call(ls, PEND_K, JSON.stringify(a)); } catch (e) {} }
  function idOf(k, x) { return k === STORE_KEY ? String(x && x.id || "") : String(x && x.titre || "").trim().toLowerCase(); }
  function withPending(k, val) {   // données de l'administrateur + ajouts de cet invité pas encore reçus par le serveur
    if (k !== STORE_KEY && k !== TONO_ADD_KEY) return val;
    var arr = Array.isArray(val) ? val.slice() : [], seen = {};
    arr.forEach(function (x) { seen[idOf(k, x)] = 1; });
    getPend().forEach(function (p) {
      if (p.key !== k) return;
      var i = idOf(k, p.item); if (seen[i]) return; seen[i] = 1;
      if (k === STORE_KEY) arr.unshift(p.item); else arr.push(p.item);
    });
    return arr;
  }
  async function flushPending() {
    if (flushing || !isGuest()) return;
    var list = getPend(); if (!list.length) return;
    flushing = true;
    try {
      for (var i = 0; i < list.length; i++) {
        var p = list[i], r = await guestClient().rpc("guest_add", { p_key: p.key, p_item: p.item });
        if (r.error && !/^(P0001|42501)$/.test(String(r.error.code || ""))) throw r.error;   // erreur réseau : on garde pour plus tard
        setPend(getPend().filter(function (x) { return !(x.key === p.key && idOf(p.key, x.item) === idOf(p.key, p.item)); }));
      }
    } catch (e) {}
    flushing = false;
  }
  window.__inviteAdd = function (key, item) { var p = getPend(); p.push({ key: key, item: item }); setPend(p); flushPending(); };

  // ---------- lecture des données de l'administrateur ----------
  function applyKey(k, val) {
    val = withPending(k, val);
    if (canon(val) === canon(readLocal(k))) return false;
    writeLocal(k, val); return true;
  }
  async function pull(owner) {
    var r = await guestClient().from("app_data").select("key,value").eq("user_id", owner).in("key", SYNC_KEYS);
    if (r.error) throw r.error;
    var got = {}, changed = false;
    (r.data || []).forEach(function (row) { got[row.key] = 1; if (applyKey(row.key, row.value)) changed = true; });
    SYNC_KEYS.forEach(function (k) {
      if (got[k]) return;
      if ((k === STORE_KEY || k === TONO_ADD_KEY) && getPend().some(function (p) { return p.key === k; })) { if (applyKey(k, [])) changed = true; }
      else if (ls.getItem(k) !== null) { try { ls.removeItem(k); } catch (e) {} changed = true; }
    });
    return changed;
  }
  function scheduleApply() {
    clearTimeout(applyTimer);
    applyTimer = setTimeout(function () {
      var ok = false;
      try { ok = window.__syncApply ? window.__syncApply() : false; } catch (e) {}
      if (!ok) scheduleApply();
    }, 800);
  }
  function subscribe(owner) {
    var c = guestClient();
    if (channel) { try { c.removeChannel(channel); } catch (e) {} }
    channel = c.channel("guest_" + owner)
      .on("postgres_changes", { event: "*", schema: "public", table: "app_data", filter: "user_id=eq." + owner }, function (p) {
        var row = p && p.new; if (!row || SYNC_KEYS.indexOf(row.key) < 0) return;
        if (applyKey(row.key, row.value)) scheduleApply();
      }).subscribe();
  }
  function clearGuest() {
    try { if (gc) gc.auth.signOut(); } catch (e) {}
    [OWNER_K, PEND_K, GUEST_AUTH, "sb.dirty"].concat(SYNC_KEYS).forEach(function (k) { try { ls.removeItem(k); } catch (e) {} });
  }
  async function resync() {
    if (!isGuest()) return;
    try {
      var g = await guestClient().rpc("guest_owner");
      if (!g.error && !g.data) { clearGuest(); location.reload(); return; }   // l'administrateur a retiré cet invité
      if (!g.error && await pull(g.data)) scheduleApply();
    } catch (e) {}
    flushPending();
  }
  window.addEventListener("online", resync);
  document.addEventListener("visibilitychange", function () { if (!document.hidden) resync(); });
  setInterval(function () { if (isGuest()) flushPending(); }, 15000);

  // ---------- démarrage de l'application ----------
  async function guestBoot() {   // true = l'application peut démarrer en mode invité
    var c = guestClient(), s = null;
    try { var r = await c.auth.getSession(); s = r && r.data && r.data.session; } catch (e) {}
    if (!s) { if (!navigator.onLine && ls.getItem(STORE_KEY) !== null) return true; clearGuest(); return false; }
    try {
      var g = await c.rpc("guest_owner");
      if (g.error) throw g.error;
      if (!g.data) { clearGuest(); return false; }
      await pull(g.data); subscribe(g.data); flushPending();
    } catch (e) { /* hors-ligne : on ouvre avec les données déjà enregistrées */ }
    return true;
  }
  window.__inviteReady = function (cb) {
    var started = false;
    startApp = function () { if (started) return; started = true; cb(); };
    var normal = function () { if (window.SyncReady) window.SyncReady(startApp); else startApp(); };
    if (hasLib() && isGuest()) guestBoot().then(function (ok) { if (ok) startApp(); else normal(); }); else normal();
  };

  // ---------- écran de connexion : bouton « Mode invité » ----------
  var css = document.createElement("style");
  css.textContent =
    ".ivb{display:block;width:100%;height:46px;margin:0 0 8px;border-radius:12px;border:1px solid var(--line,#dcd8cc);background:var(--card,#fff);color:var(--ink,#1f2420);font-size:16px;font-weight:600}" +
    ".ivb.pri{background:var(--acc,#2f5d46);border-color:var(--acc,#2f5d46);color:#fff}.ivb:disabled{opacity:.6}" +
    "#ivp h2{margin:0 0 6px;font-size:20px}#ivp p{margin:0 0 14px;color:var(--mut,#6b726c);font-size:14px}" +
    "#ivp input{text-align:center;letter-spacing:8px;font-size:24px!important}#iverr{min-height:18px;margin:0 0 8px;color:var(--bad,#a8372b);font-size:14px}" +
    ".ivcode{font-size:32px;font-weight:700;letter-spacing:8px;text-align:center;margin:12px 0;font-variant-numeric:tabular-nums}";
  document.head.appendChild(css);

  function addGuestButton(o) {
    var bx = o.querySelector(".bx") || o.firstElementChild; if (!bx) return;
    var b = document.createElement("button"); b.id = "ivbtn"; b.type = "button"; b.className = "ivb"; b.textContent = T("Mode invité");
    bx.appendChild(b);
    b.onclick = function () { showCodeForm(o, bx); };
  }
  function showCodeForm(o, bx) {
    var kids = [].slice.call(bx.children); kids.forEach(function (k) { k.style.display = "none"; });
    var p = document.createElement("div"); p.id = "ivp";
    p.innerHTML = "<h2>" + T("Mode invité") + "</h2><p>" + T("Entre le code à 6 chiffres donné par l'administrateur.") + "</p>" +
      '<input id="ivin" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="off" placeholder="000000"><div id="iverr"></div>' +
      '<button type="button" class="ivb pri" id="ivok">' + T("Entrer") + '</button><button type="button" class="ivb" id="ivback">' + T("Retour") + "</button>";
    bx.appendChild(p);
    var inp = p.querySelector("#ivin"), err = p.querySelector("#iverr"), ok = p.querySelector("#ivok"), back = p.querySelector("#ivback");
    inp.focus();
    inp.oninput = function () { inp.value = inp.value.replace(/\D/g, "").slice(0, 6); err.textContent = ""; if (inp.value.length === 6) go(); };
    inp.onkeydown = function (e) { if (e.key === "Enter") go(); };
    back.onclick = function () { p.remove(); kids.forEach(function (k) { k.style.display = ""; }); };
    ok.onclick = go;
    var busy = false;
    async function go() {
      if (busy) return;
      if (inp.value.length !== 6) { err.textContent = T("Le code contient 6 chiffres."); return; }
      busy = true; ok.disabled = true; err.textContent = "";
      try {
        var c = guestClient(), s = await c.auth.getSession();
        if (!(s.data && s.data.session)) { var a = await c.auth.signInAnonymously(); if (a.error) throw a.error; }
        var x = await c.rpc("redeem_invite", { p_code: inp.value });
        if (x.error) throw x.error;
        var j = x.data || {};
        if (!j.ok) { err.textContent = j.error === "locked" ? T("Trop d'essais. Réessaie dans 15 minutes.") : T("Code incorrect"); inp.value = ""; busy = false; ok.disabled = false; return; }
        try { rawSet.call(ls, OWNER_K, j.owner); } catch (e) {}
        await pull(j.owner); subscribe(j.owner);
        o.remove();
        if (startApp) startApp(); else location.reload();
      } catch (e) { err.textContent = errText(e); busy = false; ok.disabled = false; }
    }
  }
  function watchLogin() {
    new MutationObserver(function () {
      var o = document.getElementById("sbauth");
      if (o && !o.querySelector("#ivbtn") && !isGuest()) addGuestButton(o);
    }).observe(document.body, { childList: true });
  }
  if (document.body) watchLogin(); else document.addEventListener("DOMContentLoaded", watchLogin);

  // ---------- Paramètres : tiroir « Invitation » ----------
  var ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" y1="8" x2="19" y2="14"/><line x1="22" y1="11" x2="16" y2="11"/></svg>';
  window.__inviteCard = function (openKey) {
    if (!hasLib()) return "";
    var head = '<details class="card dr"' + (openKey === "inv" ? " open" : "") + '><summary><span class="sl"><span class="si">' + ICON + "</span>";
    if (isGuest()) {
      return head + T("Mode invité") + '</span></summary><div class="in"><p class="note">' + T("Tu es en mode invité : tu peux ajouter, mais pas modifier ni supprimer.") + "</p>" +
        '<div class="row"><button type="button" class="d" id="ivquit">' + T("Quitter le mode invité") + "</button></div></div></details>";
    }
    if (!hasOwnerSession()) return "";
    return head + T("Invitation") + '</span></summary><div class="in"><p class="note">' + T("Donne ce code à la personne invitée : elle entre en mode invité (ajout seulement, sans modifier ni supprimer).") + "</p>" +
      '<div class="ivcode" id="ivcode">······</div>' +
      '<div class="row"><button type="button" id="ivcp">' + T("Copier") + '</button><button type="button" id="ivnew">' + T("Nouveau code") + "</button></div>" +
      '<p class="note">' + T("Le code change automatiquement après chaque utilisation.") + '</p><p class="note" id="ivg"></p>' +
      '<div class="row"><button type="button" class="d" id="ivrev">' + T("Retirer tous les invités") + "</button></div></div></details>";
  };
  window.__inviteBind = function (d) {
    var q = function (s) { return d.querySelector(s); };
    if (isGuest()) {
      var qb = q("#ivquit"); if (!qb) return;
      qb.onclick = async function () {
        if (!(await confirmBox(T("Quitter le mode invité"), T("Les données de cet appareil seront effacées."), T("Quitter"), true))) return;
        clearGuest(); location.reload();
      };
      return;
    }
    var codeEl = q("#ivcode"); if (!codeEl) return;
    var c = ownerClient(), uid = null, code = "";
    var show = function (v) { code = v || ""; var e = q("#ivcode"); if (e) e.textContent = code || "······"; };
    async function refresh() {
      try {
        if (!uid) { var s = await c.auth.getSession(); uid = s.data && s.data.session && s.data.session.user.id; }
        if (!uid) return;
        var r = await c.from("invites").select("code").eq("owner_id", uid).maybeSingle();
        if (r.error) throw r.error;
        if (r.data && r.data.code) show(r.data.code);
        else { var n = await c.rpc("rotate_invite_code"); if (n.error) throw n.error; show(n.data); }
        var g = await c.from("guests").select("guest_id", { count: "exact", head: true }).eq("owner_id", uid);
        var ge = q("#ivg"); if (ge && !g.error) ge.textContent = T("Invités actifs : {n}", { n: g.count || 0 });
      } catch (e) { var ee = q("#ivg"); if (ee) ee.textContent = errText(e); }
    }
    refresh();
    var timer = setInterval(function () { if (!document.body.contains(codeEl)) { clearInterval(timer); return; } refresh(); }, 5000);   // le code change dès qu'il est utilisé
    q("#ivcp").onclick = async function () { if (!code) return; try { await navigator.clipboard.writeText(code); msg(T("Copié")); } catch (e) { msg(T("Copie impossible")); } };
    q("#ivnew").onclick = async function () {
      try { var n = await c.rpc("rotate_invite_code"); if (n.error) throw n.error; show(n.data); } catch (e) { msg(errText(e)); }
    };
    q("#ivrev").onclick = async function () {
      if (!(await confirmBox(T("Retirer tous les invités"), T("Ils n'auront plus accès aux données."), T("Retirer"), true))) return;
      try { var r = await c.from("guests").delete().eq("owner_id", uid); if (r.error) throw r.error; msg(T("Invités retirés")); refresh(); } catch (e) { msg(errText(e)); }
    };
  };
})();
