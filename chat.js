/*
 * Discussion amis : bulles des membres et messages privés (Supabase).
 * Nécessite supabase_discussion.sql. Chargé après sync.js, qui fournit la connexion (window.__sbSession).
 * Les messages ne sont pas gardés sur le téléphone : ils sont lus en ligne.
 */
(function () {
  "use strict";

  var L = {
    en: { t: "Friends chat", off: "The chat needs an online account. It is not available in guest mode.", wait: "Connecting…",
      sql: "The chat is not activated yet: run supabase_discussion.sql in Supabase.", net: "No connection. Retrying…",
      pick: "Choose the name your friends will see.", name: "Your name (2 to 24 characters)", ok: "Continue", taken: "This name is already taken.", bad: "2 to 24 characters.",
      none: "No other member yet. They appear here after opening this screen once.", rename: "Change name", photo: "Change profile photo", nosql: "Run discussion_plus.sql in Supabase first.", wipe: "Delete this chat", wipeQ: "Delete this chat from this phone? Once 200 messages have been deleted, they are erased from Supabase, for your friend too.", addph: "Send a photo", vcall: "Voice call", vid: "Video call", ringing: "Calling…", incoming: "Incoming call", live: "Connected", accept: "Answer", hang: "Hang up", mute: "Mute", unmute: "Unmute", busy: "Busy", save: "Save", oldapk: "Rebuild the APK to save photos.", noans: "No answer", media: "Microphone or camera refused.", saved: "Photo updated", back: "Back", badimg: "This image cannot be read.", more: "Options",
      empty: "No message yet. Say hello!", ph: "Write a message", send: "Send", fail: "Not sent. Check your connection.", del: "Delete this message?", cancel: "Cancel" },
    mg: { t: "Resaka namana", off: "Mila kaonty an-tserasera ny resaka. Tsy misy izany amin'ny mode invité.", wait: "Mampifandray…",
      sql: "Mbola tsy velona ny resaka : alefaso ao amin'ny Supabase ny supabase_discussion.sql.", net: "Tsy misy connexion. Andramana indray…",
      pick: "Safidio ny anarana ho hitan'ny namanao.", name: "Anaranao (litera 2 hatramin'ny 24)", ok: "Tohizo", taken: "Efa misy mampiasa io anarana io.", bad: "Litera 2 hatramin'ny 24.",
      none: "Mbola tsy misy mpikambana hafa. Hiseho eto izy rehefa nanokatra ity pejy ity.", rename: "Ovay ny anarana", photo: "Ovay ny sary", nosql: "Alefaso aloha ao amin'ny Supabase ny discussion_plus.sql.", wipe: "Fafana ny resaka", wipeQ: "Fafana amin'ity finday ity ny resaka? Rehefa 200 ny hafatra voafafa dia ho fafana ao amin'ny Supabase, ho an'ny namanao koa.", addph: "Handefa sary", vcall: "Antso feo", vid: "Antso video", ringing: "Miantso…", incoming: "Misy miantso", live: "Mifandray", accept: "Raisina", hang: "Tapahina", mute: "Mangina", unmute: "Miteny", busy: "Sahirana izy", save: "Tehirizo", oldapk: "Amboary indray ny APK vao afaka mitahiry sary.", noans: "Tsy namaly", media: "Nolavina ny mikrô na ny kamera.", saved: "Voaova ny sary", back: "Hiverina", badimg: "Tsy voavaky io sary io.", more: "Safidy",
      empty: "Mbola tsy misy hafatra. Miarahaba azy!", ph: "Soraty ny hafatra", send: "Alefaso", fail: "Tsy lasa. Jereo ny connexion.", del: "Fafana ity hafatra ity?", cancel: "Aoka ihany" },
    fr: { t: "Discussion amis", off: "La discussion demande un compte en ligne. Elle n'est pas disponible en mode invité.", wait: "Connexion…",
      sql: "La discussion n'est pas encore activée : exécutez supabase_discussion.sql dans Supabase.", net: "Pas de connexion. Nouvel essai…",
      pick: "Choisissez le nom que vos amis verront.", name: "Votre nom (2 à 24 caractères)", ok: "Continuer", taken: "Ce nom est déjà pris.", bad: "2 à 24 caractères.",
      none: "Aucun autre membre pour l'instant. Ils apparaissent ici après avoir ouvert cet écran une fois.", rename: "Modifier le nom", photo: "Modifier la photo de profil", nosql: "Exécutez d'abord discussion_plus.sql dans Supabase.", wipe: "Supprimer la discussion", wipeQ: "Supprimer cette discussion de ce téléphone ? Une fois 200 messages supprimés, ils sont effacés de Supabase, aussi pour votre ami.", addph: "Envoyer une photo", vcall: "Appel vocal", vid: "Appel vidéo", ringing: "Appel en cours…", incoming: "Appel entrant", live: "En communication", accept: "Répondre", hang: "Raccrocher", mute: "Couper le micro", unmute: "Activer le micro", busy: "Occupé", save: "Enregistrer", oldapk: "Reconstruisez l'APK pour enregistrer les photos.", noans: "Pas de réponse", media: "Micro ou caméra refusé.", saved: "Photo modifiée", back: "Retour", badimg: "Image illisible.", more: "Options",
      empty: "Aucun message. Dites bonjour !", ph: "Écrire un message", send: "Envoyer", fail: "Non envoyé. Vérifiez la connexion.", del: "Supprimer ce message ?", cancel: "Annuler" }
  };
  function T(k) { var lg = typeof prefs === "object" && prefs ? prefs.lg : "fr"; return (L[lg] || L.fr)[k]; }

  // état de l'écran (remis à zéro si le compte change)
  // ---------- mot de passe de la discussion (verrou sur ce téléphone, ne chiffre pas les messages) ----------
  var PW = {
    fr: { pwNew: "Créez votre mot de passe.", pwAsk: "Entrez votre mot de passe.", pwOld: "Mot de passe", pwP: "Mot de passe (4 caractères minimum)", pw2: "Confirmez le mot de passe", pwBad: "Mot de passe incorrect.", pwShort: "4 caractères minimum, identiques dans les deux cases.", pwOff: "Désactiver le mot de passe", pwOn: "Activer le mot de passe", pwEd: "Modifier le mot de passe" },
    en: { pwNew: "Create your password.", pwAsk: "Enter your password.", pwOld: "Password", pwP: "Password (4 characters minimum)", pw2: "Confirm the password", pwBad: "Wrong password.", pwShort: "4 characters minimum, identical in both boxes.", pwOff: "Turn off password", pwOn: "Turn on password", pwEd: "Change password" },
    mg: { pwNew: "Mamoròna teny miafina.", pwAsk: "Ampidiro ny teny miafina.", pwOld: "Teny miafina", pwP: "Teny miafina (4 farafahakeliny)", pw2: "Avereno ny teny miafina", pwBad: "Diso ny teny miafina.", pwShort: "4 farafahakeliny, ary mitovy ny roa.", pwOff: "Esory ny teny miafina", pwOn: "Alefaso ny teny miafina", pwEd: "Ovay ny teny miafina" }
  };
  var ouvert = (location.hash.match(/libre=([^&]+)/) || [])[1] || null;   // compte déjà déverrouillé depuis l'entrée dans l'application
  var choixFichier = 0;   // le choix d'une photo met l'application en arrière-plan sans la quitter
  function dire(msg) { if (window.parent !== window) parent.postMessage(msg, "*"); }
  function choisir() { choixFichier = Date.now(); dire({ choix: true }); }
  var clicInput = HTMLInputElement.prototype.click;
  HTMLInputElement.prototype.click = function () { if (this.type === "file") choisir(); return clicInput.apply(this, arguments); };
  document.addEventListener("click", function (e) { if (e.target && e.target.type === "file") choisir(); }, true);
  document.addEventListener("visibilitychange", function () {   // on quitte l'application : mot de passe à redemander
    if (document.hidden) { if (Date.now() - choixFichier > 3000) ouvert = null; }
    else if (typeof view !== "undefined" && view === "chat") pwCheck();
  });
  function pwKey() { return "chat.pw." + S.uid; }
  function pwGet() { try { return localStorage.getItem(pwKey()); } catch (e) { return null; } }
  function pwSet(v) { try { localStorage.setItem(pwKey(), v); } catch (e) {} }
  function pwHash(p) { return gHash("chpw|" + S.uid + "|" + p); }
  function pwT(k) { var l = (typeof prefs !== "undefined" && prefs.lg) || "fr"; return (PW[l] || PW.fr)[k]; }
  function pwClose() { var o = document.getElementById("chLock"); if (o) o.remove(); }
  // mode : "new" (créer ou modifier), "ask" (entrer), "off" (désactiver)
  function pwBox(mode, annulable) {
    pwClose();
    var o = document.createElement("div"); o.id = "chLock";
    o.style.cssText = "position:fixed;inset:0;z-index:8000;display:flex;align-items:center;justify-content:center;padding:24px;background:var(--bg,#222831);color:#fff";
    var champ = function (id, ph) { return '<input class="chin" id="' + id + '" type="password" style="width:100%;margin-bottom:10px" placeholder="' + esc(pwT(ph)) + '">'; };
    o.innerHTML = '<form class="card" style="width:100%;max-width:360px"><p style="margin-top:0">' + esc(pwT(mode === "new" ? "pwNew" : "pwAsk")) + "</p>" +
      (mode === "new" ? champ("pw1", "pwP") + champ("pw2", "pw2") : champ("pw1", "pwOld")) +
      '<div id="pwErr" style="margin-bottom:8px"></div><button class="chbtn pri" type="submit">' + esc(T("ok")) + '</button> <button class="chbtn" type="button" id="pwNo">' + esc(T(annulable ? "cancel" : "back")) + "</button></form>";
    o.querySelector("form").onsubmit = function (e) {
      e.preventDefault();
      var a = o.querySelector("#pw1").value, b = o.querySelector("#pw2"), err = o.querySelector("#pwErr");
      if (mode === "new") {
        if (a.length < 4 || a !== b.value) { err.textContent = pwT("pwShort"); return; }
        pwSet(pwHash(a));
      } else {
        if (pwHash(a) !== pwGet()) { err.textContent = pwT("pwBad"); return; }
        if (mode === "off") pwSet("off");
      }
      ouvert = S.uid; dire({ pwOk: S.uid }); pwClose(); paint(true);
    };
    o.querySelector("#pwNo").onclick = function () { pwClose(); if (!annulable) { view = "home"; render(); } };
    document.body.appendChild(o);
  }
  function pwCheck() {
    if (!S.loaded || !S.me || S.editing || ouvert === S.uid || document.getElementById("chLock")) return;
    var c = pwGet();
    if (c !== "off") pwBox(c ? "ask" : "new", false);
  }

  var S;
  function fresh(uid) { return { uid: uid, loaded: false, error: "", me: null, members: [], msgs: [], peer: null, draft: "", editing: false, busy: false, channel: null, sig: "", photos: {}, noPhoto: false, pics: {}, admin: false }; }
  S = fresh(null);
  var timer = null, loading = false, again = false, PIC = "📷 Photo";

  function session() { return window.__sbSession ? window.__sbSession() : null; }
  function visible() { return typeof view !== "undefined" && view === "chat" && current === null; }
  function seenKey() { return "chat.seen." + S.uid; }
  function seen() { try { return JSON.parse(localStorage.getItem(seenKey()) || "{}") || {}; } catch (e) { return {}; } }
  function markSeen() {
    if (!S.peer || document.hidden) return;
    var last = 0; S.msgs.forEach(function (m) { if (m.sender === S.peer && m.id > last) last = m.id; });
    var s = seen(); if (last > (s[S.peer] || 0)) { s[S.peer] = last; try { localStorage.setItem(seenKey(), JSON.stringify(s)); } catch (e) {} }
  }
  function errKind(e) {
    var c = String(e && e.code || ""), m = String(e && e.message || "");
    return /42P01|PGRST205/.test(c) || /does not exist|schema cache/i.test(m) ? "sql" : "net";
  }

  // ---------- données ----------
  async function load() {
    var ses = session(); if (!ses || ses.guest || !ses.uid) return;
    if (loading) { again = true; return; }
    loading = true;
    var st = S;
    try {
      var p = await ses.sb.from("chat_profiles").select("user_id,name,photo_at").order("name");
      st.noPhoto = false;
      if (p.error && (p.error.code === "42703" || /photo/.test(p.error.message || ""))) {   // colonnes photo pas encore créées
        st.noPhoto = true;
        p = await ses.sb.from("chat_profiles").select("user_id,name").order("name");
      }
      if (p.error) throw p.error;
      var need = p.data.filter(function (x) { return x.photo_at && (st.photos[x.user_id] || {}).at !== x.photo_at; }).map(function (x) { return x.user_id; });
      if (need.length) {
        var f = await ses.sb.from("chat_profiles").select("user_id,photo,photo_at").in("user_id", need);
        if (!f.error) f.data.forEach(function (x) { st.photos[x.user_id] = { at: x.photo_at, src: x.photo }; });
      }
      // les 500 derniers messages me concernant (la base ne renvoie que les miens)
      var m = await ses.sb.from("chat_messages").select("id,sender,recipient,body,created_at").order("id", { ascending: false }).limit(500);
      if (m.error) throw m.error;
      st.members = p.data.filter(function (x) { return x.user_id !== st.uid; });
      st.me = p.data.filter(function (x) { return x.user_id === st.uid; })[0] || null;
      st.msgs = m.data.slice().reverse();
      var au = await ses.sb.auth.getSession(), mail = String(au.data.session && au.data.session.user.email || "").toLowerCase();
      st.admin = typeof entries !== "undefined" && entries.some(function (e) { return e.role === "admin" && mail && String(e.email || "").trim().toLowerCase() === mail; });
      var cut = hidden()[st.peer] || 0;
      var want = st.msgs.filter(function (x) { return x.body === PIC && !st.pics[x.id] && x.id > cut && st.peer && (x.sender === st.peer || x.recipient === st.peer); }).map(function (x) { return x.id; }).slice(-30);
      if (want.length) {
        var im = await ses.sb.from("chat_images").select("message_id,data").in("message_id", want);
        if (!im.error) im.data.forEach(function (x) { st.pics[x.message_id] = x.data; });
      }
      st.loaded = true; st.error = "";
    } catch (e) { st.error = errKind(e); }
    loading = false;
    if (st === S && visible()) paint();
    if (again) { again = false; load(); }
  }
  function start() {
    var ses = session(); if (!ses || ses.guest || !ses.uid) return;
    if (!S.channel) {
      S.channel = ses.sb.channel("chat_" + ses.uid)
        .on("postgres_changes", { event: "*", schema: "public", table: "chat_messages" }, function () { if (visible()) load(); })
        .subscribe();
    }
    if (!timer) timer = setInterval(function () {   // secours si le temps réel manque ; s'arrête en quittant l'écran
      if (!visible()) { stop(); return; }
      if (!document.hidden) load();
    }, 6000);
  }
  function stop() {
    clearInterval(timer); timer = null;
    var ses = session();
    if (S.channel && ses) { try { ses.sb.removeChannel(S.channel); } catch (e) {} }
    S.channel = null; S.sig = "";
  }
  async function saveName(name) {
    var ses = session(); if (!ses) return;
    name = name.trim().replace(/\s+/g, " ");
    var err = document.getElementById("chErr");
    if (name.length < 2 || name.length > 24) { if (err) err.textContent = T("bad"); return; }
    var r = await ses.sb.from("chat_profiles").upsert({ user_id: S.uid, name: name }, { onConflict: "user_id" });
    if (r.error) { if (err) err.textContent = r.error.code === "23505" ? T("taken") : T("fail"); return; }
    S.me = { user_id: S.uid, name: name }; S.editing = false; paint(true); load();
  }
  // photo 512x512 : l'image entière tient dans le rond, le tour est rempli par la même image assombrie
  function square(file) {
    return new Promise(function (ok, ko) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onerror = function () { URL.revokeObjectURL(url); ko(); };
      img.onload = function () {
        var c = document.createElement("canvas"); c.width = c.height = 512;
        var g = c.getContext("2d"), w = img.naturalWidth, h = img.naturalHeight;
        var big = Math.max(512 / w, 512 / h), fit = 362 / Math.max(w, h);   // 362 = carré inscrit dans le rond
        if (w === h) fit = 362 / w;
        g.filter = "blur(18px)";
        g.drawImage(img, (512 - w * big) / 2, (512 - h * big) / 2, w * big, h * big);
        g.filter = "none"; g.fillStyle = "rgba(0,0,0,.35)"; g.fillRect(0, 0, 512, 512);
        g.drawImage(img, (512 - w * fit) / 2, (512 - h * fit) / 2, w * fit, h * fit);
        URL.revokeObjectURL(url);
        ok(c.toDataURL("image/jpeg", 0.85));
      };
      img.src = url;
    });
  }
  function pickPhoto() {
    if (S.noPhoto) { toast(T("nosql")); return; }
    pickFile(async function (file) {
      var st = S, ses = session(); if (!ses) return;
      var src;
      try { src = await square(file); } catch (e) { toast(T("badimg")); return; }
      var at = new Date().toISOString(), r;
      try { r = await ses.sb.from("chat_profiles").update({ photo: src, photo_at: at }).eq("user_id", st.uid).select("user_id"); } catch (e) { r = { error: e }; }
      if (r.error || !r.data.length) { toast(T("fail")); return; }
      st.photos[st.uid] = { at: at, src: src }; toast(T("saved")); load();
    });
  }
  function hideKey() { return "chat.hide." + S.uid; }
  function hidden() { try { return JSON.parse(localStorage.getItem(hideKey()) || "{}") || {}; } catch (e) { return {}; } }
  function wipe() {
    var peer = S.peer;
    ask(T("wipeQ"), async function () {
      var ses = session(), upto = 0; if (!ses || !peer) return;
      S.msgs.forEach(function (m) { if ((m.sender === peer || m.recipient === peer) && m.id > upto) upto = m.id; });
      if (!upto) return;
      var h = hidden(); h[peer] = upto;
      try { localStorage.setItem(hideKey(), JSON.stringify(h)); } catch (e) { toast(T("fail")); return; }
      paint(true);
      var r = await ses.sb.rpc("chat_purge", { peer_id: peer, upto: upto });   // le serveur n'efface qu'à partir de 200
      if (r.error) toast(T("nosql")); else load();
    });
  }
  async function sendPhoto(file) {
    var st = S, ses = session(), to = st.peer; if (!ses || !to) return;
    var src;
    try { src = await shrink(file); } catch (e) { toast(T("badimg")); return; }
    var m = await ses.sb.from("chat_messages").insert({ sender: st.uid, recipient: to, body: PIC }).select("id").single();
    if (m.error) { toast(T("fail")); return; }
    var r = await ses.sb.from("chat_images").insert({ message_id: m.data.id, data: src });
    if (r.error) { await ses.sb.from("chat_messages").delete().eq("id", m.data.id); toast(T("nosql")); return; }
    st.pics[m.data.id] = src; load();
  }
  function shrink(file) {   // photo envoyée : 1024 px au plus
    return new Promise(function (ok, ko) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onerror = function () { URL.revokeObjectURL(url); ko(); };
      img.onload = function () {
        var k = Math.min(1, 1024 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement("canvas");
        c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url); ok(c.toDataURL("image/jpeg", 0.75));
      };
      img.src = url;
    });
  }
  function pickFile(run) {
    var old = document.getElementById("chFile"); if (old) old.remove();
    var f = document.createElement("input"); f.type = "file"; f.accept = "image/*"; f.id = "chFile"; f.style.display = "none";
    f.onchange = function () { var file = f.files && f.files[0]; f.remove(); if (file) run(file); };
    document.body.appendChild(f); f.click();
  }
  async function send() {
    var ses = session(), body = S.draft.trim(), to = S.peer;
    if (!ses || !body || !to || S.busy) return;
    S.busy = true;
    var r;
    try { r = await ses.sb.from("chat_messages").insert({ sender: S.uid, recipient: to, body: body }); } catch (e) { r = { error: e }; }
    S.busy = false;
    if (r.error) { toast(T("fail")); return; }
    if (S.draft.trim() === body) { S.draft = ""; var i = document.getElementById("chIn"); if (i) i.value = ""; }
    load();
  }
  function remove(id) {
    ask(T("del"), async function () {
      var ses = session(); if (!ses) return;
      var r = await ses.sb.from("chat_messages").delete().eq("id", id);
      if (r.error) toast(T("fail")); else load();
    });
  }
  function ask(text, run) {   // fenêtre propre à la page : window.confirm ne s'affiche pas dans l'application Android
    var d = document.createElement("dialog");
    d.innerHTML = '<p>' + esc(text) + '</p><div style="display:flex;gap:8px;justify-content:flex-end"><button type="button" class="chbtn">' + esc(T("cancel")) + '</button><button type="button" class="chbtn pri">OK</button></div>';
    document.body.appendChild(d);
    var btn = d.querySelectorAll("button");
    d.onclose = function () { d.remove(); };
    btn[0].onclick = function () { d.close(); };
    btn[1].onclick = function () { d.close(); run(); };
    d.showModal();
  }

  // ---------- affichage ----------
  var css = document.createElement("style");
  css.textContent =
    ".chgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(88px,1fr));gap:16px 8px;padding:8px 0}" +
    ".chm{position:relative;display:flex;flex-direction:column;align-items:center;gap:6px;background:none;border:0;padding:0;color:var(--ink);font:inherit;font-size:13px;min-width:0}" +
    ".chm span{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
    ".chav{flex:none;width:64px;height:64px;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#fff;font-size:24px;font-weight:700;font-style:normal}" +
    ".chm b{position:absolute;top:0;right:12px;min-width:22px;height:22px;border-radius:11px;background:var(--bad);color:#fff;font-size:12px;line-height:22px;padding:0 5px;box-sizing:border-box}" +
    ".chhd{display:flex;align-items:center;gap:10px;margin-bottom:10px}.chhd .chav{width:40px;height:40px;font-size:17px}.chhd strong{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
    ".chbtn{height:40px;padding:0 14px;border-radius:12px;border:1px solid var(--line);background:var(--card);color:var(--ink);font:inherit;font-weight:600}" +
    ".chbtn.pri{background:var(--acc);border-color:var(--acc);color:#fff}" +
    "body.chconv{overflow:hidden}body.chconv #chat{position:fixed;left:0;right:0;bottom:0;z-index:14;display:flex;flex-direction:column}" +
    "body.chconv .top{display:none}body.chconv .chhd{flex:none;margin:0;padding:34px 8px 10px;border-bottom:1px solid var(--line)}body.chconv #chat>.card{flex:none;margin:8px 16px}" +
    ".chlist{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;display:flex;flex-direction:column;gap:6px;padding:12px 16px}.chlist>*{flex:none}" +
    ".chdots{width:44px;height:44px;border:0;background:none;color:var(--ink);font-size:26px;font-weight:800;padding:0;flex:none}.chacts{margin-left:auto;display:flex;align-items:center;flex:none}.chdw{position:relative;flex:none}.chico{width:42px;height:44px;border:0;background:none;color:var(--ink);padding:9px 8px}.chico svg{width:100%;height:100%;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}.chhd strong{min-width:0}.chpic{display:block;max-width:100%;max-height:260px;border-radius:10px}.chbar .chadd{width:44px;flex:none;padding:0;font-size:24px}#chCall{position:fixed;inset:0;z-index:10000;background:#08121f;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:12px;padding:40px 16px 32px;text-align:center}#chCall .far{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}#chCall .near{position:absolute;right:12px;top:44px;width:28%;border-radius:12px}#chCall .far,#chCall .near{opacity:0}#chCall .far.on,#chCall .near.on{opacity:1}#chCall .who{margin:auto 0;text-shadow:none}#chCall .who .chav{width:180px;height:180px;font-size:72px}#chCall div{position:relative;text-shadow:0 1px 4px #000}#chCall .acts{display:flex;gap:12px}#chCall button{height:52px;padding:0 20px;border:0;border-radius:26px;background:#2b3b52;color:#fff;font:600 16px system-ui}#chCall .no{background:#d33b35}#chCall .yes{background:#1f9d5c}.chdw,.chdw .chdots{height:44px}img.chav{object-fit:cover}" +
    ".chpop{position:absolute;right:0;top:100%;z-index:20;display:flex;flex-direction:column;gap:4px;padding:6px;background:var(--card);border:1px solid var(--line);border-radius:14px;white-space:nowrap;box-shadow:0 10px 28px rgba(0,0,0,.22)}.chpop .chbtn{border:0;text-align:left}" +
    ".chb{align-self:flex-start;max-width:80%;background:var(--card);border:1px solid var(--line);border-radius:16px 16px 16px 4px;padding:8px 12px;white-space:pre-wrap;overflow-wrap:anywhere}" +
    ".chb.mine{align-self:flex-end;background:var(--acc);border-color:var(--acc);color:#fff;border-radius:16px 16px 4px 16px}" +
    ".chb{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}.chpic{pointer-events:none}.chsave{display:block;width:100%;margin-top:6px;height:34px;border:1px solid currentColor;border-radius:10px;background:none;color:inherit;font:600 13px system-ui}" +
    ".chb small{display:block;text-align:right;font-size:11px;opacity:.7}" +
    ".chbar{flex:none;display:flex;gap:8px;padding:8px 12px 10px;background:var(--bg);border-top:1px solid var(--line)}" +
    ".chin{flex:1;min-width:0;box-sizing:border-box;height:44px;padding:0 14px;border-radius:22px;border:1px solid var(--line);background:var(--fld);color:var(--ink);font:inherit;font-size:16px;-webkit-user-select:text;user-select:text}" +
    ".chbar .chbtn{height:44px;border-radius:22px}#chErr{min-height:18px;color:var(--bad);font-size:14px;margin:6px 0}";
  document.head.appendChild(css);

  function color(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360; return "hsl(" + h + ",55%,40%)"; }
  function avatar(m) {
    var ph = S.photos[m.user_id];
    if (ph && /^data:image\//.test(ph.src || "")) return '<img class="chav" alt="" src="' + esc(ph.src) + '">';
    return '<i class="chav" style="background:' + color(m.user_id) + '">' + esc(Array.from(m.name)[0].toUpperCase()) + "</i>";
  }
  function when(iso) {
    var d = new Date(iso), p = function (n) { return (n < 10 ? "0" : "") + n; };
    var day = d.toDateString() === new Date().toDateString() ? "" : p(d.getDate()) + "/" + p(d.getMonth() + 1) + " ";
    return day + p(d.getHours()) + ":" + p(d.getMinutes());
  }
  function card(text) { return '<div class="card note" style="text-align:center">' + esc(text) + "</div>"; }

  function body() {
    var ses = session();
    if (ses && ses.guest) return card(T("off"));
    if (!ses || !ses.uid) return card(T("wait"));
    if (!S.loaded) return card(T(S.error || "wait"));
    var top = S.error ? card(T(S.error)) : "";
    if (!S.me || S.editing) {
      return top + '<div class="card"><p style="margin-top:0">' + esc(T("pick")) + '</p><form id="chName"><input class="chin" id="chNm" style="width:100%" maxlength="24" autocomplete="off" placeholder="' + esc(T("name")) + '" value="' + esc(S.me ? S.me.name : "") + '">' +
        '<div id="chErr"></div><button class="chbtn pri" type="submit">' + esc(T("ok")) + "</button>" + (S.me ? ' <button class="chbtn" type="button" id="chNo">' + esc(T("cancel")) + "</button>" : "") + "</form></div>";
    }
    var peer = S.members.filter(function (x) { return x.user_id === S.peer; })[0];
    if (!peer) {
      S.peer = null;
      var s = seen(), last = {}, unread = {};
      S.msgs.forEach(function (m) {
        var o = m.sender === S.uid ? m.recipient : m.sender;
        last[o] = m.id;
        if (m.sender !== S.uid && m.id > (s[o] || 0)) unread[o] = (unread[o] || 0) + 1;
      });
      var list = S.members.slice().sort(function (a, b) { return (last[b.user_id] || 0) - (last[a.user_id] || 0) || a.name.localeCompare(b.name); });
      return top +
        (list.length ? '<div class="chgrid">' + list.map(function (m) {
          return '<button type="button" class="chm" data-chp="' + esc(m.user_id) + '">' + avatar(m) + "<span>" + esc(m.name) + "</span>" + (unread[m.user_id] ? "<b>1</b>" : "") + "</button>";
        }).join("") + "</div>" : card(T("none")));
    }
    var cut = hidden()[peer.user_id] || 0;
    var mine = S.msgs.filter(function (m) { return m.id > cut && ((m.sender === S.uid && m.recipient === peer.user_id) || (m.sender === peer.user_id && m.recipient === S.uid)); });
    return top + '<div class="chhd"><button type="button" class="chdots" id="chBk" aria-label="' + esc(T("back")) + '">‹</button>' + avatar(peer) + "<strong>" + esc(peer.name) + '</strong><span class="chacts"><button type="button" class="chico" id="chVoice" aria-label="' + esc(T("vcall")) + '">' + ICON.tel + '</button><button type="button" class="chico" id="chVideo" aria-label="' + esc(T("vid")) + '">' + ICON.cam + '</button><span class="chdw"></span></span></div>' +
      '<div class="chlist">' + (mine.length ? mine.map(function (m) {
        var me = m.sender === S.uid;
        return '<div class="chb' + (me ? " mine" : "") + '"' + (me ? ' data-chd="' + Number(m.id) + '"' : "") + ">" + (m.body === PIC && /^data:image\//.test(S.pics[m.id] || "") ? '<img class="chpic" alt="" src="' + esc(S.pics[m.id]) + '"><button type="button" class="chsave" data-chs="' + Number(m.id) + '">⤓ ' + esc(T("save")) + '</button>' : esc(m.body)) + "<small>" + when(m.created_at) + "</small></div>";
      }).join("") : card(T("empty"))) + "</div>" +
      '<form class="chbar" id="chForm"><button type="button" class="chbtn chadd" id="chAdd" aria-label="' + esc(T("addph")) + '">+</button><input class="chin" id="chIn" maxlength="2000" autocomplete="off" placeholder="' + esc(T("ph")) + '"><button class="chbtn pri" type="submit">' + esc(T("send")) + "</button></form>";
  }

  // redessine seulement la zone de discussion, et seulement si elle a changé (le clavier reste ouvert)
  function paint(force) {
    var box = document.getElementById("chat"); if (!box) return;
    var html = body();
    if (!force && html === S.sig && box.firstChild) return;
    // saisie du nom en cours : on ne l'efface pas avec un rafraîchissement
    if (!force && document.activeElement && document.activeElement.id === "chNm") return;
    var had = document.activeElement && document.activeElement.id === "chIn";
    var oldList = box.querySelector(".chlist"), count = oldList ? oldList.querySelectorAll(".chb").length : -1;
    var pos = oldList ? oldList.scrollTop : 0;
    var atEnd = !oldList || oldList.scrollHeight - pos - oldList.clientHeight < 80;
    var oldIn = box.querySelector("#chForm");
    var tmp = document.createElement("div"); tmp.innerHTML = html;
    if (!force && had && oldIn && tmp.querySelector("#chForm")) {   // on garde le champ de saisie tel quel
      Array.prototype.slice.call(box.childNodes).forEach(function (n) { if (n !== oldIn) box.removeChild(n); });
      Array.prototype.slice.call(tmp.childNodes).forEach(function (n) { if (n.id !== "chForm") box.insertBefore(n, oldIn); });
    } else {
      box.innerHTML = html;
      var i = box.querySelector("#chIn"); if (i) { i.value = S.draft; if (had) i.focus(); }
    }
    S.sig = html;
    bind(box);
    layout(box);
    var l = box.querySelector(".chlist");
    if (l) l.scrollTop = count < 0 || (atEnd && l.querySelectorAll(".chb").length >= count) ? l.scrollHeight : pos;
    markSeen();
    if (window.__chatPoll) window.__chatPoll();
  }
  // en conversation : en-tête et profil fixes, seuls les messages défilent
  function layout(box) {
    var conv = !!box.querySelector("#chForm");
    document.body.classList.toggle("chconv", conv);
    if (conv) window.scrollTo(0, 0);
    box.style.top = conv ? "0px" : "";
    dots();
  }
  function dots() {   // menu ⋮ : dans la barre du haut (liste) et dans l'en-tête de la discussion
    pwCheck();
    [document.getElementById("chTop"), document.querySelector("#chat .chdw")].forEach(function (h) {
      if (!h) return;
      if (!S.loaded || !S.me || S.editing) { h.innerHTML = ""; return; }
      if (h.firstChild) return;
      h.innerHTML = '<button type="button" class="chdots" aria-label="' + esc(T("more")) + '">⋮</button>';
      h.firstChild.onclick = function (ev) {
        ev.stopPropagation();
        if (closePop()) return;
        var p = document.createElement("div"); p.className = "chpop";
        function item(label, run) {
          var x = document.createElement("button"); x.type = "button"; x.className = "chbtn"; x.textContent = label;
          x.onclick = function (e) { e.stopPropagation(); closePop(); run(); };
          p.appendChild(x);
        }
        if (h.id !== "chTop") item(T("wipe"), wipe);
        else {
          if (S.admin) item(T("photo"), pickPhoto);
          if (pwGet() === "off") item(pwT("pwOn"), function () { pwBox("new", true); });
          else { item(pwT("pwEd"), function () { pwBox("new", true); }); item(pwT("pwOff"), function () { pwBox("off", true); }); }
          item(T("rename"), function () { S.editing = true; paint(true); var i = document.getElementById("chNm"); if (i) i.focus(); });
        }
        h.appendChild(p);
      };
    });
  }
  function closePop() { var p = document.querySelector(".chpop"); if (p) p.remove(); return !!p; }
  document.addEventListener("click", closePop);
  window.addEventListener("resize", function () {   // clavier affiché ou masqué : on reste sur les derniers messages
    var box = document.getElementById("chat"), l = box && box.querySelector(".chlist");
    if (!l) return;
    layout(box); l.scrollTop = l.scrollHeight;
  });
  function hold(el, run) {   // appui maintenu 2 secondes ; un simple clic ne fait rien
    el.oncontextmenu = function (ev) { ev.preventDefault(); };
    el.onpointerdown = function (ev) {
      if (ev.button > 0) return;
      var x = ev.clientX, y = ev.clientY;
      var t = setTimeout(function () { stop(); run(); }, 2000);
      function stop() {
        clearTimeout(t);
        window.removeEventListener("pointerup", stop); window.removeEventListener("pointercancel", stop); window.removeEventListener("pointermove", move);
      }
      function move(e) { if (Math.abs(e.clientX - x) > 10 || Math.abs(e.clientY - y) > 10) stop(); }   // on fait défiler
      window.addEventListener("pointerup", stop); window.addEventListener("pointercancel", stop); window.addEventListener("pointermove", move);
    };
  }
  function bind(box) {
    box.querySelectorAll("[data-chp]").forEach(function (b) { b.onclick = function () { S.peer = b.dataset.chp; S.draft = ""; paint(true); }; });
    box.querySelectorAll("[data-chd]").forEach(function (b) { hold(b, function () { remove(Number(b.dataset.chd)); }); });
    box.querySelectorAll("[data-chs]").forEach(function (b) {
      b.onpointerdown = function (ev) { ev.stopPropagation(); };   // pas d'appui long sur ce bouton
      b.onclick = function (ev) {
        ev.stopPropagation();
        if (window.AndroidFile) window.AndroidFile.saveImage(S.pics[b.dataset.chs]); else toast(T("oldapk"));
      };
    });
    var a = box.querySelector("#chAdd"); if (a) a.onclick = function () { pickFile(sendPhoto); };
    var v = box.querySelector("#chVoice"); if (v) v.onclick = function () { startCall(false); };
    var w = box.querySelector("#chVideo"); if (w) w.onclick = function () { startCall(true); };
    var k = box.querySelector("#chBk"); if (k) k.onclick = function () { api.back(); };
    var x = box.querySelector("#chNo"); if (x) x.onclick = function () { api.back(); };
    var f = box.querySelector("#chName"); if (f) f.onsubmit = function (ev) { ev.preventDefault(); saveName(box.querySelector("#chNm").value); };
    var i = box.querySelector("#chIn"); if (i) i.oninput = function () { S.draft = i.value; };
    var s = box.querySelector("#chForm"); if (s) s.onsubmit = function (ev) { ev.preventDefault(); send(); };
    var b = box.querySelector("#chForm button"); if (b) b.onpointerdown = function (ev) { ev.preventDefault(); };   // ne ferme pas le clavier
  }

  // ---------- appels vocaux et vidéo (WebRTC, signalisation par Supabase) ----------
  var ICON = {
    tel: '<svg viewBox="0 0 24 24"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.100 4.2 2 2 0 0 1 4.100 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.900.7 2.800a2 2 0 0 1-.5 2.100L8.100 9.900a16 16 0 0 0 6 6l1.300-1.300a2 2 0 0 1 2.100-.4c.9.3 1.800.6 2.800.7a2 2 0 0 1 1.700 2z"/></svg>',
    cam: '<svg viewBox="0 0 24 24"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>'
  };
  var call = null, inbox = null, inboxUid = null;
  function signal(to, msg) {
    var ses = session(); if (!ses) return;
    var ch = ses.sb.channel("call_" + to);
    ch.subscribe(async function (st) {
      if (st !== "SUBSCRIBED") return;
      await ch.send({ type: "broadcast", event: "s", payload: msg });
      ses.sb.removeChannel(ch);
    });
  }
  function face(c) {   // photo (ou initiale) de la personne, lue en ligne si l'écran de discussion n'a pas été ouvert
    function show(name, src) {
      var w = document.querySelector("#chCall .who"); if (!w || call !== c) return;
      if (src) S.photos[c.peer] = S.photos[c.peer] || { at: "", src: src };
      w.innerHTML = avatar({ user_id: c.peer, name: name });
    }
    show(c.name, "");
    var ses = session(); if (!ses || S.photos[c.peer]) return;
    ses.sb.from("chat_profiles").select("name,photo").eq("user_id", c.peer).single().then(function (r) {
      if (!r.error && r.data.photo) show(r.data.name, r.data.photo);
    });
  }
  function screen(status) {
    var d = document.getElementById("chCall");
    if (!d) {
      d = document.createElement("div"); d.id = "chCall";
      d.innerHTML = '<video class="far" autoplay playsinline poster="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"></video><video class="near" autoplay playsinline muted poster="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"></video><div class="who"></div><div><h2></h2><p></p></div><div class="acts"></div>';
      document.body.appendChild(d);
      face(call);
      d.querySelector(".far").onplaying = function () {   // l'image de l'ami remplace sa photo (appel vidéo seulement)
        if (!call || !call.video) return;
        this.classList.add("on"); d.querySelector(".who").style.visibility = "hidden";
      };
    }
    d.querySelector("h2").textContent = call.name; d.querySelector("p").textContent = T(status);
    var acts = d.querySelector(".acts"); acts.innerHTML = "";
    function btn(key, cls, run) { var b = document.createElement("button"); b.type = "button"; b.className = cls; b.textContent = T(key); b.onclick = run; acts.appendChild(b); }
    if (status === "incoming") btn("accept", "yes", accept);
    if (status === "live") btn(call.muted ? "unmute" : "mute", "", function () {
      call.muted = !call.muted; call.stream.getAudioTracks().forEach(function (t) { t.enabled = !call.muted; }); screen("live");
    });
    btn("hang", "no", function () { end(true); });
  }
  function end(tell, why) {
    var c = call; if (!c) return; call = null;
    clearTimeout(c.timer);
    if (tell) signal(c.peer, { t: "bye", from: S.uid || inboxUid, id: c.id });
    if (c.stream) c.stream.getTracks().forEach(function (t) { t.stop(); });
    if (c.pc) c.pc.close();
    var d = document.getElementById("chCall"); if (d) d.remove();
    if (why) toast(T(why));
  }
  async function connect(c) {   // micro / caméra + connexion
    c.stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: c.video ? { facingMode: "user" } : false });
    if (call !== c) { c.stream.getTracks().forEach(function (t) { t.stop(); }); throw 0; }
    var pc = c.pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
    c.stream.getTracks().forEach(function (t) { pc.addTrack(t, c.stream); });
    pc.ontrack = function (ev) { var v = document.querySelector("#chCall .far"); if (v) v.srcObject = ev.streams[0]; };
    pc.onconnectionstatechange = function () { if (call === c && pc.connectionState === "failed") end(true, "fail"); };
    var near = document.querySelector("#chCall .near"); if (near && c.video) { near.srcObject = c.stream; near.classList.add("on"); }
  }
  function gathered(pc) {   // on attend les adresses avant d'envoyer la description
    return new Promise(function (ok) {
      if (pc.iceGatheringState === "complete") return ok();
      pc.addEventListener("icegatheringstatechange", function () { if (pc.iceGatheringState === "complete") ok(); });
      setTimeout(ok, 3000);
    });
  }
  async function startCall(video) {
    var peer = S.members.filter(function (x) { return x.user_id === S.peer; })[0];
    if (call || !peer || !S.me) return;
    listen();
    var c = call = { id: String(Date.now()), peer: peer.user_id, name: peer.name, video: video };
    screen("ringing");
    try {
      await connect(c);
      await c.pc.setLocalDescription(await c.pc.createOffer()); await gathered(c.pc);
      if (call !== c) return;
      signal(c.peer, { t: "offer", id: c.id, from: S.uid, name: S.me.name, video: video, sdp: c.pc.localDescription.sdp });
      c.timer = setTimeout(function () { if (call === c) end(true, "noans"); }, 40000);
    } catch (e) { if (call === c) end(false, "media"); }
  }
  async function accept() {
    var c = call; if (!c || c.answering) return; c.answering = true;
    clearTimeout(c.timer);
    try {
      await connect(c);
      await c.pc.setRemoteDescription({ type: "offer", sdp: c.offer });
      await c.pc.setLocalDescription(await c.pc.createAnswer()); await gathered(c.pc);
      if (call !== c) return;
      signal(c.peer, { t: "answer", id: c.id, from: inboxUid, sdp: c.pc.localDescription.sdp });
      screen("live");
    } catch (e) { if (call === c) end(true, "media"); }
  }
  function receive(p) {
    if (!p || !p.from) return;
    if (p.t === "offer") {
      if (call) { signal(p.from, { t: "busy", id: p.id, from: inboxUid }); return; }
      var c = call = { id: p.id, peer: p.from, name: String(p.name || "?").slice(0, 24), video: !!p.video, offer: p.sdp };
      screen("incoming");
      if (navigator.vibrate) navigator.vibrate([600, 300, 600, 300, 600]);
      c.timer = setTimeout(function () { if (call === c) end(false); }, 40000);
      return;
    }
    if (!call || p.id !== call.id || p.from !== call.peer) return;
    if (p.t === "answer" && call.pc) { clearTimeout(call.timer); call.pc.setRemoteDescription({ type: "answer", sdp: p.sdp }); screen("live"); }
    else if (p.t === "busy") end(false, "busy");
    else if (p.t === "bye") end(false);
  }
  function listen() {   // à l'écoute des appels tant que l'application est ouverte
    var ses = session(), uid = ses && !ses.guest && ses.uid || null;
    if (uid === inboxUid) return;
    if (inbox && ses) { try { ses.sb.removeChannel(inbox); } catch (e) {} }
    inbox = null; inboxUid = uid;
    if (uid) inbox = ses.sb.channel("call_" + uid).on("broadcast", { event: "s" }, function (m) { receive(m.payload); }).subscribe();
  }
  setInterval(listen, 3000);

  var api = window.__chat = {
    title: function () { return T("t"); },
    render: function () {   // appelé par index.html après avoir posé <div id="chat">
      var ses = session(), uid = ses && ses.uid || null;
      if (uid !== S.uid) { stop(); S = fresh(uid); }
      paint(true); start(); load();
    },
    back: function () {   // bouton Retour du téléphone : conversation ou changement de nom -> liste des membres
      if (closePop()) return true;
      if (S.editing) { S.editing = false; paint(true); return true; }
      if (S.peer) { S.peer = null; S.draft = ""; window.scrollTo(0, 0); paint(true); return true; }
      return false;
    }
  };

  // ---------- repères rouges : messages non lus et nouveaux Tononkalo ----------
  (function () {
    var nMsg = 0, asking = false;
    var TSEEN = "notif.tono.seen";
    function list(k) { try { var a = JSON.parse(localStorage.getItem(k) || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
    function titles() {
      return list("tono_added").concat(list("tono_shared")).map(function (p) { return String(p && p.titre || "").trim().toLowerCase(); })
        .filter(function (t, i, a) { return t && a.indexOf(t) === i; });
    }
    function newTonos() {
      // la liste de départ n'est fixée qu'après la première lecture en ligne des poèmes partagés
      if (localStorage.getItem("tono_shared") === null) return 0;
      var now = titles(), raw = localStorage.getItem(TSEEN);
      var old = list(TSEEN), fresh_ = now.filter(function (t) { return old.indexOf(t) < 0; });
      if (raw === null || (typeof view !== "undefined" && view === "tono" && current === null)) {
        if (raw === null || fresh_.length) localStorage.setItem(TSEEN, JSON.stringify(old.concat(fresh_)));
        return 0;
      }
      return fresh_.length;
    }
    function badge(el, n) {
      var b = el.querySelector(":scope > .nbdg");
      if (!n) { if (b) b.remove(); return; }
      var txt = n > 9 ? "9+" : String(n);
      if (!b) { b = document.createElement("i"); b.className = "nbdg"; el.appendChild(b); }
      if (b.textContent !== txt) b.textContent = txt;
    }
    function draw() {
      var ses = session(), on = ses && (ses.uid || ses.guest);
      var m = on && ses.uid ? nMsg : 0, t = on ? newTonos() : 0;
      var cm = document.getElementById("cm"); if (cm) badge(cm, m + t);
      document.querySelectorAll('.panel [data-nav="chat"]').forEach(function (e) { badge(e, m); });
      document.querySelectorAll('.panel [data-nav="tono"]').forEach(function (e) { badge(e, t); });
    }
    async function poll() {
      var ses = session();
      if (asking || document.hidden || !ses || !ses.uid || ses.guest) { draw(); return; }
      asking = true;
      try {
        var r = await ses.sb.from("chat_messages").select("id,sender,recipient").order("id", { ascending: false }).limit(500);
        if (!r.error && session().uid === ses.uid) {
          var s = {}; try { s = JSON.parse(localStorage.getItem("chat.seen." + ses.uid) || "{}") || {}; } catch (e) {}
          var who = {};
          r.data.forEach(function (x) { if (x.recipient === ses.uid && x.id > (s[x.sender] || 0)) who[x.sender] = 1; });
          nMsg = Object.keys(who).length;   // un seul repère par utilisateur
        }
      } catch (e) {}
      asking = false; draw();
    }
    var st = document.createElement("style");
    st.textContent = ".cm{position:relative}.nbdg{display:inline-block;min-width:20px;height:20px;border-radius:10px;background:#e0312b;color:#fff;font:700 12px/20px system-ui,sans-serif;font-style:normal;text-align:center;padding:0 5px;box-sizing:border-box;letter-spacing:0}" +
      ".cm>.nbdg{position:absolute;top:-2px;right:-6px;pointer-events:none}.panel .o>.nbdg{margin-left:10px;vertical-align:middle}";
    document.head.appendChild(st);
    var root = document.getElementById("app"), queued = false;
    if (root) new MutationObserver(function () {   // l'écran a été redessiné : on remet les repères
      if (queued) return; queued = true;
      requestAnimationFrame(function () { queued = false; draw(); });
    }).observe(root, { childList: true, subtree: true });
    window.__chatPoll = poll;
    setInterval(poll, 8000);
    setTimeout(poll, 1500);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) poll(); });
  })();
})();
