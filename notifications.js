// Pop-up de nouveaux messages sur la carte (sans son)
// Affiche les messages de l'animateur non encore lus, pour chaque groupe.
// Optionnel : StarwhiteExplorer.html?c=decision limite le pop-up à un seul groupe.
(function () {
    var CATEGORIES = {
        decision: "Décision",
        situation: "Situation / Anticipation",
        communication: "Communication"
    };

    if (typeof db === "undefined") return;

    // Groupe : paramètre ?c= ou, à défaut, le groupe connecté sur ce poste (Contact.html)
    var filtre = new URLSearchParams(window.location.search).get("c") || localStorage.getItem("groupeConnecte");
    var categories = (filtre && CATEGORIES[filtre]) ? [filtre] : Object.keys(CATEGORIES);

    // En attente d'affichage : { categorie: [messages non lus] }
    var nonLus = {};
    var popup = null;
    var dejaTraites = {}; // identifiants de messages déjà pris en compte

    function lastSeen(cat) {
        return Number(localStorage.getItem("lastSeen_" + cat) || 0);
    }

    function creerPopup() {
        if (popup) return popup;
        popup = document.createElement("div");
        popup.id = "msg-popup";
        popup.style.cssText = [
            "position: fixed", "top: 50%", "left: 50%", "transform: translate(-50%, -50%)",
            "z-index: 2000", "width: min(420px, 92vw)",
            "background: rgba(15, 23, 42, 0.97)", "border: 1px solid #facc15",
            "border-radius: 14px", "padding: 20px", "box-shadow: 0 10px 40px rgba(0,0,0,0.5)",
            "color: #e2e8f0", "font-family: 'Segoe UI', Tahoma, sans-serif", "display: none"
        ].join(";");
        document.body.appendChild(popup);
        return popup;
    }

    function afficher() {
        var p = creerPopup();
        p.innerHTML = "";

        var titre = document.createElement("div");
        titre.style.cssText = "font-size: 18px; font-weight: 700; color: #facc15; margin-bottom: 12px;";
        titre.textContent = "📨 Nouveau message";
        p.appendChild(titre);

        categories.forEach(function (cat) {
            var liste = nonLus[cat];
            if (!liste || liste.length === 0) return;

            var dernier = liste[liste.length - 1];
            var bloc = document.createElement("div");
            bloc.style.cssText = "margin-bottom: 14px;";

            var entete = document.createElement("div");
            entete.style.cssText = "font-size: 13px; color: #94a3b8; margin-bottom: 4px;";
            entete.textContent = CATEGORIES[cat] + (liste.length > 1 ? " (" + liste.length + " messages)" : "");

            var extrait = document.createElement("div");
            extrait.style.cssText = "font-size: 14px; margin-bottom: 8px; white-space: pre-wrap;";
            extrait.textContent = dernier.texte.length > 140 ? dernier.texte.slice(0, 140) + "…" : dernier.texte;

            var lien = document.createElement("a");
            lien.href = "categorie.html?c=" + cat;
            lien.textContent = "Ouvrir la messagerie →";
            lien.style.cssText = "color: #38bdf8; font-weight: 600; text-decoration: none;";

            bloc.appendChild(entete);
            bloc.appendChild(extrait);
            bloc.appendChild(lien);
            p.appendChild(bloc);
        });

        var fermer = document.createElement("button");
        fermer.textContent = "Plus tard";
        fermer.style.cssText = "background: #475569; color: white; border: none; padding: 8px 16px; border-radius: 8px; cursor: pointer;";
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
})();
