export class LoreAndLegacyActorSheet extends ActorSheet {

  /** @override */
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes: ["lore-and-legacy", "sheet", "actor"],
      template: "systems/lore-and-legacy/templates/actor/actor-personnage-sheet.html",
      width: 760,
      height: 1024,
      // LA CORRECTION EST ICI : ".window-content" englobe toute la fenêtre
      dragDrop: [{ dragSelector: ".item", dropSelector: ".window-content" }],
      tabs: [{ navSelector: ".sheet-tabs", contentSelector: ".sheet-body", initial: "actions" }]
    });
  }

  /**
   * Intercepte SPÉCIFIQUEMENT le glisser-déposer des Objets (Items)
   * @override
   */
  async _onDropItem(event, data) {
    if (!this.actor.isOwner) return false;

    const item = await Item.implementation.fromDropData(data);
    if (!item) return false;

    const dropZone = event.target.closest?.("[data-drop-type]");
    if (dropZone) {
      const allowedType = dropZone.dataset.dropType;
      const isTraitAutorise = (allowedType === "traitSpecial" && item.type === "trait");
      if (item.type !== allowedType && !isTraitAutorise) {
        ui.notifications.warn(`Cette zone accepte uniquement : ${allowedType === "traitSpecial" ? "Trait Spécial ou Trait classique" : "Capacité"}.`);
        return false;
      }
    }

    const itemData = item.toObject();
    // LE NOUVEAU LOG QUI DIT TOUT :
    console.log(`Lore & Legacy | Objet déposé -> Nom : "${itemData.name}" | TYPE : [${itemData.type}]`);

    if (this.actor.uuid === item.parent?.uuid) {
      return this._onSortItem(event, itemData);
    }

    return this._onDropItemCreate(itemData);
  }

  /** @override */
  async getData() {
    const context = await super.getData();
    // On pointe vers les données vivantes (et non context.data.system)
    context.system = this.actor.system;
    context.defenseTotaleActive = this.actor.getFlag("lore-and-legacy", "defenseTotale") ?? false;
    this._prepareItems(context);
    return context;
  }

  _prepareItems(context) {
    const capacities = [];
    const traits = [];
    const traitsSpeciaux = [];
    const armes = [];
    const armures = [];
    const consommables = [];
    const materiels = [];
    const divers = [];
    const sortileges = [];
    const invocations = [];
    const attributs = this.actor.system.attributs;

    for (let item of this.actor.items) {
      let itemData = item.toObject(false);

      if (item.type === "capacite") {
        const attrLie = item.system.attributLie;
        const parentFortune = (attrLie && attributs[attrLie]) ? (attributs[attrLie].fortune || attributs[attrLie].traitFortune) : false;
        const parentAdversite = (attrLie && attributs[attrLie]) ? (attributs[attrLie].adversite || attributs[attrLie].traitAdversite) : false;

        itemData.displayFortune = item.system.fortune || parentFortune;
        itemData.displayAdversite = item.system.adversite || parentAdversite;
        itemData.lockFortune = parentFortune; 
        itemData.lockAdversite = parentAdversite;

        capacities.push(itemData);
      }

      if (item.type === "invocation") {
        invocations.push(itemData);
      }
      
      // --- LES TRAITS ---
      if (item.type === "trait") {
        if (this.actor.type === "pnj") {
          // Si c'est un PNJ, on l'envoie dans le tableau des Traits Spéciaux pour l'affichage visuel
          traitsSpeciaux.push(itemData); 
        } else {
          // Si c'est un PJ, comportement classique
          traits.push(itemData);
        }
      }
      if (item.type === "traitSpecial") traitsSpeciaux.push(itemData);

      // --- LES ARMES CLASSIQUES ---
      if (item.type === "arme") {
        itemData.typeArmeLabel = item.system.typeArme === "distance" ? "Distance" : item.system.typeArme === "jet" ? "Jet" : "Mêlée";
        
        // Calcul du libellé de portée pour le tableau
        if (item.system.typeArme === "distance" || item.system.typeArme === "jet") {
          itemData.porteeAffichee = item.system.portee || "0";
        } else {
          itemData.porteeAffichee = "Mêlée";
        }

        armes.push(itemData);
      }

      // --- L'ARCANOTECH ---
      if (item.type === "arcanotech") {
        if (item.system.sousType === "armeMelee" || item.system.sousType === "armeTir") {
          itemData.name = itemData.name + " (Arcanotech)";
          itemData.typeArmeLabel = item.system.sousType === "armeTir" ? "Distance" : "Mêlée";
          itemData.porteeAffichee = item.system.sousType === "armeTir"
            ? (item.system.portee || "0")
            : "Mêlée";
          armes.push(itemData);
        } else {
          divers.push(itemData);
        }
      }

      // --- LES ARMURES ---
      if (item.type === "armure") {
        const categories = { legere: "Armures", lourde: "Armures", bouclier: "Bouclier", accessoire: "Accessoire" };
        itemData.categorieArmure = categories[item.system.type] || categories.legere;
        armures.push(itemData);
      }

      // --- CONSOMMABLES & MATÉRIELS ---
      if (item.type === "consommable") {
        itemData.usagesActuels = item.getFlag("lore-and-legacy", "usagesActuels") ?? item.system.charges ?? 1;
        itemData.usagesMax = item.system.charges || 1;
        if (itemData.usagesActuels > 0) consommables.push(itemData);
      }

      if (item.type === "materiel") {
        itemData.usagesActuels = item.getFlag("lore-and-legacy", "usagesActuels") ?? item.system.usagesMax ?? 1;
        itemData.usagesMax = item.system.usagesMax || 1;
        if (itemData.usagesActuels > 0) materiels.push(itemData);
      }

      if (item.type === "composant") divers.push(itemData);

      if (item.type === "sortilege") {
        sortileges.push(itemData);
      }
    }
    
    // Tris et assignations au contexte
    context.capacites = capacities.sort((a, b) => a.name.localeCompare(b.name));
    context.traits = traits.sort((a, b) => a.name.localeCompare(b.name));
    context.traitsSpeciaux = traitsSpeciaux.sort((a, b) => a.name.localeCompare(b.name));
    
    context.armures = armures.sort((a, b) => {
      const categoryOrder = ["Armures", "Bouclier", "Accessoire"];
      return categoryOrder.indexOf(a.categorieArmure) - categoryOrder.indexOf(b.categorieArmure) || a.name.localeCompare(b.name);
    });
    
    context.armures.forEach((arm, index, liste) => {
      arm.afficherCategorie = index === 0 || arm.categorieArmure !== liste[index - 1].categorieArmure;
    });

    // --- TRI ET CATÉGORISATION DES ARMES (La modification de l'étape 2) ---
    // On trie d'abord par "Est-ce que c'est équipé ?" puis par ordre alphabétique
    armes.sort((a, b) => {
      if (a.system.equipe !== b.system.equipe) return b.system.equipe ? 1 : -1;
      return a.name.localeCompare(b.name);
    });

    let eqCount = 0;
    armes.forEach((arme, index, liste) => {
      if (arme.system.equipe) {
        eqCount++;
        arme.categorieArme = eqCount === 1 ? "Arme Principale" : "Arme Secondaire";
      } else {
        arme.categorieArme = "Armes rangées (Non équipées)";
      }
      // Indique au HTML s'il faut afficher la bannière de catégorie
      arme.afficherCategorie = index === 0 || arme.categorieArme !== liste[index - 1].categorieArme;
    });
    
    context.armes = armes;
    // ----------------------------------------------------------------------
    
    context.consommables = consommables.sort((a, b) => a.name.localeCompare(b.name));
    context.materiels = materiels.sort((a, b) => a.name.localeCompare(b.name));
    context.divers = divers.sort((a, b) => a.name.localeCompare(b.name));
    context.sortileges = sortileges.sort((a, b) => a.name.localeCompare(b.name));
    context.invocations = invocations.sort((a, b) => a.name.localeCompare(b.name));
  }

  /**
   * Intercepte uniquement la CRÉATION finale des objets déposés.
   * Le "Drop" en lui-même est géré par Foundry en amont.
   * @override
   */

  async _onDropItemCreate(itemData) {
    let itemsToCreate = Array.isArray(itemData) ? foundry.utils.deepClone(itemData) : [foundry.utils.deepClone(itemData)];
    let extraItems = []; // Stockera les armes naturelles et traits générés à la volée

    if (itemsToCreate.some(data => data.type === "traitSpecial") && this.actor.type !== "pnj") {
      ui.notifications.warn("Les Traits Spéciaux sont réservés aux PNJ.");
      itemsToCreate = itemsToCreate.filter(data => data.type !== "traitSpecial");
      if (!itemsToCreate.length) return;
    }

    for (const data of itemsToCreate) {
      delete data._id;

      // Plus de création de flag "usagesActuels" pour les consommables et matériels

      // 1. AUTOMATISATION : Trait "Poings d'acier"
      if (data.type === "trait" && data.name.toLowerCase().includes("poings d'acier")) {
        const mainsNues = this.actor.items.find(i => i.name.toLowerCase().includes("mains nues"));
        if (mainsNues) await this.actor.deleteEmbeddedDocuments("Item", [mainsNues.id]);
        
        extraItems.push({
          name: "Poings d'acier",
          type: "arme",
          img: "icons/skills/melee/unarmed-punch-fist.webp",
          system: { degats: "1d8 + @attributs.vigueur.total", typeArme: "melee", mains: "1M", equipe: true, encombrement: 0 }
        });
      }
    }

    const peupleItemData = itemsToCreate.find(i => i.type === "peuple");
    
    if (peupleItemData) {
      // Nettoyage de l'ancien Peuple, de ses Traits raciaux et de ses Traits linguistiques
      const existingPeuples = this.actor.items.filter(i => i.type === "peuple");
      const existingRacialAndLangTraits = this.actor.items.filter(i => 
        i.getFlag("lore-and-legacy", "isRacialTrait") || 
        i.getFlag("lore-and-legacy", "isLinguisticTrait")
      );
      
      const idsToDelete = [
        ...existingPeuples.map(i => i.id),
        ...existingRacialAndLangTraits.map(i => i.id)
      ];

      if (idsToDelete.length > 0) {
        await this.actor.deleteEmbeddedDocuments("Item", idsToDelete);
        ui.notifications.info("L'ancien Peuple, ses Traits raciaux et ses Langues ont été remplacés.");
      }

      // --- A. IMPORT DES TRAITS RACIAUX DU PEUPLE ---
      const traitsUuids = peupleItemData.system?.traits || [];
      for (let uuid of traitsUuids) {
        const traitUuid = this._normalizeTraitUuid(uuid);
        const traitDoc = traitUuid ? await fromUuid(traitUuid) : null;
        if (traitDoc) {
          let traitData = traitDoc.toObject();
          delete traitData._id; 
          foundry.utils.setProperty(traitData, "flags.lore-and-legacy.isRacialTrait", true);
          itemsToCreate.push(traitData);
        }
      }


      // --- C. AUTOMATISATION : L'arme "Mains nues" par défaut ---
      const hasMainsNues = this.actor.items.some(i => i.name.toLowerCase().includes("mains nues"));
      const hasPoingsAcier = this.actor.items.some(i => i.name.toLowerCase().includes("poings d'acier")) || itemsToCreate.some(i => i.type === "trait" && i.name.toLowerCase().includes("poings d'acier"));
      
      if (!hasMainsNues && !hasPoingsAcier) {
        extraItems.push({
          name: "Mains nues",
          type: "arme",
          img: "icons/skills/melee/unarmed-punch-fist.webp",
          system: { degats: "(1d8 + @attributs.vigueur.total) / 2", typeArme: "melee", mains: "1M", equipe: true, encombrement: 0 }
        });
      }

      // --- D. AUTOMATISATION : La "Morsure" des Orcs ---
      if (peupleItemData.name.toLowerCase().includes("orc") || peupleItemData.name.toLowerCase().includes("orque")) {
        const hasMorsure = this.actor.items.some(i => i.name.toLowerCase().includes("morsure"));
        if (!hasMorsure) {
          extraItems.push({
            name: "Morsure (Orc)",
            type: "arme",
            img: "icons/creatures/abilities/mouth-teeth-human.webp",
            system: { degats: "1d8 + @attributs.vigueur.total - 1", typeArme: "melee", mains: "1M", equipe: true, encombrement: 0 }
          });
        }
      }
    }

    // On fusionne tous les éléments générés
    itemsToCreate = itemsToCreate.concat(extraItems);

    return super._onDropItemCreate(itemsToCreate);
  }

  _normalizeTraitUuid(uuid) {
    if (typeof uuid !== "string" || !uuid) return null;
    if (uuid.startsWith("Compendium.")) return uuid;
    if (uuid.startsWith("Item.")) return `Compendium.lore-and-legacy.traits.${uuid}`;
    return null;
  }

  /** @override */
  activateListeners(html) {
    super.activateListeners(html);
    if (!this.isEditable) return;

    html.find('.capacite-roll').click(this._onRollCapacite.bind(this));
    html.find('.sortilege-roll').click(this._onRollSortilege.bind(this));
    html.find('.arme-attack-roll').click(this._onRollArme.bind(this));
    html.find('.item-delete').click(this._onItemDelete.bind(this));
    html.find('.item-use').click(this._onItemUse.bind(this));
    html.find('.inline-checkbox').change(this._onToggleCheckbox.bind(this));
    html.find('.item-valeur').change(this._onItemValueChange.bind(this));
    html.find('.defense-toggle').change(this._onToggleDefenseTotale.bind(this));
    html.find('.attribut-roll').click(this._onRollAttribut.bind(this));
    html.find('.invocation-roll').click(this._onRollInvocation.bind(this));
    html.find('.roll-carline').click(this._onRollCarline.bind(this));
    
    html.find('.item-reload').click(async ev => {
      ev.preventDefault();
      const itemId = $(ev.currentTarget).closest('.item').data('item-id');
      const item = this.actor.items.get(itemId);
      if (!item) return;

      const typeMunition = item.system.typeMunition;
      if (!typeMunition || typeMunition === "aucune") return;

      const maxAmmo = item.system.munitionsMax || 0;
      const currentAmmo = item.system.munitionsActuelles || 0;
      const missingAmmo = maxAmmo - currentAmmo;

      if (missingAmmo <= 0) {
        ui.notifications.info("L'arme est déjà chargée au maximum.");
        return;
      }

      const stock = this.actor.system.munitions?.[typeMunition] || 0;
      if (stock <= 0) {
        ui.notifications.warn(`Vous n'avez plus de ${typeMunition} en réserve !`);
        return;
      }

      const toReload = Math.min(missingAmmo, stock);
      const newStock = stock - toReload;
      const newAmmo = currentAmmo + toReload;

      await this.actor.update({ [`system.munitions.${typeMunition}`]: newStock });
      await item.update({ "system.munitionsActuelles": newAmmo });

      ui.notifications.info(`Rechargement de ${toReload} ${typeMunition} dans ${item.name}. (Reste ${newStock} en réserve)`);
    });
    
    // NOUVEAU : Clic ou modification directe de la quantité de consommable/matériel
    html.find('.item-usage-input').change(async ev => {
      ev.preventDefault();
      const itemId = $(ev.currentTarget).closest('.item').data('item-id');
      const item = this.actor.items.get(itemId);
      if (!item) return;

      const newValue = Number(ev.currentTarget.value) || 0;
      if (item.type === "consommable") {
        if (newValue <= 0) await item.delete();
        else await item.update({ "system.charges": newValue });
      } else if (item.type === "materiel") {
        if (newValue <= 0) await item.delete();
        else await item.update({ "system.usagesMax": newValue });
      }
    });
    
    // Clic sur l'icône de consommation
    html.find('.item-consume').click(ev => {
      ev.preventDefault();
      const li = $(ev.currentTarget).parents(".item");
      const itemId = li.data("item-id"); // Assure-toi que ton <li> ou <tr> d'inventaire possède bien data-item-id="{{item._id}}"
      this.actor.rollConsommable(itemId);
    });

    // Ouverture de la fiche de l'objet via un double-clic
    html.find('.item').dblclick(ev => {
      ev.preventDefault();
      // On récupère l'ID de la ligne cliquée
      const itemId = $(ev.currentTarget).closest('.item').data('item-id');
      const item = this.actor.items.get(itemId);
      
      // On demande à Foundry d'afficher la fenêtre d'édition de CET objet précis
      if (item) item.sheet.render(true);
    });

    // Clic sur l'icône Crayon pour éditer un objet
    html.find('.item-edit').click(ev => {
      ev.preventDefault();
      const itemId = $(ev.currentTarget).closest('.item').data('item-id');
      const item = this.actor.items.get(itemId);
      if (item) item.sheet.render(true);
    });

    // --- GESTION DU BOUTON BIVOUAC ---
    html.find('.action-bivouac').click(ev => {
      ev.preventDefault();
      
      const actor = this.actor;
      
      // NOUVEAU : On détecte si le clic provient d'une ligne d'inventaire spécifique
      const clickedItemId = $(ev.currentTarget).closest('.item').data('item-id');
      
      // 1. SCAN DE L'INVENTAIRE : Récupération dynamique des vivres
      const vivres = actor.items.filter(i => i.type === "consommable" && i.system.typeConsommable === "vivres");
      
      // 2. CRÉATION DES OPTIONS DU MENU DÉROULANT
      let optionsHtml = `<option value="rien">Rien / Jeûne (Aucun soin)</option>`;
      vivres.forEach(v => {
        const qualiteTxt = v.system.qualite === "raffine" ? "Raffiné (1d8+4)" : "Ordinaire (1d8+2)";
        const usagesMax = v.system.charges || 1;
        const usagesActuels = v.getFlag("lore-and-legacy", "usagesActuels") ?? usagesMax;
        const isSelected = (v.id === clickedItemId) ? "selected" : "";
        
        optionsHtml += `<option value="${v.id}" ${isSelected}>${v.name} - ${qualiteTxt} [${usagesActuels} portion(s)]</option>`;
      });

      // Contenu HTML de la boîte de dialogue 
      const dialogContent = `
      <form autocomplete="off">
        <div class="form-group" style="margin-bottom: 10px;">
          <label style="font-weight: bold; color:black;">Repas consommé :</label>
          <select id="repas-choice" style="width: 100%;">
            ${optionsHtml}
          </select>
        </div>
        <div class="form-group" style="margin-bottom: 10px;">
          <label style="font-weight: bold; color:black;">Sécurité du lieu :</label>
          <select id="lieu-choice" style="width: 100%;">
            <option value="tranquille">Tranquille (Difficulté 6)</option>
            <option value="dangereux">Dangereux (Difficulté 12)</option>
          </select>
        </div>
        <div class="form-group" style="display: flex; align-items: center; gap: 10px;">
          <label style="font-weight: bold; color:black;">Pratiquer sa Passion ?</label>
          <input type="checkbox" id="passion-check" checked />
        </div>
      </form>
    `;

      new Dialog({
        title: `Bivouac de ${actor.name}`,
        content: dialogContent,
        buttons: {
          repos: {
            icon: '<i class="fas fa-campground"></i>',
            label: "Se reposer",
            callback: async (html) => {
              const repasId = html.find('#repas-choice').val();
              const lieu = html.find('#lieu-choice').val();
              const passion = html.find('#passion-check').is(':checked');

              let chatContent = `<h3 style="border-bottom: 2px solid #c19a5b; padding-bottom: 5px; margin-bottom: 10px;">🏕️ Bivouac de ${actor.name}</h3>`;

              // --- 1. GESTION DU REPAS (Liaison avec l'inventaire) ---
              if (repasId !== "rien") {
                const repasItem = actor.items.get(repasId);
                
                if (repasItem) {
                  const isRaffine = repasItem.system.qualite === "raffine";
                  const formule = isRaffine ? "1d8+4" : "1d8+2";
                  
                  const repasRoll = await new Roll(formule).evaluate({async: true});
                  const soin = repasRoll.total;
                  
                  chatContent += `<p>🍽️ <b>Repas :</b> ${repasItem.name} (${isRaffine ? "Raffiné" : "Ordinaire"})<br>Gain de <b>${soin}</b> PV et PM.</p>`;
                  
                  // Mise à jour de la fiche sans dépasser le Maximum
                  const sec = actor.system.secondaires;
                  const nouveauxPV = Math.min(sec.pv.value + soin, sec.pv.max);
                  const nouveauxPM = Math.min(sec.pm.value + soin, sec.pm.max);
                  
                  await actor.update({
                    "system.secondaires.pv.value": nouveauxPV,
                    "system.secondaires.pm.value": nouveauxPM
                  });
                  
                  // Affiche le jet de soin dans le Chat
                  await repasRoll.toMessage({ 
                    speaker: ChatMessage.getSpeaker({ actor: actor }), 
                    flavor: `Soin du Bivouac (${repasItem.name})` 
                  });

                  // CORRECTION : DÉDUCTION DE L'INVENTAIRE (Sur le flag actuel)
                  const usagesMax = repasItem.system.charges || 1;
                  const usagesActuels = repasItem.getFlag("lore-and-legacy", "usagesActuels") ?? usagesMax;
                  
                  if (usagesActuels > 1) {
                    await repasItem.setFlag("lore-and-legacy", "usagesActuels", usagesActuels - 1);
                  } else {
                    await repasItem.delete();
                  }
                }
              } else {
                chatContent += `<p>🍽️ <b>Repas :</b> Aucun (Jeûne).</p>`;
              }

              // --- 2. GESTION DE LA PASSION (Jet de Fortune) ---
              if (passion) {
                const diff = lieu === "tranquille" ? 6 : 12;
                
                const passionItem = actor.items.find(i => i.type === "capacite" && i.name.toLowerCase().includes("passion"));
                const scorePassion = passionItem ? passionItem.system.valeur : 0;
                
                const passionRoll = await new Roll(`1d10 + ${scorePassion}`).evaluate({async: true});
                const reussite = passionRoll.total >= diff;
                
                chatContent += `<p>🎨 <b>Passion :</b> Lieu ${lieu} (Difficulté ${diff})<br>`;
                
                if (reussite) {
                  chatContent += `<span style="color: #2b7a4b; font-weight: bold;">Réussite !</span> Restauration totale de la Fortune.</p>`;
                  const fortuneMax = actor.system.attributs.fortune.total || 0;
                  await actor.update({ "system.attributs.fortune.value": fortuneMax });
                } else {
                  chatContent += `<span style="color: #b32424; font-weight: bold;">Échec.</span> L'esprit tourmenté, aucune Fortune n'est récupérée.</p>`;
                }
                
                await passionRoll.toMessage({ 
                  speaker: ChatMessage.getSpeaker({ actor: actor }), 
                  flavor: `Jet de Passion (Lieu ${lieu})` 
                });
              }

              // --- 3. RÉCAPITULATIF GLOBAL ---
              ChatMessage.create({
                speaker: ChatMessage.getSpeaker({ actor: actor }),
                content: chatContent
              });
            }
          },
          cancel: {
            icon: '<i class="fas fa-times"></i>',
            label: "Annuler"
          }
        },
        default: "repos"
      }).render(true);
    });
  }

  async _onRollCarline(event) {
    event.preventDefault();
    new Dialog({
      title: "Jet de Résistance au Poison (Carline)",
      content: `
        <form autocomplete="off">
          <div style="display: flex; flex-direction: column; gap: 8px;">
            <label style="display: flex; align-items: center; gap: 8px;">
              <b>Difficulté :</b>
              <input type="number" name="difficulte" value="12" min="1" style="width: 50px; text-align: center;">
            </label>
            <label style="display: flex; align-items: center; gap: 8px;">
              <input type="checkbox" name="fortune"/> Dé de Fortune (+1D6)
            </label>
            <label style="display: flex; align-items: center; gap: 8px;">
              <input type="checkbox" name="adversite"/> Dé d'Adversité (-1D6)
            </label>
          </div>
        </form>
      `,
      buttons: {
        roll: {
          icon: '<i class="fas fa-biohazard"></i>',
          label: "Lancer",
          callback: async html => {
            const diff = Number(html.find('[name="difficulte"]').val()) || 12;
            const fortune = html.find('[name="fortune"]').prop('checked');
            const adversite = html.find('[name="adversite"]').prop('checked');
            await this.actor.rollCarline(diff, { fortune, adversite });
          }
        },
        cancel: { icon: '<i class="fas fa-times"></i>', label: "Annuler" }
      },
      default: "roll"
    }).render(true);
  }

  async _onRollInvocation(event) {
    event.preventDefault();
    const itemId = $(event.currentTarget).closest('.item').data('item-id');
    
    // Appel à la machinerie de l'Actor
    await this.actor.rollInvocation(itemId);
  }

  async _onRollCapacite(event) {
    event.preventDefault();
    const itemId = $(event.currentTarget).closest('.item').data('item-id');
    await this.actor.rollCapacite(itemId);
  }

  async _onRollSortilege(event) {
    event.preventDefault();
    const itemId = $(event.currentTarget).closest('.item').data('item-id');
    
    // On appelle directement la nouvelle machinerie magique de actor.mjs !
    await this.actor.rollSortilege(itemId);
  }
  
  /**
   * Gestionnaire pour le lancer d'une Arme
   */
  async _onRollArme(event) {
    event.preventDefault();
    const itemId = $(event.currentTarget).closest('.item').data('item-id');
    await this.actor.rollArme(itemId);
  }

  /**
   * Gestionnaire pour le lancer d'un Attribut pur
   */
  async _onRollAttribut(event) {
    event.preventDefault();
    const attrKey = event.currentTarget.dataset.attr;
    await this.actor.rollAttribut(attrKey);
  }

  /**
   * Ouvre la boîte de dialogue de choix de capacité
   */
  async _onOpenCapaciteDialog(event) {
    event.preventDefault();

    let optionsHtml = LISTE_CAPACITES.map((c, index) => {
      const attrLabel = c.attr ? ` (${c.attr.toUpperCase()})` : " (AUCUN)";
      return `<option value="${index}">${c.name}${attrLabel}</option>`;
    }).join("");

    const dialogContent = `
      <form class="dialog-form">
        <div class="form-group" style="margin-bottom: 12px;">
          <label style="font-weight: bold;">Choisir une Capacité :</label>
          <select id="capacite-select" style="width: 100%; height: 30px; margin-top: 5px;">
            ${optionsHtml}
          </select>
        </div>
      </form>
    `;

    new Dialog({
      title: "Ajouter une Capacité à la fiche",
      content: dialogContent,
      buttons: {
        add: {
          icon: '<i class="fas fa-check"></i>',
          label: "Ajouter",
          callback: async (html) => {
            const selectedIndex = html.find('#capacite-select').val();
            const selectedCapa = LISTE_CAPACITES[selectedIndex];

            const existing = this.actor.items.find(i => i.type === "capacite" && i.name === selectedCapa.name);
            if (existing) {
              ui.notifications.warn(`La capacité ${selectedCapa.name} est déjà présente sur la fiche.`);
              return;
            }

            await Item.create({
              name: selectedCapa.name,
              type: "capacite",
              system: {
                valeur: 1,
                attributLie: selectedCapa.attr,
                passif: selectedCapa.passif || false
              }
            }, { parent: this.actor });
          }
        },
        cancel: {
          icon: '<i class="fas fa-times"></i>',
          label: "Annuler"
        }
      },
      default: "add"
    }).render(true);
  }

  /**
   * Sauvegarde directement le score de la capacité dans l'Item
   */
  async _onItemValueChange(event) {
    event.preventDefault();
    const input = event.currentTarget;
    const itemId = $(input).closest('.item').data('item-id');
    const item = this.actor.items.get(itemId);
    if (item) {
      let val = parseInt(input.value, 10);
      if (isNaN(val)) val = 0;
      val = Math.min(Math.max(val, 0), 15); // Borne la valeur entre 0 et 15
      await item.update({ "system.valeur": val });
    }
  }

  async _onToggleDefenseTotale(event) {
    event.preventDefault();
    const checked = !!event.currentTarget.checked;
    await this.actor.update({ "flags.lore-and-legacy.defenseTotale": checked });
    await this.render();
  }

  async _onPNJArmeAdd(event) {
    event.preventDefault();
    const armes = (this.actor.system.armesPNJ || []).map(arme => ({
      nom: arme.nom,
      cd: Number(arme.cd || 0)
    }));
    armes.push({ nom: "Nouvelle arme", cd: 0 });
    await this.actor.update({ "system.armesPNJ": armes });
  }

  async _onPNJArmeDelete(event) {
    event.preventDefault();
    const index = Number(event.currentTarget.dataset.index);
    const armes = (this.actor.system.armesPNJ || []).map(arme => ({
      nom: arme.nom,
      cd: Number(arme.cd || 0)
    }));
    if (!Number.isInteger(index) || index < 0 || index >= armes.length) return;
    armes.splice(index, 1);
    await this.actor.update({ "system.armesPNJ": armes });
  }

  async _onPNJArmeChange(event) {
    event.preventDefault();
    const input = event.currentTarget;
    const index = Number(input.dataset.index);
    const field = input.dataset.field;
    const armes = (this.actor.system.armesPNJ || []).map(arme => ({
      nom: arme.nom,
      cd: Number(arme.cd || 0)
    }));
    if (!Number.isInteger(index) || !armes[index]) return;

    if (field === "nom") armes[index].nom = input.value;
    if (field === "cd") armes[index].cd = Number(input.value) || 0;
    await this.actor.update({ "system.armesPNJ": armes });
  }

  async _onPNJPouvoirAdd(event) {
    event.preventDefault();
    const pouvoirs = (this.actor.system.pouvoirsPNJ || []).map(p => ({ nom: p.nom }));
    pouvoirs.push({ nom: "" });
    await this.actor.update({ "system.pouvoirsPNJ": pouvoirs });
  }

  async _onPNJPouvoirDelete(event) {
    event.preventDefault();
    const index = Number(event.currentTarget.dataset.index);
    const pouvoirs = (this.actor.system.pouvoirsPNJ || []).map(p => ({ nom: p.nom }));
    
    if (!Number.isInteger(index) || index < 0 || index >= pouvoirs.length) return;
    
    pouvoirs.splice(index, 1);
    await this.actor.update({ "system.pouvoirsPNJ": pouvoirs });
  }

  async _onPNJPouvoirChange(event) {
    event.preventDefault();
    const input = event.currentTarget;
    const index = Number(input.dataset.index);
    const pouvoirs = (this.actor.system.pouvoirsPNJ || []).map(p => ({ nom: p.nom }));
    
    if (!Number.isInteger(index) || !pouvoirs[index]) return;

    pouvoirs[index].nom = input.value;
    await this.actor.update({ "system.pouvoirsPNJ": pouvoirs });
  }

  async _onToggleCheckbox(event) {
    event.preventDefault();
    const target = event.currentTarget;
    const itemId = $(target).closest('.item').data('item-id');
    const field = target.dataset.field; // "equipe", "soigne", "fortune", etc.
    const item = this.actor.items.get(itemId);
    if (!item) return;

    const newValue = target.checked;

    // --- GESTION DE L'EXCLUSIVITÉ (Armes, Armures, Boucliers) ---
    if (field === "equipe" && newValue === true) {
      
      // On détecte la physiologie et les talents du personnage
      const peuple = this.actor.peupleNom ? this.actor.peupleNom.toLowerCase() : "";
      const isAgamide = peuple.includes("agamide");
      const hasAmbidextrie = this.actor.items.some(i => 
        (i.type === "capacite" && i.name.toLowerCase().includes("ambidextrie") && i.system.valeur > 0) ||
        (i.type === "trait" && i.name.toLowerCase().includes("ambidextre"))
      );
      
      const isWeapon = item.type === "arme" || (item.type === "arcanotech" && ["armeMelee", "armeTir"].includes(item.system.sousType));
      const isShield = item.type === "armure" && item.system.type === "bouclier";

      const updates = [];

      // 1. RÈGLES DES ARMURES ET BOUCLIERS
      if (item.type === "armure") {
        const itemCat = item.system.type; 
        const isMainArmor = ["legere", "lourde"].includes(itemCat);

        // NOUVEAU : On applique la règle d'exclusivité uniquement si ce n'est PAS un accessoire
        if (itemCat !== "accessoire") {
          for (let otherItem of this.actor.items) {
            if (otherItem.id === item.id) continue;
            if (otherItem.type === "armure" && otherItem.system.equipe) {
              const otherCat = otherItem.system.type;
              if ((isMainArmor && ["legere", "lourde"].includes(otherCat)) || (!isMainArmor && otherCat === itemCat)) {
                updates.push({ _id: otherItem.id, "system.equipe": false });
              }
            }
          }
        }
        
        // Si on équipe un bouclier et qu'on n'est pas Agamide, on lâche l'arme à 2 Mains !
        if (isShield && !isAgamide) {
          const equippedWeapons = this.actor.items.filter(i => (i.type === "arme" || (i.type === "arcanotech" && ["armeMelee", "armeTir"].includes(i.system.sousType))) && i.system.equipe);
          for (let w of equippedWeapons) {
            if (w.system.mains === "2M") {
              updates.push({ _id: w.id, "system.equipe": false });
              ui.notifications.warn("Le bouclier a déséquipé votre arme à 2 mains.");
            }
          }
        }
      }

      // 2. RÈGLES DES ARMES
      if (isWeapon) {
        // (Par sécurité, si un Arcanotech n'a pas le champ 'mains', on considère que c'est 1M)
        const is2M = item.system.mains === "2M"; 
        
        const equippedWeapons = this.actor.items.filter(i => 
          i.id !== item.id && 
          (i.type === "arme" || (i.type === "arcanotech" && ["armeMelee", "armeTir"].includes(i.system.sousType))) && 
          i.system.equipe
        );

        // Si on équipe une arme 2M et qu'on n'est pas Agamide, on lâche le bouclier !
        if (is2M && !isAgamide) {
          const equippedShield = this.actor.items.find(i => i.type === "armure" && i.system.type === "bouclier" && i.system.equipe);
          if (equippedShield) {
            updates.push({ _id: equippedShield.id, "system.equipe": false });
            ui.notifications.warn("L'arme à 2 mains a déséquipé votre bouclier.");
          }
        }

        const maxWeapons = (hasAmbidextrie || isAgamide) ? 2 : 1;

        if (maxWeapons === 1) {
          // Standard : On déséquipe toutes les autres armes
          if (equippedWeapons.length > 0) {
            for (let w of equippedWeapons) {
              updates.push({ _id: w.id, "system.equipe": false });
            }
            ui.notifications.warn("Le Trait Ambidextrie requis pour équiper une seconde arme. L'arme précédente a été déséquipée.");
          }
        } else if (maxWeapons === 2) {
          // Si on a déjà 2 armes en main, on déséquipe la plus ancienne pour faire de la place
          if (equippedWeapons.length >= 2) {
            updates.push({ _id: equippedWeapons[0].id, "system.equipe": false });
            equippedWeapons.shift(); 
          }

          if (!isAgamide) { 
            // Ambidextrie normale : Toutes les armes DOIVENT être à 1 Main
            if (is2M) {
              // Si on équipe une 2M, on lâche TOUT le reste
              if (equippedWeapons.length > 0) {
                for (let w of equippedWeapons) {
                  updates.push({ _id: w.id, "system.equipe": false });
                }
                ui.notifications.warn("Une arme à 2 mains nécessite vos deux mains. Vos autres armes ont été déséquipées.");
              }
            } else {
              // Si on équipe une 1M, on s'assure qu'on ne tient pas de 2M dans l'autre main
              let dropped2M = false;
              for (let w of equippedWeapons) {
                if (w.system.mains === "2M") {
                  updates.push({ _id: w.id, "system.equipe": false });
                  dropped2M = true;
                }
              }
              if (dropped2M) {
                ui.notifications.warn("Votre arme à 2 mains a été déséquipée pour libérer une main.");
              }
            }
          }
        }
      }

      if (updates.length > 0) {
        await this.actor.updateEmbeddedDocuments("Item", updates);
      }
    }

    // Mise à jour de l'objet cliqué
    await item.update({ [`system.${field}`]: newValue });
  }

  async _onItemDelete(event) {
    event.preventDefault();
    const itemId = $(event.currentTarget).closest('.item').data('item-id');
    const item = this.actor.items.get(itemId);
    if (item) {
      if (item.type === "trait" || item.type === "capacite") {
        Dialog.confirm({
          title: "Confirmation de suppression",
          content: `<p>Êtes-vous sûr de vouloir supprimer <b>${item.name}</b> ?</p>`,
          yes: () => item.delete(),
          no: () => {},
          defaultYes: false
        });
      } else {
        await item.delete();
      }
    }
  }

  async _onItemUse(event) {
    event.preventDefault();
    const itemId = $(event.currentTarget).closest('.item').data('item-id');
    const item = this.actor.items.get(itemId);
    if (!item) return;

    if (item.system.illimite) {
      ui.notifications.info(`${item.name} est illimité et ne se consomme pas.`);
      return;
    }

    if (item.type === "consommable") {
      const usages = item.system.charges || 0;
      if (usages <= 1) await item.delete();
      else await item.update({ "system.charges": usages - 1 });
    } else if (item.type === "materiel") {
      const usages = item.system.usagesMax || 0;
      if (usages <= 1) await item.delete();
      else await item.update({ "system.usagesMax": usages - 1 });
    }
  }
}

/**
 * Fiche simplifiée et manuelle pour les PNJ / Monstres
 */
export class LoreAndLegacyPNJSheet extends LoreAndLegacyActorSheet {
  
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes: ["lore-and-legacy", "sheet", "actor", "pnj"],
      template: "systems/lore-and-legacy/templates/actor/actor-pnj-sheet.html",
      width: 700,
      height: 700,
      tabs: [] // Aucun onglet !
    });
  }

  async getData() {
    const context = await super.getData();
    context.system = this.actor.system;
    context.pnjSprint = Number(this.actor.system.secondaires.rapidite.value || 0) * 2;
    return context;
  }
  
  activateListeners(html) {
    super.activateListeners(html);
    if (!this.isEditable) return;

    html.find('.pnj-arme-add').click(this._onPNJArmeAdd.bind(this));
    html.find('.pnj-arme-delete').click(this._onPNJArmeDelete.bind(this));
    html.find('.pnj-arme-roll').click(this._onPNJArmeRoll.bind(this));
    html.find('.pnj-arme-field').change(this._onPNJArmeChange.bind(this));
    // Gestion des Pouvoirs & Sortilèges du PNJ
    html.find('.pnj-pouvoir-add').click(this._onPNJPouvoirAdd.bind(this));
    html.find('.pnj-pouvoir-delete').click(this._onPNJPouvoirDelete.bind(this));
    html.find('.pnj-pouvoir-field').change(this._onPNJPouvoirChange.bind(this));
  }

async _onRollCapacite(event) {
    event.preventDefault();
    const itemId = $(event.currentTarget).closest('.item').data('item-id');
    const capacite = this.actor.items.get(itemId);
    if (!capacite) return;

    new Dialog({
      title: `Jet de capacité : ${capacite.name}`,
      content: `
        <form autocomplete="off">
          <div style="display: flex; flex-direction: column; gap: 8px; margin-bottom: 10px;">
            <label style="display: flex; align-items: center; gap: 8px;">
              <input type="checkbox" name="fortune"/> Dé de Fortune (+1D10)
            </label>
            <label style="display: flex; align-items: center; gap: 8px;">
              <input type="checkbox" name="adversite"/> Dé d'Adversité (-1D10)
            </label>
            <hr style="margin: 2px 0; border: 0; border-top: 1px solid #c19a5b;">
            <label style="display: flex; justify-content: space-between; align-items: center;">
              <b>Malus (Attaque multiple) :</b>
              <input type="number" name="malus" value="0" min="0" style="width: 45px; text-align: center; border: 1px solid #ccc;"/>
            </label>
          </div>
        </form>
      `,
      buttons: {
        roll: {
          icon: '<i class="fas fa-dice-d10"></i>',
          label: "Lancer le jet",
          callback: async html => {
            await this.actor.rollCapacite(itemId, {
              fortune: html.find('[name="fortune"]').prop('checked'),
              adversite: html.find('[name="adversite"]').prop('checked'),
              malus: Number(html.find('[name="malus"]').val()) || 0
            });
          }
        },
        cancel: {
          icon: '<i class="fas fa-times"></i>',
          label: "Annuler"
        }
      },
      default: "roll"
    }).render(true);
  }

  async _onRollAttribut(event) {
    event.preventDefault();
    const attrKey = event.currentTarget.dataset.attr;
    const nomsFormates = {
      caractere: "Caractère", discernement: "Discernement", maitrise: "Maîtrise",
      prestance: "Prestance", robustesse: "Robustesse", vigueur: "Vigueur", fortune: "Fortune"
    };
    const nomAffiche = nomsFormates[attrKey] || attrKey;

    new Dialog({
      title: `Jet d'attribut : ${nomAffiche}`,
      content: `
        <form>
          <div style="display: flex; flex-direction: column; gap: 8px;">
            <label style="display: flex; align-items: center; gap: 8px;">
              <input type="checkbox" name="fortune"/>
              Dé de Fortune (+1D6)
            </label>
            <label style="display: flex; align-items: center; gap: 8px;">
              <input type="checkbox" name="adversite"/>
              Dé d'Adversité (-1D6)
            </label>
          </div>
        </form>
      `,
      buttons: {
        roll: {
          icon: '<i class="fas fa-dice-d6"></i>',
          label: "Lancer le jet",
          callback: async html => {
            await this.actor.rollAttribut(attrKey, {
              fortune: html.find('[name="fortune"]').prop('checked'),
              adversite: html.find('[name="adversite"]').prop('checked')
            });
          }
        },
        cancel: {
          icon: '<i class="fas fa-times"></i>',
          label: "Annuler"
        }
      },
      default: "roll"
    }).render(true);
  }

  async _onPNJArmeRoll(event) {
    event.preventDefault();
    const index = Number(event.currentTarget.dataset.index);
    const arme = this.actor.system.armesPNJ?.[index];
    if (!arme || !arme.nom) return;

    new Dialog({
      title: `Jet de dégâts : ${arme.nom}`,
      content: `
        <form>
          <div style="display: flex; flex-direction: column; gap: 8px;">
            <label style="display: flex; align-items: center; gap: 8px;">
              <input type="checkbox" name="fortune"/>
              Dé de Fortune (+1D8)
            </label>
            <label style="display: flex; align-items: center; gap: 8px;">
              <input type="checkbox" name="adversite"/>
              Dé d'Adversité (-1D8)
            </label>
          </div>
        </form>
      `,
      buttons: {
        roll: {
          icon: '<i class="fas fa-dice-d8"></i>',
          label: "Lancer le jet",
          callback: async html => {
            await this.actor.rollPNJArme(index, {
              fortune: html.find('[name="fortune"]').prop('checked'),
              adversite: html.find('[name="adversite"]').prop('checked')
            });
          }
        },
        cancel: {
          icon: '<i class="fas fa-times"></i>',
          label: "Annuler"
        }
      },
      default: "roll"
    }).render(true);
  }
}

/**
 * Fiche pour les Véhicules
 */
export class LoreAndLegacyVehiculeSheet extends LoreAndLegacyActorSheet {
  
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes: ["lore-and-legacy", "sheet", "actor", "vehicule"],
      template: "systems/lore-and-legacy/templates/actor/actor-vehicule-sheet.html",
      width: 600,
      height: 750,
      tabs: [] // Fiche simple sans onglets
    });
  }

  async getData() {
    const context = await super.getData();
    context.system = this.actor.system;

    // NOUVEAU : Préparation du texte enrichi pour l'affichage ---
    const descriptionBrute = this.actor.system.description || "";
    context.enrichedDescription = await TextEditor.enrichHTML(descriptionBrute, { async: true });
    
    // Préparation de la soute (Inventaire déposé)
    const equipements = [];
    let chargeActuelle = 0;
    
    for (let item of this.actor.items) {
      let itemData = item.toObject(false);
      equipements.push(itemData);
      
      const encombrement = Number(item.system.encombrement || 0);
      const quantite = Number(item.system.quantite || 1);
      chargeActuelle += (encombrement * quantite);
    }
    
    context.equipements = equipements.sort((a, b) => a.name.localeCompare(b.name));
    context.chargeActuelle = chargeActuelle;
    context.surcharge = chargeActuelle > (this.actor.system.bagage || 0);

    return context;
  }

  activateListeners(html) {
    super.activateListeners(html);
    if (!this.isEditable) return;

    // Écouteurs pour le tableau d'armes manuel
    html.find('.vehicule-arme-add').click(this._onVehiculeArmeAdd.bind(this));
    html.find('.vehicule-arme-delete').click(this._onVehiculeArmeDelete.bind(this));
    html.find('.vehicule-arme-field').change(this._onVehiculeArmeChange.bind(this));
    html.find('.vehicule-arme-roll').click(this._onVehiculeArmeRoll.bind(this));
  }

  // --- MÉTHODES DU TABLEAU D'ARMES MANUEL ---
  async _onVehiculeArmeAdd(event) {
    event.preventDefault();
    const armes = (this.actor.system.armesVehicule || []).map(a => ({ nom: a.nom, degats: a.degats }));
    armes.push({ nom: "Nouveau canon", degats: "1d8" });
    await this.actor.update({ "system.armesVehicule": armes });
  }

  async _onVehiculeArmeDelete(event) {
    event.preventDefault();
    const index = Number(event.currentTarget.dataset.index);
    const armes = (this.actor.system.armesVehicule || []).map(a => ({ nom: a.nom, degats: a.degats }));
    if (!Number.isInteger(index) || index < 0 || index >= armes.length) return;
    armes.splice(index, 1);
    await this.actor.update({ "system.armesVehicule": armes });
  }

  async _onVehiculeArmeChange(event) {
    event.preventDefault();
    const input = event.currentTarget;
    const index = Number(input.dataset.index);
    const field = input.dataset.field;
    const armes = (this.actor.system.armesVehicule || []).map(a => ({ nom: a.nom, degats: a.degats }));
    if (!Number.isInteger(index) || !armes[index]) return;

    if (field === "nom") armes[index].nom = input.value;
    if (field === "degats") armes[index].degats = input.value;
    await this.actor.update({ "system.armesVehicule": armes });
  }

  async _onVehiculeArmeRoll(event) {
    event.preventDefault();
    const index = Number(event.currentTarget.dataset.index);
    const arme = this.actor.system.armesVehicule?.[index];
    if (!arme || !arme.nom) return;

    // Le jet intègre le nom du véhicule et tire les dégâts bruts de l'arme
    const formula = arme.degats || "1d8";
    const roll = await new Roll(formula, this.actor.getRollData()).evaluate();
    roll.toMessage({
      speaker: ChatMessage.getSpeaker({ actor: this.actor }),
      flavor: `Tir du véhicule : <b>${arme.nom}</b>`
    });
  }
}