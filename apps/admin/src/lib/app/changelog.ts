import type { Locale } from "@027apps/i18n/types.js";

/**
 * What changed in each product version, shown in Ajustes. It mirrors the
 * Android `Changelog.kt` entries so the web and the app tell the same story,
 * and every entry carries the product's nine languages: the screen never falls
 * back to English, which is what a missing translation would look like.
 */
export interface ChangelogEntry {
  version: string;
  /** Calendar day of the release, as the app stores it. */
  date: string;
  notes: Record<Locale, readonly string[]>;
}

export const CHANGELOG: readonly ChangelogEntry[] = [
  {
    version: "0.24.0",
    date: "2026-12-06",
    notes: {
      en: [
        "Administration reaches the app: admins and super admins manage people and roles, invitations, modules, accesses and categories, API keys, backups, instance settings and join requests without leaving the phone.",
        "Modules now show their own logo.",
      ],
      es: [
        "La administración llega a la app: admin y superadmin gestionan personas y roles, invitaciones, módulos, accesos y categorías, claves API, copias, ajustes de la instancia y peticiones sin salir del móvil.",
        "Los módulos muestran ya su propio logo.",
      ],
      ca: [
        "L'administració arriba a l'app: admin i superadmin gestionen persones i rols, invitacions, mòduls, accessos i categories, claus API, còpies, ajustos de la instància i peticions sense sortir del mòbil.",
        "Els mòduls ja mostren el seu propi logotip.",
      ],
      it: [
        "L'amministrazione arriva nell'app: admin e superadmin gestiscono persone e ruoli, inviti, moduli, accessi e categorie, chiavi API, copie, impostazioni dell'istanza e richieste senza uscire dallo smartphone.",
        "I moduli ora mostrano il proprio logo.",
      ],
      fr: [
        "L'administration arrive dans l'application : les admins et superadmins gèrent les personnes et les rôles, les invitations, les modules, les accès et les catégories, les clés API, les sauvegardes, les réglages de l'instance et les demandes sans quitter le téléphone.",
        "Les modules affichent désormais leur propre logo.",
      ],
      de: [
        "Die Verwaltung kommt in die App: Admins und Superadmins verwalten Personen und Rollen, Einladungen, Module, Zugriffe und Kategorien, API-Schlüssel, Backups, Instanz-Einstellungen und Anfragen, ohne das Handy zu verlassen.",
        "Die Module zeigen jetzt ihr eigenes Logo.",
      ],
      pt: [
        "A administração chega à app: admin e superadmin gerem pessoas e papéis, convites, módulos, acessos e categorias, chaves API, cópias, definições da instância e pedidos sem sair do telemóvel.",
        "Os módulos já mostram o seu próprio logótipo.",
      ],
      gl: [
        "A administración chega á app: admin e superadmin xestionan persoas e roles, invitacións, módulos, accesos e categorías, claves API, copias, axustes da instancia e peticións sen saír do móbil.",
        "Os módulos xa mostran o seu propio logotipo.",
      ],
      eu: [
        "Administrazioa aplikaziora iritsi da: admin eta superadmin erabiltzaileek pertsonak eta rolak, gonbidapenak, moduluak, sarbideak eta kategoriak, API giltzak, kopiaak, instantziaren ezarpenak eta eskaerak kudeatzen dituzte mugikorretik atera gabe.",
        "Moduluek beren logoa erakusten dute orain.",
      ],
    },
  },
  {
    version: "0.23.1",
    date: "2026-12-04",
    notes: {
      en: [
        "“Group” is now “list” everywhere: the front door, the settings and the panel speak of lists.",
        "The personal folder is gone: a new account starts with no lists and creates the ones it needs. The ones you already had stay as normal lists with their tasks, and can be shared, powered or deleted from day one.",
      ],
      es: [
        "«Grupo» pasa a llamarse «lista» en toda la app: la portada, los ajustes y el panel hablan de listas.",
        "Fuera la carpeta personal: una cuenta nueva empieza sin listas y crea las que necesite. Las que ya tenías siguen como listas normales, con sus tareas, y se pueden compartir, poner power o borrar desde el primer día.",
      ],
      ca: [
        "«Grup» passa a dir-se «llista» a tota l'aplicació: la portada, els ajustos i el panell parlen de llistes.",
        "Fora la carpeta personal: un compte nou comença sense llistes i crea les que necessiti. Les que ja tenies es queden com a llistes normals, amb les seves tasques, i es poden compartir, posar power o esborrar des del primer dia.",
      ],
      it: [
        "«Gruppo» diventa «lista» in tutta l'app: la schermata iniziale, le impostazioni e il pannello parlano di liste.",
        "La cartella personale non c'è più: un account nuovo parte senza liste e crea quelle che gli servono. Quelle che avevi già restano liste normali, con le loro attività, e si possono condividere, mettere power o eliminare dal primo giorno.",
      ],
      fr: [
        "« Groupe » devient « liste » dans toute l'application : l'accueil, les réglages et le panneau parlent de listes.",
        "Le dossier personnel disparaît : un nouveau compte démarre sans liste et crée celles dont il a besoin. Celles que vous aviez déjà restent des listes normales, avec leurs tâches, et peuvent être partagées, dotées du power ou supprimées dès le premier jour.",
      ],
      de: [
        "„Gruppe“ heißt jetzt „Liste“ in der ganzen App: Startseite, Einstellungen und Panel sprechen von Listen.",
        "Der persönliche Ordner ist weg: Ein neues Konto startet ohne Listen und legt die an, die es braucht. Deine bisherigen bleiben normale Listen mit ihren Aufgaben und lassen sich vom ersten Tag an teilen, mit Power versehen oder löschen.",
      ],
      pt: [
        "«Grupo» passa a chamar-se «lista» em toda a aplicação: a portada, as definições e o painel falam de listas.",
        "Acabou a pasta pessoal: uma conta nova começa sem listas e cria as que precisar. As que já tinhas ficam como listas normais, com as suas tarefas, e podem ser partilhadas, receber power ou apagadas desde o primeiro dia.",
      ],
      gl: [
        "«Grupo» pasa a chamarse «lista» en toda a aplicación: a portada, os axustes e o panel falan de listas.",
        "Fóra a carpeta persoal: unha conta nova comeza sen listas e crea as que necesite. As que xa tiñas quedan como listas normais, coas súas tarefas, e pódense compartir, poñer power ou borrar desde o primeiro día.",
      ],
      eu: [
        "«Taldea» hemendik aurrera «zerrenda» da aplikazio osoan: azala, ezarpenak eta panela zerrendez mintzatzen dira.",
        "Karpeta pertsonala desagertu da: kontu berri bat zerrendarik gabe hasi eta behar dituenak sortzen ditu. Lehen zenituenak zerrenda arrunt gisa geratzen dira, beren zereginekin, eta lehen egunetik partekatu, power jarri edo ezabatu daitezke.",
      ],
    },
  },
];

/** The version this deployment serves; the newest changelog entry. */
export const WEB_VERSION = CHANGELOG[0]?.version ?? "0.0.0";
