/*
 * Synchronisation en ligne (Supabase) pour ME Pass Admin.
 *
 * Principe : l'application continue d'utiliser localStorage (rapide, fonctionne hors-ligne).
 * Ce fichier recopie automatiquement certaines clés vers la table Supabase "app_data"
 * et applique en direct (Realtime) les changements venant des autres téléphones.
 *
 * Clés synchronisées : liste, profil créateur et poèmes (voir SYNC_KEYS).
 * Clés NON synchronisées (propres à chaque téléphone) : code PIN, empreinte, thème, langue.
 */
(function () {
  "use strict";

  var SUPABASE_URL = "https://jwrzoxbqkgzhcionvqus.supabase.co";
  var SUPABASE_KEY = "sb_publishable_JkxbaAB8qLJOntR8TmD_wQ_2zJDJmrI";   // clé publique : la sécurité est assurée par les règles RLS
  var TABLE = "app_data";
  var SYNC_KEYS = ["coffre.data.v2", "coffre.creator.v1", "tono_added", "tono_deleted", "tono_edited", "tono_trash"];
  var STORE_KEY = "coffre.data.v2", SEED_KEY = "coffre.seeded.v1", TONO_ADD_KEY = "tono_added";
  var DIRTY_KEY = "sb.dirty", LINK_PREFIX = "sb.linked.";

  if (!window.supabase || !window.supabase.createClient) { console.warn("Supabase indisponible : mode local."); return; }

  var ls = window.localStorage;
  var rawSet = Storage.prototype.setItem;
  var applying = false;
  var sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storage: ls }
  });
  var uid = null, email = "", channel = null, started = false, readyCb = null, readyDone = false;
  var online = true, pushing = false, pushTimer = null, applyTimer = null;
  var GUEST_KEY = "sb.guest.token", G_KNOWN = "sb.guest.known", G_PEND = "sb.guest.pending";
  var G_ADMIN = "sb.guest.admin", G_TONO = "sb.guest.tono";   // option admin de l'invité ; Tononkalo en attente d'envoi
  function gtok() { try { return ls.getItem(GUEST_KEY) || ""; } catch (e) { return ""; } }
  var guest = !!gtok(), gFlushing = false;   // mode invité : accès par code à 6 chiffres (aucune suppression)
  window.__isGuest = function () { return guest; };
  window.__isGuestAdmin = function () { try { return guest && ls.getItem(G_ADMIN) === "1"; } catch (e) { return false; } };
  var SHARED_K = "tono_shared";   // tononkalo des AUTRES comptes : lecture seule, jamais renvoyés au serveur
  var lastSeen = {};   // dernière valeur connue (forme canonique) par clé : évite les échos

  // ---------- utilitaires ----------
  function canon(v) {
    if (v === null || typeof v !== "object") return JSON.stringify(v);
    if (Array.isArray(v)) return "[" + v.map(canon).join(",") + "]";
    return "{" + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ":" + canon(v[k]); }).join(",") + "}";
  }
  function readLocal(k) { try { var r = ls.getItem(k); return r === null ? undefined : JSON.parse(r); } catch (e) { return undefined; } }
  function writeLocal(k, v) { applying = true; try { rawSet.call(ls, k, JSON.stringify(v)); } catch (e) {} applying = false; lastSeen[k] = canon(v); }
  function getDirty() { try { return JSON.parse(ls.getItem(DIRTY_KEY) || "{}") || {}; } catch (e) { return {}; } }
  function setDirty(d) { applying = true; try { rawSet.call(ls, DIRTY_KEY, JSON.stringify(d)); } catch (e) {} applying = false; refreshBadge(); }
  function isSyncKey(k) { return SYNC_KEYS.indexOf(k) >= 0; }
  function idOf(k, x) { return k === STORE_KEY || k === "tono_trash" ? x && x.id : k === TONO_ADD_KEY ? String(x && x.titre || "").trim().toLowerCase() : null; }
  function mergeArr(k, remote, local) {   // première liaison d'un téléphone : on garde tout, sans doublon
    if (k !== STORE_KEY && k !== TONO_ADD_KEY && k !== "tono_trash") return remote;
    var seen = {}, out = [];
    remote.concat(local).forEach(function (x) { var i = idOf(k, x); if (i && seen[i]) return; if (i) seen[i] = 1; out.push(x); });
    return out;
  }
  function errMsg(e) {
    var m = String(e && e.message || e || ""), c = String(e && e.code || "");
    if (/otp_expired|token has expired|otp.*invalid/i.test(c + " " + m)) return "Code incorrect ou expiré. Vérifiez-le ou demandez un nouveau code.";
    if (/email_address_not_authorized|not authorized/i.test(c + " " + m)) return "Envoi impossible à cette adresse : le serveur d'e-mails (SMTP) doit être configuré dans Supabase.";
    if (/rate.?limit|only request this after/i.test(c + " " + m)) return "Trop de demandes. Patientez un peu avant de réessayer.";
    if (/signup_disabled|signups? (are )?(not allowed|disabled)/i.test(c + " " + m)) return "Les inscriptions sont désactivées dans Supabase (Authentication › Sign In / Providers › « Allow new users to sign up »).";
    if (/email_not_confirmed|not confirmed/i.test(c + " " + m)) return "E-mail pas encore confirmé : saisissez le code reçu par e-mail.";
    if (/weak_password|weak/i.test(c + " " + m)) return "Mot de passe trop faible : ajoutez des lettres, des chiffres ou des symboles (6 caractères minimum).";
    if (/email_address_invalid/i.test(c)) return "Adresse e-mail refusée : utilisez une vraie adresse.";
    if (/invalid login|invalid_credentials/i.test(c + " " + m)) return "E-mail ou mot de passe incorrect.";
    if (/already registered|already been registered|user_already_exists/i.test(c + " " + m)) return "Ce compte existe déjà : utilisez « Se connecter ».";
    if (/password.*(at least|short)/i.test(m)) return "Mot de passe trop court (6 caractères minimum).";
    if (/email.*(invalid|valid)/i.test(m)) return "Adresse e-mail invalide.";
    if (/^confirm$/i.test(m)) return "Compte créé : saisissez le code reçu par e-mail.";
    if (/fetch|network|failed|timeout/i.test(m)) return "Pas de connexion Internet.";
    return m || "Erreur inconnue.";
  }

  // ---------- interception des écritures de l'application ----------
  Storage.prototype.setItem = function (k, v) {
    var before = this === ls && guest && !applying ? readLocal(k) : undefined;
    rawSet.call(this, k, v);
    if (this === ls && !applying && isSyncKey(k)) {
      if (guest) { if (k === STORE_KEY) guestDetect(); else guestTono(k, before, readLocal(k)); return; }
      var d = getDirty(); d[k] = 1; setDirty(d);
      schedulePush();
    }
  };

  // ---------- envoi vers Supabase ----------
  function schedulePush(delay) { clearTimeout(pushTimer); pushTimer = setTimeout(push, delay == null ? 700 : delay); }
  async function push() {
    if (!uid || pushing) return;
    var d = getDirty(), keys = Object.keys(d).filter(isSyncKey);
    if (!keys.length) return;
    pushing = true;
    try {
      var rows = [];
      keys.forEach(function (k) {
        var v = readLocal(k);
        if (v !== undefined) rows.push({ user_id: uid, key: k, value: v, updated_at: new Date().toISOString() });
      });
      if (rows.length) {
        var r = await sb.from(TABLE).upsert(rows, { onConflict: "user_id,key" });
        if (r.error) throw r.error;
        rows.forEach(function (row) { lastSeen[row.key] = canon(row.value); });
      }
      var d2 = getDirty();
      keys.forEach(function (k) { if (canon(readLocal(k)) === lastSeen[k] || readLocal(k) === undefined) delete d2[k]; });
      setDirty(d2);
      online = true;
    } catch (e) { online = false; console.warn("Envoi différé :", e && e.message); }
    pushing = false; refreshBadge();
    if (Object.keys(getDirty()).length && online) schedulePush(1500);
  }

  // ---------- tononkalo partagés (tous les utilisateurs) ----------
  async function sharedPull() {
    try {
      var r = await sb.rpc("shared_tonos", guest ? { p_token: gtok() } : {});
      if (r.error || !Array.isArray(r.data)) return false;      // SQL non installé ou hors-ligne : on garde la copie actuelle
      if (canon(r.data) === canon(readLocal(SHARED_K))) return false;
      writeLocal(SHARED_K, r.data); return true;
    } catch (e) { return false; }
  }

  // ---------- mode invité ----------
  function jget(k, d) { try { var r = ls.getItem(k); return r ? JSON.parse(r) : d; } catch (e) { return d; } }
  function jset(k, v) { try { rawSet.call(ls, k, JSON.stringify(v)); } catch (e) {} }
  function guestDetect() {   // repère les nouveaux membres ajoutés par l'invité et les envoie
    var cur = readLocal(STORE_KEY); if (!Array.isArray(cur)) return;
    var kn = {}, pn = {}, pend = jget(G_PEND, []);
    jget(G_KNOWN, []).forEach(function (i) { kn[i] = 1; }); pend.forEach(function (x) { pn[x.id] = 1; });
    var add = cur.filter(function (x) { return x && x.id && !kn[x.id] && !pn[x.id]; });
    if (add.length) jset(G_PEND, pend.concat(add));
    guestFlush();
  }
  function guestTono(k, before, after) {   // Tononkalo ajoutés ou modifiés par l'invité (jamais supprimés)
    var ops = [];
    if (k === TONO_ADD_KEY && Array.isArray(after)) {
      var old = Array.isArray(before) ? before : [];
      after.forEach(function (p, i) {
        if (i >= old.length) ops.push({ op: "add", poem: p });
        else if (canon(p) !== canon(old[i])) ops.push({ op: "edit", old: old[i].titre, poem: p });
      });
    } else if (k === "tono_edited" && after) {
      Object.keys(after).forEach(function (key) {
        if (!before || canon(before[key] || null) !== canon(after[key])) ops.push({ op: "file", key: key, poem: after[key] });
      });
    }
    if (ops.length) { jset(G_TONO, jget(G_TONO, []).concat(ops)); guestFlush(); }
  }
  function guestMerge(remote) {   // liste du serveur + ajouts encore en attente d'envoi
    var ids = {}, pend = jget(G_PEND, []);
    remote.forEach(function (x) { ids[x.id] = 1; });
    jset(G_KNOWN, remote.map(function (x) { return x.id; }));
    return remote.concat(pend.filter(function (x) { return !ids[x.id]; }));
  }
  async function guestFlush() {
    if (!guest || gFlushing) return;
    gFlushing = true;
    try {
      var ops = jget(G_TONO, []);
      while (ops.length) {
        var t = await sb.rpc("guest_tono", { p_token: gtok(), p_op: ops[0] });
        if (t.error) throw t.error;
        if (t.data === null) { guestQuit(); return; }
        ops = jget(G_TONO, []).slice(1); jset(G_TONO, ops);
      }
      var pend = jget(G_PEND, []);
      while (pend.length) {
        var r = await sb.rpc("guest_add_entry", { p_token: gtok(), p_entry: pend[0] });
        if (r.error) throw r.error;
        if (r.data === null) { guestQuit(); return; }   // accès retiré par le propriétaire
        pend.shift(); jset(G_PEND, pend);
        var merged = guestMerge(r.data);
        if (canon(merged) !== canon(readLocal(STORE_KEY))) { writeLocal(STORE_KEY, merged); scheduleApply(); }
      }
      online = true;
    } catch (e) { online = false; }
    gFlushing = false;
  }
  async function guestPull() {
    var r = await sb.rpc("guest_data", { p_token: gtok() });
    if (r.error) throw r.error;
    if (r.data === null) { guestQuit(); return false; }
    var changed = false;
    var adm = r.data.__admin === true ? "1" : "0";
    if (ls.getItem(G_ADMIN) !== adm) { rawSet.call(ls, G_ADMIN, adm); changed = true; }
    var waiting = jget(G_TONO, []).length > 0;
    SYNC_KEYS.forEach(function (k) {
      var v = r.data[k]; if (v === undefined) return;
      if (waiting && k.indexOf("tono_") === 0) return;   // ne pas écraser ce qui n'est pas encore envoyé
      if (k === STORE_KEY) { if (!Array.isArray(v)) return; v = guestMerge(v); }
      if (canon(v) !== canon(readLocal(k))) { writeLocal(k, v); changed = true; }
    });
    applying = true; try { rawSet.call(ls, SEED_KEY, "1"); } catch (e) {} applying = false;
    if (await sharedPull()) changed = true;
    online = true; return changed;
  }
  async function guestSync() { await guestFlush(); try { if (await guestPull()) scheduleApply(); } catch (e) { online = false; } }
  function guestQuit() {   // quitte le mode invité : on efface la copie des données sur ce téléphone
    SYNC_KEYS.concat([GUEST_KEY, G_KNOWN, G_PEND, G_ADMIN, G_TONO, SEED_KEY, DIRTY_KEY, SHARED_K]).forEach(function (k) { try { ls.removeItem(k); } catch (e) {} });
    location.reload();
  }

  // ---------- réception depuis Supabase ----------
  async function pullAll() {
    var r = await sb.from(TABLE).select("key,value").in("key", SYNC_KEYS);
    if (r.error) throw r.error;
    var remote = {}; (r.data || []).forEach(function (x) { remote[x.key] = x.value; });
    var dirty = getDirty(), first = !ls.getItem(LINK_PREFIX + uid), changed = false;
    SYNC_KEYS.forEach(function (k) {
      var loc = readLocal(k), has = Object.prototype.hasOwnProperty.call(remote, k);
      if (dirty[k]) return;                                   // modification locale en attente : elle gagne
      if (!has) { if (loc !== undefined) dirty[k] = 1; return; }   // première mise en ligne des données de ce téléphone
      var val = remote[k];
      if (first && Array.isArray(val) && Array.isArray(loc) && loc.length) {
        val = mergeArr(k, val, loc);
        if (canon(val) !== canon(remote[k])) dirty[k] = 1;
      }
      if (canon(val) !== canon(loc)) { writeLocal(k, val); changed = true; } else { lastSeen[k] = canon(val); }
    });
    if (remote[STORE_KEY] !== undefined) { applying = true; try { rawSet.call(ls, SEED_KEY, "1"); } catch (e) {} applying = false; }
    applying = true; try { rawSet.call(ls, LINK_PREFIX + uid, "1"); } catch (e) {} applying = false;
    setDirty(dirty);
    online = true;
    return changed;
  }
  function onRemote(payload) {
    var row = payload && payload.new;
    if (!row || !isSyncKey(row.key)) return;
    if (getDirty()[row.key]) return;
    var c = canon(row.value);
    if (c === lastSeen[row.key] || c === canon(readLocal(row.key))) { lastSeen[row.key] = c; return; }
    writeLocal(row.key, row.value);
    scheduleApply();
  }
  function scheduleApply() {
    clearTimeout(applyTimer);
    applyTimer = setTimeout(function () {
      var ok = false;
      try { ok = window.__syncApply ? window.__syncApply() : false; } catch (e) {}
      if (!ok) scheduleApply();   // fenêtre ouverte ou saisie en cours : on réessaie plus tard
    }, 800);
  }
  function subscribe() {
    if (channel) { try { sb.removeChannel(channel); } catch (e) {} }
    channel = sb.channel("app_data_" + uid)
      .on("postgres_changes", { event: "*", schema: "public", table: TABLE, filter: "user_id=eq." + uid }, onRemote)
      .subscribe(function (status) {
        if (status === "SUBSCRIBED") { online = true; refreshBadge(); resync(); }
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") { online = false; refreshBadge(); }
      });
  }
  async function resync() {   // rattrape ce qui a pu être manqué (hors-ligne, application en arrière-plan)
    if (guest) { guestSync(); return; }
    if (!uid) return;
    try { var ch = await pullAll(); if ((await sharedPull()) || ch) scheduleApply(); } catch (e) { online = false; }
    refreshBadge(); push();
  }

  // ---------- démarrage ----------
  function finishReady() { if (readyDone) return; readyDone = true; if (readyCb) { var f = readyCb; readyCb = null; f(); } }
  async function afterLogin(session) {
    uid = session.user.id; email = session.user.email || "";
    try { await pullAll(); } catch (e) { online = false; }
    await sharedPull();
    finishReady();
    subscribe(); push(); refreshBadge();
  }
  async function guestStart() {
    var t = setTimeout(finishReady, 5000);   // hors-ligne : on ouvre avec la copie locale
    try { await guestPull(); } catch (e) { online = false; }
    clearTimeout(t); finishReady(); guestFlush();
  }
  async function start() {
    if (started) return; started = true;
    if (guest) { guestStart(); return; }
    var hasStored = false;
    try { for (var i = 0; i < ls.length; i++) { var k = ls.key(i); if (k && /^sb-.*-auth-token$/.test(k)) hasStored = true; } } catch (e) {}
    // hors-ligne avec un compte déjà connecté : on ouvre quand même l'application avec les données locales
    if (hasStored) setTimeout(function () { if (!readyDone) finishReady(); }, 5000);
    var s = null;
    try { var r = await sb.auth.getSession(); s = r && r.data && r.data.session; } catch (e) {}
    if (s) { afterLogin(s); return; }
    if (hasStored && !navigator.onLine) { finishReady(); return; }
    showLogin();
  }
  sb.auth.onAuthStateChange(function (ev, session) {
    if (ev === "SIGNED_IN" && session && !uid) afterLogin(session);
  });
  window.addEventListener("online", function () { online = true; resync(); });
  window.addEventListener("offline", function () { online = false; refreshBadge(); });
  document.addEventListener("visibilitychange", function () { if (!document.hidden) resync(); });
  setInterval(function () { if (uid && Object.keys(getDirty()).length) push(); }, 15000);
  setInterval(function () { if (guest && !document.hidden) guestSync(); }, 30000);
  setInterval(function () { if (uid && !document.hidden) sharedPull().then(function (c) { if (c) scheduleApply(); }); }, 30000);   // tononkalo des autres comptes

  window.__sbSession = function () { return { sb: sb, uid: uid, guest: guest }; };   // connexion partagée avec chat.js

  window.SyncReady = function (cb) { readyCb = cb; if (readyDone) { readyCb = null; cb(); } else start(); };

  // ---------- interface : connexion ----------
  var css = document.createElement("style");
  css.textContent =
    "#sbauth{position:fixed;inset:0;z-index:99999;background:var(--bg,#f3f1ea);color:var(--ink,#1f2420);display:flex;align-items:center;justify-content:center;padding:20px;box-sizing:border-box;font-family:system-ui,sans-serif}" +
    "#sbauth .bx,#sbpanel .bx{width:100%;max-width:360px;background:var(--card,#fff);border:1px solid var(--line,#dcd8cc);border-radius:18px;padding:22px;box-sizing:border-box}" +
    "#sbauth h2,#sbpanel h2{margin:0 0 6px;font-size:20px}#sbauth p,#sbpanel p{margin:0 0 14px;color:var(--mut,#6b726c);font-size:14px}" +
    "#sbauth input{display:block;width:100%;box-sizing:border-box;margin:0 0 10px;padding:13px;border-radius:12px;border:1px solid var(--line,#dcd8cc);background:var(--fld,#fff);color:var(--ink,#1f2420);font-size:16px}" +
    ".sbb{display:block;width:100%;height:46px;margin:0 0 8px;border-radius:12px;border:1px solid var(--line,#dcd8cc);background:var(--card,#fff);color:var(--ink,#1f2420);font-size:16px;font-weight:600}" +
    ".sbb.pri{background:var(--acc,#2f5d46);border-color:var(--acc,#2f5d46);color:#fff}.sbb.bad{color:var(--bad,#a8372b)}.sbb:disabled{opacity:.6}" +
    "#sberr{min-height:18px;margin:0 0 8px;color:var(--bad,#a8372b);font-size:14px}" +
    ".me .sbdot{position:absolute;right:-1px;bottom:-1px;width:17px;height:17px;border-radius:50%;background:#2e9e57;border:3px solid var(--bg,#fff);box-sizing:border-box;pointer-events:none}.me .sbdot.off{background:#c98a1b}";
  document.head.appendChild(css);

  function showLogin() {
    if (document.getElementById("sbauth")) return;
    var o = document.createElement("div"); o.id = "sbauth";
    o.innerHTML = '<div class="bx"><h2>Connexion</h2><p>Connectez-vous pour retrouver vos données sur tous vos téléphones.</p>' +
      '<input id="sbem" type="email" autocomplete="username" placeholder="Adresse e-mail">' +
      '<input id="sbpw" type="password" autocomplete="current-password" placeholder="Mot de passe (6 caractères min.)">' +
      '<div id="sberr"></div>' +
      '<button class="sbb pri" id="sbin">Se connecter</button><button class="sbb" id="sbup">Créer le compte</button><button class="sbb" id="sbgs" style="margin-top:6px">Mode invité</button></div>';
    document.body.appendChild(o);
    var err = o.querySelector("#sberr"), b1 = o.querySelector("#sbin"), b2 = o.querySelector("#sbup");
    async function go(signup) {
      var em = o.querySelector("#sbem").value.trim(), pw = o.querySelector("#sbpw").value;
      if (!em || !pw) { err.style.color = ""; err.textContent = "Entrez l'e-mail et le mot de passe."; return; }
      err.style.color = ""; err.textContent = ""; b1.disabled = b2.disabled = true;
      try {
        var r;
        if (signup) {
          r = await sb.auth.signUp({ email: em, password: pw });
          if (r.error) throw r.error;
          var u = r.data && r.data.user;
          // Supabase ne renvoie pas d'erreur pour un compte déjà créé quand « Confirm email » est actif : on le repère ici
          if (u && u.identities && u.identities.length === 0) throw new Error("User already registered");
          if (!r.data.session) { codeForm(o, em, false); return; }   // code de validation envoyé par e-mail
        } else {
          r = await sb.auth.signInWithPassword({ email: em, password: pw });
          if (r.error) {
            // compte créé mais pas encore validé : on renvoie un code et on affiche la saisie
            if (/email_not_confirmed|not confirmed/i.test(String(r.error.code || "") + " " + String(r.error.message || ""))) { codeForm(o, em, true); return; }
            throw r.error;
          }
        }
        if (!r.data.session) throw new Error("confirm");
        o.remove();
        if (!uid) afterLogin(r.data.session);
      } catch (e) { err.style.color = ""; err.textContent = errMsg(e); b1.disabled = b2.disabled = false; }
    }
    b1.onclick = function () { go(false); }; b2.onclick = function () { go(true); };
    o.querySelector("#sbgs").onclick = function () { guestForm(o); };
  }
  function codeForm(o, em, send) {   // validation de l'inscription par le code reçu par e-mail
    var bx = o.querySelector(".bx");
    bx.innerHTML = '<h2>Validez votre e-mail</h2><p id="sbto"></p>' +
      '<input id="sbcd" type="text" inputmode="numeric" maxlength="10" autocomplete="one-time-code" placeholder="Code reçu" style="text-align:center;letter-spacing:.3em;font-size:24px">' +
      '<div id="sberr"></div><button class="sbb pri" id="sbgo">Valider</button><button class="sbb" id="sbre">Renvoyer le code</button><button class="sbb" id="sbbk">← Retour</button>';
    bx.querySelector("#sbto").textContent = "Saisissez le code envoyé à " + em + " (pensez à vérifier les spams).";
    var err = bx.querySelector("#sberr"), inp = bx.querySelector("#sbcd"), go = bx.querySelector("#sbgo"), re = bx.querySelector("#sbre"), timer = null;
    inp.focus();
    inp.oninput = function () { inp.value = inp.value.replace(/\D/g, "").slice(0, 10); err.textContent = ""; };
    function cooldown() {   // Supabase impose un délai entre deux envois
      var n = 60; re.disabled = true; clearInterval(timer);
      re.textContent = "Renvoyer le code (" + n + " s)";
      timer = setInterval(function () {
        n--; re.textContent = n > 0 ? "Renvoyer le code (" + n + " s)" : "Renvoyer le code";
        if (n <= 0) { clearInterval(timer); re.disabled = false; }
      }, 1000);
    }
    async function resend() {
      re.disabled = true; err.textContent = "";
      try {
        var r = await sb.auth.resend({ type: "signup", email: em });
        if (r.error) throw r.error;
        cooldown();
      } catch (e) { err.textContent = errMsg(e); re.disabled = false; }
    }
    async function check() {
      if (inp.value.length < 6) { err.textContent = "Saisissez le code complet."; return; }
      go.disabled = true; err.textContent = "";
      try {
        var r = await sb.auth.verifyOtp({ email: em, token: inp.value, type: "email" });
        if (r.error) throw r.error;
        if (!r.data.session) throw new Error("Validation impossible, réessayez.");
        clearInterval(timer); o.remove();
        if (!uid) afterLogin(r.data.session);
      } catch (e) { err.textContent = errMsg(e); go.disabled = false; }
    }
    go.onclick = check; re.onclick = resend;
    inp.onkeydown = function (ev) { if (ev.key === "Enter") check(); };
    bx.querySelector("#sbbk").onclick = function () { clearInterval(timer); o.remove(); showLogin(); };
    if (send) resend(); else cooldown();
  }
  function guestForm(o) {   // saisie du code d'invitation à 6 chiffres
    var bx = o.querySelector(".bx");
    bx.innerHTML = '<h2>Mode invité</h2><p>Entrez le code à 6 chiffres donné par le propriétaire.</p>' +
      '<input id="sbcd" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="one-time-code" placeholder="000000" style="text-align:center;letter-spacing:.35em;font-size:24px">' +
      '<div id="sberr"></div><button class="sbb pri" id="sbgo">Entrer</button><button class="sbb" id="sbbk">← Retour</button>';
    var err = bx.querySelector("#sberr"), inp = bx.querySelector("#sbcd"), go = bx.querySelector("#sbgo");
    inp.focus();
    inp.oninput = function () { inp.value = inp.value.replace(/\D/g, "").slice(0, 6); err.textContent = ""; };
    bx.querySelector("#sbbk").onclick = function () { o.remove(); showLogin(); };
    async function enter() {
      if (inp.value.length !== 6) { err.textContent = "Le code doit avoir 6 chiffres."; return; }
      go.disabled = true; err.textContent = "";
      try {
        var r = await sb.rpc("redeem_invite", { p_code: inp.value });
        if (r.error) throw r.error;
        var res = r.data || {};
        if (res.error === "locked") throw new Error("Trop d'essais : réessayez dans 10 minutes.");
        if (!res.token) throw new Error("Code incorrect ou déjà utilisé.");
        rawSet.call(ls, GUEST_KEY, res.token); guest = true;
        try { await guestPull(); } catch (e) {}
        o.remove(); finishReady();
      } catch (e) { err.textContent = errMsg(e); go.disabled = false; }
    }
    go.onclick = enter;
    inp.onkeydown = function (ev) { if (ev.key === "Enter") enter(); };
  }

  // ---------- interface : pastille sur la photo du créateur + tiroir dans les Paramètres ----------
  function dotCls() { return (online && !Object.keys(getDirty()).length) ? "" : " off"; }
  window.__syncState = function () { return !uid ? "" : dotCls() ? " off" : " synced"; };   // couleur du point du « i » (index.html)
  function statusText() {
    var pending = Object.keys(getDirty()).length;
    return online && !pending ? "✓ Données à jour sur ce téléphone." : pending ? "⏳ " + pending + " élément(s) en attente d'envoi." : "⚠ Hors-ligne : envoi dès le retour du réseau.";
  }
  function refreshBadge() {
    var old = document.getElementById("sbbadge"); if (old) old.remove();   // ancien bouton flottant (supprimé)
    document.querySelectorAll(".me").forEach(function (m) {
      m.classList.toggle("synced", !!uid && !dotCls());
      m.classList.toggle("off", !!uid && !!dotCls());
    });
    var st = document.getElementById("sbstat"); if (st) st.textContent = statusText();
  }
  window.__sbClosePanel = function () {};
  var CLOUD = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/></svg>';
  var KEY = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="15" r="4"/><line x1="10.85" y1="12.15" x2="19" y2="4"/><line x1="18" y1="5" x2="20" y2="7"/><line x1="15" y1="8" x2="17" y2="10"/></svg>';
  function fmtCode(c) { return c ? c.slice(0, 3) + " " + c.slice(3) : "······"; }
  window.__inviteCard = function (openKey) {   // propriétaire seulement
    if (!uid) return "";
    return '<details class="card dr" id="ivcard"' + (openKey === "invite" ? " open" : "") + '><summary><span class="sl"><span class="si">' + KEY + '</span>Invitation</span></summary><div class="in">' +
      '<p class="note">Code à donner à un invité (usage unique : il change dès qu\'il est utilisé).</p>' +
      '<div id="ivcode" style="font-size:30px;font-weight:700;letter-spacing:.18em;text-align:center;padding:10px 0;font-family:ui-monospace,monospace">······</div>' +
      '<p class="note" id="ivnote">L\'invité peut ajouter des membres et des Tononkalo, modifier les Tononkalo, mais rien supprimer.</p>' +
      '<label style="display:flex;gap:10px;align-items:center;margin:0 0 10px"><input type="checkbox" id="ivadm" disabled> Option admin : voir les données des membres</label>' +
      '<div class="row"><button id="ivcp">Copier</button><button id="ivnew">Nouveau code</button></div>' +
      '<div class="row" style="margin-top:8px"><button id="ivrv">Retirer tous les invités</button></div></div></details>';
  };
  async function loadInvite(d, fn) {
    var el = d.querySelector("#ivcode"); if (!el) return;
    try { var r = await sb.rpc(fn || "my_invite_code"); if (r.error) throw r.error; el.textContent = fmtCode(r.data); el.dataset.c = r.data || ""; }
    catch (e) { el.textContent = "—"; var n = d.querySelector("#ivnote"); if (n) n.textContent = "Code indisponible (hors-ligne, ou le SQL d'invitation n'est pas installé dans Supabase)."; }
  }
  window.__syncCard = function (openKey) {
    if (guest) return '<details class="card dr"' + (openKey === "sync" ? " open" : "") + '><summary><span class="sl"><span class="si">' + CLOUD + '</span>Mode invité</span></summary><div class="in">' +
      '<p class="note">Tu peux ajouter des membres et des Tononkalo, et modifier les Tononkalo. La suppression est désactivée.</p>' +
      '<div class="row"><button id="gqt">Quitter le mode invité</button></div></div></details>';
    var body = uid
      ? '<p class="note">Compte : <b>' + email.replace(/[<>&"]/g, "") + '</b><br><span id="sbstat">' + statusText() + '</span></p>' +
        '<div class="row"><button class="p" id="sbnow">Synchroniser maintenant</button><button id="sbout">Se déconnecter</button></div>'
      : '<p class="note">Non connecté.</p>';
    return '<details class="card dr"' + (openKey === "sync" ? " open" : "") + '><summary><span class="sl"><span class="si"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/></svg></span>Synchronisation</span></summary><div class="in">' + body + '</div></details>';
  };
  window.__syncBind = function (d) {
    var gq = d.querySelector("#gqt");
    if (gq) gq.onclick = async function () {
      if (!window.pinBox || !(await window.pinBox("Quitter le mode invité ?", "La copie des données sera effacée de ce téléphone. Entre le code pour confirmer.", false))) return;
      guestQuit();
    };
    if (uid && d.querySelector("#ivcard")) {
      loadInvite(d);
      var ad = d.querySelector("#ivadm");
      if (ad) {
        sb.rpc("invite_is_admin").then(function (r) { if (!r.error) { ad.checked = r.data === true; ad.disabled = false; } });
        ad.onchange = async function () {   // changer l'option crée un nouveau code
          ad.disabled = true;
          try {
            var r = await sb.rpc("set_invite_admin", { p_admin: ad.checked }); if (r.error) throw r.error;
            var el = d.querySelector("#ivcode"); el.textContent = fmtCode(r.data); el.dataset.c = r.data || "";
          } catch (e) { ad.checked = !ad.checked; if (window.toast) window.toast(errMsg(e)); }
          ad.disabled = false;
        };
      }
      var cp = d.querySelector("#ivcp"), nw = d.querySelector("#ivnew"), rv = d.querySelector("#ivrv");
      if (cp) cp.onclick = function () { var c = d.querySelector("#ivcode").dataset.c; if (c && window.copy) window.copy(c); };
      if (nw) nw.onclick = function () { loadInvite(d, "new_invite_code"); };
      if (rv) rv.onclick = async function () {
        if (!window.pinBox || !(await window.pinBox("Retirer tous les invités ?", "Ils n'auront plus accès aux données. Entre le code pour confirmer.", false))) return;
        try { var r = await sb.rpc("revoke_guests"); if (r.error) throw r.error; if (window.toast) window.toast("Invités retirés ✓"); } catch (e) { if (window.toast) window.toast(errMsg(e)); }
      };
    }
    var now = d.querySelector("#sbnow");
    if (now) now.onclick = async function () {
      this.disabled = true; this.textContent = "Synchronisation…";
      try { await resync(); } catch (e) {}
      if (window.settingsDialog) window.settingsDialog("sync");
    };
    var out = d.querySelector("#sbout"), armed = false;
    if (out) out.onclick = async function () {
      var pending = Object.keys(getDirty()).length;
      if (!armed) { armed = true; out.textContent = pending ? "Confirmer (données non envoyées perdues)" : "Confirmer la déconnexion"; return; }
      try { await push(); await sb.auth.signOut(); } catch (e) {}
      SYNC_KEYS.concat([SEED_KEY, DIRTY_KEY, SHARED_K]).forEach(function (k) { try { ls.removeItem(k); } catch (e) {} });
      location.reload();
    };
  };
})();
