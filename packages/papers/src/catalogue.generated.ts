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
    "label": "Personal and identity",
    "sort_order": 1,
    "color": "sky",
    "icon": "user",
    "labels": {
      "en": "Personal and identity",
      "es": "Personal e identidad",
      "ca": "Personal i identitat",
      "it": "Personale e identità",
      "fr": "Personnel et identité",
      "de": "Persönliches und Identität",
      "pt": "Pessoal e identidade",
      "gl": "Persoal e identidade",
      "eu": "Pertsonala eta nortasuna"
    }
  },
  {
    "key": "family",
    "label": "Family and children",
    "sort_order": 2,
    "color": "rose",
    "icon": "user",
    "labels": {
      "en": "Family and children",
      "es": "Familia e hijos",
      "ca": "Família i fills",
      "it": "Famiglia e figli",
      "fr": "Famille et enfants",
      "de": "Familie und Kinder",
      "pt": "Família e filhos",
      "gl": "Familia e fillos",
      "eu": "Familia eta seme-alabak"
    }
  },
  {
    "key": "health",
    "label": "Health",
    "sort_order": 3,
    "color": "emerald",
    "icon": "heart-pulse",
    "labels": {
      "en": "Health",
      "es": "Salud",
      "ca": "Salut",
      "it": "Salute",
      "fr": "Santé",
      "de": "Gesundheit",
      "pt": "Saúde",
      "gl": "Saúde",
      "eu": "Osasuna"
    }
  },
  {
    "key": "work",
    "label": "Work",
    "sort_order": 4,
    "color": "slate",
    "icon": "clipboard-check",
    "labels": {
      "en": "Work",
      "es": "Trabajo",
      "ca": "Treball",
      "it": "Lavoro",
      "fr": "Travail",
      "de": "Arbeit",
      "pt": "Trabalho",
      "gl": "Traballo",
      "eu": "Lana"
    }
  },
  {
    "key": "home",
    "label": "Home",
    "sort_order": 5,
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
    "key": "vehicle",
    "label": "Vehicle",
    "sort_order": 6,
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
    "key": "education",
    "label": "Education",
    "sort_order": 7,
    "color": "violet",
    "icon": "scroll",
    "labels": {
      "en": "Education",
      "es": "Estudios",
      "ca": "Estudis",
      "it": "Studi",
      "fr": "Études",
      "de": "Ausbildung",
      "pt": "Estudos",
      "gl": "Estudos",
      "eu": "Ikasketak"
    }
  },
  {
    "key": "travel",
    "label": "Travel",
    "sort_order": 8,
    "color": "cyan",
    "icon": "plane",
    "labels": {
      "en": "Travel",
      "es": "Viajes",
      "ca": "Viatges",
      "it": "Viaggi",
      "fr": "Voyages",
      "de": "Reisen",
      "pt": "Viagens",
      "gl": "Viaxes",
      "eu": "Bidaiak"
    }
  },
  {
    "key": "pets",
    "label": "Pets",
    "sort_order": 9,
    "color": "teal",
    "icon": "heart-pulse",
    "labels": {
      "en": "Pets",
      "es": "Mascotas",
      "ca": "Mascotes",
      "it": "Animali domestici",
      "fr": "Animaux",
      "de": "Haustiere",
      "pt": "Animais de estimação",
      "gl": "Mascotas",
      "eu": "Maskotak"
    }
  },
  {
    "key": "other",
    "label": "Other",
    "sort_order": 10,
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
    "key": "personal.birth_certificate",
    "group_key": "personal",
    "label": "Birth certificate",
    "sort_order": 4,
    "is_fallback": false,
    "color": "violet",
    "icon": "scroll",
    "labels": {
      "en": "Birth certificate",
      "es": "Certificado de nacimiento",
      "ca": "Certificat de naixement",
      "it": "Certificato di nascita",
      "fr": "Acte de naissance",
      "de": "Geburtsurkunde",
      "pt": "Certidão de nascimento",
      "gl": "Certificado de nacemento",
      "eu": "Jaiotza-ziurtagiria"
    }
  },
  {
    "key": "personal.marriage_certificate",
    "group_key": "personal",
    "label": "Marriage certificate",
    "sort_order": 5,
    "is_fallback": false,
    "color": "rose",
    "icon": "file-badge",
    "labels": {
      "en": "Marriage certificate",
      "es": "Certificado de matrimonio",
      "ca": "Certificat de matrimoni",
      "it": "Certificato di matrimonio",
      "fr": "Acte de mariage",
      "de": "Heiratsurkunde",
      "pt": "Certidão de casamento",
      "gl": "Certificado de matrimonio",
      "eu": "Ezkontza-ziurtagiria"
    }
  },
  {
    "key": "personal.criminal_record",
    "group_key": "personal",
    "label": "Criminal record certificate",
    "sort_order": 6,
    "is_fallback": false,
    "color": "slate",
    "icon": "shield",
    "labels": {
      "en": "Criminal record certificate",
      "es": "Antecedentes penales",
      "ca": "Antecedents penals",
      "it": "Certificato del casellario giudiziale",
      "fr": "Casier judiciaire",
      "de": "Führungszeugnis",
      "pt": "Registo criminal",
      "gl": "Antecedentes penais",
      "eu": "Zigor-aurrekarien ziurtagiria"
    }
  },
  {
    "key": "personal.card",
    "group_key": "personal",
    "label": "Card",
    "sort_order": 7,
    "is_fallback": false,
    "color": "cyan",
    "icon": "id-card",
    "labels": {
      "en": "Card",
      "es": "Tarjeta",
      "ca": "Targeta",
      "it": "Carta",
      "fr": "Carte",
      "de": "Karte",
      "pt": "Cartão",
      "gl": "Tarxeta",
      "eu": "Txartela"
    }
  },
  {
    "key": "family.family_book",
    "group_key": "family",
    "label": "Family book",
    "sort_order": 8,
    "is_fallback": false,
    "color": "rose",
    "icon": "home",
    "labels": {
      "en": "Family book",
      "es": "Libro de familia",
      "ca": "Llibre de família",
      "it": "Libretto di famiglia",
      "fr": "Livret de famille",
      "de": "Familienstammbuch",
      "pt": "Livro de família",
      "gl": "Libro de familia",
      "eu": "Familia-liburua"
    }
  },
  {
    "key": "family.custody",
    "group_key": "family",
    "label": "Custody or guardianship",
    "sort_order": 9,
    "is_fallback": false,
    "color": "teal",
    "icon": "shield",
    "labels": {
      "en": "Custody or guardianship",
      "es": "Custodia o tutela",
      "ca": "Custòdia o tutela",
      "it": "Affidamento o tutela",
      "fr": "Garde ou tutelle",
      "de": "Sorgerecht oder Vormundschaft",
      "pt": "Custódia ou tutela",
      "gl": "Custodia ou tutela",
      "eu": "Zaintza edo tutoretza"
    }
  },
  {
    "key": "family.minor_travel_permit",
    "group_key": "family",
    "label": "Minor travel permit",
    "sort_order": 10,
    "is_fallback": false,
    "color": "sky",
    "icon": "stamp",
    "labels": {
      "en": "Minor travel permit",
      "es": "Permiso de viaje de menores",
      "ca": "Permís de viatge de menors",
      "it": "Permesso di viaggio per minori",
      "fr": "Autorisation de voyage pour mineurs",
      "de": "Reisegenehmigung für Minderjährige",
      "pt": "Autorização de viagem para menores",
      "gl": "Permiso de viaxe de menores",
      "eu": "Adingabeen bidaia-baimena"
    }
  },
  {
    "key": "family.school_scholarship",
    "group_key": "family",
    "label": "School scholarship or aid",
    "sort_order": 11,
    "is_fallback": false,
    "color": "amber",
    "icon": "file-badge",
    "labels": {
      "en": "School scholarship or aid",
      "es": "Beca o ayuda escolar",
      "ca": "Beca o ajut escolar",
      "it": "Borsa di studio o aiuto scolastico",
      "fr": "Bourse ou aide scolaire",
      "de": "Stipendium oder Schulbeihilfe",
      "pt": "Bolsa ou apoio escolar",
      "gl": "Bolsa ou axuda escolar",
      "eu": "Beka edo laguntza eskolarra"
    }
  },
  {
    "key": "health.health_card",
    "group_key": "health",
    "label": "Health card",
    "sort_order": 12,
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
    "key": "health.vaccination_certificate",
    "group_key": "health",
    "label": "Vaccination certificate",
    "sort_order": 13,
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
    "key": "health.medical_insurance",
    "group_key": "health",
    "label": "Medical insurance",
    "sort_order": 14,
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
    "key": "health.medical_report",
    "group_key": "health",
    "label": "Medical report",
    "sort_order": 15,
    "is_fallback": false,
    "color": "emerald",
    "icon": "clipboard-check",
    "labels": {
      "en": "Medical report",
      "es": "Informe médico",
      "ca": "Informe mèdic",
      "it": "Referto medico",
      "fr": "Rapport médical",
      "de": "Arztbericht",
      "pt": "Relatório médico",
      "gl": "Informe médico",
      "eu": "Txosten medikoa"
    }
  },
  {
    "key": "work.employment_contract",
    "group_key": "work",
    "label": "Employment contract",
    "sort_order": 16,
    "is_fallback": false,
    "color": "slate",
    "icon": "file-pen",
    "labels": {
      "en": "Employment contract",
      "es": "Contrato de trabajo",
      "ca": "Contracte de treball",
      "it": "Contratto di lavoro",
      "fr": "Contrat de travail",
      "de": "Arbeitsvertrag",
      "pt": "Contrato de trabalho",
      "gl": "Contrato de traballo",
      "eu": "Lan-kontratua"
    }
  },
  {
    "key": "work.payslip",
    "group_key": "work",
    "label": "Payslip",
    "sort_order": 17,
    "is_fallback": false,
    "color": "emerald",
    "icon": "file-badge",
    "labels": {
      "en": "Payslip",
      "es": "Nómina",
      "ca": "Nòmina",
      "it": "Busta paga",
      "fr": "Bulletin de paie",
      "de": "Gehaltsabrechnung",
      "pt": "Recibo de vencimento",
      "gl": "Nómina",
      "eu": "Nominazkia"
    }
  },
  {
    "key": "work.work_history",
    "group_key": "work",
    "label": "Work history report",
    "sort_order": 18,
    "is_fallback": false,
    "color": "sky",
    "icon": "clipboard-check",
    "labels": {
      "en": "Work history report",
      "es": "Vida laboral",
      "ca": "Vida laboral",
      "it": "Estratto conto contributivo",
      "fr": "Relevé de carrière",
      "de": "Versicherungsverlauf",
      "pt": "Carreira contributiva",
      "gl": "Vida laboral",
      "eu": "Lan-bizitzaren txostena"
    }
  },
  {
    "key": "work.employer_certificate",
    "group_key": "work",
    "label": "Employer certificate",
    "sort_order": 19,
    "is_fallback": false,
    "color": "indigo",
    "icon": "file-badge",
    "labels": {
      "en": "Employer certificate",
      "es": "Certificado de empresa",
      "ca": "Certificat d'empresa",
      "it": "Certificato aziendale",
      "fr": "Attestation employeur",
      "de": "Arbeitgeberbescheinigung",
      "pt": "Certificado da entidade empregadora",
      "gl": "Certificado de empresa",
      "eu": "Enpresaren ziurtagiria"
    }
  },
  {
    "key": "work.severance",
    "group_key": "work",
    "label": "Severance settlement",
    "sort_order": 20,
    "is_fallback": false,
    "color": "rose",
    "icon": "file-pen",
    "labels": {
      "en": "Severance settlement",
      "es": "Finiquito",
      "ca": "Liquidació",
      "it": "Liquidazione finale",
      "fr": "Solde de tout compte",
      "de": "Abschlussabrechnung",
      "pt": "Acerto final",
      "gl": "Liquidación",
      "eu": "Likidazioa"
    }
  },
  {
    "key": "work.tax_return",
    "group_key": "work",
    "label": "Income tax return",
    "sort_order": 21,
    "is_fallback": false,
    "color": "violet",
    "icon": "file",
    "labels": {
      "en": "Income tax return",
      "es": "Declaración de la renta",
      "ca": "Declaració de la renda",
      "it": "Dichiarazione dei redditi",
      "fr": "Déclaration de revenus",
      "de": "Steuererklärung",
      "pt": "Declaração de IRS",
      "gl": "Declaración da renda",
      "eu": "Errenta-aitorpena"
    }
  },
  {
    "key": "home.deed",
    "group_key": "home",
    "label": "Title deed",
    "sort_order": 22,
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
    "key": "home.lease",
    "group_key": "home",
    "label": "Lease agreement",
    "sort_order": 23,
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
    "key": "home.insurance",
    "group_key": "home",
    "label": "Home insurance",
    "sort_order": 24,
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
    "key": "home.energy_certificate",
    "group_key": "home",
    "label": "Energy certificate",
    "sort_order": 25,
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
    "key": "home.mortgage",
    "group_key": "home",
    "label": "Mortgage",
    "sort_order": 26,
    "is_fallback": false,
    "color": "indigo",
    "icon": "key",
    "labels": {
      "en": "Mortgage",
      "es": "Hipoteca",
      "ca": "Hipoteca",
      "it": "Mutuo ipotecario",
      "fr": "Prêt immobilier",
      "de": "Hypothek",
      "pt": "Crédito habitação",
      "gl": "Hipoteca",
      "eu": "Hipoteca"
    }
  },
  {
    "key": "vehicle.registration",
    "group_key": "vehicle",
    "label": "Vehicle registration",
    "sort_order": 27,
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
    "key": "vehicle.inspection",
    "group_key": "vehicle",
    "label": "Vehicle inspection",
    "sort_order": 28,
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
    "sort_order": 29,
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
    "key": "vehicle.bill_of_sale",
    "group_key": "vehicle",
    "label": "Bill of sale",
    "sort_order": 30,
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
    "key": "education.degree",
    "group_key": "education",
    "label": "Academic degree",
    "sort_order": 31,
    "is_fallback": false,
    "color": "violet",
    "icon": "scroll",
    "labels": {
      "en": "Academic degree",
      "es": "Título académico",
      "ca": "Títol acadèmic",
      "it": "Titolo di studio",
      "fr": "Diplôme universitaire",
      "de": "Hochschulabschluss",
      "pt": "Diploma académico",
      "gl": "Título académico",
      "eu": "Titulu akademikoa"
    }
  },
  {
    "key": "education.academic_certificate",
    "group_key": "education",
    "label": "Academic certificate",
    "sort_order": 32,
    "is_fallback": false,
    "color": "sky",
    "icon": "file-badge",
    "labels": {
      "en": "Academic certificate",
      "es": "Certificado de estudios",
      "ca": "Certificat d'estudis",
      "it": "Certificato di studi",
      "fr": "Certificat de scolarité",
      "de": "Studienbescheinigung",
      "pt": "Certificado de estudos",
      "gl": "Certificado de estudos",
      "eu": "Ikasketa-ziurtagiria"
    }
  },
  {
    "key": "education.enrollment",
    "group_key": "education",
    "label": "Enrolment",
    "sort_order": 33,
    "is_fallback": false,
    "color": "teal",
    "icon": "clipboard-check",
    "labels": {
      "en": "Enrolment",
      "es": "Matrícula",
      "ca": "Matrícula",
      "it": "Immatricolazione",
      "fr": "Inscription",
      "de": "Immatrikulation",
      "pt": "Matrícula",
      "gl": "Matrícula",
      "eu": "Matrikula"
    }
  },
  {
    "key": "travel.visa",
    "group_key": "travel",
    "label": "Visa",
    "sort_order": 34,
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
    "key": "travel.travel_insurance",
    "group_key": "travel",
    "label": "Travel insurance",
    "sort_order": 35,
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
    "key": "travel.booking",
    "group_key": "travel",
    "label": "Travel booking",
    "sort_order": 36,
    "is_fallback": false,
    "color": "amber",
    "icon": "clipboard-check",
    "labels": {
      "en": "Travel booking",
      "es": "Reserva de viaje",
      "ca": "Reserva de viatge",
      "it": "Prenotazione di viaggio",
      "fr": "Réservation de voyage",
      "de": "Reisebuchung",
      "pt": "Reserva de viagem",
      "gl": "Reserva de viaxe",
      "eu": "Bidaia-erreserba"
    }
  },
  {
    "key": "pets.vet_record",
    "group_key": "pets",
    "label": "Veterinary record",
    "sort_order": 37,
    "is_fallback": false,
    "color": "teal",
    "icon": "heart-pulse",
    "labels": {
      "en": "Veterinary record",
      "es": "Cartilla veterinaria",
      "ca": "Cartilla veterinària",
      "it": "Libretto sanitario veterinario",
      "fr": "Carnet de santé vétérinaire",
      "de": "Heimtierausweis",
      "pt": "Boletim veterinário",
      "gl": "Cartilla veterinaria",
      "eu": "Albaitaritza-txartela"
    }
  },
  {
    "key": "pets.insurance",
    "group_key": "pets",
    "label": "Pet insurance",
    "sort_order": 38,
    "is_fallback": false,
    "color": "rose",
    "icon": "shield",
    "labels": {
      "en": "Pet insurance",
      "es": "Seguro de mascota",
      "ca": "Assegurança de mascota",
      "it": "Assicurazione per animali",
      "fr": "Assurance animaux",
      "de": "Haustierversicherung",
      "pt": "Seguro para animais",
      "gl": "Seguro de mascota",
      "eu": "Maskoten asegurua"
    }
  },
  {
    "key": "other.other",
    "group_key": "other",
    "label": "Other",
    "sort_order": 39,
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
    "key": "Expires in 1 day",
    "label": "Expires in 1 day",
    "labels": {
      "en": "Expires in 1 day",
      "es": "Caduca en 1 día",
      "ca": "Caduca en 1 dia",
      "it": "Scade tra 1 giorno",
      "fr": "Expire dans 1 jour",
      "de": "Läuft in 1 Tag ab",
      "pt": "Expira em 1 dia",
      "gl": "Caduca en 1 día",
      "eu": "1 egun barru iraungiko da"
    }
  },
  {
    "key": "{document} expires in 1 day",
    "label": "{document} expires in 1 day",
    "labels": {
      "en": "{document} expires in 1 day",
      "es": "{document} caduca en 1 día",
      "ca": "{document} caduca en 1 dia",
      "it": "{document} scade tra 1 giorno",
      "fr": "{document} expire dans 1 jour",
      "de": "{document} läuft in 1 Tag ab",
      "pt": "{document} expira em 1 dia",
      "gl": "{document} caduca en 1 día",
      "eu": "{document} 1 egun barru iraungiko da"
    }
  },
  {
    "key": "Expired 1 day ago",
    "label": "Expired 1 day ago",
    "labels": {
      "en": "Expired 1 day ago",
      "es": "Caducado hace 1 día",
      "ca": "Caducat fa 1 dia",
      "it": "Scaduto da 1 giorno",
      "fr": "Expiré depuis 1 jour",
      "de": "Seit 1 Tag abgelaufen",
      "pt": "Expirado há 1 dia",
      "gl": "Caducado hai 1 día",
      "eu": "Duela 1 egun iraungita"
    }
  },
  {
    "key": "1 day before expiry",
    "label": "1 day before expiry",
    "labels": {
      "en": "1 day before expiry",
      "es": "1 día antes de caducar",
      "ca": "1 dia abans de caducar",
      "it": "1 giorno prima della scadenza",
      "fr": "1 jour avant l'expiration",
      "de": "1 Tag vor Ablauf",
      "pt": "1 dia antes da validade",
      "gl": "1 día antes de caducar",
      "eu": "Iraungitze-data baino 1 egun lehenago"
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
