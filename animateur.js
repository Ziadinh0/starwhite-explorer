// Messagerie animateur : fils par groupe, scénario CSV, horloge d'exercice, messages impro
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
        capitaine:   { nom: "Capitaine Serena Melani", role: "Capitaine",                     photo: "Capitaine Serena MELANI.png" },
        navigation:  { nom: "Alex Nuzzo",              role: "Officier de navigation / radio", photo: "Officier de navigation - Radio  Alex NUZZO.png" },
        sante:       { nom: "Dr Claire Genève",        role: "Officier de santé",             photo: "Officier de santé - Dr Claire GENEVE.png" },
        mecanicien:  { nom: "Rob Briffa",              role: "Officier mécanicien",           photo: "Officier mécanicien - Rob BRIFFA.png" },
        hospitalite: { nom: "Veerle Boulanger",        role: "Officier chargé de l'hospitalité", photo: "Officier chargé de l'hospitalité - Veerle BOULANGER.png" },
        securite:    { nom: "Fiona Farquad",           role: "Officier de sécurité",          photo: "Officier de sécurité - Fiona FARQUAD.png" },
        chefs:       { nom: "Les 4 Chefs",             role: "Cuisine",                       photo: "Les 4 Chefs (cuisine) Chefs, Atche, Trap, Dalloz et Marinelli.png" }
    };

    var etat = {
        courant: ORDRE[0],
        messages: {},    // par groupe : envois de l'animateur
        reponses: {},    // par groupe : réponses des joueurs
        debut: null,     // timestamp de départ
        programme: [],   // lignes du scénario : { id, delta, groupe, type, emetteur, photo, message }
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
        el.style.color = erreur ? "#f87171" : "#94a3b8";
    }
    function photoUrl(cle) {
        var c = EQUIPAGE[cle];
        return c ? encodeURI(PHOTO_DIR + c.photo) : "";
    }

    // ---------- Émetteur (composer) ----------
    function emetteurComposer() {
        if ($("typeEmetteur").value === "bateau") {
            var cle = $("selectEquipage").value;
            var c = EQUIPAGE[cle];
            return { type: "bateau", nom: c.nom, photo: c.photo ? PHOTO_DIR + c.photo : "" };
        }
        return { type: "partie", nom: $("nomPartie").value.trim() || "Partie prenante" };
    }

    function emetteurLigne(ligne) {
        if (ligne.type === "bateau") {
            var c = EQUIPAGE[ligne.photo];
            return {
                type: "bateau",
                nom: ligne.emetteur || (c ? c.nom : "Le bateau"),
                photo: c ? PHOTO_DIR + c.photo : ""
            };
        }
        return { type: "partie", nom: ligne.emetteur };
    }

    function majApercu() {
        var cle = $("selectEquipage").value;
        var img = $("apercuPhoto");
        var url = photoUrl(cle);
        img.src = url;
        img.style.display = url ? "block" : "none";
        img.alt = EQUIPAGE[cle] ? EQUIPAGE[cle].nom : "";
    }

    function remplirEquipage() {
        var sel = $("selectEquipage");
        Object.keys(EQUIPAGE).forEach(function (cle) {
            var o = document.createElement("option");
            o.value = cle;
            o.textContent = EQUIPAGE[cle].nom + " — " + EQUIPAGE[cle].role;
            sel.appendChild(o);
        });
        sel.addEventListener("change", majApercu);
        majApercu();
    }

    function majTypeEmetteur() {
        var bateau = $("typeEmetteur").value === "bateau";
        $("blocBateau").style.display = bateau ? "flex" : "none";
        $("blocPartie").style.display = bateau ? "none" : "block";
    }

    // ---------- Onglets et fils ----------
    function creerOnglets() {
        var zone = $("onglets");
        ORDRE.forEach(function (cat) {
            var b = document.createElement("button");
            b.className = "onglet";
            b.id = "onglet-" + cat;
            b.style.setProperty("--couleur", GROUPES[cat].couleur);
            b.innerHTML = GROUPES[cat].label + '<span class="badge" style="display:none"></span>';
            b.addEventListener("click", function () { choisir(cat); });
            zone.appendChild(b);
        });
    }

    function choisir(cat) {
        etat.courant = cat;
        ORDRE.forEach(function (c) {
            var b = $("onglet-" + c);
            b.classList.toggle("actif", c === cat);
        });
        var couleur = GROUPES[cat].couleur;
        document.documentElement.style.setProperty("--couleur-courante", couleur);
        // Les réponses affichées sont considérées comme lues
        var lues = etat.reponses[cat] || [];
        if (lues.length) localStorage.setItem("animLastSeen_" + cat, String(lues[lues.length - 1].ts));
        afficherFil();
        majBadges();
    }

    function majBadges() {
        ORDRE.forEach(function (cat) {
            var vu = Number(localStorage.getItem("animLastSeen_" + cat) || 0);
            var nouvelles = (etat.reponses[cat] || []).filter(function (r) { return r.ts > vu; }).length;
            if (cat === etat.courant) nouvelles = 0;
            var span = document.querySelector("#onglet-" + cat + " .badge");
            span.style.display = nouvelles > 0 ? "inline-block" : "none";
            span.textContent = nouvelles;
        });
    }

    function afficherFil() {
        var fil = $("fil");
        fil.innerHTML = "";
        var cat = etat.courant;
        var tout = [];
        (etat.messages[cat] || []).forEach(function (m) { tout.push({ moi: true, m: m, ts: m.ts }); });
        (etat.reponses[cat] || []).forEach(function (r) { tout.push({ moi: false, m: r, ts: r.ts }); });
        tout.sort(function (a, b) { return a.ts - b.ts; });

        if (tout.length === 0) {
            var vide = document.createElement("div");
            vide.className = "vide";
            vide.textContent = "Aucun échange avec ce groupe pour le moment.";
            fil.appendChild(vide);
            return;
        }

        tout.forEach(function (x) {
            var b = document.createElement("div");
            b.className = "bulle " + (x.moi ? "moi" : "groupe");

            var meta = document.createElement("div");
            meta.className = "bulle-meta";
            if (x.moi) {
                meta.textContent = (x.m.emetteur && x.m.emetteur.nom ? x.m.emetteur.nom : "Animateur") + " · " + heure(x.ts);
            } else {
                meta.textContent = (x.m.auteur || "Groupe") + " · " + heure(x.ts);
            }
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
                rep.addEventListener("click", function () { repondre(x.m); });
                b.appendChild(rep);
            }
            fil.appendChild(b);
        });
        fil.scrollTop = fil.scrollHeight;
    }

    function repondre(reponse) {
        var extrait = reponse.texte.length > 80 ? reponse.texte.slice(0, 80) + "…" : reponse.texte;
        $("texte").value = "En réponse à « " + extrait + " » : ";
        $("texte").focus();
    }

    // ---------- Firebase : messages et réponses ----------
    function lire(snapshot) {
        var liste = [];
        snapshot.forEach(function (child) {
            var v = child.val();
            if (v && v.texte) liste.push({ texte: v.texte, ts: v.ts || 0, auteur: v.auteur || "", emetteur: v.emetteur || null });
        });
        liste.sort(function (a, b) { return a.ts - b.ts; });
        return liste;
    }

    function demarrerEcoutes() {
        if (typeof db === "undefined") { setStatut($("statut"), "Firebase indisponible.", true); return; }
        var enErreur = function (e) { setStatut($("statut"), "Erreur de lecture : " + e.message, true); };
        ORDRE.forEach(function (cat) {
            db.ref("messages/" + cat).limitToLast(100).on("value", function (s) {
                etat.messages[cat] = lire(s);
                if (cat === etat.courant) afficherFil();
                setStatut($("statut"), "Connecté.", false);
            }, enErreur);
            db.ref("reponses/" + cat).limitToLast(100).on("value", function (s) {
                etat.reponses[cat] = lire(s);
                if (cat === etat.courant) afficherFil();
                majBadges();
            }, enErreur);
        });
        db.ref("exercice").on("value", function (s) {
            var v = s.val() || {};
            etat.debut = v.debut || null;
            etat.envoyes = v.envoyes || {};
            etat.programme = [];
            var p = v.programme || {};
            Object.keys(p).forEach(function (id) {
                var l = p[id] || {};
                etat.programme.push({
                    id: id,
                    delta: Number(l.delta),
                    groupe: l.groupe,
                    type: l.type,
                    emetteur: l.emetteur || "",
                    photo: l.photo || "",
                    message: l.message || ""
                });
            });
            majBoutonDebut();
            rendreProgramme();
        });
    }

    function envoyerMessage(groupe, texte, emetteur) {
        return db.ref("messages/" + groupe).push({ texte: texte, ts: Date.now(), emetteur: emetteur });
    }

    // ---------- Envoi impro ----------
    function envoyerImpro() {
        var texte = $("texte").value.trim();
        var statut = $("statut");
        if (!texte) { setStatut(statut, "Message vide.", true); return; }
        if (typeof db === "undefined") { setStatut(statut, "Firebase indisponible : message non envoyé.", true); return; }
        var bouton = $("envoyer");
        bouton.disabled = true;
        envoyerMessage(etat.courant, texte, emetteurComposer())
            .then(function () {
                $("texte").value = "";
                setStatut(statut, "✓ Envoyé à " + GROUPES[etat.courant].label, false);
            })
            .catch(function (e) { setStatut(statut, "Erreur d'envoi : " + e.message, true); })
            .then(function () { bouton.disabled = false; });
    }

    // ---------- Exercice : départ ----------
    function majBoutonDebut() {
        var b = $("btnDebut");
        b.disabled = !!etat.debut;
        b.textContent = etat.debut ? "✔ Exercice démarré à " + heure(etat.debut) : "▶ Exercice débute (message à tous)";
        $("btnReset").style.display = etat.debut ? "inline-block" : "none";
    }

    function demarrerExercice() {
        if (etat.debut) return;
        if (!confirm("Lancer l'exercice maintenant ? Le message « L'exercice débute » part dans les trois groupes.")) return;
        var statut = $("statut");
        var t = Date.now();
        var emetteur = emetteurComposer();
        db.ref("exercice/debut").set(t)
            .then(function () {
                return Promise.all(ORDRE.map(function (cat) {
                    return envoyerMessage(cat, "🟢 L'exercice débute.", emetteur);
                }));
            })
            .then(function () { setStatut(statut, "✓ Exercice lancé, message envoyé aux trois groupes.", false); })
            .catch(function (e) { setStatut(statut, "Erreur : " + e.message, true); });
    }

    function reinitialiserDepart() {
        if (!confirm("Remettre le départ à zéro ? Les envois déjà faits seront effacés du suivi (les messages restent dans les fils).")) return;
        db.ref("exercice").update({ debut: null, envoyes: null })
            .then(function () { setStatut($("csvStatut"), "Départ réinitialisé.", false); })
            .catch(function (e) { setStatut($("csvStatut"), "Erreur : " + e.message, true); });
    }

    // ---------- Programme : état, rendu, envoi ----------
    function dueTs(ligne) {
        return etat.debut + ligne.delta * 60000;
    }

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

        $("chrono").textContent = etat.debut ? "Temps écoulé : " + duree(maintenant - etat.debut) : "Exercice non démarré";

        if (etat.programme.length === 0) {
            var vide = document.createElement("tr");
            var td = document.createElement("td");
            td.colSpan = 7;
            td.className = "vide";
            td.textContent = "Aucun scénario chargé. Importez un fichier CSV.";
            vide.appendChild(td);
            corps.appendChild(vide);
            $("btnDusTous").style.display = "none";
            return;
        }

        var nbDus = 0;
        etat.programme.slice().sort(function (a, b) { return a.delta - b.delta; }).forEach(function (l) {
            var st = statutLigne(l, maintenant);
            if (st.code === "du") nbDus++;

            var tr = document.createElement("tr");
            tr.className = "ligne-" + st.code;
            var cellules = [
                etat.debut ? "+" + l.delta + " min" : l.delta + " min",
                etat.debut ? heure(dueTs(l)) : "—",
                GROUPES[l.groupe] ? GROUPES[l.groupe].label : l.groupe,
                l.emetteur || (l.type === "partie" ? "Partie prenante" : "Le bateau"),
                l.message
            ];
            cellules.forEach(function (c) {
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
        if (!etat.debut) return;
        if (typeof db === "undefined") { setStatut($("csvStatut"), "Firebase indisponible.", true); return; }
        var t = Date.now();
        return envoyerMessage(ligne.groupe, ligne.message, emetteurLigne(ligne))
            .then(function () { return db.ref("exercice/envoyes/" + ligne.id).set(t); })
            .catch(function (e) { setStatut($("csvStatut"), "Erreur d'envoi : " + e.message, true); });
    }

    function envoyerTousLesDus() {
        var maintenant = Date.now();
        var dus = etat.programme.filter(function (l) {
            return !etat.envoyes[l.id] && etat.debut && maintenant >= dueTs(l);
        }).sort(function (a, b) { return a.delta - b.delta; });
        // Envoi séquentiel pour garder l'ordre du scénario
        dus.reduce(function (p, l) { return p.then(function () { return envoyerLigne(l); }); }, Promise.resolve())
            .then(function () { setStatut($("csvStatut"), dus.length + " message(s) envoyé(s).", false); });
    }

    // ---------- Import CSV ----------
    // Colonnes attendues : delta_min ; groupe ; type ; emetteur ; photo ; message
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
                    var n = i + 2; // numéro de ligne dans le fichier (en-tête = ligne 1)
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
                    if (type === "partie") photo = ""; // pas d'image pour les autres parties prenantes

                    lignes.push({ delta: delta, groupe: groupe, type: type, emetteur: emetteur, photo: photo, message: message });
                });

                if (erreurs.length) { setStatut(statut, erreurs.slice(0, 3).join(" · ") + (erreurs.length > 3 ? " … (" + erreurs.length + " erreurs)" : ""), true); return; }

                var remplacer = function () {
                    var objet = {};
                    lignes.forEach(function (l, i) { objet[String(i)] = l; });
                    db.ref("exercice/programme").set(objet)
                        .then(function () { setStatut(statut, "✓ " + lignes.length + " messages importés.", false); })
                        .catch(function (e) { setStatut(statut, "Erreur : " + e.message, true); });
                };
                if (etat.programme.length && !confirm("Remplacer le scénario actuel (" + etat.programme.length + " messages) ?")) {
                    setStatut(statut, "Import annulé.", false);
                    return;
                }
                remplacer();
            },
            error: function (e) { setStatut(statut, "Lecture impossible : " + e.message, true); }
        });
    }

    // ---------- Initialisation ----------
    function initialiser() {
        creerOnglets();
        remplirEquipage();
        $("typeEmetteur").addEventListener("change", majTypeEmetteur);
        majTypeEmetteur();
        $("envoyer").addEventListener("click", envoyerImpro);
        $("btnDebut").addEventListener("click", demarrerExercice);
        $("btnReset").addEventListener("click", reinitialiserDepart);
        $("btnDusTous").addEventListener("click", envoyerTousLesDus);
        $("csvFile").addEventListener("change", function () {
            if (this.files && this.files[0]) importerCsv(this.files[0]);
            this.value = "";
        });
        choisir(etat.courant);
        demarrerEcoutes();
        setInterval(rendreProgramme, 1000);
    }

    document.addEventListener("DOMContentLoaded", initialiser);
})();
