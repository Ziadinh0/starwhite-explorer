// Repères et pop-up de messages sur la carte (sans son)
// - Haut à gauche, en permanence : le groupe de ce poste et les 3 derniers messages de l'animation
// - Pop-up au même endroit à chaque nouveau message, avec un lien vers la messagerie du groupe
// Groupe : paramètre ?c= ou, à défaut, le groupe connecté sur ce poste (Contact.html)
(function () {
    var CATEGORIES = {
        decision: "Décision",
        situation: "Situation / Anticipation",
        communication: "Communication"
    };
    var COULEURS = {
        decision: "#f59e0b",
        situation: "#22c55e",
        communication: "#a78bfa"
    };
    var NB_DERNIERS = 3;

    if (typeof db === "undefined") return;

    var filtre = new URLSearchParams(window.location.search).get("c") || localStorage.getItem("groupeConnecte");
    var groupe = (filtre && CATEGORIES[filtre]) ? filtre : null;
    var categories = groupe ? [groupe] : Object.keys(CATEGORIES);

    // Position commune, juste sous les boutons de zoom de Leaflet (coin haut-gauche)
    var POSITION = "position: fixed; top: 84px; left: 14px;";

    var nonLus = {};        // { categorie: [messages non lus] }
    var dejaTraites = {};   // identifiants de messages déjà pris en compte
    var popup = null;
    var repere = null;
    var derniers = [];      // 3 derniers messages de l'animation pour ce groupe

    function lastSeen(cat) {
        return Number(localStorage.getItem("lastSeen_" + cat) || 0);
    }

    function heure(ts) {
        return new Date(ts).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    }

    function lien(href, texte) {
        var a = document.createElement("a");
        a.href = href;
        a.textContent = texte;
        a.style.cssText = "color: #38bdf8; font-weight: 600; text-decoration: none; white-space: nowrap;";
        return a;
    }

    // ---------- Repère permanent : groupe + 3 derniers messages ----------
    function creerRepere() {
        repere = document.createElement("div");
        repere.id = "msg-repere";
        repere.style.cssText = POSITION + [
            "z-index: 1500", "width: min(340px, 92vw)",
            "background: rgba(15, 23, 42, 0.55)",
            "backdrop-filter: blur(6px)", "-webkit-backdrop-filter: blur(6px)",
            "border: 2px solid " + (groupe ? COULEURS[groupe] : "#64748b"),
            "border-radius: 12px", "padding: 10px 12px",
            "color: #e2e8f0", "font-family: 'Segoe UI', Tahoma, sans-serif", "font-size: 13px"
        ].join(";");
        document.body.appendChild(repere);
    }

    function blocMessage(m) {
        var b = document.createElement("div");
        b.style.cssText = "border-top: 1px solid rgba(148, 163, 184, 0.25); padding: 6px 0;";

        var meta = document.createElement("div");
        meta.style.cssText = "font-size: 11px; color: #94a3b8;";
        meta.textContent = m.auteur + " · " + heure(m.ts);

        var texte = document.createElement("div");
        texte.style.cssText = "white-space: pre-wrap; line-height: 1.35;";
        texte.textContent = m.texte.length > 160 ? m.texte.slice(0, 160) + "…" : m.texte;

        b.appendChild(meta);
        b.appendChild(texte);
        return b;
    }

    function rendreRepere() {
        if (!repere) return;
        repere.innerHTML = "";

        var entete = document.createElement("div");
        entete.style.cssText = "display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 4px;";
        var badge = document.createElement("strong");
        if (groupe) {
            badge.style.color = COULEURS[groupe];
            badge.textContent = "● Groupe : " + CATEGORIES[groupe];
            entete.appendChild(badge);
            entete.appendChild(lien("categorie.html?c=" + groupe, "Messagerie →"));
        } else {
            badge.textContent = "● Groupe non identifié";
            entete.appendChild(badge);
            entete.appendChild(lien("Contact.html", "Choisir mon groupe →"));
        }
        repere.appendChild(entete);

        if (!groupe) return;
        if (derniers.length === 0) {
            var vide = document.createElement("div");
            vide.style.cssText = "color: #94a3b8; padding: 6px 0;";
            vide.textContent = "Aucun message de l'animation pour le moment.";
            repere.appendChild(vide);
            return;
        }
        derniers.forEach(function (m) { repere.appendChild(blocMessage(m)); });
    }

    function ecouterDerniers() {
        if (!groupe) return;
        db.ref("messages/" + groupe).limitToLast(NB_DERNIERS).on("value", function (s) {
            var liste = [];
            s.forEach(function (c) {
                var v = c.val() || {};
                if (v.texte) liste.push({ texte: v.texte, ts: v.ts || 0, auteur: (v.emetteur && v.emetteur.nom) || "Animation" });
            });
            liste.sort(function (a, b) { return a.ts - b.ts; });
            derniers = liste;
            rendreRepere();
        });
    }

    // ---------- Pop-up : nouveaux messages, au même endroit (au-dessus du repère) ----------
    function creerPopup() {
        if (popup) return popup;
        popup = document.createElement("div");
        popup.id = "msg-popup";
        popup.style.cssText = POSITION + [
            "z-index: 2001", "width: min(340px, 92vw)",
            "background: rgba(15, 23, 42, 0.97)", "border: 2px solid #facc15",
            "border-radius: 12px", "padding: 12px 14px", "box-shadow: 0 10px 30px rgba(0,0,0,0.5)",
            "color: #e2e8f0", "font-family: 'Segoe UI', Tahoma, sans-serif", "display: none"
        ].join(";");
        document.body.appendChild(popup);
        return popup;
    }

    function afficher() {
        var p = creerPopup();
        p.innerHTML = "";

        var titre = document.createElement("div");
        titre.style.cssText = "font-size: 16px; font-weight: 700; color: #facc15; margin-bottom: 8px;";
        titre.textContent = "📨 Nouveau message";
        p.appendChild(titre);

        categories.forEach(function (cat) {
            var liste = nonLus[cat];
            if (!liste || liste.length === 0) return;

            var dernier = liste[liste.length - 1];
            var bloc = document.createElement("div");
            bloc.style.cssText = "margin-bottom: 10px;";

            var entete = document.createElement("div");
            entete.style.cssText = "font-size: 12px; color: #94a3b8; margin-bottom: 4px;";
            entete.textContent = CATEGORIES[cat] + (liste.length > 1 ? " (" + liste.length + " messages)" : "");

            var extrait = document.createElement("div");
            extrait.style.cssText = "font-size: 13px; margin-bottom: 6px; white-space: pre-wrap;";
            extrait.textContent = dernier.texte.length > 140 ? dernier.texte.slice(0, 140) + "…" : dernier.texte;

            bloc.appendChild(entete);
            bloc.appendChild(extrait);
            bloc.appendChild(lien("categorie.html?c=" + cat, "Ouvrir la messagerie →"));
            p.appendChild(bloc);
        });

        var fermer = document.createElement("button");
        fermer.textContent = "Plus tard";
        fermer.style.cssText = "background: #475569; color: white; border: none; padding: 6px 14px; border-radius: 8px; cursor: pointer;";
        fermer.onclick = function () { p.style.display = "none"; };
        p.appendChild(fermer);

        p.style.display = "block";
    }

    function signaler(cat, key, v) {
        if (dejaTraites[key]) return;
        dejaTraites[key] = true;
        if (!nonLus[cat]) nonLus[cat] = [];
        nonLus[cat].push({ texte: v.texte, ts: v.ts });
        afficher();
    }

    // ---------- Démarrage ----------
    function demarrer() {
        creerRepere();
        rendreRepere();
        ecouterDerniers();

        // Pour chaque groupe : mémoriser l'existant comme « lu » au premier passage,
        // puis signaler seulement les nouveaux messages.
        categories.forEach(function (cat) {
            var ref = db.ref("messages/" + cat);
            ref.once("value").then(function (snapshot) {
                if (!localStorage.getItem("lastSeen_" + cat)) {
                    var max = 0;
                    snapshot.forEach(function (child) {
                        var ts = (child.val() || {}).ts || 0;
                        if (ts > max) max = ts;
                    });
                    localStorage.setItem("lastSeen_" + cat, String(max));
                }

                // Les messages déjà présents mais non lus seront signalés
                snapshot.forEach(function (child) {
                    var v = child.val() || {};
                    if (v.texte && (v.ts || 0) > lastSeen(cat)) signaler(cat, child.key, v);
                });

                // Puis les messages arrivant en direct
                ref.on("child_added", function (child) {
                    var v = child.val() || {};
                    if (!v.texte) return;
                    if ((v.ts || 0) > lastSeen(cat)) signaler(cat, child.key, v);
                });
            });
        });
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", demarrer);
    } else {
        demarrer();
    }
})();
