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
            version = "0.24.16",
            date = "2026-12-21",
            notes = mapOf(
                "en" to listOf(
                    "Papers: browse by category folders and remember your last view.",
                ),
                "es" to listOf(
                    "Papeles: explora por categorías como carpetas y recuerda tu última vista.",
                ),
                "ca" to listOf(
                    "Papers: navega per categories com a carpetes i recorda la teva última vista.",
                ),
                "gl" to listOf(
                    "Papeis: explora por categorías como cartafoles e lembra a túa última vista.",
                ),
                "eu" to listOf(
                    "Paperak: arakatu kategoriaka karpeta gisa eta gogoratu azken ikuspegia.",
                ),
                "pt" to listOf(
                    "Papéis: explora por categorias como pastas e lembra a tua última vista.",
                ),
                "fr" to listOf(
                    "Papiers : parcourez les catégories comme des dossiers et retrouvez votre dernière vue.",
                ),
                "it" to listOf(
                    "Carte: esplora per categorie come cartelle e ricorda l'ultima vista.",
                ),
                "de" to listOf(
                    "Papiere: nach Kategorien als Ordner stöbern und die letzte Ansicht merken.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.24.15",
            date = "2026-12-21",
            notes = mapOf(
                "en" to listOf(
                    "Papers: 10 groups and 38 categories, with colours and icons.",
                ),
                "es" to listOf(
                    "Papeles: 10 grupos y 38 categorías, con colores e iconos.",
                ),
                "ca" to listOf(
                    "Papers: 10 grups i 38 categories, amb colors i icones.",
                ),
                "gl" to listOf(
                    "Papeis: 10 grupos e 38 categorías, con cores e iconas.",
                ),
                "eu" to listOf(
                    "Paperak: 10 talde eta 38 kategoria, kolore eta ikonoekin.",
                ),
                "pt" to listOf(
                    "Papéis: 10 grupos e 38 categorias, com cores e ícones.",
                ),
                "fr" to listOf(
                    "Papiers : 10 groupes et 38 catégories, avec couleurs et icônes.",
                ),
                "it" to listOf(
                    "Carte: 10 gruppi e 38 categorie, con colori e icone.",
                ),
                "de" to listOf(
                    "Papiere: 10 Gruppen und 38 Kategorien, mit Farben und Symbolen.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.24.14",
            date = "2026-12-21",
            notes = mapOf(
                "en" to listOf(
                    "Papers: give every category its own colour and icon.",
                ),
                "es" to listOf(
                    "Papeles: cada categoría tiene ahora su propio color e icono.",
                ),
                "ca" to listOf(
                    "Papers: cada categoria té ara el seu propi color i icona.",
                ),
                "gl" to listOf(
                    "Papeis: cada categoría ten agora a súa propia cor e icona.",
                ),
                "eu" to listOf(
                    "Paperak: kategoria bakoitzak orain bere kolorea eta ikonoa ditu.",
                ),
                "pt" to listOf(
                    "Papéis: cada categoria tem agora a sua própria cor e ícone.",
                ),
                "fr" to listOf(
                    "Papiers : chaque catégorie a désormais sa propre couleur et son icône.",
                ),
                "it" to listOf(
                    "Carte: ogni categoria ha ora il proprio colore e la propria icona.",
                ),
                "de" to listOf(
                    "Papiere: Jede Kategorie hat jetzt ihre eigene Farbe und ihr eigenes Symbol.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.24.13",
            date = "2026-12-21",
            notes = mapOf(
                "en" to listOf(
                    "Papers: detect QR codes in local attachments and view, copy or open them with confirmation.",
                ),
                "es" to listOf(
                    "Papeles: detecta códigos QR en los adjuntos locales y permite verlos, copiarlos o abrirlos con confirmación.",
                ),
                "ca" to listOf(
                    "Papers: detecta codis QR als adjunts locals i permet veure'ls, copiar-los o obrir-los amb confirmació.",
                ),
                "gl" to listOf(
                    "Papeis: detecta códigos QR nos anexos locais e permite velos, copialos ou abrilos con confirmación.",
                ),
                "eu" to listOf(
                    "Paperak: tokiko eranskinetan QR kodeak detektatzen ditu eta berrikusteko, kopiatzeko edo baieztapenarekin irekitzeko aukera ematen du.",
                ),
                "pt" to listOf(
                    "Papéis: deteta códigos QR nos anexos locais e permite vê-los, copiá-los ou abri-los com confirmação.",
                ),
                "fr" to listOf(
                    "Papiers : détecte les QR codes dans les pièces jointes locales et permet de les afficher, copier ou ouvrir avec confirmation.",
                ),
                "it" to listOf(
                    "Carte: rileva i codici QR negli allegati locali e permette di vederli, copiarli o aprirli con conferma.",
                ),
                "de" to listOf(
                    "Papiere: erkennt QR-Codes in lokalen Anhängen und zeigt, kopiert oder öffnet sie mit Bestätigung.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.24.12",
            date = "2026-12-21",
            notes = mapOf(
                "en" to listOf(
                    "Papers: keep local encrypted attachments under the app's private folder.",
                ),
                "es" to listOf(
                    "Papeles: guarda los adjuntos locales cifrados en la carpeta privada de la app.",
                ),
                "ca" to listOf(
                    "Papers: desa els adjunts locals xifrats a la carpeta privada de l'app.",
                ),
                "gl" to listOf(
                    "Papeis: garda os anexos locais cifrados na carpeta privada da app.",
                ),
                "eu" to listOf(
                    "Paperak: gorde tokiko eranskin zifratuak aplikazioaren karpeta pribatuan.",
                ),
                "pt" to listOf(
                    "Papéis: guarda os anexos locais cifrados na pasta privada da app.",
                ),
                "fr" to listOf(
                    "Papiers : conservez les pièces jointes locales chiffrées dans le dossier privé de l'application.",
                ),
                "it" to listOf(
                    "Carte: salva gli allegati locali cifrati nella cartella privata dell'app.",
                ),
                "de" to listOf(
                    "Papiere: Verschlüsselte lokale Anhänge im privaten App-Ordner speichern.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.24.11",
            date = "2026-12-21",
            notes = mapOf(
                "en" to listOf(
                    "Papers: export and import your encrypted local files when moving to another phone.",
                ),
                "es" to listOf(
                    "Papeles: exporta e importa tus archivos locales cifrados al cambiar de teléfono.",
                ),
                "ca" to listOf(
                    "Papers: exporta i importa els teus fitxers locals xifrats en canviar de telèfon.",
                ),
                "gl" to listOf(
                    "Papeis: exporta e importa os teus ficheiros locais cifrados ao cambiar de teléfono.",
                ),
                "eu" to listOf(
                    "Paperak: esportatu eta inportatu zure fitxategi lokal zifratuak telefonoa aldatzean.",
                ),
                "pt" to listOf(
                    "Papéis: exporta e importa os teus ficheiros locais cifrados ao mudar de telemóvel.",
                ),
                "fr" to listOf(
                    "Papiers : exportez et importez vos fichiers locaux chiffrés lors d'un changement de téléphone.",
                ),
                "it" to listOf(
                    "Carte: esporta e importa i tuoi file locali cifrati quando cambi telefono.",
                ),
                "de" to listOf(
                    "Papiere: Exportiere und importiere deine verschlüsselten lokalen Dateien beim Telefonwechsel.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.24.10",
            date = "2026-12-21",
            notes = mapOf(
                "en" to listOf(
                    "Papers: list, create and renew your documents, and keep their photos and PDFs encrypted only on this phone.",
                ),
                "es" to listOf(
                    "Papeles: consulta, crea y renueva tus documentos, y guarda sus fotos y PDF cifrados solo en este teléfono.",
                ),
                "ca" to listOf(
                    "Papers: consulta, crea i renova els teus documents, i desa'n les fotos i PDF xifrats només en aquest telèfon.",
                ),
                "gl" to listOf(
                    "Papeis: consulta, crea e renova os teus documentos, e garda as súas fotos e PDF cifrados só neste teléfono.",
                ),
                "eu" to listOf(
                    "Paperak: ikusi, sortu eta berritu zure dokumentuak, eta gorde haien argazkiak eta PDFak telefono honetan soilik zifratuta.",
                ),
                "pt" to listOf(
                    "Papéis: consulta, cria e renova os teus documentos, e guarda as suas fotos e PDF cifrados apenas neste telemóvel.",
                ),
                "fr" to listOf(
                    "Papiers : consultez, créez et renouvelez vos documents, et enregistrez leurs photos et PDF chiffrés uniquement sur ce téléphone.",
                ),
                "it" to listOf(
                    "Carte: consulta, crea e rinnova i tuoi documenti, e salva le loro foto e PDF cifrati solo su questo telefono.",
                ),
                "de" to listOf(
                    "Papiere: Dokumente ansehen, erstellen und verlängern sowie ihre Fotos und PDFs verschlüsselt nur auf diesem Telefon speichern.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.24.9",
            date = "2026-12-21",
            notes = mapOf(
                "en" to listOf(
                    "Papers: save document photos and PDFs encrypted only on this phone.",
                ),
                "es" to listOf(
                    "Papeles: guarda fotos y PDF de los documentos cifrados solo en este teléfono.",
                ),
                "ca" to listOf(
                    "Papers: desa fotos i PDF dels documents xifrats només en aquest telèfon.",
                ),
                "gl" to listOf(
                    "Papeis: garda fotos e PDF dos documentos cifrados só neste teléfono.",
                ),
                "eu" to listOf(
                    "Paperak: dokumentuen argazkiak eta PDFak gorde telefono honetan soilik zifratuta.",
                ),
                "pt" to listOf(
                    "Papéis: guarda fotos e PDF dos documentos cifrados apenas neste telemóvel.",
                ),
                "fr" to listOf(
                    "Papiers : enregistrez les photos et PDF des documents chiffrés uniquement sur ce téléphone.",
                ),
                "it" to listOf(
                    "Carte: salva foto e PDF dei documenti cifrati solo su questo telefono.",
                ),
                "de" to listOf(
                    "Papiere: Fotos und PDFs von Dokumenten verschlüsselt nur auf diesem Telefon speichern.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.24.8",
            date = "2026-12-21",
            notes = mapOf(
                "en" to listOf(
                    "Papers: the papers module now uses its new name and API route.",
                ),
                "es" to listOf(
                    "Papeles: el módulo de papeles usa ya su nuevo nombre y ruta de API.",
                ),
                "ca" to listOf(
                    "Papers: el mòdul de papers ja fa servir el seu nou nom i ruta d'API.",
                ),
                "gl" to listOf(
                    "Papeis: o módulo de papeis xa usa o seu novo nome e ruta de API.",
                ),
                "eu" to listOf(
                    "Paperak: paperen moduluak bere izen berria eta API bidea erabiltzen ditu orain.",
                ),
                "pt" to listOf(
                    "Papéis: o módulo de papéis já usa o seu novo nome e rota de API.",
                ),
                "fr" to listOf(
                    "Papiers : le module papiers utilise désormais son nouveau nom et sa nouvelle route d'API.",
                ),
                "it" to listOf(
                    "Carte: il modulo carte usa ora il nuovo nome e la nuova rotta API.",
                ),
                "de" to listOf(
                    "Papiere: Das Papiere-Modul verwendet jetzt seinen neuen Namen und seine neue API-Route.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.24.7",
            date = "2026-12-20",
            notes = mapOf(
                "en" to listOf(
                    "Documents: see expiry labels, the due-soon block and filters by category and group.",
                ),
                "es" to listOf(
                    "Documentos: consulta las etiquetas de caducidad, el bloque «Por vencer» y los filtros por categoría y grupo.",
                ),
                "ca" to listOf(
                    "Documents: consulta les etiquetes de caducitat, el bloc «Per vèncer» i els filtres per categoria i grup.",
                ),
                "gl" to listOf(
                    "Documentos: consulta as etiquetas de caducidade, o bloque «Por vencer» e os filtros por categoría e grupo.",
                ),
                "eu" to listOf(
                    "Dokumentuak: ikusi iraungitze-etiketak, «Laster iraungitzen» blokea eta kategoria eta taldeko iragazkiak.",
                ),
                "pt" to listOf(
                    "Documentos: consulta as etiquetas de validade, o bloco «A vencer» e os filtros por categoria e grupo.",
                ),
                "fr" to listOf(
                    "Documents : consultez les étiquettes d'expiration, le bloc « Bientôt expiré » et les filtres par catégorie et groupe.",
                ),
                "it" to listOf(
                    "Documenti: consulta le etichette di scadenza, il blocco «In scadenza» e i filtri per categoria e gruppo.",
                ),
                "de" to listOf(
                    "Dokumente: Ablauf-Labels, den Block „Bald ablaufend“ und Filter nach Kategorie und Gruppe ansehen.",
                ),
            ),
        ),
        ChangelogEntry(
            version = "0.24.6",
            date = "2026-12-20",
            notes = mapOf(
                "en" to listOf(
                    "Documents: enter a document's number and reveal it only when you ask.",
                ),
                "es" to listOf(
                    "Documentos: escribe el número de un documento y muéstralo solo cuando lo pidas.",
                ),
                "ca" to listOf(
                    "Documents: escriu el número d'un document i mostra'l només quan ho demanis.",
                ),
                "gl" to listOf(
                    "Documentos: escribe o número dun documento e amósao só cando o pidas.",
                ),
                "eu" to listOf(
                    "Dokumentuak: idatzi dokumentu baten zenbakia eta erakutsi eskatzen duzunean bakarrik.",
                ),
                "pt" to listOf(
                    "Documentos: escreve o número de um documento e mostra-o apenas quando o pedires.",
                ),
                "fr" to listOf(
                    "Documents : saisissez le numéro d'un document et affichez-le uniquement lorsque vous le demandez.",
                ),
                "it" to listOf(
                    "Documenti: inserisci il numero di un documento e mostralo solo quando lo chiedi.",
                ),
                "de" to listOf(
                    "Dokumente: Gib die Nummer eines Dokuments ein und zeige sie nur auf Anfrage an.",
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
