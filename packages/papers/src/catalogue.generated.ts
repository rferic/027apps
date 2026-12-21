// Generated from docs/tasks/sprint-28-documentos/spec.md §4.8 and §13.1 by
// packages/papers/scripts/generate-catalogue.mjs. Do not edit by hand.
export const DOCUMENT_LOCALES = ["en","es","ca","it","fr","de","pt","gl","eu"] as const;
export type DocumentLocale = (typeof DOCUMENT_LOCALES)[number];
export const DOCUMENT_CATEGORY_COLORS = ["teal","emerald","indigo","violet","amber","rose","sky","slate","graphite","cyan"] as const;
export type DocumentCategoryColor = (typeof DOCUMENT_CATEGORY_COLORS)[number];
export const DOCUMENT_CATEGORY_ICONS = ["user","id-card","passport","car","heart-pulse","syringe","clipboard-check","shield","file-badge","file-pen","umbrella","home","key","scroll","zap","plane","stamp","stethoscope","file","folder"] as const;
export type DocumentCategoryIcon = (typeof DOCUMENT_CATEGORY_ICONS)[number];
export type DocumentLabels = Record<DocumentLocale, string>;
export interface DocumentGroup {
  readonly key: string;
  readonly label: string;
  readonly sort_order: number;
  readonly color: DocumentCategoryColor;
  readonly icon: DocumentCategoryIcon;
  readonly labels: DocumentLabels;
}
export interface DocumentCategory {
  readonly key: string;
  readonly group_key: string;
  readonly label: string;
  readonly sort_order: number;
  readonly is_fallback: boolean;
  readonly color: DocumentCategoryColor;
  readonly icon: DocumentCategoryIcon;
  readonly labels: DocumentLabels;
}
export interface DocumentLabelSet {
  readonly key: string;
  readonly label: string;
  readonly labels: DocumentLabels;
}
export const DOCUMENT_GROUPS: readonly DocumentGroup[] = [
  {
    "key": "personal",
    "label": "Personal",
    "sort_order": 1,
    "color": "sky",
    "icon": "user",
    "labels": {
      "en": "Personal",
      "es": "Personal",
      "ca": "Personal",
      "it": "Personale",
      "fr": "Personnel",
      "de": "Persönlich",
      "pt": "Pessoal",
      "gl": "Persoal",
      "eu": "Pertsonala"
    }
  },
  {
    "key": "vehicle",
    "label": "Vehicle",
    "sort_order": 2,
    "color": "indigo",
    "icon": "car",
    "labels": {
      "en": "Vehicle",
      "es": "Vehículo",
      "ca": "Vehicle",
      "it": "Veicolo",
      "fr": "Véhicule",
      "de": "Fahrzeug",
      "pt": "Veículo",
      "gl": "Vehículo",
      "eu": "Ibilgailua"
    }
  },
  {
    "key": "home",
    "label": "Home",
    "sort_order": 3,
    "color": "amber",
    "icon": "home",
    "labels": {
      "en": "Home",
      "es": "Vivienda",
      "ca": "Habitatge",
      "it": "Casa",
      "fr": "Logement",
      "de": "Wohnen",
      "pt": "Habitação",
      "gl": "Vivenda",
      "eu": "Etxebizitza"
    }
  },
  {
    "key": "health_travel",
    "label": "Health and travel",
    "sort_order": 4,
    "color": "emerald",
    "icon": "heart-pulse",
    "labels": {
      "en": "Health and travel",
      "es": "Salud y viaje",
      "ca": "Salut i viatge",
      "it": "Salute e viaggi",
      "fr": "Santé et voyage",
      "de": "Gesundheit und Reisen",
      "pt": "Saúde e viagem",
      "gl": "Saúde e viaxe",
      "eu": "Osasuna eta bidaia"
    }
  },
  {
    "key": "other",
    "label": "Other",
    "sort_order": 5,
    "color": "graphite",
    "icon": "folder",
    "labels": {
      "en": "Other",
      "es": "Otros",
      "ca": "Altres",
      "it": "Altro",
      "fr": "Autres",
      "de": "Sonstiges",
      "pt": "Outros",
      "gl": "Outros",
      "eu": "Besteak"
    }
  }
];
export const DOCUMENT_CATEGORIES: readonly DocumentCategory[] = [
  {
    "key": "personal.dni",
    "group_key": "personal",
    "label": "Identity card",
    "sort_order": 1,
    "is_fallback": false,
    "color": "sky",
    "icon": "id-card",
    "labels": {
      "en": "Identity card",
      "es": "DNI",
      "ca": "DNI",
      "it": "Carta d'identità",
      "fr": "Carte d'identité",
      "de": "Personalausweis",
      "pt": "Documento de identificação",
      "gl": "DNI",
      "eu": "NAN"
    }
  },
  {
    "key": "personal.passport",
    "group_key": "personal",
    "label": "Passport",
    "sort_order": 2,
    "is_fallback": false,
    "color": "indigo",
    "icon": "passport",
    "labels": {
      "en": "Passport",
      "es": "Pasaporte",
      "ca": "Passaport",
      "it": "Passaporto",
      "fr": "Passeport",
      "de": "Reisepass",
      "pt": "Passaporte",
      "gl": "Pasaporte",
      "eu": "Pasaporte"
    }
  },
  {
    "key": "personal.driving_licence",
    "group_key": "personal",
    "label": "Driving licence",
    "sort_order": 3,
    "is_fallback": false,
    "color": "teal",
    "icon": "car",
    "labels": {
      "en": "Driving licence",
      "es": "Carnet de conducir",
      "ca": "Carnet de conduir",
      "it": "Patente di guida",
      "fr": "Permis de conduire",
      "de": "Führerschein",
      "pt": "Carta de condução",
      "gl": "Carnet de conducir",
      "eu": "Gidabaimena"
    }
  },
  {
    "key": "personal.health_card",
    "group_key": "personal",
    "label": "Health card",
    "sort_order": 4,
    "is_fallback": false,
    "color": "emerald",
    "icon": "heart-pulse",
    "labels": {
      "en": "Health card",
      "es": "Tarjeta sanitaria",
      "ca": "Targeta sanitària",
      "it": "Tessera sanitaria",
      "fr": "Carte vitale",
      "de": "Gesundheitskarte",
      "pt": "Cartão de saúde",
      "gl": "Tarxeta sanitaria",
      "eu": "Osasun-txartela"
    }
  },
  {
    "key": "personal.vaccination_certificate",
    "group_key": "personal",
    "label": "Vaccination certificate",
    "sort_order": 5,
    "is_fallback": false,
    "color": "cyan",
    "icon": "syringe",
    "labels": {
      "en": "Vaccination certificate",
      "es": "Certificado de vacunación",
      "ca": "Certificat de vacunació",
      "it": "Certificato di vaccinazione",
      "fr": "Certificat de vaccination",
      "de": "Impfnachweis",
      "pt": "Certificado de vacinação",
      "gl": "Certificado de vacinación",
      "eu": "Txertaketa-agiria"
    }
  },
  {
    "key": "vehicle.inspection",
    "group_key": "vehicle",
    "label": "Vehicle inspection",
    "sort_order": 6,
    "is_fallback": false,
    "color": "amber",
    "icon": "clipboard-check",
    "labels": {
      "en": "Vehicle inspection",
      "es": "ITV",
      "ca": "ITV",
      "it": "Revisione auto",
      "fr": "Contrôle technique",
      "de": "Hauptuntersuchung",
      "pt": "Inspeção periódica",
      "gl": "ITV",
      "eu": "ITV"
    }
  },
  {
    "key": "vehicle.insurance",
    "group_key": "vehicle",
    "label": "Vehicle insurance",
    "sort_order": 7,
    "is_fallback": false,
    "color": "rose",
    "icon": "shield",
    "labels": {
      "en": "Vehicle insurance",
      "es": "Seguro de vehículo",
      "ca": "Assegurança de vehicle",
      "it": "Assicurazione auto",
      "fr": "Assurance auto",
      "de": "Kfz-Versicherung",
      "pt": "Seguro do veículo",
      "gl": "Seguro do veículo",
      "eu": "Ibilgailuaren asegurua"
    }
  },
  {
    "key": "vehicle.registration",
    "group_key": "vehicle",
    "label": "Vehicle registration",
    "sort_order": 8,
    "is_fallback": false,
    "color": "slate",
    "icon": "file-badge",
    "labels": {
      "en": "Vehicle registration",
      "es": "Permiso de circulación",
      "ca": "Permís de circulació",
      "it": "Libretto di circolazione",
      "fr": "Certificat d'immatriculation",
      "de": "Zulassungsbescheinigung",
      "pt": "Certificado de matrícula",
      "gl": "Permiso de circulación",
      "eu": "Zirkulazio-baimena"
    }
  },
  {
    "key": "vehicle.bill_of_sale",
    "group_key": "vehicle",
    "label": "Bill of sale",
    "sort_order": 9,
    "is_fallback": false,
    "color": "violet",
    "icon": "file-pen",
    "labels": {
      "en": "Bill of sale",
      "es": "Contrato de compraventa",
      "ca": "Contracte de compravenda",
      "it": "Contratto di compravendita",
      "fr": "Contrat de vente",
      "de": "Kaufvertrag",
      "pt": "Contrato de compra e venda",
      "gl": "Contrato de compravenda",
      "eu": "Salerosketa-kontratua"
    }
  },
  {
    "key": "home.insurance",
    "group_key": "home",
    "label": "Home insurance",
    "sort_order": 10,
    "is_fallback": false,
    "color": "amber",
    "icon": "umbrella",
    "labels": {
      "en": "Home insurance",
      "es": "Seguro de hogar",
      "ca": "Assegurança de la llar",
      "it": "Assicurazione casa",
      "fr": "Assurance habitation",
      "de": "Hausratversicherung",
      "pt": "Seguro de habitação",
      "gl": "Seguro do fogar",
      "eu": "Etxeko asegurua"
    }
  },
  {
    "key": "home.lease",
    "group_key": "home",
    "label": "Lease agreement",
    "sort_order": 11,
    "is_fallback": false,
    "color": "teal",
    "icon": "key",
    "labels": {
      "en": "Lease agreement",
      "es": "Contrato de alquiler",
      "ca": "Contracte de lloguer",
      "it": "Contratto di locazione",
      "fr": "Contrat de location",
      "de": "Mietvertrag",
      "pt": "Contrato de arrendamento",
      "gl": "Contrato de aluguer",
      "eu": "Alokairu-kontratua"
    }
  },
  {
    "key": "home.deed",
    "group_key": "home",
    "label": "Title deed",
    "sort_order": 12,
    "is_fallback": false,
    "color": "violet",
    "icon": "scroll",
    "labels": {
      "en": "Title deed",
      "es": "Escritura",
      "ca": "Escriptura",
      "it": "Atto di proprietà",
      "fr": "Acte de propriété",
      "de": "Eigentumsurkunde",
      "pt": "Escritura",
      "gl": "Escritura",
      "eu": "Jabetza-agiria"
    }
  },
  {
    "key": "home.energy_certificate",
    "group_key": "home",
    "label": "Energy certificate",
    "sort_order": 13,
    "is_fallback": false,
    "color": "emerald",
    "icon": "zap",
    "labels": {
      "en": "Energy certificate",
      "es": "Certificado energético",
      "ca": "Certificat energètic",
      "it": "Certificato energetico",
      "fr": "Diagnostic de performance énergétique",
      "de": "Energieausweis",
      "pt": "Certificado energético",
      "gl": "Certificado enerxético",
      "eu": "Ziurtagiri energetikoa"
    }
  },
  {
    "key": "health_travel.travel_insurance",
    "group_key": "health_travel",
    "label": "Travel insurance",
    "sort_order": 14,
    "is_fallback": false,
    "color": "sky",
    "icon": "plane",
    "labels": {
      "en": "Travel insurance",
      "es": "Seguro de viaje",
      "ca": "Assegurança de viatge",
      "it": "Assicurazione di viaggio",
      "fr": "Assurance voyage",
      "de": "Reiseversicherung",
      "pt": "Seguro de viagem",
      "gl": "Seguro de viaxe",
      "eu": "Bidaia-asegurua"
    }
  },
  {
    "key": "health_travel.visa",
    "group_key": "health_travel",
    "label": "Visa",
    "sort_order": 15,
    "is_fallback": false,
    "color": "indigo",
    "icon": "stamp",
    "labels": {
      "en": "Visa",
      "es": "Visado",
      "ca": "Visat",
      "it": "Visto",
      "fr": "Visa",
      "de": "Visum",
      "pt": "Visto",
      "gl": "Visado",
      "eu": "Bisa"
    }
  },
  {
    "key": "health_travel.medical_insurance",
    "group_key": "health_travel",
    "label": "Medical insurance",
    "sort_order": 16,
    "is_fallback": false,
    "color": "rose",
    "icon": "stethoscope",
    "labels": {
      "en": "Medical insurance",
      "es": "Seguro médico",
      "ca": "Assegurança mèdica",
      "it": "Assicurazione sanitaria",
      "fr": "Assurance santé",
      "de": "Krankenversicherung",
      "pt": "Seguro de saúde",
      "gl": "Seguro médico",
      "eu": "Aseguru medikoa"
    }
  },
  {
    "key": "other.other",
    "group_key": "other",
    "label": "Other",
    "sort_order": 17,
    "is_fallback": true,
    "color": "graphite",
    "icon": "file",
    "labels": {
      "en": "Other",
      "es": "Otros",
      "ca": "Altres",
      "it": "Altro",
      "fr": "Autres",
      "de": "Sonstiges",
      "pt": "Outros",
      "gl": "Outros",
      "eu": "Besteak"
    }
  }
];
export const DOCUMENT_STATES: readonly DocumentLabelSet[] = [
  {
    "key": "pending",
    "label": "Pending",
    "labels": {
      "en": "Pending",
      "es": "Pendiente",
      "ca": "Pendent",
      "it": "In attesa",
      "fr": "En attente",
      "de": "Ausstehend",
      "pt": "Pendente",
      "gl": "Pendente",
      "eu": "Zain"
    }
  },
  {
    "key": "in_progress",
    "label": "In progress",
    "labels": {
      "en": "In progress",
      "es": "En trámite",
      "ca": "En tràmit",
      "it": "In corso",
      "fr": "En cours",
      "de": "In Bearbeitung",
      "pt": "Em processo",
      "gl": "En trámite",
      "eu": "Izapidetzen"
    }
  },
  {
    "key": "renewed",
    "label": "Renewed",
    "labels": {
      "en": "Renewed",
      "es": "Renovado",
      "ca": "Renovat",
      "it": "Rinnovato",
      "fr": "Renouvelé",
      "de": "Erneuert",
      "pt": "Renovado",
      "gl": "Renovado",
      "eu": "Berrituta"
    }
  }
];
export const DOCUMENT_EXPIRY_LABELS: readonly DocumentLabelSet[] = [
  {
    "key": "{document} expires in {days} days",
    "label": "{document} expires in {days} days",
    "labels": {
      "en": "{document} expires in {days} days",
      "es": "{document} caduca en {days} días",
      "ca": "{document} caduca en {days} dies",
      "it": "{document} scade tra {days} giorni",
      "fr": "{document} expire dans {days} jours",
      "de": "{document} läuft in {days} Tagen ab",
      "pt": "{document} expira em {days} dias",
      "gl": "{document} caduca en {days} días",
      "eu": "{document} {days} egun barru iraungiko da"
    }
  },
  {
    "key": "Expires today",
    "label": "Expires today",
    "labels": {
      "en": "Expires today",
      "es": "Caduca hoy",
      "ca": "Caduca avui",
      "it": "Scade oggi",
      "fr": "Expire aujourd'hui",
      "de": "Läuft heute ab",
      "pt": "Expira hoje",
      "gl": "Caduca hoxe",
      "eu": "Gaur iraungitzen da"
    }
  },
  {
    "key": "Expired {days} days ago",
    "label": "Expired {days} days ago",
    "labels": {
      "en": "Expired {days} days ago",
      "es": "Caducado hace {days} días",
      "ca": "Caducat fa {days} dies",
      "it": "Scaduto da {days} giorni",
      "fr": "Expiré depuis {days} jours",
      "de": "Seit {days} Tagen abgelaufen",
      "pt": "Expirado há {days} dias",
      "gl": "Caducado hai {days} días",
      "eu": "Duela {days} egun iraungita"
    }
  },
  {
    "key": "Up to date",
    "label": "Up to date",
    "labels": {
      "en": "Up to date",
      "es": "Al día",
      "ca": "Al dia",
      "it": "In regola",
      "fr": "À jour",
      "de": "Aktuell",
      "pt": "Em dia",
      "gl": "Ao día",
      "eu": "Eguneratuta"
    }
  },
  {
    "key": "No expiry date",
    "label": "No expiry date",
    "labels": {
      "en": "No expiry date",
      "es": "Sin caducidad",
      "ca": "Sense caducitat",
      "it": "Senza scadenza",
      "fr": "Sans expiration",
      "de": "Ohne Ablaufdatum",
      "pt": "Sem validade",
      "gl": "Sen caducidade",
      "eu": "Caducidadarik gabe"
    }
  },
  {
    "key": "Expiring soon",
    "label": "Expiring soon",
    "labels": {
      "en": "Expiring soon",
      "es": "Por vencer",
      "ca": "Per vèncer",
      "it": "In scadenza",
      "fr": "Bientôt expiré",
      "de": "Bald ablaufend",
      "pt": "A vencer",
      "gl": "Por vencer",
      "eu": "Laster iraungitzen"
    }
  },
  {
    "key": "Renew: {document}",
    "label": "Renew: {document}",
    "labels": {
      "en": "Renew: {document}",
      "es": "Renovar: {document}",
      "ca": "Renovar: {document}",
      "it": "Rinnovare: {document}",
      "fr": "Renouveler : {document}",
      "de": "Erneuern: {document}",
      "pt": "Renovar: {document}",
      "gl": "Renovar: {document}",
      "eu": "Berritu: {document}"
    }
  }
];
export const DOCUMENT_EXPIRY_UI_LABELS: readonly DocumentLabelSet[] = [
  {
    "key": "Expires in {days} days",
    "label": "Expires in {days} days",
    "labels": {
      "en": "Expires in {days} days",
      "es": "Caduca en {days} días",
      "ca": "Caduca en {days} dies",
      "it": "Scade tra {days} giorni",
      "fr": "Expire dans {days} jours",
      "de": "Läuft in {days} Tagen ab",
      "pt": "Expira em {days} dias",
      "gl": "Caduca en {days} días",
      "eu": "{days} egun barru iraungiko da"
    }
  },
  {
    "key": "≤ {days} days",
    "label": "≤ {days} days",
    "labels": {
      "en": "≤ {days} days",
      "es": "≤ {days} días",
      "ca": "≤ {days} dies",
      "it": "≤ {days} giorni",
      "fr": "≤ {days} jours",
      "de": "≤ {days} Tagen",
      "pt": "≤ {days} dias",
      "gl": "≤ {days} días",
      "eu": "≤ {days} egun"
    }
  }
];
