package com.rferic.zero27apps

/**
 * What changed in each build, shown in Ajustes. It ships with the app so it also
 * works offline; the language falls back to English when a translation is missing.
 */
data class ChangelogEntry(
    val version: String,
    val date: String,
    val notes: Map<String, List<String>>,
)

object Changelog {
    /**
     * The locales the product ships. A build's own entry must carry all of them:
     * older entries stay in the two languages they were written in, and the
     * screen falls back to English for those.
     */
    val shippedLocales: List<String> =
        listOf("en", "es", "ca", "gl", "eu", "pt", "fr", "it", "de")

    val entries: List<ChangelogEntry> = listOf(
        ChangelogEntry(
            version = "0.26.52",
            date = "2026-12-20",
            notes = mapOf(
                "en" to listOf("Finances: the last 4 digits of the account field now opens the numeric keyboard."),
                "es" to listOf("Finanzas: el campo de los últimos 4 dígitos de la cuenta abre ahora el teclado numérico."),
                "ca" to listOf("Finances: el camp dels últims 4 dígits del compte obre ara el teclat numèric."),
                "gl" to listOf("Finanzas: o campo dos últimos 4 díxitos da conta abre agora o teclado numérico."),
                "eu" to listOf("Finantzak: kontuaren azken 4 digituen eremuak teklatu numerikoa irekitzen du orain."),
                "pt" to listOf("Finanças: o campo dos últimos 4 dígitos da conta abre agora o teclado numérico."),
                "fr" to listOf("Finances : le champ des 4 derniers chiffres du compte ouvre désormais le clavier numérique."),
                "it" to listOf("Finanze: il campo delle ultime 4 cifre del conto apre ora la tastiera numerica."),
                "de" to listOf("Finanzen: Das Feld für die letzten 4 Ziffern des Kontos öffnet jetzt die Zifferntastatur."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.51",
            date = "2026-12-19",
            notes = mapOf(
                "en" to listOf("Finances: step 3 of the import now shows only pending movements by default, clearly marks what is missing, and the pending notice takes you to the first movement to review."),
                "es" to listOf("Finanzas: el paso 3 de la importación muestra ahora solo los movimientos pendientes por defecto, marca claramente qué falta y el aviso de pendientes te lleva al primer movimiento que revisar."),
                "ca" to listOf("Finances: el pas 3 de la importació mostra ara només els moviments pendents per defecte, marca clarament què falta i l'avís de pendents et porta al primer moviment a revisar."),
                "gl" to listOf("Finanzas: o paso 3 da importación amosa agora só os movementos pendentes por defecto, marca claramente que falta e o aviso de pendentes lévao ao primeiro movemento para revisar."),
                "eu" to listOf("Finantzak: inportazioaren 3. urratsak moveimendu pendienteak bakarrik erakusten ditu orain lehenespenez, zer falta den argi markatzen du, eta pendienteen oharrak lehenengo berrikusteko mugimendura eramaten zaitu."),
                "pt" to listOf("Finanças: o passo 3 da importação mostra agora apenas os movimentos pendentes por predefinição, assinala claramente o que falta e o aviso de pendentes leva ao primeiro movimento a rever."),
                "fr" to listOf("Finances : l'étape 3 de l'import n'affiche désormais par défaut que les mouvements en attente, indique clairement ce qui manque et l'avis des mouvements en attente vous emmène au premier à vérifier."),
                "it" to listOf("Finanze: il passo 3 dell'importazione mostra ora per impostazione predefinita solo i movimenti in sospeso, segnala chiaramente cosa manca e l'avviso dei movimenti in sospeso porta al primo da rivedere."),
                "de" to listOf("Finanzen: Schritt 3 des Imports zeigt jetzt standardmäßig nur ausstehende Bewegungen, markiert klar, was fehlt, und der Hinweis auf Ausstehendes führt zur ersten zu prüfenden Bewegung."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.50",
            date = "2026-12-19",
            notes = mapOf(
                "en" to listOf("Finanzas: filters now use a date range picker and include a concept search to find movements."),
                "es" to listOf("Finanzas: los filtros usan ahora un selector de rango de fechas e incluyen búsqueda por concepto para encontrar movimientos."),
                "ca" to listOf("Finances: els filtres fan servir ara un selector de rang de dates i inclouen cerca per concepte per trobar moviments."),
                "gl" to listOf("Finanzas: os filtros usan agora un selector de rango de datas e inclúen busca por concepto para atopar movementos."),
                "eu" to listOf("Finantzak: iragazkiek data-tarte hautatzailea erabiltzen dute orain eta kontzeptuaren araberako bilaketa dute mugimenduak aurkitzeko."),
                "pt" to listOf("Finanças: os filtros usam agora um seletor de intervalo de datas e incluem pesquisa por conceito para encontrar movimentos."),
                "fr" to listOf("Finances : les filtres utilisent désormais un sélecteur de plage de dates et une recherche par libellé pour trouver des mouvements."),
                "it" to listOf("Finanze: i filtri usano ora un selettore di intervallo di date e includono la ricerca per concetto per trovare movimenti."),
                "de" to listOf("Finanzen: Filter verwenden jetzt eine Datumsbereichsauswahl und eine Suche nach Verwendungszweck, um Bewegungen zu finden."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.49",
            date = "2026-12-19",
            notes = mapOf(
                "en" to listOf("Finances: the statement analysis screen now shows a spinner alongside the progress bar so you can see the AI is still working."),
                "es" to listOf("Finanzas: la pantalla de análisis del extracto muestra ahora un spinner junto a la barra de progreso para ver que la IA sigue trabajando."),
                "ca" to listOf("Finances: la pantalla d'anàlisi de l'extracte mostra ara un spinner al costat de la barra de progrés per veure que la IA segueix treballant."),
                "gl" to listOf("Finanzas: a pantalla de análise do extracto amosa agora un spinner xunto á barra de progreso para ver que a IA segue traballando."),
                "eu" to listOf("Finantzak: estraktuaren analisi-pantailak spinner bat erakusten du orain aurrerapen-barraren ondoan, IA lanean ari dela ikusteko."),
                "pt" to listOf("Finanças: o ecrã de análise do extrato mostra agora um spinner ao lado da barra de progresso para ver que a IA continua a trabalhar."),
                "fr" to listOf("Finances : l'écran d'analyse du relevé affiche désormais un spinner à côté de la barre de progression pour voir que l'IA travaille encore."),
                "it" to listOf("Finanze: la schermata di analisi dell'estratto mostra ora uno spinner accanto alla barra di avanzamento per vedere che l'IA sta ancora lavorando."),
                "de" to listOf("Finanzen: Der Kontoauszug-Analysebildschirm zeigt jetzt einen Spinner neben dem Fortschrittsbalken, damit sichtbar ist, dass die KI noch arbeitet."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.48",
            date = "2026-12-19",
            notes = mapOf(
                "en" to listOf("Finances: AI imports now keep the deterministic reading of the statement when the model misreads an amount or duplicates a row, while keeping its category proposals, so the check no longer shows false mismatches."),
                "es" to listOf("Finanzas: las importaciones con IA usan ahora la lectura determinista del extracto cuando el modelo lee mal un importe o duplica una fila, manteniendo sus categorías propuestas; la comprobación deja de marcar descuadres falsos."),
                "ca" to listOf("Finances: les importacions amb IA fan servir ara la lectura determinista de l'extracte quan el model llegeix malament un import o duplica una fila, mantenint les categories proposades; la comprovació deixa de marcar desquadraments falsos."),
                "gl" to listOf("Finanzas: as importacións con IA usan agora a lectura determinista do extracto cando o modelo le mal un importe ou duplica unha fila, mantendo as súas categorías propostas; a comprobación deixa de marcar desaxustes falsos."),
                "eu" to listOf("Finantzak: IA bidezko inportazioek estraktuaren irakurketa determinista erabiltzen dute orain, modeloak zenbateko bat gaizki irakurtzen edo lerro bat bikoizten duenean, proposatutako kategoriak mantenduz; egiaztapenak ez du desdoitzerik faltsurik markatuko."),
                "pt" to listOf("Finanças: as importações com IA usam agora a leitura determinista do extrato quando o modelo lê mal um valor ou duplica uma linha, mantendo as categorias propostas; a verificação deixa de marcar diferenças falsas."),
                "fr" to listOf("Finances : les imports IA utilisent désormais la lecture déterministe du relevé lorsque le modèle lit mal un montant ou duplique une ligne, tout en conservant ses propositions de catégories ; le contrôle ne signale plus de faux écarts."),
                "it" to listOf("Finanze: le importazioni con IA usano ora la lettura deterministica dell'estratto quando il modello legge male un importo o duplica una riga, mantenendo le categorie proposte; il controllo non segnala più discrepanze false."),
                "de" to listOf("Finanzen: KI-Importe verwenden jetzt die deterministische Auslesung des Kontoauszugs, wenn das Modell einen Betrag falsch liest oder eine Zeile dupliziert, und behalten dabei die Kategorievorschläge; die Prüfung meldet keine falschen Abweichungen mehr."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.47",
            date = "2026-12-19",
            notes = mapOf(
                "en" to listOf("Finances: the review now shows a percentage progress bar across all three steps, counting the statement check, blocking/confirmation concepts and individual movements."),
                "es" to listOf("Finanzas: la revisión muestra ahora una barra de progreso en porcentaje durante los tres pasos, contando la comprobación del extracto, los conceptos bloqueantes o por confirmar y los movimientos individuales."),
                "ca" to listOf("Finances: la revisió mostra ara una barra de progrés en percentatge durant els tres passos, comptant la comprovació de l'extracte, els conceptes bloquejants o per confirmar i els moviments individuals."),
                "gl" to listOf("Finanzas: a revisión amosa agora unha barra de progreso en porcentaxe durante os tres pasos, contando a comprobación do extracto, os conceptos bloqueantes ou por confirmar e os movementos individuais."),
                "eu" to listOf("Finantzak: berrikuspenak orain ehuneko-barra erakusten du hiru urratsetan, estraktuaren egiaztapena, kontzeptu blokeatzaileak edo berrestekoak eta mugimendu indibidualak zenbatuta."),
                "pt" to listOf("Finanças: a revisão mostra agora uma barra de progresso em percentagem durante os três passos, contando a verificação do extrato, os conceitos bloqueantes ou por confirmar e os movimentos individuais."),
                "fr" to listOf("Finances : la révision affiche désormais une barre de progression en pourcentage sur les trois étapes, comptant la vérification du relevé, les concepts bloquants ou à confirmer et les mouvements individuels."),
                "it" to listOf("Finanze: la revisione mostra ora una barra di avanzamento in percentuale nei tre passi, contando il controllo dell'estratto conto, i concetti bloccanti o da confermare e i movimenti individuali."),
                "de" to listOf("Finanzen: Die Überprüfung zeigt jetzt einen prozentualen Fortschrittsbalken über alle drei Schritte, einschließlich Kontoauszugsprüfung, blockierender/bestätigender Konzepte und Einzelbewegungen."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.46",
            date = "2026-12-19",
            notes = mapOf(
                "en" to listOf("Finances: internal transfers between your own accounts are now clearly labelled Transfer between own accounts (Spanish: Traspaso entre cuentas propias, nature Traspaso), and a separate expense category Transfers (Spanish: Transferencias) is added under Other for money sent to third parties."),
                "es" to listOf("Finanzas: los movimientos entre tus cuentas propias se etiquetan como «Traspaso entre cuentas propias» (naturaleza «Traspaso»), y se añade la categoría de gasto «Transferencias» en el grupo «Otros» para envíos a terceros."),
                "ca" to listOf("Finances: els moviments entre els teus comptes propis es mostren com «Traspàs entre comptes propis» (naturalesa «Traspàs») i s'afegeix la categoria de despesa «Transferències» al grup «Altres» per a enviaments a tercers."),
                "gl" to listOf("Finanzas: os movementos entre as túas contas propias amósanse como «Traspaso entre contas propias» (natureza «Traspaso»), e engádese a categoría de gasto «Transferencias» no grupo «Outros» para envíos a terceiros."),
                "eu" to listOf("Finantzak: zure kontu propioen arteko mugimenduak «Kontu propioen arteko transferentzia» gisa erakusten dira (izaera «Transferentzia»), eta «Transferentziak» gastu-kategoria gehitzen da «Besteak» taldean, hirugarrenei bidaltzeko."),
                "pt" to listOf("Finanças: os movimentos entre as tuas contas próprias aparecem como «Transferência entre contas próprias» (natureza «Transferência»), e é adicionada a categoria de despesa «Transferências» no grupo «Outros» para envios a terceiros."),
                "fr" to listOf("Finances : les mouvements entre vos comptes propres s'affichent comme « Virement entre comptes propres » (nature « Virement ») et une catégorie de dépense « Virements » est ajoutée dans le groupe « Autres » pour les envois à des tiers."),
                "it" to listOf("Finanze: i movimenti tra i tuoi conti propri ora sono «Trasferimento tra conti propri» (natura «Trasferimento») e viene aggiunta la categoria di spesa «Trasferimenti» nel gruppo «Altri» per invii a terzi."),
                "de" to listOf("Finanzen: Bewegungen zwischen deinen eigenen Konten heißen jetzt „Übertrag zwischen eigenen Konten“ (Natur „Übertrag“) und in der Gruppe „Sonstiges“ kommt die Ausgabenkategorie „Überweisungen“ für Überweisungen an Dritte hinzu."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.45",
            date = "2026-12-19",
            notes = mapOf(
                "en" to listOf("Finances: long imports are saved on the device (file, progress and completed AI batches) and resume after backgrounding, closing the app or leaving the screen; only Cancel import discards them. The analysis overlay shows a progress bar and a Cancel import button, and pressing Back during the review saves it to continue from Import later."),
                "es" to listOf("Finanzas: las importaciones largas se guardan en el dispositivo (archivo, progreso y lotes de IA completados) y se reanudan tras pasar la app a segundo plano, cerrarla o salir de la pantalla; solo Cancelar importación las descarta. El análisis muestra una barra de progreso y un botón Cancelar importación, y al volver atrás durante la revisión se guarda para continuar más tarde desde Importar."),
                "ca" to listOf("Finances: les importacions llargues es desen al dispositiu (fitxer, progrés i lots d'IA completats) i es reprenen després de passar l'app a segon pla, tancar-la o sortir de la pantalla; només Cancel·lar importació les descarta. L'anàlisi mostra una barra de progrés i un botó Cancel·lar importació, i en tornar enrere durant la revisió es desa per continuar més tard des d'Importar."),
                "gl" to listOf("Finanzas: as importacións longas gárdanse no dispositivo (ficheiro, progreso e lotes de IA completados) e retómanse tras pasar a app a segundo plano, pechala ou saír da pantalla; só Cancelar importación as descarta. A análise amosa unha barra de progreso e un botón Cancelar importación, e ao volver atrás durante a revisión gárdase para continuar máis tarde desde Importar."),
                "eu" to listOf("Finantzak: inportazio luzeak gailuan gordetzen dira (fitxategia, aurrerapena eta osatutako IA-loteak) eta atzeko planoan, aplikazioa itxita edo pantailatik irtenda berreskuratzen dira; Inportazioa bertan behera utzi soilik baztertzen ditu. Analisiak aurrerapen-barra eta Inportazioa bertan behera utzi botoia erakusten ditu, eta berrikuspenean atzera eginez gero, gordetzen da geroago Importatu ataletik jarraitzeko."),
                "pt" to listOf("Finanças: as importações longas são guardadas no dispositivo (ficheiro, progresso e lotes de IA concluídos) e retomam-se após passar a app para segundo plano, fechá-la ou sair do ecrã; só Cancelar importação as descarta. A análise mostra uma barra de progresso e um botão Cancelar importação, e ao voltar atrás durante a revisão é guardada para continuar mais tarde a partir de Importar."),
                "fr" to listOf("Finances : les imports longs sont enregistrés sur l'appareil (fichier, progression et lots d'IA terminés) et reprennent après passage en arrière-plan, fermeture de l'app ou sortie de l'écran ; seul Annuler l'importation les supprime. L'analyse affiche une barre de progression et un bouton Annuler l'importation, et revenir en arrière pendant la révision l'enregistre pour continuer plus tard depuis Importer."),
                "it" to listOf("Finanze: le importazioni lunghe vengono salvate sul dispositivo (file, avanzamento e lotti IA completati) e riprendono dopo il passaggio in background, la chiusura dell'app o l'uscita dalla schermata; solo Annulla importazione le scarta. L'analisi mostra una barra di avanzamento e un pulsante Annulla importazione, e tornando indietro durante la revisione viene salvata per continuare più tardi da Importa."),
                "de" to listOf("Finanzen: Lange Importe werden auf dem Gerät gespeichert (Datei, Fortschritt und abgeschlossene KI-Stapel) und nach Hintergrund, App-Schließen oder Verlassen des Bildschirms fortgesetzt; nur Import abbrechen verwirft sie. Die Analyse zeigt einen Fortschrittsbalken und die Schaltfläche Import abbrechen; Zurück in der Überprüfung speichert sie zum späteren Fortsetzen über Importieren."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.44",
            date = "2026-12-19",
            notes = mapOf(
                "en" to listOf("Finances: unfinished reviews are saved on this device so a long import can be resumed later from Import (up to 24 h). Step 3 shows pending work, can filter to pending concepts and lets you edit a whole concept; transfer labels in Spanish are now Transferencia entre cuentas and Transferencia."),
                "es" to listOf("Finanzas: las revisiones sin terminar se guardan en este dispositivo para continuar más tarde una importación larga desde Importar (hasta 24 h). El paso 3 muestra lo pendiente, permite filtrar solo pendientes y editar un concepto completo; «Transferencia entre cuentas» y «Transferencia» sustituyen a «Traspaso»."),
                "ca" to listOf("Finances: les revisions sense acabar es desen en aquest dispositiu per continuar més tard una importació llarga des d'Importar (fins a 24 h). El pas 3 mostra el que queda pendent, permet filtrar només pendents i editar un concepte sencer; les etiquetes de transferència en castellà són més clares."),
                "gl" to listOf("Finanzas: as revisións sen rematar gárdanse neste dispositivo para continuar máis tarde unha importación longa desde Importar (ata 24 h). O paso 3 amosa o pendente, permite filtrar só pendentes e editar un concepto completo; as etiquetas de transferencia en castelán son máis claras."),
                "eu" to listOf("Finantzak: amaitu gabeko berrikuspenak gailu honetan gordetzen dira, geroago inportazio luze batekin Importatu ataletik jarraitzeko (24 ordu arte). 3. urratsak egiteke dagoena erakusten du, bakarrik zain dauden kontzeptuak iragazteko eta kontzeptu osoa editatzeko aukera ematen du; transferentzien etiketa gaztelaniaz argiagoak dira."),
                "pt" to listOf("Finanças: as revisões por terminar são guardadas neste dispositivo para continuar mais tarde uma importação longa a partir de Importar (até 24 h). O passo 3 mostra o pendente, permite filtrar só pendentes e editar um conceito inteiro; as etiquetas de transferência em espanhol são mais claras."),
                "fr" to listOf("Finances : les révisions inachevées sont enregistrées sur cet appareil pour reprendre plus tard une longue importation depuis Importer (jusqu'à 24 h). L'étape 3 montre ce qui reste, permet de filtrer les concepts en attente et de modifier un concept entier ; les libellés de virement en espagnol sont plus clairs."),
                "it" to listOf("Finanze: le revisioni non finite vengono salvate su questo dispositivo per riprendere più tardi un'importazione lunga da Importa (fino a 24 h). Il passo 3 mostra cosa manca, permette di filtrare solo i concetti in sospeso e di modificare un concetto intero; le etichette di trasferimento in spagnolo sono più chiare."),
                "de" to listOf("Finanzen: Unvollständige Prüfungen werden auf diesem Gerät gespeichert, damit ein langer Import später über Importieren fortgesetzt werden kann (bis zu 24 h). Schritt 3 zeigt Offenes, filtert auf offene Konzepte und erlaubt das Bearbeiten eines ganzen Konzepts; die spanischen Umbuchungsbezeichnungen sind klarer."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.43",
            date = "2026-12-19",
            notes = mapOf(
                "en" to listOf("Finances: Clear filters now applies immediately and closes the filter sheet, so the list or report visibly resets in one tap."),
                "es" to listOf("Finanzas: Limpiar filtros ahora se aplica al instante y cierra la hoja de filtros, de modo que la lista o el informe se reinician visiblemente con un solo toque."),
                "ca" to listOf("Finances: Netejar filtres ara s'aplica a l'instant i tanca el full de filtres, de manera que la llista o l'informe es reinicien visiblement amb un sol toc."),
                "gl" to listOf("Finanzas: Limpar filtros agora aplícase ao instante e pecha a folla de filtros, de xeito que a lista ou o informe se reinician visiblemente cun só toque."),
                "eu" to listOf("Finantzak: Iragazkiak garbitu orain berehala aplikatzen da eta iragazkien orria ixten du, beraz zerrenda edo txostena ukitu batekin berrezartzen da ikusgai."),
                "pt" to listOf("Finanças: Limpar filtros agora aplica-se de imediato e fecha a folha de filtros, pelo que a lista ou o relatório são reiniciados visivelmente com um só toque."),
                "fr" to listOf("Finances : Effacer les filtres s'applique désormais immédiatement et ferme le volet des filtres, la liste ou le rapport se réinitialisant visiblement en un seul appui."),
                "it" to listOf("Finanze: Cancella filtri ora si applica subito e chiude il pannello dei filtri, così elenco o report si azzerano visibilmente con un solo tocco."),
                "de" to listOf("Finanzen: Filter löschen wird jetzt sofort angewendet und schließt das Filterblatt, sodass Liste oder Bericht sichtbar mit einem Tippen zurückgesetzt werden."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.42",
            date = "2026-12-19",
            notes = mapOf(
                "en" to listOf("Finances: when viewing a subcategory in the report, the monthly trend legend and breakdown now show that subcategory instead of its parent category."),
                "es" to listOf("Finanzas: al ver una subcategoría en el informe, la leyenda y el desglose de la evolución mensual muestran esa subcategoría en lugar de su categoría padre."),
                "ca" to listOf("Finances: en veure una subcategoria a l'informe, la llegenda i el desglossament de l'evolució mensual mostren aquesta subcategoria en lloc de la seva categoria pare."),
                "gl" to listOf("Finanzas: ao ver unha subcategoría no informe, a lenda e o desglose da evolución mensual amosan esa subcategoría en lugar da súa categoría nai."),
                "eu" to listOf("Finantzak: txostenean azpikategoria bat ikustean, hileko bilakaeraren legenda eta banaketak azpikategoria hori erakusten dute, guraso-kategoria ordez."),
                "pt" to listOf("Finanças: ao ver uma subcategoria no relatório, a legenda e o detalhe da evolução mensal mostram essa subcategoria em vez da sua categoria principal."),
                "fr" to listOf("Finances : lors de l'affichage d'une sous-catégorie dans le rapport, la légende et le détail de l'évolution mensuelle affichent cette sous-catégorie au lieu de sa catégorie parente."),
                "it" to listOf("Finanze: quando si visualizza una sottocategoria nel report, la legenda e il dettaglio dell'andamento mensile mostrano quella sottocategoria invece della categoria principale."),
                "de" to listOf("Finanzen: Beim Anzeigen einer Unterkategorie im Bericht zeigen Legende und Aufschlüsselung des Monatsverlaufs jetzt diese Unterkategorie statt der übergeordneten Kategorie."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.41",
            date = "2026-12-19",
            notes = mapOf(
                "en" to listOf("Finances: tapping a subcategory in the report opens its own detail view with its total, share of its category and the report filtered to that subcategory; back returns to the category detail."),
                "es" to listOf("Finanzas: al tocar una subcategoría en el informe se abre su propia vista de detalle con su total, su cuota dentro de la categoría y el informe filtrado a esa subcategoría; volver regresa al detalle de la categoría."),
                "ca" to listOf("Finances: en tocar una subcategoria a l'informe s'obre la seva pròpia vista de detall amb el seu total, la seva quota dins la categoria i l'informe filtrat a aquesta subcategoria; enrere torna al detall de la categoria."),
                "gl" to listOf("Finanzas: ao tocar unha subcategoría no informe ábrese a súa propia vista de detalle co seu total, a súa cota dentro da categoría e o informe filtrado a esa subcategoría; volver regresa ao detalle da categoría."),
                "eu" to listOf("Finantzak: txostenean azpikategoria bat ukitzean, bere xehetasun-bista propioa irekitzen da, bere guztizkoarekin, kategoriaren barruko kuotarekin eta azpikategoria horretara iragazitako txostenarekin; atzera eginez kategoriaren xehetasunera itzultzen da."),
                "pt" to listOf("Finanças: tocar numa subcategoria no relatório abre a sua própria vista de detalhe com o seu total, a sua quota dentro da categoria e o relatório filtrado para essa subcategoria; voltar regressa ao detalhe da categoria."),
                "fr" to listOf("Finances : toucher une sous-catégorie dans le rapport ouvre sa propre vue de détail avec son total, sa part dans la catégorie et le rapport filtré sur cette sous-catégorie ; retour ramène au détail de la catégorie."),
                "it" to listOf("Finanze: toccando una sottocategoria nel report si apre la sua vista di dettaglio con il totale, la quota nella categoria e il report filtrato su quella sottocategoria; indietro torna al dettaglio della categoria."),
                "de" to listOf("Finanzen: Ein Tippen auf eine Unterkategorie im Bericht öffnet deren eigene Detailansicht mit Summe, Anteil an der Kategorie und dem auf diese Unterkategorie gefilterten Bericht; Zurück führt zurück zu den Kategoriedetails."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.40",
            date = "2026-12-19",
            notes = mapOf(
                "en" to listOf("Finances: fixed the vertical axis labels of the report charts so the maximum stays at the top and zero at the bottom."),
                "es" to listOf("Finanzas: corregido el orden de las etiquetas del eje vertical en las gráficas del informe; el máximo queda arriba y el cero abajo."),
                "ca" to listOf("Finances: corregit l'ordre de les etiquetes de l'eix vertical a les gràfiques de l'informe; el màxim queda a dalt i el zero a baix."),
                "gl" to listOf("Finanzas: corrixido a orde das etiquetas do eixo vertical nas gráficas do informe; o máximo queda arriba e o cero abaixo."),
                "eu" to listOf("Finantzak: txosteneko grafikoen ardatz bertikaleko etiketen ordena zuzendu da; maximoa goian eta zeroa behean geratzen dira."),
                "pt" to listOf("Finanças: corrigida a ordem dos rótulos do eixo vertical nos gráficos do relatório; o máximo fica em cima e o zero em baixo."),
                "fr" to listOf("Finances : ordre des étiquettes de l'axe vertical corrigé dans les graphiques du rapport ; le maximum reste en haut et zéro en bas."),
                "it" to listOf("Finanze: corretto l'ordine delle etichette dell'asse verticale nei grafici del report; il massimo resta in alto e lo zero in basso."),
                "de" to listOf("Finanzen: Die Reihenfolge der Beschriftungen der vertikalen Achse in den Berichtsdiagrammen ist korrigiert; der Höchstwert steht oben, null unten."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.39",
            date = "2026-12-18",
            notes = mapOf(
                "en" to listOf("Finances: report charts now show a vertical axis with gridlines, and tapping a month in the monthly trend or in the yearly envelope bars shows its total and per-group breakdown."),
                "es" to listOf("Finanzas: las gráficas del informe ahora muestran un eje vertical con líneas de referencia, y al tocar un mes en la evolución mensual o en las barras anuales por sobre se ve su total y el desglose por grupo."),
                "ca" to listOf("Finances: les gràfiques de l'informe ara mostren un eix vertical amb línies de referència, i en tocar un mes a l'evolució mensual o a les barres anuals per sobre es veu el seu total i el desglossament per grup."),
                "gl" to listOf("Finanzas: as gráficas do informe agora mostran un eixo vertical con liñas de referencia, e ao tocar un mes na evolución mensual ou nas barras anuais por sobre vese o seu total e o desglose por grupo."),
                "eu" to listOf("Finantzak: txostenaren grafikek orain ardatz bertikal bat eta erreferentzia-lerroak erakusten dituzte, eta hileko bilakaeran edo urteko sobre-barraketan hilabete bat ukitzean bere guztizkoa eta taldekaako banaketa ikusten dira."),
                "pt" to listOf("Finanças: os gráficos do relatório agora mostram um eixo vertical com linhas de referência, e ao tocar num mês na evolução mensal ou nas barras anuais por envelope vê-se o seu total e o detalhe por grupo."),
                "fr" to listOf("Finances : les graphiques du rapport affichent désormais un axe vertical avec des lignes de référence, et toucher un mois dans l'évolution mensuelle ou dans les barres annuelles par enveloppe affiche son total et la répartition par groupe."),
                "it" to listOf("Finanze: i grafici del report ora mostrano un asse verticale con linee di riferimento e toccando un mese nell'evoluzione mensile o nelle barre annuali per busta si vedono il totale e la ripartizione per gruppo."),
                "de" to listOf("Finanzen: Die Diagramme im Bericht zeigen jetzt eine vertikale Achse mit Hilfslinien, und ein Tippen auf einen Monat im monatlichen Verlauf oder in den jährlichen Umschlagbalken zeigt die Summe und die Aufteilung nach Gruppen."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.38",
            date = "2026-12-18",
            notes = mapOf(
                "en" to listOf("Finances: \"See movements\" now opens the concept's movement list in a modal on top of the review instead of expanding under the card. Large statement reviews now react immediately when going back, switching steps or confirming: concept lists are composed lazily, review state is memoized once per snapshot and confirming shows the blocking progress indicator before preparing the request."),
                "es" to listOf("Finanzas: «Ver movimientos» abre ahora la lista de movimientos del concepto en un modal sobre la revisión en lugar de desplegarse bajo la tarjeta. Las revisiones grandes de extractos reaccionan ahora al instante al volver, cambiar de paso o confirmar: las listas de conceptos se componen de forma perezosa, el estado de la revisión se memoriza una vez por instantánea y al confirmar se muestra el indicador de progreso bloqueante antes de preparar la petición."),
                "ca" to listOf("Finances: «Veure moviments» obre ara la llista de moviments del concepte en un modal sobre la revisió en lloc de desplegar-se sota la targeta. Les revisions grans d'extractes reaccionen ara a l'instant en tornar, canviar de pas o confirmar: les llistes de conceptes es componen de manera mandrosa, l'estat de la revisió es memoritza una vegada per instantània i en confirmar es mostra l'indicador de progrés bloquejant abans de preparar la petició."),
                "gl" to listOf("Finanzas: «Ver movementos» abre agora a lista de movementos do concepto nun modal sobre a revisión en vez de despregarse baixo a tarxeta. As revisións grandes de extractos reaccionan agora ao instante ao volver, cambiar de paso ou confirmar: as listas de conceptos compóñense de xeito preguiceiro, o estado da revisión memorízase unha vez por instantánea e ao confirmar amósase o indicador de progreso bloqueante antes de preparar a petición."),
                "eu" to listOf("Finantzak: «Mugimenduak ikusi» orain kontzeptuaren mugimenduen zerrenda berrikuspenaren gaineko modalean irekitzen du, txartelaren azpian zabaltzean ordez. Estraktu-berrikuspen handiek berehala erantzuten dute orain atzera egitean, urratsa aldatzean edo baieztatzean: kontzeptu-zerrendak modu alferrean konposatzen dira, berrikuspen-egoera behin memorizatzen da instantzia bakoitzeko eta baieztatzean blokeatzen duen aurrerapen-adierazlea erakusten da eskaera prestatu aurretik."),
                "pt" to listOf("Finanças: «Ver movimentos» abre agora a lista de movimentos do conceito num modal sobre a revisão em vez de se expandir sob o cartão. As revisões grandes de extratos reagem agora de imediato ao voltar, mudar de passo ou confirmar: as listas de conceitos são compostas de forma preguiçosa, o estado da revisão é memorizado uma vez por instantâneo e ao confirmar mostra-se o indicador de progresso bloqueante antes de preparar o pedido."),
                "fr" to listOf("Finances : « Voir les mouvements » ouvre désormais la liste des mouvements du concept dans une fenêtre modale au-dessus de la revue au lieu de se déplier sous la carte. Les grandes revues de relevés réagissent maintenant immédiatement au retour, au changement d'étape ou à la confirmation : les listes de concepts sont composées paresseusement, l'état de la revue est mémorisé une fois par instantané et la confirmation affiche l'indicateur de progression bloquant avant de préparer la requête."),
                "it" to listOf("Finanze: «Vedi movimenti» apre ora l'elenco dei movimenti del concetto in una finestra modale sopra la revisione invece di espandersi sotto la scheda. Le revisioni grandi degli estratti reagiscono ora subito al ritorno, al cambio di passo o alla conferma: gli elenchi dei concetti vengono composti in modo differito, lo stato della revisione è memorizzato una volta per istantanea e la conferma mostra l'indicatore di avanzamento bloccante prima di preparare la richiesta."),
                "de" to listOf("Finanzen: „Bewegungen ansehen“ öffnet die Bewegungsliste des Konzepts jetzt in einem Modal über der Prüfung, statt sie unter der Karte auszuklappen. Große Kontoauszugsprüfungen reagieren jetzt sofort beim Zurückgehen, beim Schrittwechsel und beim Bestätigen: Konzeptlisten werden verzögert zusammengestellt, der Prüfstands wird einmal pro Momentaufnahme zwischengespeichert und beim Bestätigen erscheint der blockierende Fortschrittsindikator, bevor die Anfrage vorbereitet wird."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.37",
            date = "2026-12-18",
            notes = mapOf(
                "en" to listOf("Finances: the Import action is now a compact icon with its label next to Change group in the group row instead of a full-width button."),
                "es" to listOf("Finanzas: el botón Importar ahora es un icono con su etiqueta junto a Cambiar de grupo en la fila del grupo, en lugar de un botón a todo lo ancho."),
                "ca" to listOf("Finances: el botó Importar ara és una icona amb la seva etiqueta al costat de Canviar de grup a la fila del grup, en lloc d'un botó a tot l'ample."),
                "gl" to listOf("Finanzas: o botón Importar agora é un icona coa súa etiqueta xunto a Cambiar de grupo na fila do grupo, en vez dun botón a todo o largo."),
                "eu" to listOf("Finantzak: Inportatu botoia orain ikono eta etiketa trinkoa da taldearen lerroan, Taldea aldatu botoiaren ondoan, zabalera osoko botoia izan beharrean."),
                "pt" to listOf("Finanças: o botão Importar é agora um ícone compacto com o seu rótulo ao lado de Trocar de grupo na linha do grupo, em vez de um botão de largura total."),
                "fr" to listOf("Finances : le bouton Importer est désormais une icône compacte avec son libellé à côté de Changer de groupe dans la ligne du groupe, au lieu d'un bouton pleine largeur."),
                "it" to listOf("Finanze: il pulsante Importa è ora un'icona compatta con la sua etichetta accanto a Cambia gruppo nella riga del gruppo, invece di un pulsante a tutta larghezza."),
                "de" to listOf("Finanzen: Die Schaltfläche Importieren ist jetzt ein kompaktes Symbol mit Beschriftung neben Gruppe wechseln in der Gruppenzeile statt einer Schaltfläche über die volle Breite."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.36",
            date = "2026-12-18",
            notes = mapOf(
                "en" to listOf("Finances: large CSV and XLSX statements analyzed in parts no longer show a false mismatch in the statement check when the model reports each part's partial balances or totals; statement balances and totals are only used when every part agrees and movements keep their file order, otherwise the check is derived from the movements themselves."),
                "es" to listOf("Finanzas: los extractos grandes de CSV y XLSX analizados por partes ya no muestran un descuadre falso en la comprobación del extracto cuando el modelo informa de saldos o totales parciales de cada parte; los saldos y totales del extracto solo se usan si todas las partes coinciden y los movimientos conservan el orden del fichero; si no, la comprobación se calcula a partir de los propios movimientos."),
                "ca" to listOf("Finances: els extractes grans de CSV i XLSX analitzats per parts ja no mostren un desquadre fals a la comprovació de l'extracte quan el model informa de saldos o totals parcials de cada part; els saldos i totals de l'extracte només es fan servir si totes les parts coincideixen i els moviments conserven l'ordre del fitxer; si no, la comprovació es calcula a partir dels mateixos moviments."),
                "gl" to listOf("Finanzas: os extractos grandes de CSV e XLSX analizados por partes xa non amosan un descadre falso na comprobación do extracto cando o modelo informa de saldos ou totais parciais de cada parte; os saldos e totais do extracto só se usan se todas as partes coinciden e os movementos conservan a orde do ficheiro; se non, a comprobación calcúlase a partir dos propios movementos."),
                "eu" to listOf("Finantzak: zati ka zati aztertutako CSV eta XLSX estraktu handiek ez dute orain estrakorraren egiaztapenean desadostasun faltsurik erakusten modeloak zati bakoitzaren saldo edo guztizko partzialak ematen dituenean; estraktuaren saldo eta guztizkoak zati guztiak bat datozenean eta mugimenduek fitxategiko ordena gordetzen dutenean baino ez dira erabiltzen; bestela, egiaztapena mugimenduetatik bertatik kalkulatzen da."),
                "pt" to listOf("Finanças: os extratos grandes de CSV e XLSX analisados por partes já não mostram uma divergência falsa na verificação do extrato quando o modelo indica saldos ou totais parciais de cada parte; os saldos e totais do extrato só são usados se todas as partes concordarem e os movimentos mantiverem a ordem do ficheiro; caso contrário, a verificação é calculada a partir dos próprios movimentos."),
                "fr" to listOf("Finances : les grands relevés CSV et XLSX analysés par parties n'affichent plus de faux écart dans la vérification du relevé lorsque le modèle indique les soldes ou totaux partiels de chaque partie ; les soldes et totaux du relevé ne sont utilisés que si toutes les parties concordent et que les mouvements conservent l'ordre du fichier ; sinon, la vérification est calculée à partir des mouvements eux-mêmes."),
                "it" to listOf("Finanze: gli estratti CSV e XLSX di grandi dimensioni analizzati a parti non mostrano più una falsa discrepanza nella verifica dell'estratto conto quando il modello riporta saldi o totali parziali di ciascuna parte; i saldi e i totali dell'estratto vengono usati solo se tutte le parti concordano e i movimenti mantengono l'ordine del file; altrimenti la verifica viene calcolata dai movimenti stessi."),
                "de" to listOf("Finanzen: Große CSV- und XLSX-Auszüge, die in Abschnitten analysiert werden, zeigen keine falsche Abweichung bei der Prüfung des Kontoauszugs mehr, wenn das Modell Teilsalden oder Teilsummen je Abschnitt meldet; Salden und Summen des Auszugs werden nur verwendet, wenn alle Abschnitte übereinstimmen und die Buchungen ihre Dateireihenfolge behalten; andernfalls wird die Prüfung aus den Buchungen selbst berechnet."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.35",
            date = "2026-12-18",
            notes = mapOf(
                "en" to listOf("Finances: importing is now a general \"Import statement\" action inside a group instead of a tab: the module keeps six tabs (Movements, Report, Budgets, Recurring, Bank accounts, Members), the action opens the import destination with a way back to the previous tab, and the import screen itself shows only the module header with Back. Deep links and pending reviews still open the import screen directly."),
                "es" to listOf("Finanzas: importar es ahora una acción general «Importar extracto» dentro de un grupo en lugar de una pestaña: el módulo mantiene seis pestañas (Movimientos, Informe, Presupuestos, Recurrentes, Cuentas bancarias, Miembros), la acción abre el destino de importación con vuelta a la pestaña anterior y la pantalla de importación muestra solo la cabecera del módulo con Atrás. Los enlaces directos y las revisiones pendientes siguen abriendo la importación directamente."),
                "ca" to listOf("Finances: importar és ara una acció general «Importar extracte» dins d'un grup en lloc d'una pestanya: el mòdul manté sis pestanyes (Moviments, Informe, Pressupostos, Recurrents, Comptes bancaris, Membres), l'acció obre la destinació d'importació amb tornada a la pestanya anterior i la pantalla d'importació només mostra la capçalera del mòdul amb Enrere. Els enllaços directes i les revisions pendents continuen obrint la importació directament."),
                "gl" to listOf("Finanzas: importar é agora unha acción xeral «Importar extracto» dentro dun grupo en lugar dunha lapela: o módulo mantén seis lapelas (Movementos, Informe, Orzamentos, Recorrentes, Contas bancarias, Membros), a acción abre o destino de importación con volta á lapela anterior e a pantalla de importación mostra só a cabeceira do módulo con Atrás. As ligazóns directas e as revisións pendentes seguen abrindo a importación directamente."),
                "eu" to listOf("Finantzak: inportatzea orain talde baten barruko «Inportatu laburpena» ekintza orokorra da, fitxa izan beharrean: moduluak sei fitxa mantentzen ditu (Mugimenduak, Txostena, Aurrekontuak, Errepikakorrak, Banku-kontuak, Kideak), ekintzak inportazio-helmuga irekitzen du aurreko fitxara itzultzeko aukerarekin, eta inportazio-pantailak moduluaren goiburua eta Atzera besterik ez ditu erakusten. Esteka zuzenek eta berrikuspen pendienteek zuzenean irekitzen dute inportazioa."),
                "pt" to listOf("Finanças: importar é agora uma ação geral «Importar extrato» dentro de um grupo em vez de um separador: o módulo mantém seis separadores (Movimentos, Relatório, Orçamentos, Recorrentes, Contas bancárias, Membros), a ação abre o destino de importação com regresso ao separador anterior e o ecrã de importação mostra apenas o cabeçalho do módulo com Voltar. As ligações diretas e as revisões pendentes continuam a abrir a importação diretamente."),
                "fr" to listOf("Finances : importer est désormais une action générale « Importer un relevé » dans un groupe plutôt qu'un onglet : le module conserve six onglets (Mouvements, Rapport, Budgets, Récurrents, Comptes bancaires, Membres), l'action ouvre la destination d'importation avec retour à l'onglet précédent et l'écran d'importation n'affiche que l'en-tête du module avec Retour. Les liens directs et les revues en attente ouvrent toujours l'importation directement."),
                "it" to listOf("Finanze: importare è ora un'azione generale «Importa estratto» all'interno di un gruppo invece di una scheda: il modulo mantiene sei schede (Movimenti, Report, Budget, Ricorrenti, Conti bancari, Membri), l'azione apre la destinazione di importazione con ritorno alla scheda precedente e la schermata di importazione mostra solo l'intestazione del modulo con Indietro. I link diretti e le revisioni in sospeso aprono ancora direttamente l'importazione."),
                "de" to listOf("Finanzen: Importieren ist jetzt eine allgemeine Aktion „Auszug importieren“ innerhalb einer Gruppe statt eines Tabs: Das Modul behält sechs Tabs (Buchungen, Bericht, Budgets, Wiederkehrend, Bankkonten, Mitglieder), die Aktion öffnet das Importziel mit Rückkehr zum vorherigen Tab und der Importbildschirm zeigt nur die Modulkopfzeile mit Zurück. Deep-Links und ausstehende Prüfungen öffnen den Import weiterhin direkt."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.34",
            date = "2026-12-18",
            notes = mapOf(
                "en" to listOf("Finances: review cards and edit dialogs now show the category as a prominent chip with its catalogue icon and group colour (or a visible No category warning) and every attribute as its own labelled chip with an icon. The category picker has a search box that filters accents and case and hides empty groups. One-off is now called Regular expense so it no longer contradicts a recurring expense, and choosing Subscription sets and locks recurring yes and fixed cost with an explanation."),
                "es" to listOf("Finanzas: las tarjetas de revisión y los diálogos de edición muestran ahora la categoría como una etiqueta destacada con su icono del catálogo y el color de su grupo (o un aviso visible de Sin categoría) y cada atributo como su propia etiqueta con icono. El selector de categorías incluye un buscador que ignora mayúsculas y tildes y oculta los grupos sin resultados. Puntual pasa a llamarse Gasto ordinario para no contradecir un gasto recurrente, y elegir Suscripción fija y bloquea Recurrente: Sí y Coste: Fijo con una explicación."),
                "ca" to listOf("Finances: les targetes de revisió i els diàlegs d'edició mostren ara la categoria com una etiqueta destacada amb la seva icona del catàleg i el color del grup (o un avís visible de Sense categoria) i cada atribut com la seva pròpia etiqueta amb icona. El selector de categories inclou un cercador que ignora majúscules i accents i amaga els grups sense resultats. Puntual passa a dir-se Despesa ordinària per no contradir una despesa recurrent, i triar Subscripció fixa i bloqueja Recurrent: Sí i Cost: Fix amb una explicació."),
                "gl" to listOf("Finanzas: as tarxetas de revisión e os diálogos de edición amosan agora a categoría como unha etiqueta destacada coa súa icona do catálogo e a cor do grupo (ou un aviso visible de Sen categoría) e cada atributo como a súa propia etiqueta con icona. O selector de categorías inclúe un buscador que ignora maiúsculas e tildes e agocha os grupos sen resultados. Puntual pasa a chamarse Gasto ordinario para non contradicir un gasto recorrente, e escoller Subscrición fixa e bloquea Recorrente: Si e Custo: Fixo cunha explicación."),
                "eu" to listOf("Finantzak: berrikuspen-txartelek eta edizio-leihoek orain kategoria etiketa nabarmen gisa erakusten dute, katalogo-ikonoa eta taldearen kolorea lagun (edo Kategoriarik gabe abisu ikusgarria), eta atributu bakoitza bere etiketa izendatuan ikonoarekin. Kategoria-hautatzaileak bilatzailea du, maiuskulak eta azentuak alde batera uzten dituena eta emaitzarik gabeko taldeak ezkutatzen dituena. Puntuala orain Gastu arrunta da, eta Harpidetza aukeratzeak Bai eta Kostu finkoa ezartzen eta blokeatzen ditu azalpen batekin."),
                "pt" to listOf("Finanças: os cartões de revisão e os diálogos de edição mostram agora a categoria como uma etiqueta destacada com o seu ícone do catálogo e a cor do grupo (ou um aviso visível de Sem categoria) e cada atributo como a sua própria etiqueta com ícone. O seletor de categorias inclui uma pesquisa que ignora maiúsculas e acentos e oculta os grupos sem resultados. Pontual passa a chamar-se Despesa ordinária para não contradizer uma despesa recorrente, e escolher Subscrição fixa e bloqueia Recorrente: Sim e Custo: Fixo com uma explicação."),
                "fr" to listOf("Finances : les cartes de revue et les dialogues d'édition affichent désormais la catégorie comme une étiquette visible avec son icône du catalogue et la couleur de son groupe (ou un avertissement Sans catégorie) et chaque attribut comme sa propre étiquette avec icône. Le sélecteur de catégories dispose d'une recherche qui ignore majuscules et accents et masque les groupes sans résultat. Ponctuel devient Dépense courante pour ne plus contredire une dépense récurrente, et choisir Abonnement fixe et verrouille Récurrent : Oui et Coût : Fixe avec une explication."),
                "it" to listOf("Finanze: le schede di revisione e le finestre di modifica mostrano ora la categoria come un'etichetta in evidenza con l'icona del catalogo e il colore del gruppo (o un avviso visibile Nessuna categoria) e ogni attributo come la propria etichetta con icona. Il selettore di categorie include una ricerca che ignora maiuscole e accenti e nasconde i gruppi senza risultati. Una tantum diventa Spesa ordinaria per non contraddire una spesa ricorrente, e scegliere Abbonamento imposta e blocca Ricorrente: Sì e Costo: Fisso con una spiegazione."),
                "de" to listOf("Finanzen: Prüfkarten und Bearbeitungsdialoge zeigen die Kategorie jetzt als auffällige Markierung mit Katalogsymbol und Gruppenfarbe (oder einem sichtbaren Hinweis Keine Kategorie) und jedes Attribut als eigene beschriftete Markierung mit Symbol. Die Kategorieauswahl hat ein Suchfeld, das Groß- und Kleinschreibung sowie Akzente ignoriert und leere Gruppen ausblendet. Einmalig heißt jetzt Laufende Ausgabe, damit es nicht mehr einer wiederkehrenden Ausgabe widerspricht, und die Wahl von Abonnement setzt und sperrt Wiederkehrend: Ja und Kosten: Fest mit einer Erklärung."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.33",
            date = "2026-12-18",
            notes = mapOf(
                "en" to listOf("Finances: large CSV and XLSX statements are now analyzed in short, stateless phases, so each batch is its own independent request and a failure no longer loses all the work. The progress screen shows which batch is being interpreted, each batch is retried once and the statement is never stored on the server. PDFs keep the existing single request."),
                "es" to listOf("Finanzas: los extractos grandes de CSV y XLSX ahora se analizan en fases cortas sin estado, así que cada lote es una petición independiente y un fallo ya no pierde todo el trabajo. La pantalla de progreso indica qué lote se está interpretando, cada lote se reintenta una vez y el extracto nunca se guarda en el servidor. Los PDF mantienen la petición única actual."),
                "ca" to listOf("Finances: els extractes grans de CSV i XLSX ara s'analitzen en fases curtes sense estat, de manera que cada lot és una petició independent i un error ja no perd tota la feina. La pantalla de progrés indica quin lot s'està interpretant, cada lot es reintenta una vegada i l'extracte mai es desa al servidor. Els PDF mantenen la petició única actual."),
                "gl" to listOf("Finanzas: os extractos grandes de CSV e XLSX agora analízanse en fases curtas sen estado, así que cada lote é unha petición independente e un fallo xa non perde todo o traballo. A pantalla de progreso indica que lote se está a interpretar, cada lote reinténtase unha vez e o extracto nunca se garda no servidor. Os PDF manteñen a petición única actual."),
                "eu" to listOf("Finantzak: CSV eta XLSX estraktu handiak orain fase labur eta egoerarik gabekoetan aztertzen dira, beraz lote bakoitza eskaera independentea da eta huts egiteak ez du lan guztia galtzen. Aurrerapen-pantailak zein lote interpretatzen ari den erakusten du, lote bakoitza behin berriro saiatzen da eta estrakora ez da inoiz zerbitzarian gordetzen. PDFek egungo eskaera bakarra mantentzen dute."),
                "pt" to listOf("Finanças: os extratos grandes de CSV e XLSX passam a ser analisados em fases curtas sem estado, pelo que cada lote é um pedido independente e uma falha já não perde todo o trabalho. O ecrã de progresso indica qual lote está a ser interpretado, cada lote é repetido uma vez e o extrato nunca é guardado no servidor. Os PDF mantêm o pedido único atual."),
                "fr" to listOf("Finances : les grands relevés CSV et XLSX sont désormais analysés en phases courtes sans état, chaque lot étant une requête indépendante et un échec ne fait plus perdre tout le travail. L'écran de progression indique quel lot est en cours d'interprétation, chaque lot est retenté une fois et le relevé n'est jamais stocké sur le serveur. Les PDF conservent la requête unique actuelle."),
                "it" to listOf("Finanze: gli estratti CSV e XLSX di grandi dimensioni vengono ora analizzati in fasi brevi senza stato, così ogni lotto è una richiesta indipendente e un errore non fa più perdere tutto il lavoro. La schermata di avanzamento indica quale lotto è in interpretazione, ogni lotto viene ritentato una volta e l'estratto non viene mai salvato sul server. I PDF mantengono l'attuale richiesta unica."),
                "de" to listOf("Finanzen: Große CSV- und XLSX-Auszüge werden jetzt in kurzen, zustandslosen Phasen analysiert, sodass jeder Stapel eine eigene unabhängige Anfrage ist und ein Fehler nicht mehr die ganze Arbeit verliert. Der Fortschrittsbildschirm zeigt an, welcher Stapel gerade interpretiert wird, jeder Stapel wird einmal wiederholt und der Auszug wird nie auf dem Server gespeichert. PDFs behalten die bisherige einzelne Anfrage."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.32",
            date = "2026-12-18",
            notes = mapOf(
                "en" to listOf("Finances: large CSV and XLSX statements are now analyzed by the AI in parallel chunks, so a 380-row statement finishes in about the time of a single model call instead of timing out; the app waits up to five minutes for the server's answer. The Finanzas module tabs stay in one horizontally sliding row on Android and the PWA."),
                "es" to listOf("Finanzas: los extractos grandes de CSV y XLSX ahora se analizan con la IA en partes en paralelo, así que un extracto de 380 movimientos termina en el tiempo de una sola llamada al modelo en lugar de agotar el tiempo de espera; la app espera hasta cinco minutos la respuesta del servidor. Las pestañas del módulo de Finanzas se mantienen en una sola fila deslizante horizontal en Android y la PWA."),
                "ca" to listOf("Finances: els extractes grans de CSV i XLSX ara s'analitzen amb la IA en parts en paral·lel, de manera que un extracte de 380 moviments s'acaba en el temps d'una sola crida al model en lloc d'esgotar el temps d'espera; l'app espera fins a cinc minuts la resposta del servidor. Les pestanyes del mòdul de Finances es mantenen en una sola fila lliscant horitzontal a Android i la PWA."),
                "gl" to listOf("Finanzas: os extractos grandes de CSV e XLSX agora analízanse coa IA en partes en paralelo, así que un extracto de 380 movementos remata no tempo dunha soa chamada ao modelo en lugar de esgotar o tempo de espera; a app espera ata cinco minutos a resposta do servidor. As lapelas do módulo de Finanzas mantéñense nunha soa fila deslizante horizontal en Android e na PWA."),
                "eu" to listOf("Finantzak: CSV eta XLSX estraktu handiak orain IArekin zati paraleloetan aztertzen dira, beraz 380 mugimenduko estraktu bat modeloari egindako dei bakarraren denboran amaitzen da, itxaron-denbora agortu ordez; aplikazioak bost minutu arte itxaroten du zerbitzariaren erantzunaren zain. Finantzen moduluaren fitxak lerro irristakor horizontal bakarrean mantentzen dira Androiden eta PWAn."),
                "pt" to listOf("Finanças: os extratos grandes de CSV e XLSX passam a ser analisados pela IA em partes em paralelo, pelo que um extrato de 380 movimentos termina no tempo de uma única chamada ao modelo em vez de esgotar o tempo de espera; a app espera até cinco minutos pela resposta do servidor. Os separadores do módulo de Finanças mantêm-se numa única linha deslizante horizontal no Android e na PWA."),
                "fr" to listOf("Finances : les grands relevés CSV et XLSX sont désormais analysés par l'IA en parties parallèles, afin qu'un relevé de 380 mouvements se termine en environ le temps d'un seul appel au modèle au lieu d'expirer ; l'application attend jusqu'à cinq minutes la réponse du serveur. Les onglets du module Finances restent sur une seule ligne glissante horizontale sur Android et la PWA."),
                "it" to listOf("Finanze: gli estratti CSV e XLSX di grandi dimensioni vengono ora analizzati dall'IA in parti parallele, così un estratto da 380 movimenti termina nel tempo di una sola chiamata al modello invece di andare in timeout; l'app attende fino a cinque minuti la risposta del server. Le schede del modulo Finanze restano in un'unica riga scorrevole orizzontale su Android e nella PWA."),
                "de" to listOf("Finanzen: Große CSV- und XLSX-Auszüge werden jetzt von der KI in parallelen Abschnitten analysiert, sodass ein Auszug mit 380 Buchungen etwa in der Zeit eines einzelnen Modellaufrufs fertig wird, statt in ein Zeitlimit zu laufen; die App wartet bis zu fünf Minuten auf die Antwort des Servers. Die Tabs des Finanzen-Moduls bleiben auf Android und in der PWA in einer einzelnen horizontal scrollbaren Zeile."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.31",
            date = "2026-12-18",
            notes = mapOf(
                "en" to listOf("Administration adds the AI section: manage connectors (create, test, edit, archive and restore, with the key write-only and always masked) and review read-only AI usage by connector and module. Module settings now edit the Finances AI selection with the connector and model loaded from the provider, ordered fallbacks, automatic prices and token limits and manual entry when a model publishes no price."),
                "es" to listOf("Administración añade la sección IA: gestiona los conectores (crear, probar, editar, archivar y restaurar, con la clave solo de escritura y siempre enmascarada) y consulta el uso de IA de solo lectura por conector y módulo. Los ajustes del módulo ya editan la selección de IA de Finanzas con el conector y el modelo cargados del proveedor, respaldos ordenados, precios y límites de tokens automáticos y entrada manual cuando un modelo no publica precio."),
                "ca" to listOf("Administració afegeix la secció IA: gestiona els connectors (crear, provar, editar, arxivar i restaurar, amb la clau només d'escriptura i sempre emmascarada) i consulta l'ús d'IA de només lectura per connector i mòdul. Els ajustos del mòdul ja editen la selecció d'IA de Finances amb el connector i el model carregats del proveïdor, alternatives ordenades, preus i límits de tokens automàtics i entrada manual quan un model no publica preu."),
                "gl" to listOf("Administración engade a sección IA: xestiona os conectores (crear, probar, editar, arquivar e restaurar, coa chave só de escritura e sempre enmascarada) e consulta o uso de IA de só lectura por conector e módulo. Os axustes do módulo xa editan a selección de IA de Finanzas co conector e o modelo cargados do provedor, alternativos ordenados, prezos e límites de tokens automáticos e entrada manual cando un modelo non publica prezo."),
                "eu" to listOf("Administrazioak IA atala gehitzen du: konektoreak kudeatzen ditu (sortu, probatu, editatu, artxibatu eta berreskuratu, gakoa idazteko soilik eta beti maskaratuta) eta IA erabilera irakurtzeko soilik kontsultatu dezakezu konektoreka eta moduluka. Moduluaren ezarpenek Finantzen IA hautapena editatzen dute orain: hornitzailearengandik kargatutako konektorea eta modeloa, ordenatutako alternatibak, prezio eta token-muga automatikoak eta eskuzko sarrera modeloak preziorik argitaratzen ez duenean."),
                "pt" to listOf("A Administração acrescenta a secção IA: gere os conectores (criar, testar, editar, arquivar e restaurar, com a chave apenas de escrita e sempre mascarada) e consulte a utilização de IA só de leitura por conector e módulo. As definições do módulo já editam a seleção de IA de Finanças com o conector e o modelo carregados do fornecedor, alternativas ordenadas, preços e limites de tokens automáticos e introdução manual quando um modelo não publica preço."),
                "fr" to listOf("L'administration ajoute la section IA : gérez les connecteurs (créer, tester, modifier, archiver et restaurer, la clé étant en écriture seule et toujours masquée) et consultez l'utilisation de l'IA en lecture seule par connecteur et module. Les réglages du module éditent désormais la sélection IA de Finances avec le connecteur et le modèle chargés depuis le fournisseur, des secours ordonnés, des prix et limites de jetons automatiques et une saisie manuelle quand un modèle ne publie pas de prix."),
                "it" to listOf("L'amministrazione aggiunge la sezione IA: gestisci i connettori (crea, testa, modifica, archivia e ripristina, con la chiave in sola scrittura e sempre mascherata) e consulta l'utilizzo dell'IA in sola lettura per connettore e modulo. Le impostazioni del modulo ora modificano la selezione IA di Finanze con il connettore e il modello caricati dal fornitore, ripieghi ordinati, prezzi e limiti dei token automatici e inserimento manuale quando un modello non pubblica un prezzo."),
                "de" to listOf("Die Verwaltung erhält den Bereich KI: Konnektoren verwalten (anlegen, testen, bearbeiten, archivieren und wiederherstellen, der Schlüssel ist nur schreibbar und stets maskiert) und die KI-Nutzung schreibgeschützt nach Konnektor und Modul einsehen. Die Moduleinstellungen bearbeiten jetzt die KI-Auswahl von Finanzen mit dem vom Anbieter geladenen Konnektor und Modell, geordneten Ersatzkonnektoren, automatischen Preisen und Token-Grenzen sowie manueller Eingabe, wenn ein Modell keine Preise veröffentlicht."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.30",
            date = "2026-12-18",
            notes = mapOf(
                "en" to listOf("Finances: large CSV and XLSX statements are now analyzed by the AI in parts sized to the model's output limit, so every movement gets its proposed category instead of falling back to the basic parser; if the AI still cannot interpret the statement, the review now shows a clear notice in every step explaining that categories may be missing."),
                "es" to listOf("Finanzas: los extractos grandes de CSV y XLSX ahora se analizan con la IA por partes ajustadas al límite de salida del modelo, para que todos los movimientos reciban su categoría propuesta en lugar de caer al analizador básico; si la IA sigue sin poder interpretar el extracto, la revisión muestra ahora un aviso claro en todos los pasos que explica que pueden faltar categorías."),
                "ca" to listOf("Finances: els extractes grans de CSV i XLSX ara s'analitzen amb la IA per parts ajustades al límit de sortida del model, perquè tots els moviments rebin la seva categoria proposada en lloc de caure a l'analitzador bàsic; si la IA continua sense poder interpretar l'extracte, la revisió mostra ara un avís clar a tots els passos que explica que poden faltar categories."),
                "gl" to listOf("Finanzas: os extractos grandes de CSV e XLSX agora analízanse coa IA por partes axustadas ao límite de saída do modelo, para que todos os movementos reciban a súa categoría proposta en lugar de caer ao analizador básico; se a IA segue sen poder interpretar o extracto, a revisión amosa agora un aviso claro en todos os pasos que explica que poden faltar categorías."),
                "eu" to listOf("Finantzak: CSV eta XLSX estraktu handiak orain IArekin zati bakandutan aztertzen dira, modeloaren irteera-mugaren arabera, mugimendu guztiek proposatutako kategoria jaso dezaten eta ez oinarrizko aztertzailera erori; IAk estraktua interpretatu ezin badu, berrikuspenak ohar argi bat erakusten du urrats guztietan, kategoriak falta litezkeela azaltzeko."),
                "pt" to listOf("Finanças: os extratos grandes de CSV e XLSX passam a ser analisados pela IA em partes ajustadas ao limite de saída do modelo, para que todos os movimentos recebam a sua categoria proposta em vez de caírem no analisador básico; se a IA continuar sem conseguir interpretar o extrato, a revisão mostra agora um aviso claro em todos os passos a explicar que podem faltar categorias."),
                "fr" to listOf("Finances : les grands relevés CSV et XLSX sont désormais analysés par l'IA en parties calées sur la limite de sortie du modèle, afin que chaque mouvement reçoive sa catégorie proposée au lieu de basculer sur l'analyseur de base ; si l'IA ne parvient toujours pas à interpréter le relevé, la revue affiche maintenant un avis clair à chaque étape expliquant que des catégories peuvent manquer."),
                "it" to listOf("Finanze: gli estratti CSV e XLSX di grandi dimensioni vengono ora analizzati dall'IA in parti dimensionate sul limite di output del modello, così ogni movimento riceve la categoria proposta invece di ricadere sul parser di base; se l'IA non riesce ancora a interpretare l'estratto, la revisione mostra ora un avviso chiaro in ogni passaggio che spiega che potrebbero mancare delle categorie."),
                "de" to listOf("Finanzen: Große CSV- und XLSX-Auszüge werden jetzt von der KI in Abschnitten analysiert, die an das Ausgabelimit des Modells angepasst sind, damit jede Buchung ihre vorgeschlagene Kategorie erhält, statt auf den einfachen Parser zurückzufallen; kann die KI den Auszug weiterhin nicht interpretieren, zeigt die Prüfung nun in jedem Schritt einen klaren Hinweis, dass Kategorien fehlen können."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.29",
            date = "2026-12-18",
            notes = mapOf(
                "en" to listOf("Finances: while an import review is active, the group row and module tabs step aside so the concept cards start on the first screen. The review header, memory and already-imported notes, blocker summary and step 2 confirmation summary are compact, a correct statement check collapses to one line with expandable details, and the normal tabs are slightly tighter."),
                "es" to listOf("Finanzas: mientras hay una revisión de importación activa, la fila del grupo y las pestañas del módulo se apartan para que las tarjetas de concepto empiecen en la primera pantalla. La cabecera de la revisión, las notas de memoria y de movimientos ya importados, el resumen de bloqueantes y el resumen de confirmación del paso 2 son compactos, una comprobación correcta se reduce a una línea con detalles desplegables y las pestañas normales son algo más compactas."),
                "ca" to listOf("Finances: mentre hi ha una revisió d'importació activa, la fila del grup i les pestanyes del mòdul es retiren perquè les targetes de concepte comencin a la primera pantalla. La capçalera de la revisió, les notes de memòria i de moviments ja importats, el resum de blocants i el resum de confirmació del pas 2 són compactes, una comprovació correcta es redueix a una línia amb detalls desplegables i les pestanyes normals són una mica més compactes."),
                "gl" to listOf("Finanzas: mentres hai unha revisión de importación activa, a fila do grupo e as lapelas do módulo apártanse para que as tarxetas de concepto comecen na primeira pantalla. A cabeceira da revisión, as notas de memoria e de movementos xa importados, o resumo de bloqueantes e o resumo de confirmación do paso 2 son compactos, unha comprobación correcta redúcese a unha liña con detalles despregables e as lapelas normais son algo máis compactas."),
                "eu" to listOf("Finantzak: inportazio-berrikuspena aktibo dagoen bitartean, taldearen errenkadak eta moduluaren fitxak alde batera uzten dira kontzeptu-txartelak lehen pantailan hasteko. Berrikuspenaren goiburua, memoria-oharrak eta dagoeneko inportatutakoen oharrak, blokeatzaileen laburpena eta 2. urratseko berrespen-laburpena trinkoak dira, egiaztapen zuzena lerro bakarrera murrizten da xehetasun hedagarriekin, eta fitxa arruntak zertxobait trinkoagoak dira."),
                "pt" to listOf("Finanças: enquanto uma revisão de importação está ativa, a linha do grupo e os separadores do módulo saem da frente para os cartões de conceito começarem no primeiro ecrã. O cabeçalho da revisão, as notas de memória e de movimentos já importados, o resumo de bloqueios e o resumo de confirmação do passo 2 são compactos, uma verificação correta reduz-se a uma linha com detalhes expansíveis e os separadores normais ficam ligeiramente mais compactos."),
                "fr" to listOf("Finances : tant qu'une revue d'importation est active, la ligne du groupe et les onglets du module s'effacent pour que les cartes de concept commencent dès le premier écran. L'en-tête de la revue, les notes de mémoire et de mouvements déjà importés, le résumé des blocages et le résumé de confirmation de l'étape 2 sont compacts, une vérification correcte se réduit à une ligne avec détails dépliables, et les onglets habituels sont légèrement plus compacts."),
                "it" to listOf("Finanze: mentre una revisione dell'importazione è attiva, la riga del gruppo e le schede del modulo si fanno da parte così le schede dei concetti iniziano dalla prima schermata. L'intestazione della revisione, le note di memoria e dei movimenti già importati, il riepilogo dei blocchi e il riepilogo di conferma del passo 2 sono compatti, una verifica corretta si riduce a una riga con dettagli espandibili e le schede normali sono leggermente più compatte."),
                "de" to listOf("Finanzen: Solange eine Importprüfung aktiv ist, treten die Gruppenzeile und die Modul-Tabs zurück, damit die Konzeptkarten ab dem ersten Bildschirm erscheinen. Die Prüfungskopfzeile, die Hinweise zu Speicher und bereits importierten Buchungen, die Blocker-Zusammenfassung und die Bestätigungsübersicht in Schritt 2 sind kompakt, eine korrekte Prüfung wird zu einer Zeile mit ausklappbaren Details, und die normalen Tabs sind etwas enger."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.28",
            date = "2026-12-18",
            notes = mapOf(
                "en" to listOf("Finances: importing a statement now shows a full-screen blocking dialog while the AI analyzes it and while the import is confirmed. Editing a concept or a movement opens a full-screen modal with Save and Cancel instead of expanding fields inline."),
                "es" to listOf("Finanzas: al importar un extracto se muestra un diálogo bloqueante a pantalla completa mientras la IA lo analiza y mientras se confirma la importación. Editar un concepto o un movimiento abre un modal a pantalla completa con Guardar y Cancelar en lugar de desplegar los campos dentro de la tarjeta."),
                "ca" to listOf("Finances: en importar un extracte es mostra un diàleg blocant a pantalla completa mentre la IA l'analitza i mentre es confirma la importació. Editar un concepte o un moviment obre un modal a pantalla completa amb Desa i Cancel·la en lloc de desplegar els camps dins la targeta."),
                "gl" to listOf("Finanzas: ao importar un extracto móstrase un diálogo bloqueante a pantalla completa mentres a IA o analiza e mentres se confirma a importación. Editar un concepto ou un movement abre un modal a pantalla completa con Gardar e Cancelar en lugar de despregar os campos dentro da tarxeta."),
                "eu" to listOf("Finantzak: estraktu bat inportatzean, pantaila osoko elkarrizketa blokeatzailea erakusten da IAk aztertzen duen bitartean eta inportazioa berresten den bitartean. Kontzeptu edo mugimendu bat editatzean, pantaila osoko modala irekitzen da Gorde eta Utzi botoiekin, txartelaren barruan eremuak zabaldu ordez."),
                "pt" to listOf("Finanças: ao importar um extrato é apresentado um diálogo bloqueante em ecrã inteiro enquanto a IA o analisa e enquanto a importação é confirmada. Editar um conceito ou um movimento abre um modal em ecrã inteiro com Guardar e Cancelar em vez de expandir os campos dentro do cartão."),
                "fr" to listOf("Finances : lors de l'importation d'un relevé, une fenêtre bloquante plein écran s'affiche pendant que l'IA l'analyse et pendant la confirmation de l'importation. Modifier un concept ou un mouvement ouvre une fenêtre plein écran avec Enregistrer et Annuler au lieu de déployer les champs dans la carte."),
                "it" to listOf("Finanze: durante l'importazione di un estratto viene mostrato un dialogo bloccante a schermo intero mentre l'IA lo analizza e mentre viene confermata l'importazione. Modificare un concetto o un movimento apre un modale a schermo intero con Salva e Annulla invece di espandere i campi nella scheda."),
                "de" to listOf("Finanzen: Beim Import eines Kontoauszugs erscheint ein blockierender Vollbilddialog, während die KI ihn analysiert und während der Import bestätigt wird. Das Bearbeiten eines Konzepts oder einer Buchung öffnet ein Vollbild-Modal mit Speichern und Abbrechen, statt die Felder in der Karte aufzuklappen."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.27",
            date = "2026-12-18",
            notes = mapOf(
                "en" to listOf("Finances: the import review is now grouped by concept instead of movement by movement. Step 1 fixes blocking concepts with one card per concept, step 2 confirms each concept with one learn-rule switch, and an optional step 3 appears only for concepts marked do not remember, variable categories or mixed proposals resolved individually, where each movement is edited without learning a rule."),
                "es" to listOf("Finanzas: la revisión de la importación ahora se agrupa por concepto en lugar de movimiento a movimiento. El paso 1 resuelve los conceptos bloqueantes con una tarjeta por concepto, el paso 2 confirma cada concepto con un único interruptor de aprender regla, y un paso 3 opcional aparece solo para conceptos marcados como no recordar, categorías variables o propuestas mixtas resueltas individualmente, donde cada movimiento se edita sin aprender regla."),
                "ca" to listOf("Finances: la revisió de la importació ara s'agrupa per concepte en lloc de moviment a moviment. El pas 1 resol els conceptes blocants amb una targeta per concepte, el pas 2 confirma cada concepte amb un únic interruptor d'aprendre regla, i un pas 3 opcional apareix només per a conceptes marcats com a no recordar, categories variables o propostes mixtes resoltes individualment, on cada moviment s'edita sense aprendre regla."),
                "gl" to listOf("Finanzas: a revisión da importación agora agrúpase por concepto en lugar de movemento a movemento. O paso 1 resolve os conceptos bloqueantes cunha tarxeta por concepto, o paso 2 confirma cada concepto cun único interruptor de aprender regra, e un paso 3 opcional aparece só para conceptos marcados como non recordar, categorías variables ou propostas mixtas resoltas individualmente, onde cada movemento se edita sen aprender regra."),
                "eu" to listOf("Finantzak: inportazioaren berrikuspena orain kontzeptuka taldekatzen da mugimenduz mugimendu beharrean. 1. urratsak kontzeptu blokeatzaileak txartel batekin konpontzen ditu kontzeptu bakoitzeko, 2. urratsak kontzeptu bakoitza araua ikasteko etengailu bakarrarekin berresten du, eta aukerako 3. urratsa ez gogoratu gisa markatutako kontzeptuetarako, kategoria aldakorretarako edo banaka ebatzitako proposamen nahastuetarako baino ez da agertzen, non mugimendu bakoitza araurik ikasi gabe editatzen den."),
                "pt" to listOf("Finanças: a revisão da importação passa a ser agrupada por conceito em vez de movimento a movimento. O passo 1 resolve os conceitos bloqueantes com um cartão por conceito, o passo 2 confirma cada conceito com um único interruptor de aprender regra, e um passo 3 opcional aparece apenas para conceitos marcados como não recordar, categorias variáveis ou propostas mistas resolvidas individualmente, onde cada movimento é editado sem aprender regra."),
                "fr" to listOf("Finances : la revue de l'importation est désormais groupée par concept au lieu de mouvement par mouvement. L'étape 1 résout les concepts bloquants avec une carte par concept, l'étape 2 confirme chaque concept avec un seul interrupteur d'apprentissage de règle, et une étape 3 facultative n'apparaît que pour les concepts marqués ne pas mémoriser, les catégories variables ou les propositions mixtes résolues individuellement, où chaque mouvement est modifié sans apprendre de règle."),
                "it" to listOf("Finanze: la revisione dell'importazione è ora raggruppata per concetto invece che movimento per movimento. Il passo 1 risolve i concetti bloccanti con una scheda per concetto, il passo 2 conferma ogni concetto con un unico interruttore di apprendimento della regola, e un passo 3 facoltativo appare solo per concetti segnati come non ricordare, categorie variabili o proposte miste risolte singolarmente, dove ogni movimento viene modificato senza apprendere una regola."),
                "de" to listOf("Finanzen: Die Importprüfung ist jetzt nach Konzept statt Buchung für Buchung gruppiert. Schritt 1 löst blockierende Konzepte mit einer Karte pro Konzept, Schritt 2 bestätigt jedes Konzept mit einem einzigen Regel-lernen-Schalter, und ein optionaler Schritt 3 erscheint nur für Konzepte, die als nicht merken markiert sind, variable Kategorien oder einzeln gelöste gemischte Vorschläge, bei denen jede Buchung ohne Regel zu lernen bearbeitet wird."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.26",
            date = "2026-12-18",
            notes = mapOf(
                "en" to listOf("Finances: the group Home tab is gone; entering a group opens Movimientos by default, and a new Bank accounts tab manages the group's bank accounts (list, add and per-bank statement reminder), read-only for viewers. Groups, members, roles and leaving stay in Members, and the tabs wrap so every section remains visible."),
                "es" to listOf("Finanzas: desaparece la pestaña Inicio del grupo; al entrar en un grupo se abre Movimientos por defecto y una nueva pestaña Cuentas bancarias gestiona las cuentas bancarias del grupo (listado, alta y recordatorio de extracto por cuenta), en solo lectura para lectores. Los grupos, miembros, roles y salir siguen en Miembros, y las pestañas se reparten para que todas las secciones sigan visibles."),
                "ca" to listOf("Finances: desapareix la pestanya Inici del grup; en entrar en un grup s'obre Moviments per defecte i una nova pestanya Comptes bancaris gestiona els comptes bancaris del grup (llistat, alta i recordatori d'extracte per compte), en només lectura per a lectors. Els grups, membres, rols i sortir continuen a Membres, i les pestanyes es reparteixen perquè totes les seccions segueixin visibles."),
                "gl" to listOf("Finanzas: desaparece a lapela Inicio do grupo; ao entrar nun grupo ábrese Movementos por defecto e unha nova lapela Contas bancarias xestiona as contas bancarias do grupo (listado, alta e recordatorio de extracto por conta), en só lectura para lectores. Os grupos, membros, roles e saír seguen en Membros, e as lapelas repártense para que todas as seccións sigan visibles."),
                "eu" to listOf("Finantzak: taldearen Hasiera fitxa desagertzen da; talde batean sartzean Mugimenduak irekitzen da lehenespenez, eta Banku-kontuak fitxa berriak taldearen banku-kontuak kudeatzen ditu (zerrenda, alta eta kontu bakoitzeko estraktu-oharra), irakurleentzat irakurtzeko soilik. Taldeak, kideak, rolak eta irten Kideak atalean jarraitzen dute, eta fitxak banatzen dira atal guztiak ikusgai egon daitezen."),
                "pt" to listOf("Finanças: o separador Início do grupo desaparece; ao entrar num grupo abre-se Movimentos por omissão e um novo separador Contas bancárias gere as contas bancárias do grupo (lista, criação e lembrete de extrato por conta), só de leitura para leitores. Grupos, membros, papéis e sair continuam em Membros, e os separadores distribuem-se para que todas as secções continuem visíveis."),
                "fr" to listOf("Finances : l'onglet Accueil du groupe disparaît ; à l'entrée dans un groupe, Mouvements s'ouvre par défaut et un nouvel onglet Comptes bancaires gère les comptes bancaires du groupe (liste, ajout et rappel de relevé par compte), en lecture seule pour les lecteurs. Les groupes, membres, rôles et la sortie restent dans Membres, et les onglets se répartissent pour que toutes les sections restent visibles."),
                "it" to listOf("Finanze: la scheda Inizio del gruppo scompare; entrando in un gruppo si apre Movimenti per impostazione predefinita e una nuova scheda Conti bancari gestisce i conti bancari del gruppo (elenco, aggiunta e promemoria estratto per conto), in sola lettura per i lettori. Gruppi, membri, ruoli e uscita restano in Membri, e le schede si distribuiscono per mantenere visibili tutte le sezioni."),
                "de" to listOf("Finanzen: Der Start-Tab der Gruppe entfällt; beim Öffnen einer Gruppe erscheint standardmäßig Bewegungen und ein neuer Tab Bankkonten verwaltet die Bankkonten der Gruppe (Liste, Hinzufügen und Kontoauszug-Erinnerung pro Konto), für Leser schreibgeschützt. Gruppen, Mitglieder, Rollen und Verlassen bleiben unter Mitglieder, und die Tabs verteilen sich, damit alle Bereiche sichtbar bleiben."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.25",
            date = "2026-12-17",
            notes = mapOf(
                "en" to listOf("Finances: monthly budgets now live in their own Presupuestos tab with add, edit and remove; Informe keeps a read-only summary with a shortcut to manage them, and the home card and import alerts open the new tab. The group tabs now wrap onto several rows so every section, including Presupuestos, is visible at any screen width."),
                "es" to listOf("Finanzas: los presupuestos mensuales ahora tienen su propia pestaña Presupuestos con alta, edición y borrado; Informe mantiene un resumen de solo lectura con un acceso para gestionarlos, y la tarjeta de inicio y los avisos de importación abren la nueva pestaña. Las pestañas del grupo ahora se reparten en varias filas para que todas las secciones, incluida Presupuestos, sean visibles en cualquier ancho de pantalla."),
                "ca" to listOf("Finances: els pressupostos mensuals ara tenen la seva pròpia pestanya Pressupostos amb alta, edició i esborrat; Informe manté un resum de només lectura amb un accés per gestionar-los, i la targeta d'inici i els avisos d'importació obren la nova pestanya. Les pestanyes del grup ara es reparteixen en diverses files perquè totes les seccions, inclosa Pressupostos, siguin visibles a qualsevol amplada de pantalla."),
                "gl" to listOf("Finanzas: os orzamentos mensuais agora teñen a súa propia lapela Orzamentos con alta, edición e borrado; Informe mantén un resumo de só lectura cun acceso para xestionalos, e a tarxeta de inicio e os avisos de importación abren a nova lapela. As lapelas do grupo agora repártense en varias filas para que todas as seccións, incluída Orzamentos, sexan visibles en calquera ancho de pantalla."),
                "eu" to listOf("Finantzak: hileko aurrekontuek orain beren Aurrekontuak fitxa dute, alta, edizioa eta ezabatzea barne; Txostenak irakurtzeko soilik den laburpena mantentzen du kudeatzeko lasterbide batekin, eta hasierako txartelak eta inportazio-abisuek fitxa berria irekitzen dute. Talde-fitxak hainbat errenkadatan banatzen dira orain, atal guztiak, Aurrekontuak barne, edozein pantaila-zabaleratan ikusgai egon daitezen."),
                "pt" to listOf("Finanças: os orçamentos mensais passaram a ter o seu próprio separador Orçamentos com criar, editar e remover; o Relatório mantém um resumo só de leitura com um atalho para os gerir, e o cartão de início e os avisos de importação abrem o novo separador. Os separadores do grupo passam a distribuir-se em várias linhas para que todas as secções, incluindo Orçamentos, fiquem visíveis em qualquer largura de ecrã."),
                "fr" to listOf("Finances : les budgets mensuels disposent désormais de leur propre onglet Budgets avec ajout, modification et suppression ; le Rapport conserve un résumé en lecture seule avec un raccourci pour les gérer, et la carte d'accueil et les alertes d'importation ouvrent le nouvel onglet. Les onglets du groupe se répartissent désormais sur plusieurs lignes afin que toutes les sections, y compris Budgets, restent visibles quelle que soit la largeur de l'écran."),
                "it" to listOf("Finanze: i budget mensili ora hanno la loro scheda Budget con aggiunta, modifica e rimozione; il Report mantiene un riepilogo di sola lettura con una scorciatoia per gestirli, e la scheda iniziale e gli avvisi di importazione aprono la nuova scheda. Le schede del gruppo ora si distribuiscono su più righe così che tutte le sezioni, inclusa Budget, siano visibili a qualsiasi larghezza dello schermo."),
                "de" to listOf("Finanzen: Monatsbudgets haben jetzt einen eigenen Tab Budgets mit Hinzufügen, Bearbeiten und Entfernen; der Bericht behält eine schreibgeschützte Übersicht mit einem Schnellzugriff zur Verwaltung, und die Startkarte sowie Importwarnungen öffnen den neuen Tab. Die Gruppen-Tabs verteilen sich jetzt auf mehrere Zeilen, damit alle Bereiche, einschließlich Budgets, in jeder Bildschirmbreite sichtbar bleiben."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.24",
            date = "2026-12-17",
            notes = mapOf(
                "en" to listOf("Finances: panel admins can again see and open groups they are not members of to manage members and rescue orphaned groups; moving between groups in the panel keeps budgets and recurring expenses in sync, and retirement links stay inside the group. On mobile, the home card uses one group's numbers, internal transfers show the same sign everywhere, and Android retries a failed load instead of showing an empty group list and can filter movements and reports by No envelope."),
                "es" to listOf("Finanzas: los administradores del panel vuelven a ver y abrir grupos de los que no son miembros para gestionar miembros y recuperar grupos huérfanos; al cambiar de grupo en el panel, los presupuestos y gastos recurrentes se actualizan, y los enlaces internos permanecen en el grupo. En móvil, la tarjeta de inicio usa los números de un solo grupo, los traspasos internos muestran el mismo signo en todas partes, y Android reintenta una carga fallida en lugar de mostrar una lista de grupos vacía y permite filtrar movimientos e informes por Sin sobre."),
                "ca" to listOf("Finances: els administradors del plafó tornen a veure i obrir grups dels quals no són membres per gestionar membres i recuperar grups orfes; en canviar de grup al plafó, els pressupostos i despeses recurrents s'actualitzen, i els enllaços interns es queden dins del grup. Al mòbil, la targeta d'inici fa servir els números d'un sol grup, els traspassos interns mostren el mateix signe a tot arreu, i Android torna a provar una càrrega fallida en lloc de mostrar una llista de grups buida i permet filtrar moviments i informes per Sense sobre."),
                "gl" to listOf("Finanzas: os administradores do panel volven ver e abrir grupos dos que non son membros para xestionar membros e recuperar grupos orfos; ao cambiar de grupo no panel, os orzamentos e gastos recorrentes actualízanse, e as ligazóns internas quedan dentro do grupo. No móbil, a tarxeta de inicio usa os números dun só grupo, as transferencias internas mostran o mesmo signo en todas partes, e Android tenta de novo unha carga fallida en lugar de mostrar unha lista de grupos baleira e permite filtrar movementos e informes por Sen sobre."),
                "eu" to listOf("Finantzak: panelaren administratzaileek berriro ikus eta ireki ditzakete kide ez diren taldeak kideak kudeatzeko eta talde umezurtzak berreskuratzeko; panelean taldez aldatzean, aurrekontuak eta gastu errepikatuak eguneratzen dira, eta barne-estekek taldearen barruan jarraitzen dute. Mugikorrean, hasierako txartelak talde bakarraren zenbakiak erabiltzen ditu, barne-transferentziek zeinu bera erakusten dute leku guztietan, eta Androidek huts egindako karga berriro saiatzen du talde-zerrenda hutsa erakutsi beharrean eta mugimenduak eta txostenak Gutun-azalik gabe iragaz ditzake."),
                "pt" to listOf("Finanças: os administradores do painel voltam a ver e abrir grupos de que não são membros para gerir membros e recuperar grupos órfãos; ao mudar de grupo no painel, os orçamentos e despesas recorrentes ficam atualizados, e as ligações internas mantêm-se no grupo. No telemóvel, o cartão de início usa os números de um só grupo, as transferências internas mostram o mesmo sinal em todo o lado, e o Android tenta novamente uma carga falhada em vez de mostrar uma lista de grupos vazia e permite filtrar movimentos e relatórios por Sem envelope."),
                "fr" to listOf("Finances : les administrateurs du panneau peuvent de nouveau voir et ouvrir des groupes dont ils ne sont pas membres pour gérer les membres et récupérer les groupes orphelins ; en changeant de groupe dans le panneau, les budgets et dépenses récurrentes restent à jour, et les liens internes restent dans le groupe. Sur mobile, la carte d'accueil utilise les chiffres d'un seul groupe, les virements internes affichent le même signe partout, et Android réessaie un chargement échoué au lieu d'afficher une liste de groupes vide et permet de filtrer les mouvements et rapports par Sans enveloppe."),
                "it" to listOf("Finanze: gli amministratori del pannello possono di nuovo vedere e aprire gruppi di cui non sono membri per gestire i membri e recuperare i gruppi orfani; cambiando gruppo nel pannello, budget e spese ricorrenti restano aggiornati e i collegamenti interni restano nel gruppo. Sul mobile, la scheda iniziale usa i numeri di un solo gruppo, i trasferimenti interni mostrano lo stesso segno ovunque, e Android riprova un caricamento fallito invece di mostrare un elenco di gruppi vuoto e permette di filtrare movimenti e report per Senza busta."),
                "de" to listOf("Finanzen: Administratoren im Panel können Gruppen, in denen sie nicht Mitglied sind, wieder sehen und öffnen, um Mitglieder zu verwalten und verwaiste Gruppen zu retten; beim Gruppenwechsel im Panel bleiben Budgets und wiederkehrende Ausgaben aktuell und interne Links bleiben in der Gruppe. Auf Mobilgeräten nutzt die Startkarte die Zahlen einer Gruppe, interne Überweisungen zeigen überall dasselbe Vorzeichen, und Android versucht einen fehlgeschlagenen Ladevorgang erneut, statt eine leere Gruppenliste anzuzeigen, und kann Bewegungen und Berichte nach Ohne Umschlag filtern."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.23",
            date = "2026-12-17",
            notes = mapOf(
                "en" to listOf("Finances: opening the module now shows your groups first; choose a group to see its report, movements, budgets and recurring expenses, and use the bank account filter inside the group when it has more than one bank account."),
                "es" to listOf("Finanzas: al abrir el módulo ahora ves primero tus grupos; elige un grupo para ver su informe, movimientos, presupuestos y gastos recurrentes, y usa el filtro de cuenta bancaria dentro del grupo cuando tiene más de una cuenta bancaria."),
                "ca" to listOf("Finances: en obrir el mòdul ara veus primer els teus grups; tria un grup per veure'n l'informe, els moviments, els pressupostos i les despeses recurrents, i fes servir el filtre de compte bancari dins del grup quan té més d'un compte bancari."),
                "gl" to listOf("Finanzas: ao abrir o módulo agora ves primeiro os teus grupos; escolle un grupo para ver o seu informe, movementos, orzamentos e gastos recorrentes, e usa o filtro de conta bancaria dentro do grupo cando ten máis dunha conta bancaria."),
                "eu" to listOf("Finantzak: modulua irekitzean zure taldeak ikusten dituzu lehenengo; aukeratu talde bat haren txostena, mugimenduak, aurrekontuak eta gastu errepikatuak ikusteko, eta erabili banku-kontuaren iragazkia taldearen barruan banku-kontu bat baino gehiago daukanean."),
                "pt" to listOf("Finanças: ao abrir o módulo passa a ver primeiro os seus grupos; escolha um grupo para ver o seu relatório, movimentos, orçamentos e despesas recorrentes, e use o filtro de conta bancária dentro do grupo quando tem mais de uma conta bancária."),
                "fr" to listOf("Finances : à l'ouverture du module, vous voyez d'abord vos groupes ; choisissez un groupe pour voir son rapport, ses mouvements, ses budgets et ses dépenses récurrentes, et utilisez le filtre de compte bancaire dans le groupe lorsqu'il possède plusieurs comptes bancaires."),
                "it" to listOf("Finanze: all'apertura del modulo ora vedi prima i tuoi gruppi; scegli un gruppo per vedere il suo report, i movimenti, i budget e le spese ricorrenti, e usa il filtro del conto bancario nel gruppo quando ha più di un conto bancario."),
                "de" to listOf("Finanzen: Beim Öffnen des Moduls werden jetzt zuerst deine Gruppen angezeigt; wähle eine Gruppe, um ihren Bericht, ihre Bewegungen, Budgets und wiederkehrenden Ausgaben zu sehen, und nutze den Bankkontofilter innerhalb der Gruppe, wenn sie mehr als ein Bankkonto hat."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.22",
            date = "2026-12-17",
            notes = mapOf(
                "en" to listOf("Finances: missing statement reminder — each bank account can be switched on or off for a push notification when no import covers the previous month, sent to the group owner after the configured number of days."),
                "es" to listOf("Finanzas: recordatorio de extracto pendiente: cada cuenta bancaria se puede activar o desactivar para recibir un aviso cuando ninguna importación cubra el mes anterior, enviado al propietario del grupo pasados los días configurados."),
                "ca" to listOf("Finances: recordatori d'extracte pendent: cada compte bancari es pot activar o desactivar per rebre un avís quan cap importació no cobreixi el mes anterior, enviat al propietari del grup passats els dies configurats."),
                "gl" to listOf("Finanzas: recordatorio de extracto pendente: cada conta bancaria pódese activar ou desactivar para recibir un aviso cando ningunha importación cubra o mes anterior, enviado ao propietario do grupo pasados os días configurados."),
                "eu" to listOf("Finantzak: falta den estraktuaren abisua: banku-kontu bakoitza aktibatu edo desaktibatu daiteke aurreko hilabetea inportaziorik ez duenean estaltzen abisua jasotzeko, taldearen jabeari bidalia konfiguratutako egunak igaro ondoren."),
                "pt" to listOf("Finanças: lembrete de extrato em falta — cada conta bancária pode ser ativada ou desativada para receber um aviso quando nenhuma importação cobrir o mês anterior, enviado ao proprietário do grupo após os dias configurados."),
                "fr" to listOf("Finances : rappel de relevé manquant — chaque compte bancaire peut être activé ou désactivé pour recevoir une notification lorsqu'aucune importation ne couvre le mois précédent, envoyée au propriétaire du groupe après le nombre de jours configuré."),
                "it" to listOf("Finanze: promemoria estratto mancante — ogni conto bancario può essere attivato o disattivato per ricevere un avviso quando nessuna importazione copre il mese precedente, inviato al proprietario del gruppo dopo i giorni configurati."),
                "de" to listOf("Finanzen: Erinnerung an fehlenden Kontoauszug — jedes Bankkonto kann ein- oder ausgeschaltet werden, um eine Push-Benachrichtigung zu erhalten, wenn keine Importe den Vormonat abdecken; sie geht nach den eingestellten Tagen an den Gruppenbesitzer."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.21",
            date = "2026-12-17",
            notes = mapOf(
                "en" to listOf("Finances: recurring expenses and upcoming charges — confirm or silence the expenses detected from your confirmed movements (or marked recurring), with estimated monthly and annual cost, average and last amount, estimated next charge and a price-change notice; silenced expenses can be listed and restored."),
                "es" to listOf("Finanzas: gastos recurrentes y próximos cargos: confirma o silencia los gastos detectados a partir de tus movimientos confirmados (o marcados como recurrentes), con coste mensual y anual estimado, importe medio y último cargo, próxima fecha estimada y aviso de cambio de precio; los silenciados se pueden mostrar y restaurar."),
                "ca" to listOf("Finances: despeses recurrents i pròxims càrrecs: confirma o silencia les despeses detectades a partir dels teus moviments confirmats (o marcats com a recurrents), amb cost mensual i anual estimat, import mitjà i últim càrrec, pròxima data estimada i avís de canvi de preu; els silenciats es poden mostrar i restaurar."),
                "gl" to listOf("Finanzas: gastos recorrentes e próximos cargos: confirma ou silencia os gastos detectados a partir dos teus movementos confirmados (ou marcados como recorrentes), con custo mensual e anual estimado, importe medio e último cargo, próxima data estimada e aviso de cambio de prezo; os silenciados pódense mostrar e restaurar."),
                "eu" to listOf("Finantzak: gastu errepikatuak eta hurrengo karguak: berretsi edo isilarazi zure mugimendu berretsietatik (edo errepikakor gisa markatutakoetatik) detektatutako gastuak, hileko eta urteko kostu estimatuarekin, batez bestekoarekin, azken karguarekin, hurrengo data estimatuarekin eta prezio-aldaketaren oharrarekin; isilaraziak erakutsi eta leheneratu daitezke."),
                "pt" to listOf("Finanças: despesas recorrentes e próximos débitos — confirme ou silencie as despesas detetadas a partir dos seus movimentos confirmados (ou marcados como recorrentes), com custo mensal e anual estimado, montante médio e último débito, próxima data estimada e aviso de alteração de preço; os silenciados podem ser mostrados e restaurados."),
                "fr" to listOf("Finances : dépenses récurrentes et prochains prélèvements — confirmez ou masquez les dépenses détectées à partir de vos mouvements confirmés (ou marqués comme récurrents), avec coût mensuel et annuel estimé, montant moyen et dernier prélèvement, prochaine date estimée et alerte de changement de prix ; les dépenses masquées peuvent être affichées et restaurées."),
                "it" to listOf("Finanze: spese ricorrenti e prossimi addebiti — conferma o silenzia le spese rilevate dai tuoi movimenti confermati (o contrassegnati come ricorrenti), con costo mensile e annuale stimato, importo medio e ultimo addebito, prossima data stimata e avviso di variazione di prezzo; i silenziati si possono mostrare e ripristinare."),
                "de" to listOf("Finanzen: wiederkehrende Ausgaben und kommende Abbuchungen — bestätige oder schalte die aus deinen bestätigten Buchungen (oder als wiederkehrend markierten Buchungen) erkannten Ausgaben stumm, mit geschätzten Monats- und Jahreskosten, Durchschnitts- und letztem Betrag, geschätzter nächster Abbuchung und Preisänderungshinweis; stummgeschaltete Ausgaben lassen sich anzeigen und wiederherstellen."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.20",
            date = "2026-12-17",
            notes = mapOf(
                "en" to listOf("Finances: monthly budgets by category group — set a monthly amount, follow spent and remaining progress with warnings at 80 % and exceeded at 100 % on the report and home card, and see budget alerts when confirming an import pushes spending over a limit."),
                "es" to listOf("Finanzas: presupuestos mensuales por grupo de categorías: define un importe mensual, sigue el gasto y lo que queda con avisos al 80 % y superado al 100 % en el informe y la tarjeta de inicio, y consulta los avisos de presupuesto cuando al confirmar una importación el gasto supera un límite."),
                "ca" to listOf("Finances: pressupostos mensuals per grup de categories: defineix un import mensual, segueix la despesa i el que queda amb avisos al 80 % i superat al 100 % a l'informe i la targeta d'inici, i consulta els avisos de pressupost quan en confirmar una importació la despesa supera un límit."),
                "gl" to listOf("Finanzas: orzamentos mensuais por grupo de categorías: define un importe mensual, segue o gasto e o que queda con avisos ao 80 % e superado ao 100 % no informe e na tarxeta de inicio, e consulta os avisos de orzamento cando ao confirmar unha importación o gasto supera un límite."),
                "eu" to listOf("Finantzak: hileko aurrekontuak kategoria-taldeka: ezarri hileko zenbatekoa, jarraitu gastua eta geratzen dena ehuneko 80an abisuekin eta 100ean gaindituta txosteneko eta hasierako txartelean, eta ikusi aurrekontu-abisuak inportazio bat berrestean gastuak muga gainditzen duenean."),
                "pt" to listOf("Finanças: orçamentos mensais por grupo de categorias — defina um montante mensal, acompanhe o gasto e o restante com avisos aos 80 % e excedido aos 100 % no relatório e no cartão de início, e veja avisos de orçamento ao confirmar uma importação que leva o gasto acima de um limite."),
                "fr" to listOf("Finances : budgets mensuels par groupe de catégories — définissez un montant mensuel, suivez les dépenses et le restant avec des alertes à 80 % et dépassé à 100 % dans le rapport et la carte d'accueil, et consultez les alertes de budget lorsque la confirmation d'une importation dépasse une limite."),
                "it" to listOf("Finanze: budget mensili per gruppo di categorie — imposta un importo mensile, segui spese e rimanente con avvisi all'80 % e superato al 100 % nel report e nella scheda iniziale, e consulta gli avvisi di budget quando confermando un'importazione la spesa supera un limite."),
                "de" to listOf("Finanzen: Monatsbudgets pro Kategoriegruppe — lege einen Monatsbetrag fest, verfolge Ausgaben und Restbetrag mit Warnungen bei 80 % und Überschreitung bei 100 % im Bericht und auf der Startkarte, und sieh dir Budget-Warnungen an, wenn ein bestätigter Import eine Grenze überschreitet."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.19",
            date = "2026-12-17",
            notes = mapOf(
                "en" to listOf("Finances: bulk reclassification from the filtered movements list — preview the affected movements, choose a partial classification update, confirm with an audited decision per movement and optionally update the merchant's rule when all affected movements share one concept."),
                "es" to listOf("Finanzas: reclasificación en lote desde la lista filtrada de movimientos: previsualiza los movimientos afectados, elige un cambio parcial de clasificación, confirma con una decisión auditada por movimiento y actualiza opcionalmente la regla del comercio cuando todos los movimientos afectados comparten un concepto."),
                "ca" to listOf("Finances: reclassificació en lot des de la llista filtrada de moviments: previsualitza els moviments afectats, tria un canvi parcial de classificació, confirma amb una decisió auditada per moviment i actualitza opcionalment la regla del comerç quan tots els moviments afectats comparteixen un concepte."),
                "gl" to listOf("Finanzas: reclasificación en lote desde a lista filtrada de movementos: previsualiza os movementos afectados, escolle un cambio parcial de clasificación, confirma cunha decisión auditada por movemento e actualiza opcionalmente a regra do comercio cando todos os movementos afectados comparten un concepto."),
                "eu" to listOf("Finantzak: lote-birklasifikazioa iragazitako mugimendu-zerrendatik: aurrebista ikusi mugimendu kaltetuetaz, aukeratu klasifikazio-aldaketa partziala, berretsi mugimendu bakoitzeko auditatutako erabaki batekin eta aukeran eguneratu merkataritzaren araua mugimendu kaltetuek kontzeptu bera dutenean."),
                "pt" to listOf("Finanças: reclassificação em lote a partir da lista filtrada de movimentos — pré-visualize os movimentos afetados, escolha uma alteração parcial de classificação, confirme com uma decisão auditada por movimento e atualize opcionalmente a regra do comerciante quando todos os movimentos afetados partilharem um conceito."),
                "fr" to listOf("Finances : reclassification groupée depuis la liste filtrée des mouvements — prévisualisez les mouvements concernés, choisissez une modification partielle de classification, confirmez avec une décision auditée par mouvement et mettez éventuellement à jour la règle du commerçant lorsque tous les mouvements concernés partagent un concept."),
                "it" to listOf("Finanze: riclassificazione in blocco dalla lista filtrata dei movimenti — visualizza in anteprima i movimenti interessati, scegli una modifica parziale della classificazione, conferma con una decisione auditata per movimento e aggiorna facoltativamente la regola dell'esercente quando tutti i movimenti interessati condividono un concetto."),
                "de" to listOf("Finanzen: Sammel-Umklassifizierung aus der gefilterten Buchungsliste — betroffene Buchungen in der Vorschau prüfen, eine teilweise Klassifizierungsänderung wählen, mit einer geprüften Entscheidung pro Buchung bestätigen und optional die Händlerregel aktualisieren, wenn alle betroffenen Buchungen ein gemeinsames Konzept haben."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.18",
            date = "2026-12-17",
            notes = mapOf(
                "en" to listOf("Finances: statement import now hides movements that were already imported before the review and warns when the whole statement was already imported."),
                "es" to listOf("Finanzas: la importación de extractos ahora oculta los movimientos que ya estaban importados antes de la revisión y avisa cuando todo el extracto ya estaba importado."),
                "ca" to listOf("Finances: la importació d'extractes ara amaga els moviments que ja estaven importats abans de la revisió i avisa quan tot l'extracte ja estava importat."),
                "gl" to listOf("Finanzas: a importación de extractos agora oculta os movementos que xa estaban importados antes da revisión e avisa cando todo o extracto xa estaba importado."),
                "eu" to listOf("Finantzak: estraktoen inportazioak orain jada inportatuta zeuden mugimenduak ezkutatzen ditu berrikuspenaren aurretik, eta estrakto osoa jada inportatuta zegoela ohartarazten du."),
                "pt" to listOf("Finanças: a importação de extratos agora oculta os movimentos que já estavam importados antes da revisão e avisa quando todo o extrato já estava importado."),
                "fr" to listOf("Finances : l'import de relevés masque désormais les mouvements déjà importés avant la revue et avertit lorsque tout le relevé a déjà été importé."),
                "it" to listOf("Finanze: l'importazione degli estratti ora nasconde i movimenti già importati prima della revisione e avvisa quando l'intero estratto è già stato importato."),
                "de" to listOf("Finanzen: Der Kontoauszug-Import blendet bereits importierte Bewegungen vor der Prüfung aus und warnt, wenn der gesamte Auszug bereits importiert wurde."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.17",
            date = "2026-12-17",
            notes = mapOf(
                "en" to listOf("Finances: group owners can clear everything imported into a group (movements and import history) from Members after typing the exact group name; the group, members, bank accounts, envelopes and rules are kept."),
                "es" to listOf("Finanzas: los propietarios de un grupo pueden limpiar todo lo importado en un grupo (movimientos e historial de importaciones) desde Miembros tras escribir el nombre exacto del grupo; el grupo, los miembros, las cuentas bancarias, los sobres y las reglas se conservan."),
                "ca" to listOf("Finances: els propietaris d'un grup poden netejar tot el que s'ha importat en un grup (moviments i historial d'importacions) des de Membres després d'escriure el nom exacte del grup; el grup, els membres, els comptes bancaris, els sobres i les regles es conserven."),
                "gl" to listOf("Finanzas: os propietarios dun grupo poden limpar todo o importado nun grupo (movementos e historial de importacións) desde Membros tras escribir o nome exacto do grupo; o grupo, os membros, as contas bancarias, os sobres e as regras consérvanse."),
                "eu" to listOf("Finantzak: talde baten jabeek taldean inportatutako guztia (mugimenduak eta inportazio-historia) garbi dezakete Kideak ataletik, taldearen izen zehatza idatzi ondoren; taldea, kideak, banku-kontuak, gutun-azalak eta arauak gordetzen dira."),
                "pt" to listOf("Finanças: os proprietários de um grupo podem limpar tudo o que foi importado num grupo (movimentos e histórico de importações) em Membros depois de escrever o nome exato do grupo; o grupo, os membros, as contas bancárias, os envelopes e as regras são mantidos."),
                "fr" to listOf("Finances : les propriétaires d'un groupe peuvent effacer tout ce qui a été importé dans un groupe (mouvements et historique d'importation) depuis Membres après avoir saisi le nom exact du groupe ; le groupe, les membres, les comptes bancaires, les enveloppes et les règles sont conservés."),
                "it" to listOf("Finanze: i proprietari di un gruppo possono cancellare tutto ciò che è stato importato in un gruppo (movimenti e cronologia delle importazioni) da Membri dopo aver digitato il nome esatto del gruppo; il gruppo, i membri, i conti bancari, le buste e le regole vengono mantenuti."),
                "de" to listOf("Finanzen: Gruppeninhaber können in Mitglieder alles löschen, was in eine Gruppe importiert wurde (Bewegungen und Importhistorie), nachdem sie den exakten Gruppennamen eingetippt haben; Gruppe, Mitglieder, Bankkonten, Umschläge und Regeln bleiben erhalten."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.16",
            date = "2026-12-17",
            notes = mapOf(
                "en" to listOf("Finances: the report now includes a monthly evolution chart of personal spending stacked by category for the selected range (with a Last 12 months quick filter), honoring every filter, with a category legend and an accessible monthly breakdown."),
                "es" to listOf("Finanzas: el informe incluye ahora una gráfica de evolución mensual del gasto personal apilada por categoría para el rango seleccionado (con un atajo Últimos 12 meses), respeta todos los filtros, con leyenda de categorías y un desglose mensual accesible."),
                "ca" to listOf("Finances: l'informe inclou ara una gràfica d'evolució mensual de la despesa personal apilada per categoria per al rang seleccionat (amb un accés ràpid Últims 12 mesos), respecta tots els filtres, amb llegenda de categories i un desglossament mensual accessible."),
                "gl" to listOf("Finanzas: o informe inclúe agora unha gráfica de evolución mensual do gasto persoal apilada por categoría para o rango seleccionado (cun atallo Últimos 12 meses), respecta todos os filtros, con lenda de categorías e un desglose mensual accesible."),
                "eu" to listOf("Finantzak: txostenak orain gastu pertsonalaren hileko bilakaeraren grafikoa gehitzen du, kategoriaz pilatuta, hautatutako tarteari dagokiona (Azken 12 hilabeteak lasterbidearekin), iragazki guztiak errespetatzen ditu, kategoria-legenda eta hileko banaketa eskuragarriarekin."),
                "pt" to listOf("Finanças: o relatório inclui agora um gráfico de evolução mensal do gasto pessoal empilhado por categoria para o intervalo selecionado (com um atalho Últimos 12 meses), respeita todos os filtros, com legenda de categorias e uma desagregação mensal acessível."),
                "fr" to listOf("Finances : le rapport inclut désormais un graphique d'évolution mensuelle des dépenses personnelles empilées par catégorie pour la période sélectionnée (avec un raccourci 12 derniers mois), respecte tous les filtres, avec une légende de catégories et un détail mensuel accessible."),
                "it" to listOf("Finanze: il report include ora un grafico di evoluzione mensile della spesa personale impilata per categoria per l'intervallo selezionato (con una scorciatoia Ultimi 12 mesi), rispetta tutti i filtri, con legenda delle categorie e un dettaglio mensile accessibile."),
                "de" to listOf("Finanzen: Der Bericht enthält jetzt ein monatliches Verlaufsdiagramm der persönlichen Ausgaben, nach Kategorien gestapelt, für den gewählten Zeitraum (mit der Schnellauswahl Letzte 12 Monate); es berücksichtigt alle Filter, mit Kategorie-Legende und barrierefreier Monatsaufschlüsselung."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.15",
            date = "2026-12-17",
            notes = mapOf(
                "en" to listOf("Home: module tiles and widgets now show each module's own icon and branding colour, with the initial as fallback."),
                "es" to listOf("Inicio: las tarjetas de módulo y los widgets ahora muestran el icono y el color de marca de cada módulo, con la inicial como respaldo."),
                "ca" to listOf("Inici: les targetes de mòdul i els widgets ara mostren la icona i el color de marca de cada mòdul, amb la inicial com a alternativa."),
                "gl" to listOf("Inicio: as tarxetas de módulo e os widgets agora mostran a icona e a cor de marca de cada módulo, coa inicial como respaldo."),
                "eu" to listOf("Hasiera: modulu-txartelek eta widgetek orain modulu bakoitzaren ikurra eta marka-kolorea erakusten dute, hasierako letra ordezko gisa."),
                "pt" to listOf("Início: os cartões de módulo e os widgets agora mostram o ícone e a cor de marca de cada módulo, com a inicial como alternativa."),
                "fr" to listOf("Accueil : les cartes de module et les widgets affichent désormais l'icône et la couleur de marque de chaque module, avec l'initiale en secours."),
                "it" to listOf("Home: le schede dei moduli e i widget ora mostrano l'icona e il colore di marca di ogni modulo, con l'iniziale come alternativa."),
                "de" to listOf("Start: Modulkarten und Widgets zeigen jetzt das eigene Symbol und die Markenfarbe jedes Moduls, mit dem Anfangsbuchstaben als Ersatz."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.14",
            date = "2026-12-17",
            notes = mapOf(
                "en" to listOf("Finances: the report now orders categories by highest share, draws a progress bar for each category and subcategory, adds spending breakdowns by cost type, nature, recurrence and reimbursable, and explains what envelopes are."),
                "es" to listOf("Finanzas: el informe ahora ordena las categorías de mayor a menor porcentaje, dibuja una barra de progreso en cada categoría y subcategoría, añade desgloses por tipo de coste, naturaleza, recurrencia y reembolsable, y explica qué son los sobres."),
                "ca" to listOf("Finances: l'informe ara ordena les categories de més a menys percentatge, dibuixa una barra de progrés a cada categoria i subcategoria, afegeix desglossaments per tipus de cost, naturalesa, recurrència i reemborsable, i explica què són els sobres."),
                "gl" to listOf("Finanzas: o informe agora ordena as categorías de maior a menor porcentaxe, debuxa unha barra de progreso en cada categoría e subcategoría, engade desgloses por tipo de custo, natureza, recorrencia e reembolsable, e explica que son os sobres."),
                "eu" to listOf("Finantzak: txostenak orain kategoria ehunekorik handienetik txikenera ordenatzen ditu, kategoria eta azpikategoria bakoitzean aurrerapen-barra marrazten du, kostu-mota, izara, aldizkakotasuna eta ordaindu beharrekoaren araberako banaketak gehitzen ditu, eta gutun-azalak zer diren azaltzen du."),
                "pt" to listOf("Finanças: o relatório agora ordena as categorias da maior para a menor percentagem, desenha uma barra de progresso em cada categoria e subcategoria, acrescenta desagregações por tipo de custo, natureza, recorrência e reembolsável, e explica o que são os envelopes."),
                "fr" to listOf("Finances : le rapport classe désormais les catégories de la part la plus élevée à la plus faible, dessine une barre de progression pour chaque catégorie et sous-catégorie, ajoute des répartitions par type de coût, nature, récurrence et remboursable, et explique ce que sont les enveloppes."),
                "it" to listOf("Finanze: il report ora ordina le categorie dalla quota più alta alla più bassa, disegna una barra di avanzamento per ogni categoria e sottocategoria, aggiunge ripartizioni per tipo di costo, natura, ricorrenza e rimborsabile, e spiega cosa sono le buste."),
                "de" to listOf("Finanzen: Der Bericht ordnet Kategorien jetzt vom höchsten zum niedrigsten Anteil, zeichnet für jede Kategorie und Unterkategorie einen Fortschrittsbalken, ergänzt Ausgabenaufschlüsselungen nach Kostenart, Art, Wiederholung und Erstattungsfähigkeit und erklärt, was Umschläge sind."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.13",
            date = "2026-12-16",
            notes = mapOf(
                "en" to listOf("Finances: the import review now shows only the blocking rows in step 1, and the remaining rows to confirm in step 2."),
                "es" to listOf("Finanzas: la revisión de importación ahora muestra solo las filas bloqueantes en el paso 1 y el resto de filas a confirmar en el paso 2."),
                "ca" to listOf("Finances: la revisió d'importació ara mostra només les files blocants al pas 1 i la resta de files a confirmar al pas 2."),
                "gl" to listOf("Finanzas: a revisión da importación agora mostra só as filas bloqueantes no paso 1 e o resto de filas a confirmar no paso 2."),
                "eu" to listOf("Finantzak: inportazioaren berrikuspenak orain blokeatzaile diren errenkadak baino ez ditu erakusten 1. urratsean, eta gainerako errenkadak berresteko 2. urratsean."),
                "pt" to listOf("Finanças: a revisão da importação agora mostra apenas as linhas bloqueantes no passo 1 e as restantes linhas a confirmar no passo 2."),
                "fr" to listOf("Finances : la révision de l'import n'affiche désormais que les lignes bloquantes à l'étape 1 et les autres lignes à confirmer à l'étape 2."),
                "it" to listOf("Finanze: la revisione dell'importazione ora mostra solo le righe bloccanti al passaggio 1 e le righe rimanenti da confermare al passaggio 2."),
                "de" to listOf("Finanzen: Die Importprüfung zeigt jetzt in Schritt 1 nur die blockierenden Zeilen und in Schritt 2 die übrigen zu bestätigenden Zeilen."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.12",
            date = "2026-12-16",
            notes = mapOf(
                "en" to listOf("Finances: while a statement is being analyzed, the app now explains that AI is reading and classifying the movements, may take a minute or two, and keeps running if you lock the phone."),
                "es" to listOf("Finanzas: mientras se analiza un extracto, la app ahora explica que la IA está leyendo y clasificando los movimientos, que puede tardar un par de minutos y que seguirá en curso si bloqueas el móvil."),
                "ca" to listOf("Finances: mentre s'analitza un extracte, l'app ara explica que la IA està llegint i classificant els moviments, que pot tardar un parell de minuts i que continuarà en marxa si bloques el mòbil."),
                "gl" to listOf("Finanzas: mentres se analiza un extracto, a app agora explica que a IA está lendo e clasificando os movementos, que pode tardar un par de minutos e que seguirá en curso se bloqueas o teléfono."),
                "eu" to listOf("Finantzak: estrakora bat analizatzen ari den bitartean, app-ak orain azaltzen du IAk mugimenduak irakurtzen eta sailkatzen ari direla, minutu pare bat behar dezakeela eta telefonoa blokeatzean lanean jarraituko duela."),
                "pt" to listOf("Finanças: enquanto um extrato é analisado, a app explica agora que a IA está a ler e a classificar os movimentos, que pode demorar um par de minutos e que continua em curso se bloqueares o telemóvel."),
                "fr" to listOf("Finances : pendant l'analyse d'un relevé, l'application explique désormais que l'IA lit et classe les mouvements, que cela peut prendre une ou deux minutes et que l'analyse continue si vous verrouillez le téléphone."),
                "it" to listOf("Finanze: durante l'analisi di un estratto, l'app ora spiega che l'IA sta leggendo e classificando i movimenti, che può richiedere un paio di minuti e che continua in corso se blocchi il telefono."),
                "de" to listOf("Finanzen: Während ein Kontoauszug analysiert wird, erklärt die App jetzt, dass die KI die Bewegungen liest und klassifiziert, dass es ein bis zwei Minuten dauern kann und dass die Analyse weiterläuft, wenn du das Telefon sperrst."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.11",
            date = "2026-12-16",
            notes = mapOf(
                "en" to listOf("Finances: analyzing a statement now runs in a foreground service with a notification, so locking the phone or leaving the app does not interrupt the request."),
                "es" to listOf("Finanzas: analizar un extracto ahora se ejecuta en un servicio en primer plano con una notificación, así que bloquear el teléfono o salir de la app no interrumpe la solicitud."),
                "ca" to listOf("Finances: analitzar un extracte ara s'executa en un servei en primer pla amb una notificació, de manera que bloquejar el telèfon o sortir de l'app no interromp la sol·licitud."),
                "gl" to listOf("Finanzas: analizar un extracto agora execútase nun servizo en primeiro plano cunha notificación, así que bloquear o teléfono ou saír da app non interrompe a solicitude."),
                "eu" to listOf("Finantzak: estrakora bat aztertzea lehen planoan dagoen zerbitzu batean egiten da orain jakinarazpen batekin, beraz, telefonoa blokeatzeak edo app-a uzteak ez du eskaera eteten."),
                "pt" to listOf("Finanças: analisar um extrato agora é executado num serviço em primeiro plano com uma notificação, pelo que bloquear o telefone ou sair da app não interrompe o pedido."),
                "fr" to listOf("Finances : l'analyse d'un relevé s'exécute désormais dans un service au premier plan avec une notification, si bien que verrouiller le téléphone ou quitter l'application n'interrompt plus la requête."),
                "it" to listOf("Finanze: l'analisi di un estratto ora viene eseguita in un servizio in primo piano con una notifica, quindi bloccare il telefono o uscire dall'app non interrompe la richiesta."),
                "de" to listOf("Finanzen: Die Analyse eines Kontoauszugs läuft jetzt in einem Vordergrunddienst mit Benachrichtigung, sodass das Sperren des Telefons oder das Verlassen der App die Anfrage nicht abbricht."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.10",
            date = "2026-12-16",
            notes = mapOf(
                "en" to listOf("Finances: the import review now goes in two steps: resolve the blocking issues first, then confirm the import from a read-only summary."),
                "es" to listOf("Finanzas: la revisión de importación ahora va en dos pasos: primero resuelve los bloqueantes y después confirma la importación desde un resumen de solo lectura."),
                "ca" to listOf("Finances: la revisió d'importació ara va en dos passos: primer resol els blocants i després confirma la importació des d'un resum de només lectura."),
                "gl" to listOf("Finanzas: a revisión da importación agora vai en dous pasos: primeiro resolve os bloqueantes e despois confirma a importación desde un resumo de só lectura."),
                "eu" to listOf("Finantzak: inportazioaren berrikuspena orain bi urratsetan egiten da: lehenengoan blokeatzaileak konpondu, eta ondoren inportazioa berretsi irakurtzeko soilik den laburpen batetik."),
                "pt" to listOf("Finanças: a revisão da importação agora decorre em dois passos: resolve primeiro os bloqueios e depois confirma a importação a partir de um resumo só de leitura."),
                "fr" to listOf("Finances : la révision de l'import se fait désormais en deux étapes : résolvez d'abord les blocages, puis confirmez l'import depuis un récapitulatif en lecture seule."),
                "it" to listOf("Finanze: la revisione dell'importazione ora si svolge in due passaggi: risolvi prima i bloccanti e poi conferma l'importazione da un riepilogo di sola lettura."),
                "de" to listOf("Finanzen: Die Importprüfung erfolgt jetzt in zwei Schritten: zuerst die Blocker beheben und dann den Import aus einer schreibgeschützten Übersicht bestätigen."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.9",
            date = "2026-12-16",
            notes = mapOf(
                "en" to listOf("Finances: analyzing a long statement now keeps the connection alive and waits up to three minutes for the AI answer instead of reporting the instance as unreachable after a minute."),
                "es" to listOf("Finanzas: analizar un extracto largo ahora mantiene viva la conexión y espera hasta tres minutos la respuesta de la IA, en lugar de indicar que la instancia no está disponible al minuto."),
                "ca" to listOf("Finances: analitzar un extracte llarg ara manté viva la connexió i espera fins a tres minuts la resposta de la IA, en lloc d'indicar que la instància no està disponible al cap d'un minut."),
                "gl" to listOf("Finanzas: analizar un extracto longo agora mantén viva a conexión e espera ata tres minutos a resposta da IA, en lugar de indicar que a instancia non está dispoñible ao minuto."),
                "eu" to listOf("Finantzak: estrakora luze bat aztertzean konexioa bizirik mantentzen du orain eta hiru minutu arte itxaron egiten dio IAren erantzunari, minutu bat igaro eta instantzia ez dagoela esan beharrean."),
                "pt" to listOf("Finanças: analisar um extrato longo agora mantém a ligação viva e espera até três minutos pela resposta da IA, em vez de indicar que a instância não está disponível ao fim de um minuto."),
                "fr" to listOf("Finances : l'analyse d'un relevé long maintient désormais la connexion active et attend jusqu'à trois minutes la réponse de l'IA, au lieu d'indiquer que l'instance est indisponible au bout d'une minute."),
                "it" to listOf("Finanze: l'analisi di un estratto lungo ora mantiene viva la connessione e attende fino a tre minuti la risposta dell'IA, invece di segnalare che l'istanza non è raggiungibile dopo un minuto."),
                "de" to listOf("Finanzen: Die Analyse eines langen Kontoauszugs hält jetzt die Verbindung aktiv und wartet bis zu drei Minuten auf die KI-Antwort, statt nach einer Minute zu melden, dass die Instanz nicht erreichbar ist."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.8",
            date = "2026-12-16",
            notes = mapOf(
                "en" to listOf("Finances: analyzing a statement now keeps running when the phone is locked or the app goes to the background, and the review appears when it finishes."),
                "es" to listOf("Finanzas: analizar un extracto ahora sigue en marcha cuando se bloquea el teléfono o la app pasa a segundo plano, y la revisión aparece al terminar."),
                "ca" to listOf("Finances: analitzar l'extracte ara continua quan es bloqueja el telèfon o l'app passa a segon pla, i la revisió apareix en acabar."),
                "gl" to listOf("Finanzas: analizar un extracto agora segue en marcha cando se bloquea o teléfono ou a app pasa a segundo plano, e a revisión aparece ao rematar."),
                "eu" to listOf("Finantzak: estrakora aztertzen jarraitzen du orain telefonoa blokeatzean edo app-a atzeko planora pasatzean, eta berrikuspena amaitzean agertzen da."),
                "pt" to listOf("Finanças: analisar um extrato agora continua ao bloquear o telefone ou ao passar a app para segundo plano, e a revisão aparece quando termina."),
                "fr" to listOf("Finances : l'analyse d'un relevé continue désormais quand le téléphone est verrouillé ou que l'application passe en arrière-plan, et la révision s'affiche à la fin."),
                "it" to listOf("Finanze: l'analisi di un estratto ora continua quando il telefono viene bloccato o l'app va in secondo piano, e la revisione appare al termine."),
                "de" to listOf("Finanzen: Die Analyse eines Kontoauszugs läuft jetzt weiter, wenn das Telefon gesperrt wird oder die App in den Hintergrund wechselt, und die Prüfung erscheint nach dem Abschluss."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.7",
            date = "2026-12-16",
            notes = mapOf(
                "en" to listOf("The bottom bar now highlights Modules while a module is open, including after closing and reopening the app, instead of Home."),
                "es" to listOf("La barra inferior ahora marca Módulos mientras hay un módulo abierto, también al cerrar y volver a abrir la app, en lugar de Inicio."),
                "ca" to listOf("La barra inferior ara marca Mòduls mentre hi ha un mòdul obert, també en tancar i tornar a obrir l'app, en lloc d'Inici."),
                "gl" to listOf("A barra inferior agora marca Módulos mentres hai un módulo aberto, tamén ao pechar e volver abrir a app, en lugar de Inicio."),
                "eu" to listOf("Beheko barrak orain Moduluak markatzen ditu modulu bat irekita dagoen bitartean, app-a itxi eta berriro irekitzean ere, Hasieraren ordez."),
                "pt" to listOf("A barra inferior agora destaca Módulos enquanto há um módulo aberto, também ao fechar e reabrir a app, em vez de Início."),
                "fr" to listOf("La barre inférieure met désormais en évidence Modules tant qu'un module est ouvert, y compris après avoir fermé et rouvert l'application, au lieu d'Accueil."),
                "it" to listOf("La barra inferiore ora evidenzia Moduli mentre un modulo è aperto, anche dopo aver chiuso e riaperto l'app, invece di Home."),
                "de" to listOf("Die untere Leiste hebt jetzt Module hervor, solange ein Modul geöffnet ist, auch nach dem Schließen und erneuten Öffnen der App, statt Start."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.6",
            date = "2026-12-16",
            notes = mapOf(
                "en" to listOf("Finances: extracting a statement no longer reports the instance as unreachable while the AI is still reading it, and the button now reads Analyze statement."),
                "es" to listOf("Finanzas: extraer un extracto ya no muestra que la instancia no está disponible mientras la IA lo sigue leyendo, y el botón ahora dice Analizar extracto."),
                "ca" to listOf("Finances: extreure un extracte ja no indica que la instància no està disponible mentre la IA encara el llegeix, i el botó ara diu Analitza l'extracte."),
                "gl" to listOf("Finanzas: extraer un extracto xa non indica que a instancia non está dispoñible mentres a IA aínda o le, e o botón agora di Analizar extracto."),
                "eu" to listOf("Finantzak: estrakora bat ateratzean jada ez du adierazten instantzia ez dagoenik erabilgarri IA oraindik irakurtzen ari den bitartean, eta botoiak Aztertu estrakora dio orain."),
                "pt" to listOf("Finanças: extrair um extrato já não indica que a instância não está disponível enquanto a IA ainda o está a ler, e o botão agora diz Analisar o extrato."),
                "fr" to listOf("Finances : extraire un relevé n'indique plus que l'instance est indisponible pendant que l'IA le lit encore, et le bouton affiche désormais Analyser le relevé."),
                "it" to listOf("Finanze: estrarre un estratto non segnala più che l'istanza non è raggiungibile mentre l'IA lo sta ancora leggendo, e il pulsante ora recita Analizza l'estratto."),
                "de" to listOf("Finanzen: Beim Extrahieren eines Kontoauszugs wird die Instanz nicht mehr als nicht erreichbar gemeldet, während die KI ihn noch liest, und die Schaltfläche heißt jetzt Kontoauszug analysieren."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.5",
            date = "2026-12-15",
            notes = mapOf(
                "en" to listOf("Finances: group, bank account and institution names now capitalize the first letter of each word."),
                "es" to listOf("Finanzas: los nombres de grupo, cuenta bancaria y entidad ahora escriben la primera letra de cada palabra en mayúscula."),
                "ca" to listOf("Finances: els noms de grup, compte bancari i entitat ara escriuen la primera lletra de cada paraula en majúscula."),
                "gl" to listOf("Finanzas: os nomes de grupo, conta bancaria e entidade agora escriben a primeira letra de cada palabra en maiúscula."),
                "eu" to listOf("Finantzak: talde, banku-kontu eta erakunde izenek hitz bakoitzaren lehen letra maiuskulaz idazten dute orain."),
                "pt" to listOf("Finanças: os nomes de grupo, conta bancária e entidade agora escrevem a primeira letra de cada palavra em maiúscula."),
                "fr" to listOf("Finances : les noms de groupe, de compte bancaire et d'établissement écrivent désormais la première lettre de chaque mot en majuscule."),
                "it" to listOf("Finanze: i nomi di gruppo, conto bancario ed ente ora scrivono in maiuscolo la prima lettera di ogni parola."),
                "de" to listOf("Finanzen: Namen von Gruppen, Bankkonten und Instituten schreiben jetzt den ersten Buchstaben jedes Wortes groß."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.4",
            date = "2026-12-15",
            notes = mapOf(
                "en" to listOf("Finances: the shared space is now called group so it is not confused with the bank account.", "Finances: adding a bank account with the default type (Checking) now works again."),
                "es" to listOf("Finanzas: el espacio compartido pasa a llamarse grupo para no confundirlo con la cuenta bancaria.", "Finanzas: añadir una cuenta bancaria con el tipo predeterminado (Corriente) vuelve a funcionar."),
                "ca" to listOf("Finances: l'espai compartit passa a dir-se grup per no confondre'l amb el compte bancari.", "Finances: tornar a afegir un compte bancari amb el tipus predeterminat (Corrent) ja funciona."),
                "gl" to listOf("Finanzas: o espazo compartido pasa a chamarse grupo para non confundilo coa conta bancaria.", "Finanzas: engadir unha conta bancaria co tipo predeterminado (Corrente) volve funcionar."),
                "eu" to listOf("Finantzak: partekatutako gunea taldea deituko da aurrerantzean, banku-kontuarekin ez nahasteko.", "Finantzak: banku-kontu bat mota lehenetsiarekin (Korrontea) gehitzea berriro dabil."),
                "pt" to listOf("Finanças: o espaço partilhado passa a chamar-se grupo para não o confundir com a conta bancária.", "Finanças: adicionar uma conta bancária com o tipo predefinido (Corrente) volta a funcionar."),
                "fr" to listOf("Finances : l'espace partagé s'appelle désormais groupe pour ne pas le confondre avec le compte bancaire.", "Finances : ajouter un compte bancaire avec le type par défaut (Courant) fonctionne à nouveau."),
                "it" to listOf("Finanze: lo spazio condiviso ora si chiama gruppo per non confonderlo con il conto bancario.", "Finanze: aggiungere un conto bancario con il tipo predefinito (Corrente) funziona di nuovo."),
                "de" to listOf("Finanzen: Der gemeinsame Bereich heißt jetzt Gruppe, damit er nicht mit dem Bankkonto verwechselt wird.", "Finanzen: Das Hinzufügen eines Bankkontos mit dem Standardtyp (Girokonto) funktioniert wieder."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.3",
            date = "2026-12-15",
            notes = mapOf(
                "en" to listOf("Finances: create groups and bank accounts from the app, also while importing a statement. The global + button no longer shows Import."),
                "es" to listOf("Finanzas: crea grupos y cuentas bancarias desde la app, también al importar un extracto. El botón + global ya no muestra Importar."),
                "ca" to listOf("Finances: crea grups i comptes bancaris des de l'app, també en importar un extracte. El botó + global ja no mostra Importar."),
                "gl" to listOf("Finanzas: crea grupos e contas bancarias desde a app, tamén ao importar un extracto. O botón + global xa non mostra Importar."),
                "eu" to listOf("Finantzak: taldeak eta banku-kontuak sortu ditzakezu appetik, baita laburpen bat inportatzean ere. + botoi globalak ez du jada Inportatu erakusten."),
                "pt" to listOf("Finanças: cria grupos e contas bancárias a partir da app, também ao importar um extrato. O botão + global já não mostra Importar."),
                "fr" to listOf("Finances : créez des groupes et des comptes bancaires depuis l'application, y compris pendant l'import d'un relevé. Le bouton + global n'affiche plus Importer."),
                "it" to listOf("Finanze: crea gruppi e conti bancari dall'app, anche durante l'importazione di un estratto. Il pulsante + globale non mostra più Importa."),
                "de" to listOf("Finanzen: Erstelle Gruppen und Bankkonten in der App, auch beim Import eines Auszugs. Die globale +-Schaltfläche zeigt nicht mehr Importieren."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.2",
            date = "2026-12-15",
            notes = mapOf(
                "en" to listOf("OweNo: any active member of a group can now edit or delete its movements."),
                "es" to listOf("OweNo: cualquier miembro activo del grupo ya puede editar o eliminar sus movimientos."),
                "ca" to listOf("OweNo: qualsevol membre actiu del grup ja pot editar o eliminar els seus moviments."),
                "gl" to listOf("OweNo: calquera membro activo do grupo xa pode editar ou eliminar os seus movementos."),
                "eu" to listOf("OweNo: taldeko edozein kide aktibok taldeko mugimenduak editatu edo ezabatu ditzake orain."),
                "pt" to listOf("OweNo: qualquer membro ativo do grupo já pode editar ou eliminar os seus movimentos."),
                "fr" to listOf("OweNo : tout membre actif du groupe peut désormais modifier ou supprimer ses mouvements."),
                "it" to listOf("OweNo: qualsiasi membro attivo del gruppo può ora modificare o eliminare i suoi movimenti."),
                "de" to listOf("OweNo: Jedes aktive Gruppenmitglied kann jetzt die Bewegungen der Gruppe bearbeiten oder löschen."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.1",
            date = "2026-12-15",
            notes = mapOf(
                "en" to listOf("Finances: all 14 category groups now have their own distinct colour."),
                "es" to listOf("Finanzas: los 14 grupos de categorías tienen ahora su propio color distinto."),
                "ca" to listOf("Finances: els 14 grups de categories tenen ara el seu propi color diferent."),
                "gl" to listOf("Finanzas: os 14 grupos de categorías teñen agora a súa propia cor distinta."),
                "eu" to listOf("Finantzak: 14 kategoria-taldeek orain beren kolore bereizia dute."),
                "pt" to listOf("Finanças: os 14 grupos de categorias têm agora a sua própria cor distinta."),
                "fr" to listOf("Finances : les 14 groupes de catégories ont désormais chacun leur propre couleur."),
                "it" to listOf("Finanze: i 14 gruppi di categorie hanno ora ciascuno il proprio colore distinto."),
                "de" to listOf("Finanzen: Alle 14 Kategoriegruppen haben jetzt ihre eigene, eindeutige Farbe."),
            ),
        ),
        ChangelogEntry(
            version = "0.26.0",
            date = "2026-12-15",
            notes = mapOf(
                "en" to listOf("Finances: every category group and leaf now shows its colour and icon in pickers, movements and reports."),
                "es" to listOf("Finanzas: cada grupo y categoría muestra su color e icono en selectores, movimientos e informes."),
                "ca" to listOf("Finances: cada grup i categoria mostra el seu color i icona en selectors, moviments i informes."),
                "gl" to listOf("Finanzas: cada grupo e categoría mostra a súa cor e icona en selectores, movementos e informes."),
                "eu" to listOf("Finantzak: talde eta kategoria bakoitzak bere kolorea eta ikonoa erakusten ditu hautatzaile, mugimendu eta txostenetan."),
                "pt" to listOf("Finanças: cada grupo e categoria mostra a sua cor e ícone em seletores, movimentos e relatórios."),
                "fr" to listOf("Finances : chaque groupe et catégorie affiche sa couleur et son icône dans les sélecteurs, mouvements et rapports."),
                "it" to listOf("Finanze: ogni gruppo e categoria mostra colore e icona in selectori, movimenti e report."),
                "de" to listOf("Finanzen: Jede Gruppe und Kategorie zeigt ihre Farbe und ihr Symbol in Auswahlen, Buchungen und Berichten."),
            ),
        ),
        ChangelogEntry(
            version = "0.25.1",
            date = "2026-12-15",
            notes = mapOf(
                "en" to listOf("Finances: the module's internal key is now `finances`; no visible changes."),
                "es" to listOf("Finanzas: la clave interna del módulo ahora es `finances`; sin cambios visibles."),
                "ca" to listOf("Finances: la clau interna del mòdul ara és `finances`; sense canvis visibles."),
                "gl" to listOf("Finanzas: a clave interna do módulo agora é `finances`; sen cambios visibles."),
                "eu" to listOf("Finantzak: moduluaren barne-gakoa `finances` da orain; ez dago aldaketa ikusgarririk."),
                "pt" to listOf("Finanças: a chave interna do módulo agora é `finances`; sem alterações visíveis."),
                "fr" to listOf("Finances : la clé interne du module est désormais `finances` ; aucun changement visible."),
                "it" to listOf("Finanze: la chiave interna del modulo ora è `finances`; nessun cambiamento visibile."),
                "de" to listOf("Finanzen: Der interne Modulschlüssel heißt jetzt `finances`; keine sichtbaren Änderungen."),
            ),
        ),
        ChangelogEntry(
            version = "0.25.0",
            date = "2026-12-15",
            notes = mapOf(
                "en" to listOf(
                    "Finances reaches the app: groups and bank accounts, members with roles, statement import with its in-memory review, movements with filters and the yearly report.",
                    "The Finances home widget shows the month's spending and the latest imports.",
                ),
                "es" to listOf(
                    "Finanzas llega a la app: grupos y cuentas bancarias, miembros con roles, importación de extractos con su revisión en memoria, movimientos con filtros e informe anual.",
                    "El widget de portada de Finanzas muestra el gasto del mes y las últimas importaciones.",
                ),
                "ca" to listOf(
                    "Finances arriba a l'app: grups i comptes bancaris, membres amb rols, importació d'extractes amb la seva revisió en memòria, moviments amb filtres i informe anual.",
                    "El widget de portada de Finances mostra la despesa del mes i les últimes importacions.",
                ),
                "gl" to listOf(
                    "Finanzas chega á app: grupos e contas bancarias, membros con roles, importación de extractos coa súa revisión en memoria, movementos con filtros e informe anual.",
                    "O widget de portada de Finanzas mostra o gasto do mes e as últimas importacións.",
                ),
                "eu" to listOf(
                    "Finantzak aplikaziora iritsi da: taldeak eta banku-kontuak, kideak rolekin, konpainien inportazioa memoriako berrikuspenarekin, mugimenduak iragazkiekin eta urteko txostena.",
                    "Finantzen azaleko widgetak hilabeteko gastua eta azken inportazioak erakusten ditu.",
                ),
                "pt" to listOf(
                    "Finanças chega à app: grupos e contas bancárias, membros com papéis, importação de extratos com a revisão em memória, movimentos com filtros e relatório anual.",
                    "O widget de ecrã principal de Finanças mostra o gasto do mês e as últimas importações.",
                ),
                "fr" to listOf(
                    "Finances arrive dans l'application : groupes et comptes bancaires, membres avec rôles, import de relevés avec sa révision en mémoire, mouvements avec filtres et rapport annuel.",
                    "Le widget d'accueil de Finances montre les dépenses du mois et les derniers imports.",
                ),
                "it" to listOf(
                    "Finanze arriva nell'app: gruppi e conti bancari, membri con ruoli, importazione di estratti con revisione in memoria, movimenti con filtri e report annuale.",
                    "Il widget di home di Finanze mostra la spesa del mese e le ultime importazioni.",
                ),
                "de" to listOf(
                    "Finanzen kommt in die App: Gruppen und Bankkonten, Mitglieder mit Rollen, Auszugsimport mit Überprüfung im Speicher, Buchungen mit Filtern und Jahresbericht.",
                    "Das Finanzen-Widget zeigt die Ausgaben des Monats und die letzten Importe.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.24.5",
            date = "2026-12-10",
            notes = mapOf(
                "en" to listOf(
                    "Connections: review and disconnect your assistants from Settings, inside the app.",
                    "Tabs: the selected tab now highlights its label too.",
                ),
                "es" to listOf(
                    "Conexiones: revisa y desconecta tus asistentes desde Ajustes, dentro de la app.",
                    "Pestañas: la pestaña seleccionada ahora resalta también su texto.",
                ),
                "ca" to listOf(
                    "Connexions: revisa i desconnecta els teus assistents des dels Ajustos, dins de l'app.",
                    "Pestanyes: la pestanya seleccionada ara ressalta també el seu text.",
                ),
                "gl" to listOf(
                    "Conexións: revisa e desconecta os teus asistentes desde Axustes, dentro da app.",
                    "Lapelas: a lapela seleccionada agora resalta tamén o seu texto.",
                ),
                "eu" to listOf(
                    "Konexioak: berrikusi eta deskonektatu zure laguntzaileak Ezarpenetatik, apparen barruan.",
                    "Fitxak: hautatutako fitxak testua ere nabarmentzen du orain.",
                ),
                "pt" to listOf(
                    "Ligações: revê e desliga os teus assistentes a partir das Definições, dentro da app.",
                    "Separadores: o separador selecionado destaca agora também o texto.",
                ),
                "fr" to listOf(
                    "Connexions : vérifiez et déconnectez vos assistants depuis les réglages, dans l'app.",
                    "Onglets : l'onglet sélectionné met aussi son libellé en évidence.",
                ),
                "it" to listOf(
                    "Connessioni: rivedi e scollega i tuoi assistenti dalle Impostazioni, dentro l'app.",
                    "Schede: la scheda selezionata evidenzia ora anche il testo.",
                ),
                "de" to listOf(
                    "Verbindungen: Prüfe und trenne deine Assistenten in den Einstellungen, in der App.",
                    "Tabs: Der ausgewählte Tab hebt jetzt auch seine Beschriftung hervor.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.24.4",
            date = "2026-12-10",
            notes = mapOf(
                "en" to listOf(
                    "Session: the app no longer signs you out of a session that is still valid.",
                    "Tasks: the widget names the pending tasks that have no date instead of saying nothing is pending.",
                ),
                "es" to listOf(
                    "Sesión: la app ya no te echa de una sesión que sigue siendo válida.",
                    "Tareas: el widget nombra las tareas pendientes sin fecha en vez de decir que no hay nada pendiente.",
                ),
                "ca" to listOf(
                    "Sessió: l'app ja no et fa fora d'una sessió que continua sent válida.",
                    "Tasques: el widget anomena les tasques pendents sense data en lloc de dir que no n'hi ha cap.",
                ),
                "gl" to listOf(
                    "Sesión: a app xa non te bota dunha sesión que segue sendo válida.",
                    "Tarefas: o widget nomea as tarefas pendentes sen data en vez de dicir que non hai nada pendente.",
                ),
                "eu" to listOf(
                    "Saioa: appak jada ez zaitu indarrean dagoen saio batetik botatzen.",
                    "Zereginak: widgetak datarik ez duten zeregin pendienteak izendatzen ditu, ezer ez dagoela esan beharrean.",
                ),
                "pt" to listOf(
                    "Sessão: a app já não te expulsa de uma sessão que continua válida.",
                    "Tarefas: o widget nomeia as tarefas pendentes sem data em vez de dizer que não há nada pendente.",
                ),
                "fr" to listOf(
                    "Session : l'app ne vous déconnecte plus d'une session encore valide.",
                    "Tâches : le widget nomme les tâches en attente sans date au lieu d'annoncer qu'il n'y a rien en attente.",
                ),
                "it" to listOf(
                    "Sessione: l'app non ti disconnette più da una sessione ancora valida.",
                    "Attività: il widget elenca quelle in sospeso senza data invece di dire che non c'è nulla in sospeso.",
                ),
                "de" to listOf(
                    "Sitzung: Die App meldet dich nicht mehr aus einer Sitzung ab, die noch gültig ist.",
                    "Aufgaben: Das Widget nennt offene Aufgaben ohne Datum, statt „nichts offen“ zu sagen.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.24.3",
            date = "2026-12-09",
            notes = mapOf(
                "en" to listOf(
                    "Connections: Settings and Support now open the assistants you approved, where you can disconnect each one.",
                ),
                "es" to listOf(
                    "Conexiones: Ajustes y Soporte abren los asistentes que has autorizado, con un botón para desconectar cada uno.",
                ),
                "ca" to listOf(
                    "Connexions: Configuració i Suport obren els assistents que has autoritzat, amb un botó per desconnectar-ne cadascun.",
                ),
                "gl" to listOf(
                    "Conexións: Axustes e Soporte abren os asistentes que autorizaches, cun botón para desconectar cada un.",
                ),
                "eu" to listOf(
                    "Konexioak: Ezarpenek eta Laguntzak baimendu dituzun laguntzaileak irekitzen dituzte, bakoitza deskonektatzeko botoiarekin.",
                ),
                "pt" to listOf(
                    "Ligações: Definições e Suporte abrem os assistentes que autorizaste, com um botão para desligar cada um.",
                ),
                "fr" to listOf(
                    "Connexions : Paramètres et Assistance ouvrent les assistants que vous avez autorisés, avec un bouton pour déconnecter chacun.",
                ),
                "it" to listOf(
                    "Connessioni: Impostazioni e Assistenza aprono gli assistenti che hai autorizzato, con un pulsante per disconnetterli.",
                ),
                "de" to listOf(
                    "Verbindungen: Einstellungen und Support öffnen die Assistenten, die du autorisiert hast, mit einem Knopf zum Trennen.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.24.2",
            date = "2026-12-09",
            notes = mapOf(
                "en" to listOf(
                    "Support reaches the app: Settings → Support opens the AI integration page and the frequently asked questions of your instance, in the browser.",
                ),
                "es" to listOf(
                    "El soporte llega a la app: Ajustes → Soporte abre en el navegador la página de integración con IA y las preguntas frecuentes de tu instancia.",
                ),
                "ca" to listOf(
                    "El suport arriba a l'app: Configuració → Suport obre al navegador la pàgina d'integració amb IA i les preguntes freqüents de la teva instància.",
                ),
                "gl" to listOf(
                    "O soporte chega á app: Axustes → Soporte abre no navegador a páxina de integración con IA e as preguntas frecuentes da túa instancia.",
                ),
                "eu" to listOf(
                    "Laguntza appera iristen da: Ezarpenak → Laguntza atalean zure instantziako IA integrazioaren orria eta ohiko galderak irekitzen dira nabigatzailean.",
                ),
                "pt" to listOf(
                    "O suporte chega à app: Definições → Suporte abre no navegador a página de integração com IA e as perguntas frequentes da tua instância.",
                ),
                "fr" to listOf(
                    "L'assistance arrive dans l'app : Paramètres → Assistance ouvre dans le navigateur la page d'intégration IA et les questions fréquentes de votre instance.",
                ),
                "it" to listOf(
                    "L'assistenza arriva nell'app: Impostazioni → Assistenza apre nel browser la pagina di integrazione IA e le domande frequenti della tua istanza.",
                ),
                "de" to listOf(
                    "Support kommt in die App: Einstellungen → Support öffnet im Browser die KI-Integrationsseite und die häufigen Fragen deiner Instanz.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.24.1",
            date = "2026-12-07",
            notes = mapOf(
                "en" to listOf(
                    "Profile and member avatars now show up to two initials.",
                    "“Open the app” on the website now opens the installed app: the link carries the host Android resolves, not a bare scheme.",
                ),
                "es" to listOf(
                    "Los avatares de perfil y de miembros muestran ahora hasta dos iniciales.",
                    "«Abrir la app» desde la web ya abre la app instalada: el enlace lleva el host que el sistema resuelve, no un esquema suelto.",
                ),
                "ca" to listOf(
                    "Els avatars de perfil i de membres mostren ara fins a dues inicials.",
                    "«Obre l'app» des de la web ja obre l'app instal·lada: l'enllaç porta l'amfitrió que el sistema resol, no un esquema solt.",
                ),
                "gl" to listOf(
                    "Os avatares de perfil e de membros mostran agora ata dúas iniciais.",
                    "«Abrir a app» desde a web xa abre a app instalada: a ligazón leva o host que o sistema resolve, non un esquema solto.",
                ),
                "eu" to listOf(
                    "Profilaren eta kideen avatarrek orain bi hasierako letra arte erakusten dituzte.",
                    "«Ireki appa» webetik jada irekitzen du instalatutako appa: estekak sistemak ebazten duen ostalaria darama, eskema soil bat ez.",
                ),
                "pt" to listOf(
                    "Os avatares de perfil e de membros mostram agora até duas iniciais.",
                    "«Abrir a app» a partir do site já abre a app instalada: a ligação leva o host que o sistema resolve, não um esquema solto.",
                ),
                "fr" to listOf(
                    "Les avatars de profil et de membres affichent désormais jusqu'à deux initiales.",
                    "« Ouvrir l'app » depuis le site ouvre désormais l'application installée : le lien porte l'hôte que le système résout, pas un schéma nu.",
                ),
                "it" to listOf(
                    "Gli avatar del profilo e dei membri mostrano ora fino a due iniziali.",
                    "«Apri l'app» dal sito ora apre l'app installata: il link porta l'host che il sistema risolve, non uno schema nudo.",
                ),
                "de" to listOf(
                    "Profil- und Mitglieder-Avatare zeigen jetzt bis zu zwei Initialen.",
                    "„App öffnen“ auf der Website öffnet jetzt die installierte App: Der Link trägt den Host, den das System auflöst, nicht nur ein Schema.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.24.0",
            date = "2026-12-06",
            notes = mapOf(
                "en" to listOf(
                    "Administration reaches the app: admins and super admins manage people and roles, invitations, modules, accesses and categories, API keys, backups, instance settings and join requests without leaving the phone.",
                    "Modules now show their own logo.",
                ),
                "es" to listOf(
                    "La administración llega a la app: admin y superadmin gestionan personas y roles, invitaciones, módulos, accesos y categorías, claves API, copias, ajustes de la instancia y peticiones sin salir del móvil.",
                    "Los módulos muestran ya su propio logo.",
                ),
                "ca" to listOf(
                    "L'administració arriba a l'app: admin i superadmin gestionen persones i rols, invitacions, mòduls, accessos i categories, claus API, còpies, ajustos de la instància i peticions sense sortir del mòbil.",
                    "Els mòduls ja mostren el seu propi logotip.",
                ),
                "gl" to listOf(
                    "A administración chega á app: admin e superadmin xestionan persoas e roles, invitacións, módulos, accesos e categorías, claves API, copias, axustes da instancia e peticións sen saír do móbil.",
                    "Os módulos xa mostran o seu propio logotipo.",
                ),
                "eu" to listOf(
                    "Administrazioa aplikaziora iritsi da: admin eta superadmin erabiltzaileek pertsonak eta rolak, gonbidapenak, moduluak, sarbideak eta kategoriak, API giltzak, kopiaak, instantziaren ezarpenak eta eskaerak kudeatzen dituzte mugikorretik atera gabe.",
                    "Moduluek beren logoa erakusten dute orain.",
                ),
                "pt" to listOf(
                    "A administração chega à app: admin e superadmin gerem pessoas e papéis, convites, módulos, acessos e categorias, chaves API, cópias, definições da instância e pedidos sem sair do telemóvel.",
                    "Os módulos já mostram o seu próprio logótipo.",
                ),
                "fr" to listOf(
                    "L'administration arrive dans l'application : les admins et superadmins gèrent les personnes et les rôles, les invitations, les modules, les accès et les catégories, les clés API, les sauvegardes, les réglages de l'instance et les demandes sans quitter le téléphone.",
                    "Les modules affichent désormais leur propre logo.",
                ),
                "it" to listOf(
                    "L'amministrazione arriva nell'app: admin e superadmin gestiscono persone e ruoli, inviti, moduli, accessi e categorie, chiavi API, copie, impostazioni dell'istanza e richieste senza uscire dallo smartphone.",
                    "I moduli ora mostrano il proprio logo.",
                ),
                "de" to listOf(
                    "Die Verwaltung kommt in die App: Admins und Superadmins verwalten Personen und Rollen, Einladungen, Module, Zugriffe und Kategorien, API-Schlüssel, Backups, Instanz-Einstellungen und Anfragen, ohne das Handy zu verlassen.",
                    "Die Module zeigen jetzt ihr eigenes Logo.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.23.1",
            date = "2026-12-04",
            notes = mapOf(
                "es" to listOf(
                    "«Grupo» pasa a llamarse «lista» en toda la app: la portada, los ajustes y el panel hablan de listas.",
                    "Fuera la carpeta personal: una cuenta nueva empieza sin listas y crea las que necesite. Las que ya tenías siguen como listas normales, con sus tareas, y se pueden compartir, poner power o borrar desde el primer día.",
                ),
                "en" to listOf(
                    "“Group” is now “list” everywhere: the front door, the settings and the panel speak of lists.",
                    "The personal folder is gone: a new account starts with no lists and creates the ones it needs. The ones you already had stay as normal lists with their tasks, and can be shared, powered or deleted from day one.",
                ),
                "ca" to listOf(
                    "«Grup» passa a dir-se «llista» a tota l'aplicació: la portada, els ajustos i el panell parlen de llistes.",
                    "Fora la carpeta personal: un compte nou comença sense llistes i crea les que necessiti. Les que ja tenies es queden com a llistes normals, amb les seves tasques, i es poden compartir, posar power o esborrar des del primer dia.",
                ),
                "gl" to listOf(
                    "«Grupo» pasa a chamarse «lista» en toda a aplicación: a portada, os axustes e o panel falan de listas.",
                    "Fóra a carpeta persoal: unha conta nova comeza sen listas e crea as que necesite. As que xa tiñas quedan como listas normais, coas súas tarefas, e pódense compartir, poñer power ou borrar desde o primeiro día.",
                ),
                "eu" to listOf(
                    "«Taldea» hemendik aurrera «zerrenda» da aplikazio osoan: azala, ezarpenak eta panela zerrendez mintzatzen dira.",
                    "Karpeta pertsonala desagertu da: kontu berri bat zerrendarik gabe hasi eta behar dituenak sortzen ditu. Lehen zenituenak zerrenda arrunt gisa geratzen dira, beren zereginekin, eta lehen egunetik partekatu, power jarri edo ezabatu daitezke.",
                ),
                "pt" to listOf(
                    "«Grupo» passa a chamar-se «lista» em toda a aplicação: a portada, as definições e o painel falam de listas.",
                    "Acabou a pasta pessoal: uma conta nova começa sem listas e cria as que precisar. As que já tinhas ficam como listas normais, com as suas tarefas, e podem ser partilhadas, receber power ou apagadas desde o primeiro dia.",
                ),
                "fr" to listOf(
                    "« Groupe » devient « liste » dans toute l'application : l'accueil, les réglages et le panneau parlent de listes.",
                    "Le dossier personnel disparaît : un nouveau compte démarre sans liste et crée celles dont il a besoin. Celles que vous aviez déjà restent des listes normales, avec leurs tâches, et peuvent être partagées, dotées du power ou supprimées dès le premier jour.",
                ),
                "it" to listOf(
                    "«Gruppo» diventa «lista» in tutta l'app: la schermata iniziale, le impostazioni e il pannello parlano di liste.",
                    "La cartella personale non c'è più: un account nuovo parte senza liste e crea quelle che gli servono. Quelle che avevi già restano liste normali, con le loro attività, e si possono condividere, mettere power o eliminare dal primo giorno.",
                ),
                "de" to listOf(
                    "„Gruppe“ heißt jetzt „Liste“ in der ganzen App: Startseite, Einstellungen und Panel sprechen von Listen.",
                    "Der persönliche Ordner ist weg: Ein neues Konto startet ohne Listen und legt die an, die es braucht. Deine bisherigen bleiben normale Listen mit ihren Aufgaben und lassen sich vom ersten Tag an teilen, mit Power versehen oder löschen.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.23.0",
            date = "2026-11-29",
            notes = mapOf(
                "es" to listOf(
                    "NotNow separa la planificación del vencimiento: una tarea puntual puede llevar el día en que quieres hacerla y el día límite, cada uno con su hora.",
                    "La lista ordena por lo planificado y luego por lo que vence, y el filtro «Planificadas» deja solo las que tienen día.",
                    "A la hora planificada llega un aviso, y la tarjeta se pinta vencida en cuanto pasa el vencimiento, no al día siguiente.",
                ),
                "en" to listOf(
                    "NotNow separates planning from deadlines: a one-off task can carry the day you want to do it and the day it is due, each with its own time.",
                    "The list orders by what is planned and then by what is due, and the “Planned” filter keeps only the tasks with a day.",
                    "A notice arrives at the planned time, and the card turns overdue the moment the deadline passes, not the next day.",
                ),
                "ca" to listOf(
                    "NotNow separa la planificació del venciment: una tasca puntual pot portar el dia en què vols fer-la i el dia límit, cadascun amb la seva hora.",
                    "La llista ordena pel que està planificat i després pel que venç, i el filtre «Planificades» deixa només les que tenen dia.",
                    "A l'hora planificada arriba un avís, i la targeta es pinta vençuda quan passa el venciment, no l'endemà.",
                ),
                "gl" to listOf(
                    "NotNow separa a planificación do vencement: unha tarefa puntual pode levar o día en que queres facela e o día límite, cada un coa súa hora.",
                    "A lista ordena polo planificado e despois polo que vence, e o filtro «Planificadas» deixa só as que teñen día.",
                    "Á hora planificada chega un aviso, e a tarxeta píntase vencida en canto pasa o vencemento, non ao día seguinte.",
                ),
                "eu" to listOf(
                    "NotNowek planifikazioa eta iraungitzea bereizi ditu: zeregin puntual batek egin nahi duzun eguna eta mugaeguna eraman ditzake, bakoitza bere orduarekin.",
                    "Zerrendak planifikatutakoaren arabera eta gero iraungitzearen arabera ordenatzen du, eta «Planifikatuak» iragazkiak eguna dutenak soilik uzten ditu.",
                    "Ordu planifikatuan abisu bat iristen da, eta txartela iraungita margotzen da epea pasatzen den unean, ez hurrengo egunean.",
                ),
                "pt" to listOf(
                    "O NotNow separa o planeamento do vencimento: uma tarefa pontual pode levar o dia em que queres fazê-la e o dia limite, cada um com a sua hora.",
                    "A lista ordena pelo que está planeado e depois pelo que vence, e o filtro «Planeadas» deixa só as que têm dia.",
                    "À hora planeada chega um aviso, e o cartão fica vencido assim que passa o vencimento, não no dia seguinte.",
                ),
                "fr" to listOf(
                    "NotNow sépare la planification de l'échéance : une tâche ponctuelle peut porter le jour où vous voulez la faire et le jour limite, chacun avec son heure.",
                    "La liste trie par ce qui est planifié puis par ce qui est dû, et le filtre « Planifiées » ne garde que les tâches avec un jour.",
                    "Une notification arrive à l'heure planifiée, et la carte passe en retard dès que l'échéance est dépassée, pas le lendemain.",
                ),
                "it" to listOf(
                    "NotNow separa la pianificazione dalla scadenza: un'attività puntuale può portare il giorno in cui vuoi farla e il giorno limite, ciascuno con la sua ora.",
                    "La lista ordina per ciò che è pianificato e poi per ciò che scade, e il filtro «Pianificate» lascia solo quelle con un giorno.",
                    "All'ora pianificata arriva un avviso, e la scheda diventa scaduta appena passa la scadenza, non il giorno dopo.",
                ),
                "de" to listOf(
                    "NotNow trennt Planung und Frist: Eine einmalige Aufgabe kann den Tag tragen, an dem du sie machen willst, und den Fälligkeitstag, jeweils mit Uhrzeit.",
                    "Die Liste sortiert nach der Planung und dann nach der Frist, und der Filter „Geplant“ zeigt nur die mit einem Tag.",
                    "Zur geplanten Zeit kommt ein Hinweis, und die Karte wird überfällig, sobald die Frist vorbei ist, nicht erst am nächsten Tag.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.22.4",
            date = "2026-12-02",
            notes = mapOf(
                "es" to listOf(
                    "Corregido el cierre de sesión al volver a la app: si el sistema había cerrado el proceso mientras estaba en segundo plano, al recuperarla se restaura la sesión guardada en vez de pedirte entrar como si se hubiera revocado.",
                ),
                "en" to listOf(
                    "Fixed being signed out when coming back to the app: if the system had closed the process while it was in the background, the saved session is restored instead of asking you to sign in as if it had been revoked.",
                ),
                "ca" to listOf(
                    "Corregit el tancament de sessió en tornar a l'aplicació: si el sistema havia tancat el procés mentre era en segon pla, en recuperar-la es restaura la sessió desada en lloc de demanar-te entrar com si s'hagués revocat.",
                ),
                "gl" to listOf(
                    "Corrixido o peche de sesión ao volver á aplicación: se o sistema pechara o proceso mentres estaba en segundo plano, ao recuperala restáurase a sesión gardada en vez de pedirche entrar coma se se revocase.",
                ),
                "eu" to listOf(
                    "Zuzenduta aplikaziora itzultzean saioa ixtea: sistemak prozesua bigarren planoan zegoela itxi bazuen, berreskuratzean gordetako saioa berrezartzen da, baliogabetu balitz bezala sartzeko eskatzen dizun ordez.",
                ),
                "pt" to listOf(
                    "Corrigido o fecho da sessão ao voltar à aplicação: se o sistema tivesse fechado o processo enquanto estava em segundo plano, ao recuperá-la restaura-se a sessão guardada em vez de pedir para entrar como se tivesse sido revogada.",
                ),
                "fr" to listOf(
                    "Correction de la déconnexion au retour dans l'application : si le système avait fermé le processus en arrière-plan, la session enregistrée est restaurée au lieu de vous demander de vous reconnecter comme si elle avait été révoquée.",
                ),
                "it" to listOf(
                    "Corretto il logout al ritorno nell'app: se il sistema aveva chiuso il processo in background, al ripristino viene recuperata la sessione salvata invece di chiederti di accedere come se fosse stata revocata.",
                ),
                "de" to listOf(
                    "Behoben: Beim Zurückkehren in die App wurde man abgemeldet. Hatte das System den Prozess im Hintergrund beendet, wird die gespeicherte Sitzung jetzt wiederhergestellt, statt nach der Anmeldung zu fragen, als wäre sie widerrufen worden.",
                ),
            ),
        ),

        ChangelogEntry(
            version = "0.22.3",
            date = "2026-11-28",
            notes = mapOf(
                "es" to listOf(
                    "El propietario de un grupo ya puede añadir participantes buscándolos por su nombre, sin ser administrador de la instancia.",
                    "Un aviso de NotNow ahora abre el grupo al que se refiere, también con la app cerrada.",
                    "La pantalla del grupo tiene filtro por categoría y por «mías».",
                ),
                "en" to listOf(
                    "A group owner can now add participants by searching their name, without being an instance administrator.",
                    "A NotNow notification now opens the group it refers to, even with the app closed.",
                    "The group screen filters by category and by “mine”.",
                ),
                "ca" to listOf(
                    "El propietari d'un grup ja pot afegir participants cercant-los pel nom, sense ser administrador de la instància.",
                    "Un avís de NotNow ara obre el grup al qual es refereix, també amb l'aplicació tancada.",
                    "La pantalla del grup té filtre per categoria i per «meves».",
                ),
                "gl" to listOf(
                    "O propietario dun grupo xa pode engadir participantes buscándoos polo nome, sen ser administrador da instancia.",
                    "Un aviso de NotNow agora abre o grupo ao que se refire, tamén coa aplicación pechada.",
                    "A pantalla do grupo ten filtro por categoría e por «miñas».",
                ),
                "eu" to listOf(
                    "Talde baten jabeak partaideak gehitu ditzake orain izenaren arabera bilatuta, instantziako administratzailea izan gabe.",
                    "NotNowren abisu batek erreferentziako taldea irekitzen du orain, aplikazioa itxita egonda ere.",
                    "Taldearen pantailak kategoriaren eta «nireak» araberako iragazkia du.",
                ),
                "pt" to listOf(
                    "O proprietário de um grupo já pode adicionar participantes procurando pelo nome, sem ser administrador da instância.",
                    "Um aviso de NotNow agora abre o grupo a que se refere, também com a aplicação fechada.",
                    "O ecrã do grupo tem filtro por categoria e por «minhas».",
                ),
                "fr" to listOf(
                    "Le propriétaire d'un groupe peut désormais ajouter des participants en recherchant leur nom, sans être administrateur de l'instance.",
                    "Une notification NotNow ouvre désormais le groupe concerné, même application fermée.",
                    "L'écran du groupe filtre par catégorie et par « les miennes ».",
                ),
                "it" to listOf(
                    "Il proprietario di un gruppo può ora aggiungere partecipanti cercandoli per nome, senza essere amministratore dell'istanza.",
                    "Una notifica di NotNow ora apre il gruppo a cui si riferisce, anche con l'app chiusa.",
                    "La schermata del gruppo filtra per categoria e per «mie».",
                ),
                "de" to listOf(
                    "Der Eigentümer einer Gruppe kann jetzt Teilnehmer hinzufügen, indem er nach ihrem Namen sucht, ohne Instanzadministrator zu sein.",
                    "Eine NotNow-Benachrichtigung öffnet jetzt die zugehörige Gruppe, auch bei geschlossener App.",
                    "Die Gruppenansicht filtert nach Kategorie und nach „meine“.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.22.2",
            date = "2026-11-28",
            notes = mapOf(
                "es" to listOf(
                    "La sesión ya no se cierra sola: la app renueva el acceso una sola vez y solo cuando toca, para que el servidor no la tome por un token robado.",
                ),
                "en" to listOf(
                    "The session no longer signs itself out: the app renews access once, and only when it has to, so the server never mistakes it for a stolen token.",
                ),
                "ca" to listOf(
                    "La sessió ja no es tanca sola: l'aplicació renova l'accés una sola vegada i només quan cal, perquè el servidor no la prengui per un testimoni robat.",
                ),
                "gl" to listOf(
                    "A sesión xa non se pecha soa: a app renova o acceso unha soa vez e só cando fai falta, para que o servidor non a tome por un token roubado.",
                ),
                "eu" to listOf(
                    "Saioa ez da bakarrik ixten: aplikazioak sarbidea behin bakarrik berritzen du, behar denean soilik, zerbitzariak lapurtutako token bat ez dezan uste.",
                ),
                "pt" to listOf(
                    "A sessão já não se fecha sozinha: a app renova o acesso uma só vez e apenas quando é preciso, para o servidor não a tomar por um token roubado.",
                ),
                "fr" to listOf(
                    "La session ne se déconnecte plus toute seule : l'application renouvelle l'accès une seule fois, et seulement quand il le faut, pour que le serveur ne la prenne pas pour un jeton volé.",
                ),
                "it" to listOf(
                    "La sessione non si chiude più da sola: l'app rinnova l'accesso una sola volta e solo quando serve, così il server non la scambia per un token rubato.",
                ),
                "de" to listOf(
                    "Die Sitzung meldet sich nicht mehr von selbst ab: Die App erneuert den Zugriff nur einmal und nur wenn nötig, damit der Server ihn nicht für ein gestohlenes Token hält.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.22.1",
            date = "2026-11-28",
            notes = mapOf(
                "es" to listOf(
                    "Al añadir un gasto el pagador ya viene elegido: quien lo añade. Y al registrar un pago, paga quien lo registra y cobra la primera persona del grupo que no eres tú.",
                    "Los selectores de persona muestran el correo bajo el nombre, para distinguir dos usuarios que se llamen igual.",
                ),
                "en" to listOf(
                    "When you add an expense the payer is already set: whoever adds it. And when you register a payment, whoever registers it pays and the first person in the group who is not you receives.",
                    "People pickers show the account email under each name, so two users with the same name can be told apart.",
                ),
                "ca" to listOf(
                    "En afegir una despesa el pagador ja ve triat: qui l'afegeix. I en registrar un pagament, paga qui el registra i cobra la primera persona del grup que no ets tu.",
                    "Els selectors de persona mostren el correu sota el nom, per distingir dos usuaris que es diguin igual.",
                ),
                "gl" to listOf(
                    "Ao engadir un gasto o pagador xa vén elixido: quen o engade. E ao rexistrar un pago, paga quen o rexistra e cobra a primeira persoa do grupo que non es ti.",
                    "Os selectores de persoa amosan o correo baixo o nome, para distinguir dous usuarios que se chamen igual.",
                ),
                "eu" to listOf(
                    "Gastu bat gehitzean ordaintzailea hautatuta dator: gastua gehitzen duena. Eta pago bat erregistratzean, erregistratzen duenak ordaintzen du eta zu ez zaren taldeko lehen pertsonak kobratzen du.",
                    "Pertsona-hautatzaileek posta elektronikoa erakusten dute izenaren azpian, izen bera duten bi erabiltzaile bereizteko.",
                ),
                "pt" to listOf(
                    "Ao adicionar uma despesa o pagador já vem escolhido: quem a adiciona. E ao registar um pagamento, paga quem o regista e recebe a primeira pessoa do grupo que não és tu.",
                    "Os seletores de pessoa mostram o email sob o nome, para distinguir dois utilizadores com o mesmo nome.",
                ),
                "fr" to listOf(
                    "En ajoutant une dépense, le payeur est déjà choisi : celui qui l'ajoute. Et pour un paiement enregistré, paie celui qui l'enregistre et la première personne du groupe qui n'est pas vous le reçoit.",
                    "Les sélecteurs de personne affichent l'e-mail sous le nom, pour distinguer deux utilisateurs qui portent le même nom.",
                ),
                "it" to listOf(
                    "Quando aggiungi una spesa il pagatore è già scelto: chi la aggiunge. E quando registri un pagamento, paga chi lo registra e incassa la prima persona del gruppo che non sei tu.",
                    "I selettori di persona mostrano l'email sotto il nome, per distinguere due utenti con lo stesso nome.",
                ),
                "de" to listOf(
                    "Beim Hinzufügen einer Ausgabe ist der Zahler schon gesetzt: wer sie hinzufügt. Und bei einer erfassten Zahlung zahlt, wer sie erfasst, und die erste Person der Gruppe, die nicht du bist, erhält sie.",
                    "Personenauswahlen zeigen die E-Mail unter dem Namen, damit zwei Nutzer mit demselben Namen unterscheidbar sind.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.22.0",
            date = "2026-11-28",
            notes = mapOf(
                "es" to listOf(
                    "NotNow: grupos de post-its con su grupo personal, para repartir lo cotidiano sin un kanban.",
                    "Coge una tarea libre, suéltala o pide una que tenga otra persona; el dueño acepta o deniega desde la notificación o desde la bandeja.",
                    "Power por temporadas: cada tarea vale de 1 a 5, hay clasificación y archivo de temporadas cerradas.",
                ),
                "en" to listOf(
                    "NotNow: groups of post-its plus your personal group, to share the everyday without a kanban.",
                    "Take a free task, release it, or ask for one somebody else holds; the holder accepts or denies from the notification or the inbox.",
                    "Power by season: each task is worth 1 to 5, with a ranking and an archive of closed seasons.",
                ),
                "ca" to listOf(
                    "NotNow: grups de post-its amb el teu grup personal, per repartir el dia a dia sense un kanban.",
                    "Cull una tasca lliure, deixa-la anar o demana una que tingui una altra persona; l'amo accepta o denega des de la notificació o la safata.",
                    "Power per temporades: cada tasca val d'1 a 5, amb classificació i arxiu de temporades tancades.",
                ),
                "gl" to listOf(
                    "NotNow: grupos de post-its co teu grupo persoal, para repartir o día a día sen un kanban.",
                    "Colle unha tarefa libre, sóltase ou pide unha que teña outra persoa; o dono acepta ou denega desde a notificación ou a bandexa.",
                    "Power por tempadas: cada tarefa vale de 1 a 5, con clasificación e arquivo de tempadas pechadas.",
                ),
                "eu" to listOf(
                    "NotNow: post-it taldeak eta zure talde pertsonala, egunerokoa kanbanik gabe banatzeko.",
                    "Hartu zeregin aske bat, utzi edo beste norbaitek duena eskatu; duenak onartu edo ukatu egiten du jakinarazpenetik edo sarrera-ontzitik.",
                    "Power denboraldika: zeregin bakoitzak 1etik 5era balio du, sailkapenarekin eta itxitako denboraldien artxiboarekin.",
                ),
                "pt" to listOf(
                    "NotNow: grupos de post-its com o teu grupo pessoal, para repartir o dia a dia sem um kanban.",
                    "Pega numa tarefa livre, liberta-a ou pede uma que outra pessoa tenha; o dono aceita ou recusa na notificação ou na caixa de entrada.",
                    "Power por temporadas: cada tarefa vale de 1 a 5, com classificação e arquivo de temporadas fechadas.",
                ),
                "fr" to listOf(
                    "NotNow : des groupes de post-it avec votre groupe personnel, pour partager le quotidien sans kanban.",
                    "Prenez une tâche libre, libérez-la ou demandez-en une que quelqu'un d'autre détient ; son détenteur accepte ou refuse depuis la notification ou la boîte de réception.",
                    "Power par saisons : chaque tâche vaut de 1 à 5, avec un classement et les archives des saisons closes.",
                ),
                "it" to listOf(
                    "NotNow: gruppi di post-it con il tuo gruppo personale, per dividere il quotidiano senza un kanban.",
                    "Prendi un'attività libera, lasciala o chiedine una che ha un'altra persona; chi la ha accetta o rifiuta dalla notifica o dalla casella.",
                    "Power a stagioni: ogni attività vale da 1 a 5, con classifica e archivio delle stagioni chiuse.",
                ),
                "de" to listOf(
                    "NotNow: Gruppen aus Haftnotizen plus deine persönliche Gruppe, um den Alltag ohne Kanban zu teilen.",
                    "Nimm eine freie Aufgabe, gib sie frei oder frage eine an, die jemand anderes hat; wer sie hat, nimmt an oder lehnt ab — aus der Benachrichtigung oder dem Posteingang.",
                    "Power in Saisons: jede Aufgabe zählt 1 bis 5, mit Rangliste und Archiv geschlossener Saisons.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.21.0",
            date = "2026-11-23",
            notes = mapOf(
                "es" to listOf(
                    "Importar un CSV ya no crea miembros hasta que confirmas, así que cancelar deja el grupo como estaba.",
                    "Dos importaciones a la vez ya no pueden duplicar gastos.",
                    "Elige qué avisos recibes en cada móvil: apágalos todos o solo los de un módulo.",
                    "Puedes corregir una liquidación desde su propio formulario, sin pasar por el de gasto.",
                ),
                "en" to listOf(
                    "Importing a CSV no longer creates members until you confirm, so cancelling leaves the group as it was.",
                    "Two imports at once can no longer duplicate expenses.",
                    "Choose which notices each phone receives: silence them all or only a module's.",
                    "You can fix a settlement in its own form, instead of the expense one.",
                ),
                "ca" to listOf(
                    "Importar un CSV ja no crea membres fins que confirmes, així que cancel·lar deixa el grup com estava.",
                    "Dues importacions alhora ja no poden duplicar despeses.",
                    "Tria quins avisos reps a cada mòbil: apaga'ls tots o només els d'un mòdul.",
                    "Pots corregir una liquidació des del seu propi formulari, sense passar pel de despesa.",
                ),
                "gl" to listOf(
                    "Importar un CSV xa non crea membros ata que confirmas, así que cancelar deixa o grupo como estaba.",
                    "Dúas importacións á vez xa non poden duplicar gastos.",
                    "Escolle que avisos recibes en cada móbil: apágaos todos ou só os dun módulo.",
                    "Podes corrixir unha liquidación desde o seu propio formulario, sen pasar polo de gasto.",
                ),
                "eu" to listOf(
                    "CSV bat inportatzean ez du kiderik sortzen berresten duzun arte, beraz, bertan behera uzteak taldea bezala uzten du.",
                    "Aldi berean egindako bi inportaziok ezin dituzte gastuak bikoiztu.",
                    "Aukeratu telefono bakoitzak zein abisu jasotzen dituen: itzali denak edo modulu batekoak bakarrik.",
                    "Likidazio bat bere formularioan zuzendu dezakezu, gastuaren formulariora joan gabe.",
                ),
                "pt" to listOf(
                    "Importar um CSV já não cria membros até confirmares, por isso cancelar deixa o grupo como estava.",
                    "Duas importações ao mesmo tempo já não podem duplicar despesas.",
                    "Escolhe que avisos recebes em cada telemóvel: desliga-os todos ou só os de um módulo.",
                    "Podes corrigir uma liquidação no seu próprio formulário, sem passar pelo de despesa.",
                ),
                "fr" to listOf(
                    "Importer un CSV ne crée plus de membres avant ta confirmation : annuler laisse le groupe tel quel.",
                    "Deux imports simultanés ne peuvent plus dupliquer de dépenses.",
                    "Choisis les avis que reçoit chaque téléphone : coupe-les tous ou seulement ceux d'un module.",
                    "Tu peux corriger un règlement dans son propre formulaire, sans passer par celui de dépense.",
                ),
                "it" to listOf(
                    "Importare un CSV non crea più membri prima della conferma, quindi annullare lascia il gruppo com'era.",
                    "Due importazioni contemporanee non possono più duplicare le spese.",
                    "Scegli quali avvisi riceve ogni telefono: disattivali tutti o solo quelli di un modulo.",
                    "Puoi correggere un saldo nel suo formulario, senza passare da quello della spesa.",
                ),
                "de" to listOf(
                    "Beim Importieren einer CSV werden Mitglieder erst nach dem Bestätigen angelegt; Abbrechen lässt die Gruppe unverändert.",
                    "Zwei gleichzeitige Importe können Ausgaben nicht mehr doppeln.",
                    "Wähle, welche Hinweise jedes Telefon erhält: alle aus oder nur die eines Moduls.",
                    "Du kannst eine Ausgleichszahlung in ihrem eigenen Formular korrigieren, nicht im Ausgabenformular.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.20.0",
            date = "2026-11-19",
            notes = mapOf(
                "es" to listOf(
                    "Invita desde la app: ve tu cuota, enseña un QR que se renueva solo o copia un enlace, y pide plazas al administrador si se te acaban.",
                    "Los administradores ven las solicitudes pendientes en la app y las gestionan en el panel.",
                    "Una notificación avisa al administrador de cada solicitud de plazas y a ti de la decisión; al escanear el QR de un socio, la invitación se abre en la app.",
                ),
                "en" to listOf(
                    "Invite from the app: see your quota, show a self-renewing QR or copy a link, and ask the administrator for seats when you run out.",
                    "Administrators see the pending requests in the app and manage them in the panel.",
                    "A push tells an administrator about a new seat request and the member about the decision; scanning a join QR opens the invitation in the app.",
                ),
                "ca" to listOf(
                    "Convida des de l'app: mira la teva quota, ensenya un QR que es renova sol o copia un enllaç i demana places a l'administrador si se t'acaben.",
                    "Els administradors veuen les sol·licituds pendents a l'app i les gestionen al panell.",
                    "Una notificació avisa l'administrador de cada sol·licitud de places i a tu de la decisió; en escanejar el QR d'un soci, la invitació s'obre a l'app.",
                ),
                "gl" to listOf(
                    "Convida desde a app: mira a túa cota, ensina un QR que se renova só ou copia unha ligazón e pide prazas ao administrador se se che acaban.",
                    "Os administradores ven as solicitudes pendentes na app e xestiónanas no panel.",
                    "Unha notificación avisa ao administrador de cada solicitude de prazas e a ti da decisión; ao escanear o QR dun socio, a invitación ábrese na app.",
                ),
                "eu" to listOf(
                    "Gonbidatu appetik: ikusi zure kuota, erakutsi bere kabuz berritzen den QR-a edo kopiatu esteka bat, eta eskatu tokiak administratzaileari agortzen zaizkizunean.",
                    "Administratzaileek eskaera zainak ikusten dituzte appean eta panelean kudeatzen dituzte.",
                    "Jakinarazpen batek administratzaileari abisatzen dio plaza-eskaera bakoitzaz eta zuri erabakiaz; bazkide baten QR-a eskaneatuta, gonbidapena appean irekitzen da.",
                ),
                "pt" to listOf(
                    "Convida a partir da app: vê a tua quota, mostra um QR que se renova sozinho ou copia uma ligação e pede lugares ao administrador quando se esgotarem.",
                    "Os administradores veem os pedidos pendentes na app e gerem-nos no painel.",
                    "Uma notificação avisa o administrador de cada pedido de lugares e a ti da decisão; ao digitalizar o QR de um sócio, o convite abre-se na app.",
                ),
                "fr" to listOf(
                    "Invitez depuis l'app : voyez votre quota, montrez un QR qui se renouvelle seul ou copiez un lien, et demandez des places à l'administrateur quand vous n'en avez plus.",
                    "Les administrateurs voient les demandes en attente dans l'app et les gèrent dans le panneau.",
                    "Une notification prévient l'administrateur de chaque demande de places et vous de la décision ; en scannant le QR d'un membre, l'invitation s'ouvre dans l'app.",
                ),
                "it" to listOf(
                    "Invita dall'app: guarda la tua quota, mostra un QR che si rinnova da solo o copia un link e chiedi posti all'amministratore quando finiscono.",
                    "Gli amministratori vedono le richieste in sospeso nell'app e le gestiscono nel pannello.",
                    "Una notifica avvisa l'amministratore di ogni richiesta di posti e te della decisione; scansionando il QR di un socio, l'invito si apre nell'app.",
                ),
                "de" to listOf(
                    "Lade direkt aus der App ein: sieh dein Kontingent, zeige einen QR, der sich selbst erneuert, oder kopiere einen Link und bitte den Administrator um Plätze, wenn sie ausgehen.",
                    "Administratoren sehen die ausstehenden Anfragen in der App und verwalten sie im Panel.",
                    "Eine Benachrichtigung meldet dem Administrator jede Platzanfrage und dir die Entscheidung; scannt man den QR eines Mitglieds, öffnet sich die Einladung in der App.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.19.0",
            date = "2026-11-17",
            notes = mapOf(
                "es" to listOf(
                    "Acepta una invitación desde la app, también si ya tenías cuenta: entras con tu contraseña y no se crea otra.",
                    "La invitación dice qué grupo y qué papel te dan, y cuándo caduca; si expira, se renueva desde el panel sin perder el enlace.",
                    "Recupera tu contraseña desde la pantalla de entrada: te llega un enlace por correo y vuelves a la app.",
                    "Mueve tu cuenta a un teléfono nuevo con un QR: el viejo lo muestra, el nuevo lo escanea y el viejo queda fuera.",
                    "La sesión sigue abierta al cerrar la app y te avisa si el administrador la revoca.",
                    "Todo en los nueve idiomas del producto.",
                ),
                "en" to listOf(
                    "Accept an invitation from the app, even if you already had an account: you sign in with your password and no duplicate is created.",
                    "The invitation says which group and role it grants, and when it expires; if it does, the panel renews it without losing the link.",
                    "Recover your password from the sign-in screen: a link arrives by email and brings you back to the app.",
                    "Move your account to a new phone with a QR: the old one shows it, the new one scans it and the old one is signed out.",
                    "The session survives closing the app and warns you if an administrator revokes it.",
                    "All of it in the nine languages the product supports.",
                ),
                "ca" to listOf(
                    "Accepta una invitació des de l'app, també si ja tenies compte: hi entres amb la teva contrasenya i no se'n crea cap altra.",
                    "La invitació diu quin grup i quin paper et donen, i quan caduca; si expira, es renova des del panell sense perdre l'enllaç.",
                    "Recupera la contrasenya des de la pantalla d'entrada: et arriba un enllaç per correu i tornes a l'app.",
                    "Mou el compte a un telèfon nou amb un QR: el vell el mostra, el nou l'escaneja i el vell queda fora.",
                    "La sessió continua oberta en tancar l'app i t'avisa si l'administrador la revoca.",
                    "Tot en els nou idiomes del producte.",
                ),
                "gl" to listOf(
                    "Acepta unha invitación desde a app, tamén se xa tiñas conta: entras coa túa contrasinal e non se crea outra.",
                    "A invitación di que grupo e que papel che dan, e cando caduca; se expira, renovase desde o panel sen perder a ligazón.",
                    "Recupera o teu contrasinal desde a pantalla de entrada: chégache unha ligazón por correo e volves á app.",
                    "Move a túa conta a un teléfono novo cun QR: o vello móstrano, o novo escanéao e o vello queda fóra.",
                    "A sesión segue aberta ao pechar a app e avísache se o administrador a revoga.",
                    "Todo nos nove idiomas do produto.",
                ),
                "eu" to listOf(
                    "Onartu gonbidapena appetik, kontua bazenuen ere: zure pasahitzarekin sartzen zara eta ez da beste bat sortzen.",
                    "Gonbidapenak esaten du zein talde eta zein rol ematen dizkizuten, eta noiz iraungitzen den; iraungitzen bada, paneletik berritzen da esteka galdu gabe.",
                    "Berreskuratu pasahitza sarrerako pantailatik: esteka bat iristen zaizu posta elektronikoz eta appera itzultzen zara.",
                    "Mugitu kontua telefono berri batera QR batekin: zaharrak erakusten du, berriak eskaneatzen du eta zaharra kanpora geratzen da.",
                    "Saioa irekita jarraitzen du appa ixten duzunean, eta administratzaileak baliogabetzen badu abisatzen dizu.",
                    "Guztia produktuaren bederatzi hizkuntzetan.",
                ),
                "pt" to listOf(
                    "Aceita um convite a partir da app, mesmo que já tivesses conta: entras com a tua palavra-passe e não se cria outra.",
                    "O convite diz que grupo e que papel te dão, e quando expira; se expirar, renova-se no painel sem perder a ligação.",
                    "Recupera a palavra-passe no ecrã de entrada: recebes uma ligação por email e voltas à app.",
                    "Move a conta para um telemóvel novo com um QR: o antigo mostra-o, o novo digitaliza-o e o antigo fica de fora.",
                    "A sessão continua aberta ao fechar a app e avisa-te se o administrador a revogar.",
                    "Tudo nos nove idiomas do produto.",
                ),
                "fr" to listOf(
                    "Acceptez une invitation depuis l'app, même si vous aviez déjà un compte : vous entrez avec votre mot de passe et aucun doublon n'est créé.",
                    "L'invitation indique le groupe et le rôle accordés, et sa date d'expiration ; si elle expire, le panneau la renouvelle sans perdre le lien.",
                    "Récupérez votre mot de passe depuis l'écran de connexion : un lien arrive par courriel et vous ramène dans l'app.",
                    "Déplacez votre compte vers un nouveau téléphone avec un QR : l'ancien l'affiche, le nouveau le scanne et l'ancien est déconnecté.",
                    "La session reste ouverte quand vous fermez l'app et vous prévient si un administrateur la révoque.",
                    "Le tout dans les neuf langues du produit.",
                ),
                "it" to listOf(
                    "Accetta un invito dall'app, anche se avevi già un account: entri con la tua password e non ne viene creato un altro.",
                    "L'invito dice quale gruppo e quale ruolo ti danno, e quando scade; se scade, il pannello lo rinnova senza perdere il link.",
                    "Recupera la password dalla schermata di accesso: ricevi un link via email e torni all'app.",
                    "Sposta l'account su un telefono nuovo con un QR: il vecchio lo mostra, il nuovo lo scansiona e il vecchio resta fuori.",
                    "La sessione resta aperta quando chiudi l'app e ti avvisa se un amministratore la revoca.",
                    "Tutto nelle nove lingue del prodotto.",
                ),
                "de" to listOf(
                    "Nimm eine Einladung direkt in der App an, auch wenn du schon ein Konto hattest: du meldest dich mit deinem Passwort an und es wird kein zweites angelegt.",
                    "Die Einladung nennt Gruppe und Rolle und wann sie abläuft; läuft sie ab, verlängert das Panel sie, ohne den Link zu verlieren.",
                    "Setze dein Passwort über den Anmeldebildschirm zurück: Du bekommst einen Link per E-Mail und landest wieder in der App.",
                    "Zieh dein Konto mit einem QR-Code auf ein neues Telefon um: das alte zeigt ihn, das neue scannt ihn und das alte wird abgemeldet.",
                    "Die Sitzung bleibt beim Schließen der App bestehen und meldet sich, wenn ein Administrator sie entzieht.",
                    "Alles in den neun Sprachen des Produkts.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.18.2",
            date = "2026-11-16",
            notes = mapOf(
                "es" to listOf(
                    "Al crear o editar un gasto, la categoría se elige en una lista vertical: se acabó arrastrar de lado una fila de etiquetas.",
                    "El selector tiene buscador: escribe unas letras y la lista se reduce, sin distinguir mayúsculas ni acentos. Si no existe, «+ Nueva» la crea con ese nombre.",
                    "El lápiz de cada categoría del selector permite renombrarla o archivarla sin salir del gasto.",
                ),
                "en" to listOf(
                    "When adding or editing an expense, the category is chosen from a vertical list: no more dragging a row of chips sideways.",
                    "The picker has a search box: type a few letters and the list narrows, ignoring case and accents. If it does not exist, \"+ New\" creates it with that name.",
                    "The pencil on each category in the picker renames or archives it without leaving the expense.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.18.1",
            date = "2026-11-16",
            notes = mapOf(
                "es" to listOf(
                    "Los porcentajes del resumen se redondean igual que en el panel: el mismo gasto muestra el mismo porcentaje en la app y en la web.",
                ),
                "en" to listOf(
                    "Summary percentages round like the panel: the same expense shows the same percentage in the app and on the web.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.18.0",
            date = "2026-11-16",
            notes = mapOf(
                "es" to listOf(
                    "El resumen del grupo ya no se queda solo con los primeros movimientos: totales, personas y evolución salen de todos los datos.",
                    "Resumen por categoría con todas las categorías, en el mes o en todo el histórico, con su porcentaje.",
                    "El importador de Splitwise deja asignar un nombre del CSV a alguien que ya está en el grupo, sin crear otra persona.",
                ),
                "en" to listOf(
                    "The group summary no longer stops at the first movements: totals, people and evolution use every row.",
                    "Category summary with every category, for the month or the whole history, with its percentage.",
                    "The Splitwise importer lets you map a CSV name to someone already in the group, without creating a duplicate.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.17.1",
            date = "2026-11-16",
            notes = mapOf(
                "es" to listOf(
                    "La lista de movimientos de un grupo carga de 50 en 50 con «Cargar más»: los grupos importados de Splitwise ya no tardan en abrir.",
                ),
                "en" to listOf(
                    "A group's movement list loads 50 at a time with «Load more»: groups imported from Splitwise open fast again.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.17.0",
            date = "2026-11-16",
            notes = mapOf(
                "es" to listOf(
                    "Primera versión firmada: la app ya se instala como cualquier otra y se actualiza sin builds de pruebas.",
                    "Si venías de la compilación de pruebas, hay que desinstalarla una vez: Android no acepta cambiar de firma encima.",
                ),
                "en" to listOf(
                    "First signed build: the app installs like any other and updates without testing builds.",
                    "Coming from the testing build? Uninstall it once: Android does not accept a different signature on top.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.16.9",
            date = "2026-11-15",
            notes = mapOf(
                "es" to listOf(
                    "Al cerrar sesión o cambiar de instancia, el móvil deja de recibir notificaciones y el widget se vacía.",
                    "Cada notificación abre su propio grupo.",
                    "El modo privado ya no deja escapar importes en el plan de pagos ni al quitar a alguien con saldo.",
                    "Las actualizaciones no se instalan sin comprobar el SHA-256 del APK.",
                    "El importador acepta archivos de hasta 2 MB y no bloquea la app mientras los lee.",
                    "Si tienes grupos en varias monedas, el widget y el inicio muestran una línea por moneda en vez de sumarlas.",
                ),
                "en" to listOf(
                    "Signing out or switching instance stops the notifications on this phone and clears the widget.",
                    "Each notification opens its own group.",
                    "Private mode no longer leaks amounts in the payment plan or when removing a member with a balance.",
                    "Updates are not installed unless the APK's SHA-256 matches the published one.",
                    "The importer takes files up to 2 MB and no longer blocks the app while reading them.",
                    "With groups in several currencies, the widget and the home card show one line per currency instead of adding them up.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.16.8",
            date = "2026-11-15",
            notes = mapOf(
                "es" to listOf(
                    "Ajustes muestra si este dispositivo recibe notificaciones, con el motivo exacto si falla y un botón para reintentar.",
                ),
                "en" to listOf(
                    "Settings shows whether this device receives notifications, the exact reason when it fails, and a retry button.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.16.7",
            date = "2026-11-15",
            notes = mapOf(
                "es" to listOf(
                    "La app se lee bien con el texto al 200 %: pestañas deslizables y tarjetas que no se rompen.",
                    "La actualización se verifica con el SHA-256 del APK publicado.",
                ),
                "en" to listOf(
                    "The app holds up at 200 % text size: scrollable tabs and cards that no longer break.",
                    "Updates are verified against the published APK's SHA-256.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.16.6",
            date = "2026-11-15",
            notes = mapOf(
                "es" to listOf("El widget se adapta al tamaño: saldo, totales o grupos y última actividad."),
                "en" to listOf("The widget adapts to its size: balance, totals, or groups and latest activity."),
            ),
        ),
        ChangelogEntry(
            version = "0.16.5",
            date = "2026-11-15",
            notes = mapOf(
                "es" to listOf("Los logos de los módulos aparecen al instante: se precargan y se cachean."),
                "en" to listOf("Module logos appear instantly: they are prefetched and cached."),
            ),
        ),
        ChangelogEntry(
            version = "0.16.4",
            date = "2026-11-15",
            notes = mapOf(
                "es" to listOf("La actualización se descarga también desde una instancia local (HTTP) en pruebas."),
                "en" to listOf("Updates also download from a local HTTP instance in test builds."),
            ),
        ),
        ChangelogEntry(
            version = "0.16.3",
            date = "2026-11-15",
            notes = mapOf(
                "es" to listOf(
                    "El aviso de nueva versión aparece al abrir, en cualquier pantalla.",
                    "Ajustes ya no repite el título.",
                ),
                "en" to listOf(
                    "The new-version banner appears on launch, on any screen.",
                    "Settings no longer repeats its title.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.16.2",
            date = "2026-11-15",
            notes = mapOf(
                "es" to listOf("La tarjeta de versión ya no se rompe en varias líneas."),
                "en" to listOf("The version card no longer wraps into ragged lines."),
            ),
        ),
        ChangelogEntry(
            version = "0.16.1",
            date = "2026-11-15",
            notes = mapOf(
                "es" to listOf(
                    "La app vuelve a la última página que viste al abrirla; dentro de un módulo, siempre a su portada.",
                    "Comprueba actualizaciones al abrir y avisa con una franja en cualquier pantalla.",
                    "Ya no puedes relanzar la comprobación de actualizaciones justo después de hacerla.",
                ),
                "en" to listOf(
                    "The app reopens on the last page you saw; inside a module, always at its root.",
                    "Checks for updates on launch and shows a banner on any screen.",
                    "You can no longer re-run the update check right after checking.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.16.0",
            date = "2026-11-15",
            notes = mapOf(
                "es" to listOf(
                    "Edita o elimina un movimiento tocándolo en Actividad.",
                    "Liquida con una persona concreta o todas las cuentas de golpe (creador).",
                    "Botones de liquidar que se ven como botones.",
                ),
                "en" to listOf(
                    "Edit or delete a movement by tapping it in Activity.",
                    "Settle with one person or every balance at once (creator).",
                    "Settle actions that look like buttons.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.15.0",
            date = "2026-11-15",
            notes = mapOf(
                "es" to listOf(
                    "Resumen del grupo con gráficos: categorías, personas y evolución mensual.",
                    "Gráficos animados que respetan el modo privado.",
                ),
                "en" to listOf(
                    "Group summary with charts: categories, people and monthly evolution.",
                    "Animated charts that respect privacy mode.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.14.0",
            date = "2026-11-15",
            notes = mapOf(
                "es" to listOf(
                    "Categorías propias: crear, renombrar y archivar sin perder el histórico.",
                    "Categorías por defecto al crear un grupo, en tu idioma.",
                ),
                "en" to listOf(
                    "Your own categories: create, rename and archive without losing history.",
                    "Default categories on a new group, in your language.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.13.0",
            date = "2026-11-15",
            notes = mapOf(
                "es" to listOf(
                    "Modo privado con el ojo: oculta solo los importes en toda la app.",
                    "La elección se recuerda y el widget la respeta.",
                ),
                "en" to listOf(
                    "Privacy eye: hides amounts only, across the app.",
                    "The choice is remembered and the widget follows it.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.12.0",
            date = "2026-11-15",
            notes = mapOf(
                "es" to listOf(
                    "Los cambios de otra persona aparecen sin recargar.",
                    "Push con contexto y sin importes cuando el ojo está cerrado.",
                ),
                "en" to listOf(
                    "Changes from other people appear without reloading.",
                    "Push with context and no amounts while amounts are hidden.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.11.0",
            date = "2026-11-15",
            notes = mapOf(
                "es" to listOf(
                    "Cada módulo con su color, su logo y su degradado.",
                    "Inicio renovado: widgets de OweNo con totales, grupos y última actividad.",
                    "Selector de grupo al añadir un gasto desde el botón +.",
                ),
                "en" to listOf(
                    "Each module with its own colour, logo and wash.",
                    "New home: OweNo widgets with totals, groups and latest activity.",
                    "Group picker when adding an expense from the + button.",
                ),
            ),
        ),
    )

    fun notesFor(entry: ChangelogEntry, locale: String): List<String> =
        entry.notes[locale.substringBefore('-')] ?: entry.notes["en"] ?: emptyList()
}
