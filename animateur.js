// Messagerie animateur : les trois fils côte à côte, scénario CSV, horloge d'exercice
// Chemins Firebase :
//   messages/<groupe>/<id>  = { texte, ts, emetteur: { type, nom, photo? } }
//   reponses/<groupe>/<id>  = { texte, ts, auteur }
//   exercice/debut          = timestamp de départ (absent = pas démarré)
//   exercice/programme/<i>  = { delta, groupe, type, emetteur, photo, message }
//   exercice/envoyes/<i>    = timestamp d'envoi du message programmé i
(function () {
    var GROUPES = {
        decision:      { label: "🎯 Décision",                 couleur: "#f59e0b" },
        situation:     { label: "📊 Situation / Anticipation", couleur: "#22c55e" },
        communication: { label: "💬 Communication",            couleur: "#a78bfa" }
    };
    var ORDRE = ["decision", "situation", "communication"];

    // Équipage : photos de la capitainerie (dossier assets/Capitainerie/Equipage)
    var PHOTO_DIR = "assets/Capitainerie/Equipage/";
    var EQUIPAGE = {
        capitaine:   { nom: "Capitaine Serena Melani", role: "Capitaine",                        photo: "Capitaine Serena MELANI.png" },
        navigation:  { nom: "Alex Nuzzo",              role: "Officier de navigation / radio",   photo: "Officier de navigation - Radio  Alex NUZZO.png" },
        sante:       { nom: "Dr Claire Genève",        role: "Officier de santé",                photo: "Officier de santé - Dr Claire GENEVE.png" },
        mecanicien:  { nom: "Rob Briffa",              role: "Officier mécanicien",              photo: "Officier mécanicien - Rob BRIFFA.png" },
        hospitalite: { nom: "Veerle Boulanger",        role: "Officier chargé de l'hospitalité", photo: "Officier chargé de l'hospitalité - Veerle BOULANGER.png" },
        securite:    { nom: "Fiona Farquad",           role: "Officier de sécurité",             photo: "Officier de sécurité - Fiona FARQUAD.png" },
        chefs:       { nom: "Les 4 Chefs",             role: "Cuisine",                          photo: "Les 4 Chefs (cuisine) Chefs, Atche, Trap, Dalloz et Marinelli.png" }
    };

    var etat = {
        messages: {},    // par groupe : envois de l'animateur
        reponses: {},    // par groupe : réponses des joueurs
        colonnes: {},    // par groupe : éléments DOM du fil
        debut: null,
        charge: false,   // true dès que l'état Firebase a été lu une fois
        programme: [],   // { id, delta, groupe, type, emetteur, photo, message }
        envoyes: {}      // id -> timestamp d'envoi
    };

    var $ = function (id) { return document.getElementById(id); };

    // ---------- Utilitaires ----------
    function heure(ts) {
        return new Date(ts).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    }
    function duree(ms) {
        var s = Math.max(0, Math.floor(ms / 1000));
        var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
        return String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0") + ":" + String(sec).padStart(2, "0");
    }
    function setStatut(el, texte, erreur) {
        el.textContent = texte;
        el.classList.toggle("erreur", !!erreur);
    }

    // Un refus de Firebase vient presque toujours des règles de la base non publiées
    function msgErreur(e) {
        var m = (e && e.message) || String(e);
        if (/permission/i.test(m)) return "accès refusé par Firebase : les règles de firebase-rules.json ne sont pas publiées dans la console";
        return m;
    }
    function lastSeenKey(cat) { return "animLastSeen_" + cat; }
    function lastSeen(cat) { return Number(localStorage.getItem(lastSeenKey(cat)) || 0); }

    // ---------- Construction des trois fils ----------
    function creerColonnes() {
        var zone = $("colonnes");
        ORDRE.forEach(function (cat) {
            var col = document.createElement("section");
            col.className = "colonne";
            col.style.setProperty("--couleur", GROUPES[cat].couleur);

            var entete = document.createElement("div");
            entete.className = "colonne-entete";
            var titre = document.createElement("span");
            titre.textContent = GROUPES[cat].label;
            var nb = document.createElement("span");
            nb.className = "nb";
            entete.appendChild(titre);
            entete.appendChild(nb);

            var fil = document.createElement("div");
            fil.className = "fil";

            var composer = document.createElement("div");
            composer.className = "composer";
            composer.innerHTML =
                '<div class="ligne">' +
                  '<select class="type">' +
                    '<option value="bateau">Le bateau (photo)</option>' +
                    '<option value="partie">Autre partie prenante</option>' +
                  '</select>' +
                  '<div class="bloc-bateau">' +
                    '<select class="equipage"></select>' +
                    '<img class="apercu" alt="">' +
                  '</div>' +
                  '<div class="bloc-partie" style="display:none">' +
                    '<input type="text" class="nom-partie" maxlength="60" placeholder="Nom (ex : Autorités portuaires)">' +
                  '</div>' +
                '</div>' +
                '<textarea class="texte" maxlength="1000" placeholder="Message ou réponse..."></textarea>' +
                '<div class="ligne">' +
                  '<button class="envoyer">Envoyer</button>' +
                  '<span class="statut"></span>' +
                '</div>';

            col.appendChild(entete);
            col.appendChild(fil);
            col.appendChild(composer);
            zone.appendChild(col);

            var refs = {
                col: col, nb: nb, fil: fil,
                type: composer.querySelector(".type"),
                equipage: composer.querySelector(".equipage"),
                apercu: composer.querySelector(".apercu"),
                blocBateau: composer.querySelector(".bloc-bateau"),
                blocPartie: composer.querySelector(".bloc-partie"),
                nomPartie: composer.querySelector(".nom-partie"),
                texte: composer.querySelector(".texte"),
                envoyer: composer.querySelector(".envoyer"),
                statut: composer.querySelector(".statut")
            };
            etat.colonnes[cat] = refs;

            Object.keys(EQUIPAGE).forEach(function (cle) {
                var o = document.createElement("option");
                o.value = cle;
                o.textContent = EQUIPAGE[cle].nom + " — " + EQUIPAGE[cle].role;
                refs.equipage.appendChild(o);
            });

            refs.type.addEventListener("change", function () { majTypeEmetteur(cat); });
            refs.equipage.addEventListener("change", function () { majApercu(cat); });
            refs.envoyer.addEventListener("click", function () { envoyerImpro(cat); });
            refs.texte.addEventListener("keydown", function (e) {
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) envoyerImpro(cat);
            });
            // Regarder un fil = les réponses sont lues
            col.addEventListener("focusin", function () { marquerLu(cat); });
            col.addEventListener("click", function () { marquerLu(cat); });

            majTypeEmetteur(cat);
            majApercu(cat);
        });
    }

    function majTypeEmetteur(cat) {
        var r = etat.colonnes[cat];
        var bateau = r.type.value === "bateau";
        r.blocBateau.style.display = bateau ? "flex" : "none";
        r.blocPartie.style.display = bateau ? "none" : "block";
    }

    function majApercu(cat) {
        var r = etat.colonnes[cat];
        var c = EQUIPAGE[r.equipage.value];
        r.apercu.src = c ? encodeURI(PHOTO_DIR + c.photo) : "";
        r.apercu.style.display = c ? "block" : "none";
        r.apercu.alt = c ? c.nom : "";
    }

    function emetteurColonne(cat) {
        var r = etat.colonnes[cat];
        if (r.type.value === "bateau") {
            var c = EQUIPAGE[r.equipage.value];
            return { type: "bateau", nom: c.nom, photo: PHOTO_DIR + c.photo };
        }
        return { type: "partie", nom: r.nomPartie.value.trim() || "Partie prenante" };
    }

    function emetteurLigne(ligne) {
        if (ligne.type === "bateau") {
            var c = EQUIPAGE[ligne.photo];
            return { type: "bateau", nom: ligne.emetteur || (c ? c.nom : "Le bateau"), photo: c ? PHOTO_DIR + c.photo : "" };
        }
        return { type: "partie", nom: ligne.emetteur };
    }

    function marquerLu(cat) {
        var liste = etat.reponses[cat] || [];
        if (liste.length) {
            var max = liste[liste.length - 1].ts;
            if (max > lastSeen(cat)) localStorage.setItem(lastSeenKey(cat), String(max));
        }
        majNouveaux(cat);
    }

    // ---------- Affichage des fils ----------
    function afficherFil(cat) {
        var r = etat.colonnes[cat];
        var fil = r.fil;
        var vu = lastSeen(cat);
        fil.innerHTML = "";

        var tout = [];
        (etat.messages[cat] || []).forEach(function (m) { tout.push({ moi: true, m: m, ts: m.ts }); });
        (etat.reponses[cat] || []).forEach(function (x) { tout.push({ moi: false, m: x, ts: x.ts }); });
        tout.sort(function (a, b) { return a.ts - b.ts; });

        if (tout.length === 0) {
            var vide = document.createElement("div");
            vide.className = "vide";
            vide.textContent = "Aucun échange pour le moment.";
            fil.appendChild(vide);
        }

        tout.forEach(function (x) {
            var b = document.createElement("div");
            b.className = "bulle " + (x.moi ? "moi" : "groupe");
            if (!x.moi && x.ts > vu) b.classList.add("nouveau");

            var meta = document.createElement("div");
            meta.className = "bulle-meta";
            meta.textContent = x.moi
                ? (x.m.emetteur && x.m.emetteur.nom ? x.m.emetteur.nom : "Animateur") + " · " + heure(x.ts)
                : (x.m.auteur || "Joueurs") + " · " + heure(x.ts);
            b.appendChild(meta);

            if (x.moi && x.m.emetteur && x.m.emetteur.photo) {
                var img = document.createElement("img");
                img.src = encodeURI(x.m.emetteur.photo);
                img.alt = x.m.emetteur.nom || "";
                img.className = "avatar";
                b.appendChild(img);
            }

            var corps = document.createElement("div");
            corps.className = "bulle-texte";
            corps.textContent = x.m.texte;
            b.appendChild(corps);

            if (!x.moi) {
                var rep = document.createElement("button");
                rep.className = "repondre";
                rep.textContent = "↩ Répondre";
                rep.addEventListener("click", function () { repondre(cat, x.m); });
                b.appendChild(rep);
            }
            // Emoji de suivi (✅) : posé ou retiré sur le message lui-même
            var pied = document.createElement("div");
            pied.className = "bulle-pied";
            var marquer = document.createElement("button");
            marquer.className = "marquer" + (x.m.marque ? " on" : "");
            marquer.textContent = "✅";
            marquer.title = x.m.marque ? "Retirer la marque" : "Marquer ce message";
            marquer.addEventListener("click", function () { basculerMarque(cat, x); });
            pied.appendChild(marquer);
            b.appendChild(pied);

            fil.appendChild(b);
        });
        fil.scrollTop = fil.scrollHeight;
        majNouveaux(cat);
    }

    function majNouveaux(cat) {
        var vu = lastSeen(cat);
        var n = (etat.reponses[cat] || []).filter(function (x) { return x.ts > vu; }).length;
        etat.colonnes[cat].nb.textContent = n > 0 ? n + " nouvelle(s) réponse(s)" : "";
    }

    function basculerMarque(cat, x) {
        var chemin = (x.moi ? "messages/" : "reponses/") + cat + "/" + x.m.key + "/marque";
        db.ref(chemin).set(x.m.marque ? null : "✅")
            .catch(function (e) { setStatut(etat.colonnes[cat].statut, "Marquage refusé : " + msgErreur(e), true); });
    }

    function repondre(cat, reponse) {
        var r = etat.colonnes[cat];
        var extrait = reponse.texte.length > 80 ? reponse.texte.slice(0, 80) + "…" : reponse.texte;
        r.texte.value = "En réponse à « " + extrait + " » : ";
        r.texte.focus();
        marquerLu(cat);
    }

    // ---------- Firebase : messages, réponses, exercice ----------
    function lire(snapshot) {
        var liste = [];
        snapshot.forEach(function (child) {
            var v = child.val();
            if (v && v.texte) liste.push({ key: child.key, texte: v.texte, ts: v.ts || 0, auteur: v.auteur || "", emetteur: v.emetteur || null, marque: v.marque || "" });
        });
        liste.sort(function (a, b) { return a.ts - b.ts; });
        return liste;
    }

    function demarrerEcoutes() {
        if (typeof db === "undefined") {
            ORDRE.forEach(function (cat) { setStatut(etat.colonnes[cat].statut, "Firebase indisponible.", true); });
            return;
        }
        ORDRE.forEach(function (cat) {
            var enErreur = function (e) { setStatut(etat.colonnes[cat].statut, "Lecture impossible : " + msgErreur(e), true); };
            db.ref("messages/" + cat).limitToLast(100).on("value", function (s) {
                etat.messages[cat] = lire(s);
                afficherFil(cat);
            }, enErreur);
            db.ref("reponses/" + cat).limitToLast(100).on("value", function (s) {
                etat.reponses[cat] = lire(s);
                afficherFil(cat);
            }, enErreur);
        });
        var enErreurExo = function (e) {
            setStatut($("csvStatut"), "Lecture du scénario impossible : " + msgErreur(e), true);
            $("etatGo").textContent = "État de l'exercice illisible : " + msgErreur(e);
        };
        db.ref("exercice").on("value", function (s) {
            var v = s.val() || {};
            etat.debut = v.debut || null;
            etat.envoyes = v.envoyes || {};
            etat.programme = [];
            var p = v.programme || {};
            Object.keys(p).forEach(function (id) {
                var l = p[id] || {};
                etat.programme.push({
                    id: id, delta: Number(l.delta), groupe: l.groupe, type: l.type,
                    emetteur: l.emetteur || "", photo: l.photo || "", message: l.message || ""
                });
            });
            etat.charge = true;
            majBoutonDebut();
            rendreProgramme();
        }, enErreurExo);
    }

    function envoyerMessage(groupe, texte, emetteur) {
        return db.ref("messages/" + groupe).push({ texte: texte, ts: Date.now(), emetteur: emetteur });
    }

    // ---------- Envoi impro depuis un fil ----------
    function envoyerImpro(cat) {
        var r = etat.colonnes[cat];
        var texte = r.texte.value.trim();
        if (!texte) { setStatut(r.statut, "Message vide.", true); return; }
        if (typeof db === "undefined") { setStatut(r.statut, "Firebase indisponible : non envoyé.", true); return; }
        r.envoyer.disabled = true;
        envoyerMessage(cat, texte, emetteurColonne(cat))
            .then(function () {
                r.texte.value = "";
                setStatut(r.statut, "✓ Envoyé à " + heure(Date.now()), false);
            })
            .catch(function (e) { setStatut(r.statut, "Envoi refusé : " + msgErreur(e), true); })
            .then(function () { r.envoyer.disabled = false; });
    }

    // ---------- Exercice : départ ----------
    function majBoutonDebut() {
        var b = $("btnDebut");
        b.disabled = !etat.charge || !!etat.debut;
        b.textContent = etat.debut ? "✔ Exercice lancé" : "▶ LANCER L'EXERCICE";
        $("bandeauGo").classList.toggle("lance", !!etat.debut);
        $("etatGo").textContent = etat.debut
            ? "Exercice lancé à " + heure(etat.debut)
            : (etat.charge ? "Exercice non lancé" : "Lecture de l'état en cours...");
        $("btnReset").style.display = etat.debut ? "inline-block" : "none";
    }

    function demarrerExercice() {
        if (etat.debut || !etat.charge) return;
        if (!confirm("Lancer l'exercice maintenant ? Le message « L'exercice débute » part dans les trois fils.")) return;
        $("btnDebut").disabled = true; // évite un double lancement pendant l'écriture
        var statut = $("csvStatut");
        var t = Date.now();
        var emetteur = { type: "partie", nom: "Organisation de l'exercice" };
        db.ref("exercice/debut").set(t)
            .then(function () {
                return Promise.all(ORDRE.map(function (cat) {
                    return envoyerMessage(cat, "🟢 L'exercice débute.", emetteur);
                }));
            })
            .then(function () { setStatut(statut, "✓ Exercice lancé, message envoyé aux trois groupes.", false); })
            .catch(function (e) { setStatut(statut, "Erreur : " + msgErreur(e), true); majBoutonDebut(); });
    }

    function reinitialiserDepart() {
        if (!confirm("Remettre le départ à zéro ? Le suivi des envois sera effacé (les messages restent dans les fils).")) return;
        db.ref("exercice").update({ debut: null, envoyes: null })
            .then(function () { setStatut($("csvStatut"), "Départ réinitialisé.", false); })
            .catch(function (e) { setStatut($("csvStatut"), "Erreur : " + msgErreur(e), true); });
    }

    // ---------- Programme : état, rendu, envoi ----------
    function dueTs(ligne) { return etat.debut + ligne.delta * 60000; }

    function statutLigne(ligne, maintenant) {
        if (etat.envoyes[ligne.id]) return { code: "envoye", texte: "Envoyé à " + heure(etat.envoyes[ligne.id]) };
        if (!etat.debut) return { code: "attente", texte: "En attente du départ" };
        var d = dueTs(ligne);
        if (maintenant >= d) return { code: "du", texte: "À ENVOYER" };
        return { code: "avenir", texte: "Dans " + duree(d - maintenant) };
    }

    function rendreProgramme() {
        var corps = $("programmeCorps");
        var maintenant = Date.now();
        corps.innerHTML = "";
        $("chrono").textContent = etat.debut ? "Temps écoulé : " + duree(maintenant - etat.debut) : "";

        if (etat.programme.length === 0) {
            var tr0 = document.createElement("tr");
            var td0 = document.createElement("td");
            td0.colSpan = 7;
            td0.className = "vide";
            td0.textContent = "Aucun scénario chargé. Importez un fichier CSV.";
            tr0.appendChild(td0);
            corps.appendChild(tr0);
            $("btnDusTous").style.display = "none";
            return;
        }

        var nbDus = 0;
        etat.programme.slice().sort(function (a, b) { return a.delta - b.delta; }).forEach(function (l) {
            var st = statutLigne(l, maintenant);
            if (st.code === "du") nbDus++;

            var tr = document.createElement("tr");
            tr.className = "ligne-" + st.code;
            [
                etat.debut ? "+" + l.delta + " min" : l.delta + " min",
                etat.debut ? heure(dueTs(l)) : "—",
                GROUPES[l.groupe] ? GROUPES[l.groupe].label : l.groupe,
                l.emetteur || (l.type === "partie" ? "Partie prenante" : "Le bateau"),
                l.message
            ].forEach(function (c) {
                var td = document.createElement("td");
                td.textContent = c;
                if (c === l.message) td.title = l.message;
                tr.appendChild(td);
            });

            var tdStatut = document.createElement("td");
            tdStatut.textContent = st.texte;
            tr.appendChild(tdStatut);

            var tdAction = document.createElement("td");
            if (st.code === "du" || st.code === "avenir") {
                var b = document.createElement("button");
                b.textContent = st.code === "du" ? "Envoyer" : "Envoyer maintenant";
                b.className = st.code === "du" ? "action-due" : "action";
                b.disabled = !etat.debut;
                b.addEventListener("click", function () { envoyerLigne(l); });
                tdAction.appendChild(b);
            }
            tr.appendChild(tdAction);
            corps.appendChild(tr);
        });

        $("btnDusTous").style.display = etat.debut && nbDus > 0 ? "inline-block" : "none";
        $("btnDusTous").textContent = "Envoyer les " + nbDus + " message(s) dus";
    }

    function envoyerLigne(ligne) {
        if (!etat.debut) return Promise.resolve();
        var t = Date.now();
        return envoyerMessage(ligne.groupe, ligne.message, emetteurLigne(ligne))
            .then(function () { return db.ref("exercice/envoyes/" + ligne.id).set(t); })
            .catch(function (e) { setStatut($("csvStatut"), "Erreur d'envoi : " + msgErreur(e), true); });
    }

    function envoyerTousLesDus() {
        var maintenant = Date.now();
        var dus = etat.programme.filter(function (l) {
            return !etat.envoyes[l.id] && etat.debut && maintenant >= dueTs(l);
        }).sort(function (a, b) { return a.delta - b.delta; });
        dus.reduce(function (p, l) { return p.then(function () { return envoyerLigne(l); }); }, Promise.resolve())
            .then(function () { setStatut($("csvStatut"), dus.length + " message(s) envoyé(s).", false); });
    }

    // ---------- Import CSV ----------
    // Colonnes : delta_min ; groupe ; type ; emetteur ; photo ; message
    function importerCsv(fichier) {
        var statut = $("csvStatut");
        setStatut(statut, "Lecture du fichier...", false);
        Papa.parse(fichier, {
            header: true,
            skipEmptyLines: true,
            transformHeader: function (h) { return h.trim().toLowerCase(); },
            complete: function (res) {
                var erreurs = [];
                var lignes = [];
                var colonnes = res.meta.fields || [];
                ["delta_min", "groupe", "type", "message"].forEach(function (c) {
                    if (colonnes.indexOf(c) < 0) erreurs.push("colonne manquante : " + c);
                });
                if (erreurs.length) { setStatut(statut, "Fichier refusé : " + erreurs.join(", "), true); return; }

                res.data.forEach(function (r, i) {
                    var n = i + 2;
                    var delta = parseFloat(String(r.delta_min || "").replace(",", "."));
                    var groupe = String(r.groupe || "").trim().toLowerCase();
                    var type = String(r.type || "").trim().toLowerCase();
                    var photo = String(r.photo || "").trim().toLowerCase();
                    var emetteur = String(r.emetteur || "").trim();
                    var message = String(r.message || "").trim();

                    if (isNaN(delta) || delta < 0) erreurs.push("ligne " + n + " : delta_min invalide");
                    if (!GROUPES[groupe]) erreurs.push("ligne " + n + " : groupe inconnu (" + groupe + ")");
                    if (type !== "bateau" && type !== "partie") erreurs.push("ligne " + n + " : type doit être bateau ou partie");
                    if (!message) erreurs.push("ligne " + n + " : message vide");
                    if (type === "partie" && !emetteur) erreurs.push("ligne " + n + " : émetteur requis pour une partie prenante");
                    if (type === "bateau" && photo && !EQUIPAGE[photo]) erreurs.push("ligne " + n + " : photo inconnue (" + photo + ")");
                    if (type === "partie") photo = "";

                    lignes.push({ delta: delta, groupe: groupe, type: type, emetteur: emetteur, photo: photo, message: message });
                });

                if (erreurs.length) {
                    setStatut(statut, erreurs.slice(0, 3).join(" · ") + (erreurs.length > 3 ? " … (" + erreurs.length + " erreurs)" : ""), true);
                    return;
                }
                if (etat.programme.length && !confirm("Remplacer le scénario actuel (" + etat.programme.length + " messages) ?")) {
                    setStatut(statut, "Import annulé.", false);
                    return;
                }
                var objet = {};
                lignes.forEach(function (l, i) { objet[String(i)] = l; });
                db.ref("exercice/programme").set(objet)
                    .then(function () { setStatut(statut, "✓ " + lignes.length + " messages importés.", false); })
                    .catch(function (e) { setStatut(statut, "Erreur : " + msgErreur(e), true); });
            },
            error: function (e) { setStatut(statut, "Lecture impossible : " + msgErreur(e), true); }
        });
    }

    // ---------- Initialisation ----------
    function initialiser() {
        creerColonnes();
        $("btnDebut").addEventListener("click", demarrerExercice);
        $("btnReset").addEventListener("click", reinitialiserDepart);
        $("btnDusTous").addEventListener("click", envoyerTousLesDus);
        $("csvFile").addEventListener("change", function () {
            if (this.files && this.files[0]) importerCsv(this.files[0]);
            this.value = "";
        });
        demarrerEcoutes();
        setInterval(rendreProgramme, 1000);
    }

    document.addEventListener("DOMContentLoaded", initialiser);
})();
