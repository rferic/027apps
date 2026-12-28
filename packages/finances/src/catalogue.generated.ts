// Generated from docs/tasks/sprint-26-finanzas/spec.md §5.1 by
// packages/finances/scripts/generate-catalogue.mjs. Do not edit by hand.
import type { IconName } from "@027apps/core/icons";
export const FINANCES_LOCALES = ["en","es","ca","it","fr","de","pt","gl","eu"] as const;
export type FinancesLocale = (typeof FINANCES_LOCALES)[number];
export type FinancesLabels = Record<FinancesLocale, string>;
export const FINANCES_COLOR_SLOTS = ["teal","cyan","amber","orange","rose","emerald","violet","fuchsia","blue","sky","slate","red","indigo","lime"] as const;
export type FinancesColorSlot = (typeof FINANCES_COLOR_SLOTS)[number];
export interface FinancesGroup {
  readonly key: string;
  readonly label: string;
  readonly sort_order: number;
  readonly color_slot: FinancesColorSlot;
  readonly icon: IconName;
  readonly labels: FinancesLabels;
}
export interface FinancesCategory {
  readonly key: string;
  readonly group_key: string;
  readonly direction: "expense" | "income" | "internal";
  readonly sort_order: number;
  readonly label: string;
  readonly icon: IconName;
  readonly labels: FinancesLabels;
}
export const FINANCES_GROUPS: readonly FinancesGroup[] = [
  {
    "key": "home",
    "label": "Home",
    "sort_order": 1,
    "color_slot": "teal",
    "icon": "house",
    "labels": {
      "en": "Home",
      "es": "Hogar",
      "ca": "Llar",
      "it": "Casa",
      "fr": "Logement",
      "de": "Wohnen",
      "pt": "Casa",
      "gl": "Fogar",
      "eu": "Etxea"
    }
  },
  {
    "key": "utilities",
    "label": "Utilities",
    "sort_order": 2,
    "color_slot": "cyan",
    "icon": "plug",
    "labels": {
      "en": "Utilities",
      "es": "Suministros",
      "ca": "Subministraments",
      "it": "Utenze",
      "fr": "Charges",
      "de": "Energieversorgung",
      "pt": "Utilidades",
      "gl": "Subministracións",
      "eu": "Argindarrak"
    }
  },
  {
    "key": "food",
    "label": "Food",
    "sort_order": 3,
    "color_slot": "amber",
    "icon": "utensils",
    "labels": {
      "en": "Food",
      "es": "Alimentación",
      "ca": "Alimentació",
      "it": "Alimentari",
      "fr": "Alimentation",
      "de": "Lebensmittel",
      "pt": "Alimentação",
      "gl": "Alimentación",
      "eu": "Elikadura"
    }
  },
  {
    "key": "vehicle",
    "label": "Vehicle",
    "sort_order": 4,
    "color_slot": "orange",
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
    "key": "health",
    "label": "Health",
    "sort_order": 5,
    "color_slot": "rose",
    "icon": "medical-cross",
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
    "key": "family",
    "label": "Family and education",
    "sort_order": 6,
    "color_slot": "emerald",
    "icon": "users",
    "labels": {
      "en": "Family and education",
      "es": "Familia y educación",
      "ca": "Família i educació",
      "it": "Famiglia e istruzione",
      "fr": "Famille et éducation",
      "de": "Familie und Bildung",
      "pt": "Família e educação",
      "gl": "Familia e educación",
      "eu": "Familia eta hezkuntza"
    }
  },
  {
    "key": "leisure",
    "label": "Leisure",
    "sort_order": 7,
    "color_slot": "violet",
    "icon": "sparkles",
    "labels": {
      "en": "Leisure",
      "es": "Ocio",
      "ca": "Oci",
      "it": "Tempo libero",
      "fr": "Loisirs",
      "de": "Freizeit",
      "pt": "Lazer",
      "gl": "Lecer",
      "eu": "Ostia"
    }
  },
  {
    "key": "shopping",
    "label": "Shopping",
    "sort_order": 8,
    "color_slot": "fuchsia",
    "icon": "shopping-bag",
    "labels": {
      "en": "Shopping",
      "es": "Compras",
      "ca": "Compres",
      "it": "Acquisti",
      "fr": "Achats",
      "de": "Einkaufen",
      "pt": "Compras",
      "gl": "Compras",
      "eu": "Erosketak"
    }
  },
  {
    "key": "finance",
    "label": "Finance",
    "sort_order": 9,
    "color_slot": "blue",
    "icon": "landmark",
    "labels": {
      "en": "Finance",
      "es": "Finanzas",
      "ca": "Finances",
      "it": "Finanze",
      "fr": "Finances",
      "de": "Finanzen",
      "pt": "Finanças",
      "gl": "Finanzas",
      "eu": "Finantzak"
    }
  },
  {
    "key": "banca",
    "label": "Savings and investment",
    "sort_order": 10,
    "color_slot": "sky",
    "icon": "piggy-bank",
    "labels": {
      "en": "Savings and investment",
      "es": "Ahorro e inversión",
      "ca": "Estalvi i inversió",
      "it": "Risparmio e investimento",
      "fr": "Épargne et investissement",
      "de": "Sparen und Investieren",
      "pt": "Poupança e investimento",
      "gl": "Aforro e investimento",
      "eu": "Aurrezki eta inbertsioa"
    }
  },
  {
    "key": "internal",
    "label": "Internal",
    "sort_order": 11,
    "color_slot": "slate",
    "icon": "repeat",
    "labels": {
      "en": "Internal",
      "es": "Internos",
      "ca": "Interns",
      "it": "Interni",
      "fr": "Internes",
      "de": "Intern",
      "pt": "Internos",
      "gl": "Internos",
      "eu": "Barnekoak"
    }
  },
  {
    "key": "income",
    "label": "Income",
    "sort_order": 12,
    "color_slot": "lime",
    "icon": "trending-up",
    "labels": {
      "en": "Income",
      "es": "Ingresos",
      "ca": "Ingressos",
      "it": "Entrate",
      "fr": "Revenus",
      "de": "Einnahmen",
      "pt": "Receitas",
      "gl": "Ingresos",
      "eu": "Sarrerak"
    }
  },
  {
    "key": "otros",
    "label": "Other",
    "sort_order": 13,
    "color_slot": "red",
    "icon": "shapes",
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
  },
  {
    "key": "trabajo",
    "label": "Work",
    "sort_order": 14,
    "color_slot": "indigo",
    "icon": "briefcase",
    "labels": {
      "en": "Work",
      "es": "Trabajo",
      "ca": "Feina",
      "it": "Lavoro",
      "fr": "Travail",
      "de": "Arbeit",
      "pt": "Trabalho",
      "gl": "Traballo",
      "eu": "Lana"
    }
  }
];
export const FINANCES_CATEGORIES: readonly FinancesCategory[] = [
  {
    "key": "home.rent",
    "group_key": "home",
    "direction": "expense",
    "sort_order": 1,
    "label": "Rent",
    "icon": "key",
    "labels": {
      "en": "Rent",
      "es": "Alquiler",
      "ca": "Lloguer",
      "it": "Affitto",
      "fr": "Loyer",
      "de": "Miete",
      "pt": "Arrendamento",
      "gl": "Aluguer",
      "eu": "Alokairua"
    }
  },
  {
    "key": "home.mortgage",
    "group_key": "home",
    "direction": "expense",
    "sort_order": 2,
    "label": "Mortgage",
    "icon": "house-percent",
    "labels": {
      "en": "Mortgage",
      "es": "Hipoteca",
      "ca": "Hipoteca",
      "it": "Mutuo",
      "fr": "Prêt immobilier",
      "de": "Hypothek",
      "pt": "Hipoteca",
      "gl": "Hipoteca",
      "eu": "Hipoteka"
    }
  },
  {
    "key": "home.community",
    "group_key": "home",
    "direction": "expense",
    "sort_order": 3,
    "label": "Community fees",
    "icon": "buildings",
    "labels": {
      "en": "Community fees",
      "es": "Comunidad de vecinos",
      "ca": "Comunitat de veïns",
      "it": "Spese condominiali",
      "fr": "Charges de copropriété",
      "de": "Hausgeld",
      "pt": "Condomínio",
      "gl": "Comunidade de veciños",
      "eu": "Auzokide komunitatea"
    }
  },
  {
    "key": "home.insurance",
    "group_key": "home",
    "direction": "expense",
    "sort_order": 4,
    "label": "Home insurance",
    "icon": "shield-house",
    "labels": {
      "en": "Home insurance",
      "es": "Seguro del hogar",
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
    "key": "home.repairs",
    "group_key": "home",
    "direction": "expense",
    "sort_order": 5,
    "label": "Repairs and maintenance",
    "icon": "hammer",
    "labels": {
      "en": "Repairs and maintenance",
      "es": "Reparaciones y mantenimiento",
      "ca": "Reparacions i manteniment",
      "it": "Riparazioni e manutenzione",
      "fr": "Réparations et entretien",
      "de": "Reparaturen und Wartung",
      "pt": "Reparações e manutenção",
      "gl": "Reparacións e mantemento",
      "eu": "Konponketak eta mantentze-lanak"
    }
  },
  {
    "key": "home.goods",
    "group_key": "home",
    "direction": "expense",
    "sort_order": 6,
    "label": "Furniture and household goods",
    "icon": "sofa",
    "labels": {
      "en": "Furniture and household goods",
      "es": "Muebles y menaje",
      "ca": "Mobles i estris de la llar",
      "it": "Mobili e casalinghi",
      "fr": "Meubles et articles ménagers",
      "de": "Möbel und Haushaltswaren",
      "pt": "Móveis e artigos domésticos",
      "gl": "Mobles e útiles do fogar",
      "eu": "Altzariak eta etxeko tresneria"
    }
  },
  {
    "key": "utilities.electricity",
    "group_key": "utilities",
    "direction": "expense",
    "sort_order": 7,
    "label": "Electricity",
    "icon": "bolt",
    "labels": {
      "en": "Electricity",
      "es": "Luz",
      "ca": "Llum",
      "it": "Elettricità",
      "fr": "Électricité",
      "de": "Strom",
      "pt": "Eletricidade",
      "gl": "Luz",
      "eu": "Argindarra"
    }
  },
  {
    "key": "utilities.gas",
    "group_key": "utilities",
    "direction": "expense",
    "sort_order": 8,
    "label": "Gas",
    "icon": "flame",
    "labels": {
      "en": "Gas",
      "es": "Gas",
      "ca": "Gas",
      "it": "Gas",
      "fr": "Gaz",
      "de": "Gas",
      "pt": "Gás",
      "gl": "Gas",
      "eu": "Gasa"
    }
  },
  {
    "key": "utilities.water",
    "group_key": "utilities",
    "direction": "expense",
    "sort_order": 9,
    "label": "Water",
    "icon": "droplet",
    "labels": {
      "en": "Water",
      "es": "Agua",
      "ca": "Aigua",
      "it": "Acqua",
      "fr": "Eau",
      "de": "Wasser",
      "pt": "Água",
      "gl": "Auga",
      "eu": "Ura"
    }
  },
  {
    "key": "utilities.internet",
    "group_key": "utilities",
    "direction": "expense",
    "sort_order": 10,
    "label": "Internet",
    "icon": "wifi",
    "labels": {
      "en": "Internet",
      "es": "Internet",
      "ca": "Internet",
      "it": "Internet",
      "fr": "Internet",
      "de": "Internet",
      "pt": "Internet",
      "gl": "Internet",
      "eu": "Internet"
    }
  },
  {
    "key": "utilities.mobile",
    "group_key": "utilities",
    "direction": "expense",
    "sort_order": 11,
    "label": "Mobile",
    "icon": "smartphone",
    "labels": {
      "en": "Mobile",
      "es": "Móvil",
      "ca": "Mòbil",
      "it": "Telefono cellulare",
      "fr": "Téléphone mobile",
      "de": "Mobilfunk",
      "pt": "Telemóvel",
      "gl": "Móbil",
      "eu": "Telefono mugikorra"
    }
  },
  {
    "key": "food.groceries",
    "group_key": "food",
    "direction": "expense",
    "sort_order": 12,
    "label": "Groceries",
    "icon": "shopping-cart",
    "labels": {
      "en": "Groceries",
      "es": "Supermercado",
      "ca": "Supermercat",
      "it": "Spesa alimentare",
      "fr": "Courses",
      "de": "Lebensmittel",
      "pt": "Supermercado",
      "gl": "Supermercado",
      "eu": "Supermerkatua"
    }
  },
  {
    "key": "food.restaurants",
    "group_key": "food",
    "direction": "expense",
    "sort_order": 13,
    "label": "Restaurants and bars",
    "icon": "plate",
    "labels": {
      "en": "Restaurants and bars",
      "es": "Restaurantes y bares",
      "ca": "Restaurants i bars",
      "it": "Ristoranti e bar",
      "fr": "Restaurants et bars",
      "de": "Restaurants und Bars",
      "pt": "Restaurantes e bares",
      "gl": "Restaurantes e bares",
      "eu": "Jatetxeak eta tabernak"
    }
  },
  {
    "key": "food.cafes",
    "group_key": "food",
    "direction": "expense",
    "sort_order": 14,
    "label": "Cafés",
    "icon": "coffee",
    "labels": {
      "en": "Cafés",
      "es": "Cafeterías",
      "ca": "Cafeteries",
      "it": "Bar e caffè",
      "fr": "Cafés",
      "de": "Cafés",
      "pt": "Cafeterias",
      "gl": "Cafeterías",
      "eu": "Kafetegiak"
    }
  },
  {
    "key": "vehicle.fuel",
    "group_key": "vehicle",
    "direction": "expense",
    "sort_order": 15,
    "label": "Fuel",
    "icon": "fuel-pump",
    "labels": {
      "en": "Fuel",
      "es": "Combustible",
      "ca": "Combustible",
      "it": "Carburante",
      "fr": "Carburant",
      "de": "Kraftstoff",
      "pt": "Combustível",
      "gl": "Combustible",
      "eu": "Erregai"
    }
  },
  {
    "key": "vehicle.maintenance",
    "group_key": "vehicle",
    "direction": "expense",
    "sort_order": 16,
    "label": "Maintenance and repairs",
    "icon": "wrench",
    "labels": {
      "en": "Maintenance and repairs",
      "es": "Taller y mantenimiento",
      "ca": "Taller i manteniment",
      "it": "Officina e manutenzione",
      "fr": "Garage et entretien",
      "de": "Werkstatt und Wartung",
      "pt": "Oficina e manutenção",
      "gl": "Taller e mantemento",
      "eu": "Tailerra eta mantentze-lanak"
    }
  },
  {
    "key": "vehicle.insurance",
    "group_key": "vehicle",
    "direction": "expense",
    "sort_order": 17,
    "label": "Vehicle insurance",
    "icon": "shield-check",
    "labels": {
      "en": "Vehicle insurance",
      "es": "Seguro del vehículo",
      "ca": "Assegurança del vehicle",
      "it": "Assicurazione auto",
      "fr": "Assurance auto",
      "de": "Kfz-Versicherung",
      "pt": "Seguro do veículo",
      "gl": "Seguro do vehículo",
      "eu": "Ibilgailuaren asegurua"
    }
  },
  {
    "key": "vehicle.taxes",
    "group_key": "vehicle",
    "direction": "expense",
    "sort_order": 18,
    "label": "Vehicle tax and inspection",
    "icon": "file-check",
    "labels": {
      "en": "Vehicle tax and inspection",
      "es": "Impuestos e ITV",
      "ca": "Impostos i ITV",
      "it": "Bollo e revisione",
      "fr": "Taxes et contrôle technique",
      "de": "Kfz-Steuer und TÜV",
      "pt": "Impostos e inspeção",
      "gl": "Impostos e ITV",
      "eu": "Zergak eta ITV"
    }
  },
  {
    "key": "vehicle.parking",
    "group_key": "vehicle",
    "direction": "expense",
    "sort_order": 19,
    "label": "Parking and tolls",
    "icon": "parking",
    "labels": {
      "en": "Parking and tolls",
      "es": "Aparcamiento y peajes",
      "ca": "Aparcament i peatges",
      "it": "Parcheggi e pedaggi",
      "fr": "Parking et péages",
      "de": "Parken und Maut",
      "pt": "Estacionamento e portagens",
      "gl": "Aparcadoiro e peaxes",
      "eu": "Aparkalekua eta bidesariak"
    }
  },
  {
    "key": "vehicle.public",
    "group_key": "vehicle",
    "direction": "expense",
    "sort_order": 20,
    "label": "Public transport",
    "icon": "bus",
    "labels": {
      "en": "Public transport",
      "es": "Transporte público",
      "ca": "Transport públic",
      "it": "Trasporto pubblico",
      "fr": "Transports publics",
      "de": "Öffentliche Verkehrsmittel",
      "pt": "Transporte público",
      "gl": "Transporte público",
      "eu": "Garraio publikoa"
    }
  },
  {
    "key": "health.pharmacy",
    "group_key": "health",
    "direction": "expense",
    "sort_order": 21,
    "label": "Pharmacy",
    "icon": "pill",
    "labels": {
      "en": "Pharmacy",
      "es": "Farmacia",
      "ca": "Farmàcia",
      "it": "Farmacia",
      "fr": "Pharmacie",
      "de": "Apotheke",
      "pt": "Farmácia",
      "gl": "Farmacia",
      "eu": "Farmazia"
    }
  },
  {
    "key": "health.doctor",
    "group_key": "health",
    "direction": "expense",
    "sort_order": 22,
    "label": "Doctor and specialists",
    "icon": "stethoscope",
    "labels": {
      "en": "Doctor and specialists",
      "es": "Médicos y especialistas",
      "ca": "Metges i especialistes",
      "it": "Medici e specialisti",
      "fr": "Médecins et spécialistes",
      "de": "Ärzte und Fachärzte",
      "pt": "Médicos e especialistas",
      "gl": "Médicos e especialistas",
      "eu": "Medikuak eta espezialistak"
    }
  },
  {
    "key": "health.dental",
    "group_key": "health",
    "direction": "expense",
    "sort_order": 23,
    "label": "Dental",
    "icon": "tooth",
    "labels": {
      "en": "Dental",
      "es": "Dental",
      "ca": "Dental",
      "it": "Odontoiatria",
      "fr": "Dentaire",
      "de": "Zahnarzt",
      "pt": "Dentária",
      "gl": "Dental",
      "eu": "Odontologia"
    }
  },
  {
    "key": "health.insurance",
    "group_key": "health",
    "direction": "expense",
    "sort_order": 24,
    "label": "Health insurance",
    "icon": "shield-plus",
    "labels": {
      "en": "Health insurance",
      "es": "Seguro de salud",
      "ca": "Assegurança de salut",
      "it": "Assicurazione sanitaria",
      "fr": "Assurance santé",
      "de": "Krankenversicherung",
      "pt": "Seguro de saúde",
      "gl": "Seguro de saúde",
      "eu": "Osasun asegurua"
    }
  },
  {
    "key": "health.physiotherapy",
    "group_key": "health",
    "direction": "expense",
    "sort_order": 25,
    "label": "Physiotherapy",
    "icon": "activity",
    "labels": {
      "en": "Physiotherapy",
      "es": "Fisioterapia",
      "ca": "Fisioteràpia",
      "it": "Fisioterapia",
      "fr": "Kinésithérapie",
      "de": "Physiotherapie",
      "pt": "Fisioterapia",
      "gl": "Fisioterapia",
      "eu": "Fisioterapia"
    }
  },
  {
    "key": "family.education",
    "group_key": "family",
    "direction": "expense",
    "sort_order": 26,
    "label": "Education",
    "icon": "graduation-cap",
    "labels": {
      "en": "Education",
      "es": "Educación",
      "ca": "Educació",
      "it": "Istruzione",
      "fr": "Éducation",
      "de": "Bildung",
      "pt": "Educação",
      "gl": "Educación",
      "eu": "Hezkuntza"
    }
  },
  {
    "key": "family.childcare",
    "group_key": "family",
    "direction": "expense",
    "sort_order": 27,
    "label": "Childcare",
    "icon": "baby",
    "labels": {
      "en": "Childcare",
      "es": "Cuidados infantiles",
      "ca": "Cura de infants",
      "it": "Cura dei bambini",
      "fr": "Garde d'enfants",
      "de": "Kinderbetreuung",
      "pt": "Cuidados infantis",
      "gl": "Coidados infantís",
      "eu": "Haurren zaintza"
    }
  },
  {
    "key": "family.extracurriculars",
    "group_key": "family",
    "direction": "expense",
    "sort_order": 28,
    "label": "Extracurriculars",
    "icon": "palette",
    "labels": {
      "en": "Extracurriculars",
      "es": "Actividades extraescolares",
      "ca": "Activitats extraescolars",
      "it": "Attività extrascolastiche",
      "fr": "Activités périscolaires",
      "de": "Außerschulische Aktivitäten",
      "pt": "Atividades extracurriculares",
      "gl": "Actividades extraescolares",
      "eu": "Eskolaz kanpoko jarduerak"
    }
  },
  {
    "key": "family.pets",
    "group_key": "family",
    "direction": "expense",
    "sort_order": 29,
    "label": "Pets",
    "icon": "paw",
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
    "key": "family.care",
    "group_key": "family",
    "direction": "expense",
    "sort_order": 30,
    "label": "Care",
    "icon": "hand-heart",
    "labels": {
      "en": "Care",
      "es": "Cuidados a dependientes",
      "ca": "Cures a dependents",
      "it": "Assistenza a persone non autosufficienti",
      "fr": "Aide à la dépendance",
      "de": "Pflege",
      "pt": "Cuidados a dependentes",
      "gl": "Coidados a dependentes",
      "eu": "Mendekotasunaren zaintza"
    }
  },
  {
    "key": "leisure.subscriptions",
    "group_key": "leisure",
    "direction": "expense",
    "sort_order": 31,
    "label": "Streaming and subscriptions",
    "icon": "tv",
    "labels": {
      "en": "Streaming and subscriptions",
      "es": "Streaming y suscripciones",
      "ca": "Streaming i subscripcions",
      "it": "Streaming e abbonamenti",
      "fr": "Streaming et abonnements",
      "de": "Streaming und Abos",
      "pt": "Streaming e subscrições",
      "gl": "Streaming e subscricións",
      "eu": "Streaming eta harpidetzak"
    }
  },
  {
    "key": "leisure.travel",
    "group_key": "leisure",
    "direction": "expense",
    "sort_order": 32,
    "label": "Travel and holidays",
    "icon": "plane",
    "labels": {
      "en": "Travel and holidays",
      "es": "Viajes y vacaciones",
      "ca": "Viatges i vacances",
      "it": "Viaggi e vacanze",
      "fr": "Voyages et vacances",
      "de": "Reisen und Urlaub",
      "pt": "Viagens e férias",
      "gl": "Viaxes e vacacións",
      "eu": "Bidaiak eta oporrak"
    }
  },
  {
    "key": "leisure.events",
    "group_key": "leisure",
    "direction": "expense",
    "sort_order": 33,
    "label": "Cinema and events",
    "icon": "film",
    "labels": {
      "en": "Cinema and events",
      "es": "Cine y eventos",
      "ca": "Cinema i esdeveniments",
      "it": "Cinema ed eventi",
      "fr": "Cinéma et événements",
      "de": "Kino und Veranstaltungen",
      "pt": "Cinema e eventos",
      "gl": "Cine e eventos",
      "eu": "Zinema eta ekitaldiak"
    }
  },
  {
    "key": "leisure.sport",
    "group_key": "leisure",
    "direction": "expense",
    "sort_order": 34,
    "label": "Sport and gym",
    "icon": "dumbbell",
    "labels": {
      "en": "Sport and gym",
      "es": "Deporte y gimnasio",
      "ca": "Esport i gimnàs",
      "it": "Sport e palestra",
      "fr": "Sport et salle de sport",
      "de": "Sport und Fitnessstudio",
      "pt": "Desporto e ginásio",
      "gl": "Deporte e ximnasio",
      "eu": "Kirola eta gimnasioa"
    }
  },
  {
    "key": "shopping.clothing",
    "group_key": "shopping",
    "direction": "expense",
    "sort_order": 35,
    "label": "Clothing and footwear",
    "icon": "shirt",
    "labels": {
      "en": "Clothing and footwear",
      "es": "Ropa y calzado",
      "ca": "Roba i calçat",
      "it": "Abbigliamento e calzature",
      "fr": "Vêtements et chaussures",
      "de": "Kleidung und Schuhe",
      "pt": "Roupa e calçado",
      "gl": "Roupa e calzado",
      "eu": "Arropa eta oinetakoak"
    }
  },
  {
    "key": "shopping.electronics",
    "group_key": "shopping",
    "direction": "expense",
    "sort_order": 36,
    "label": "Electronics",
    "icon": "laptop",
    "labels": {
      "en": "Electronics",
      "es": "Electrónica",
      "ca": "Electrònica",
      "it": "Elettronica",
      "fr": "Électronique",
      "de": "Elektronik",
      "pt": "Eletrónica",
      "gl": "Electrónica",
      "eu": "Elektronika"
    }
  },
  {
    "key": "shopping.personal_care",
    "group_key": "shopping",
    "direction": "expense",
    "sort_order": 37,
    "label": "Personal care",
    "icon": "spray",
    "labels": {
      "en": "Personal care",
      "es": "Cuidado personal",
      "ca": "Cura personal",
      "it": "Cura personale",
      "fr": "Soins personnels",
      "de": "Körperpflege",
      "pt": "Cuidados pessoais",
      "gl": "Coidados persoais",
      "eu": "Norberaren zaintza"
    }
  },
  {
    "key": "shopping.home",
    "group_key": "shopping",
    "direction": "expense",
    "sort_order": 38,
    "label": "Home and furniture",
    "icon": "armchair",
    "labels": {
      "en": "Home and furniture",
      "es": "Hogar y muebles",
      "ca": "Llar i mobles",
      "it": "Casa e arredamento",
      "fr": "Maison et mobilier",
      "de": "Haus und Möbel",
      "pt": "Casa e mobília",
      "gl": "Lar e mobles",
      "eu": "Etxea eta altzariak"
    }
  },
  {
    "key": "shopping.sports",
    "group_key": "shopping",
    "direction": "expense",
    "sort_order": 39,
    "label": "Sports and outdoor",
    "icon": "dumbbell",
    "labels": {
      "en": "Sports and outdoor",
      "es": "Deporte y aire libre",
      "ca": "Esport i aire lliure",
      "it": "Sport e aria aperta",
      "fr": "Sport et plein air",
      "de": "Sport und Outdoor",
      "pt": "Desporto e ar livre",
      "gl": "Deporte e aire libre",
      "eu": "Kirola eta aire zabala"
    }
  },
  {
    "key": "shopping.toys",
    "group_key": "shopping",
    "direction": "expense",
    "sort_order": 40,
    "label": "Toys and games",
    "icon": "shapes",
    "labels": {
      "en": "Toys and games",
      "es": "Juguetes y juegos",
      "ca": "Joguines i jocs",
      "it": "Giocattoli e giochi",
      "fr": "Jouets et jeux",
      "de": "Spielzeug und Spiele",
      "pt": "Brinquedos e jogos",
      "gl": "Xoguetes e xogos",
      "eu": "Jostailuak eta jolasak"
    }
  },
  {
    "key": "shopping.books",
    "group_key": "shopping",
    "direction": "expense",
    "sort_order": 41,
    "label": "Books and stationery",
    "icon": "book-open",
    "labels": {
      "en": "Books and stationery",
      "es": "Libros y papelería",
      "ca": "Llibres i papereria",
      "it": "Libri e cartoleria",
      "fr": "Livres et papeterie",
      "de": "Bücher und Schreibwaren",
      "pt": "Livros e papelaria",
      "gl": "Libros e papelería",
      "eu": "Liburuak eta papergintza"
    }
  },
  {
    "key": "shopping.gifts",
    "group_key": "shopping",
    "direction": "expense",
    "sort_order": 42,
    "label": "Gifts and flowers",
    "icon": "heart",
    "labels": {
      "en": "Gifts and flowers",
      "es": "Regalos y flores",
      "ca": "Regals i flors",
      "it": "Regali e fiori",
      "fr": "Cadeaux et fleurs",
      "de": "Geschenke und Blumen",
      "pt": "Presentes e flores",
      "gl": "Regalos e flores",
      "eu": "Opariak eta loreak"
    }
  },
  {
    "key": "shopping.jewelry",
    "group_key": "shopping",
    "direction": "expense",
    "sort_order": 43,
    "label": "Jewellery and accessories",
    "icon": "sparkles",
    "labels": {
      "en": "Jewellery and accessories",
      "es": "Joyería y complementos",
      "ca": "Joieria i complements",
      "it": "Gioielleria e accessori",
      "fr": "Bijoux et accessoires",
      "de": "Schmuck und Accessoires",
      "pt": "Joalharia e acessórios",
      "gl": "Xoiería e complementos",
      "eu": "Bitxiak eta osagarriak"
    }
  },
  {
    "key": "shopping.pets",
    "group_key": "shopping",
    "direction": "expense",
    "sort_order": 44,
    "label": "Pet supplies",
    "icon": "paw",
    "labels": {
      "en": "Pet supplies",
      "es": "Artículos para mascotas",
      "ca": "Articles per a mascotes",
      "it": "Prodotti per animali",
      "fr": "Fournitures pour animaux",
      "de": "Tierbedarf",
      "pt": "Artigos para animais",
      "gl": "Artigos para mascotas",
      "eu": "Maskoten osagarriak"
    }
  },
  {
    "key": "shopping.general",
    "group_key": "shopping",
    "direction": "expense",
    "sort_order": 45,
    "label": "General shopping",
    "icon": "shopping-bag",
    "labels": {
      "en": "General shopping",
      "es": "Compras generales",
      "ca": "Compres generals",
      "it": "Acquisti generali",
      "fr": "Achats divers",
      "de": "Allgemeine Einkäufe",
      "pt": "Compras gerais",
      "gl": "Compras xerais",
      "eu": "Erosketa orokorrak"
    }
  },
  {
    "key": "finance.fees",
    "group_key": "finance",
    "direction": "expense",
    "sort_order": 46,
    "label": "Bank fees and commissions",
    "icon": "percent",
    "labels": {
      "en": "Bank fees and commissions",
      "es": "Comisiones bancarias",
      "ca": "Comissions bancàries",
      "it": "Commissioni bancarie",
      "fr": "Frais bancaires",
      "de": "Bankgebühren",
      "pt": "Comissões bancárias",
      "gl": "Comisións bancarias",
      "eu": "Banku komisioak"
    }
  },
  {
    "key": "finance.interest",
    "group_key": "finance",
    "direction": "expense",
    "sort_order": 47,
    "label": "Interest",
    "icon": "coins",
    "labels": {
      "en": "Interest",
      "es": "Intereses",
      "ca": "Interessos",
      "it": "Interessi",
      "fr": "Intérêts",
      "de": "Zinsen",
      "pt": "Juros",
      "gl": "Xuros",
      "eu": "Interesak"
    }
  },
  {
    "key": "finance.taxes",
    "group_key": "finance",
    "direction": "expense",
    "sort_order": 48,
    "label": "Taxes",
    "icon": "receipt",
    "labels": {
      "en": "Taxes",
      "es": "Impuestos",
      "ca": "Impostos",
      "it": "Tasse",
      "fr": "Impôts",
      "de": "Steuern",
      "pt": "Impostos",
      "gl": "Impostos",
      "eu": "Zergak"
    }
  },
  {
    "key": "banca.savings",
    "group_key": "banca",
    "direction": "expense",
    "sort_order": 49,
    "label": "Savings",
    "icon": "wallet",
    "labels": {
      "en": "Savings",
      "es": "Ahorro",
      "ca": "Estalvi",
      "it": "Risparmio",
      "fr": "Épargne",
      "de": "Ersparnisse",
      "pt": "Poupança",
      "gl": "Aforro",
      "eu": "Aurrezkiak"
    }
  },
  {
    "key": "banca.pots",
    "group_key": "banca",
    "direction": "expense",
    "sort_order": 50,
    "label": "Savings pots",
    "icon": "jar",
    "labels": {
      "en": "Savings pots",
      "es": "Huchas",
      "ca": "Guardioles",
      "it": "Salvadanai",
      "fr": "Tirelires",
      "de": "Spartöpfe",
      "pt": "Mealheiros",
      "gl": "Potes de aforro",
      "eu": "Itsulapikoak"
    }
  },
  {
    "key": "banca.investment",
    "group_key": "banca",
    "direction": "expense",
    "sort_order": 51,
    "label": "Investments",
    "icon": "chart-line",
    "labels": {
      "en": "Investments",
      "es": "Inversión",
      "ca": "Inversió",
      "it": "Investimenti",
      "fr": "Investissement",
      "de": "Investitionen",
      "pt": "Investimento",
      "gl": "Investimento",
      "eu": "Inbertsioak"
    }
  },
  {
    "key": "banca.pensions",
    "group_key": "banca",
    "direction": "expense",
    "sort_order": 52,
    "label": "Pensions",
    "icon": "umbrella",
    "labels": {
      "en": "Pensions",
      "es": "Pensiones",
      "ca": "Pensions",
      "it": "Pensioni",
      "fr": "Retraite",
      "de": "Altersvorsorge",
      "pt": "Pensões",
      "gl": "Pensións",
      "eu": "Pentsioak"
    }
  },
  {
    "key": "internal.transfer",
    "group_key": "internal",
    "direction": "internal",
    "sort_order": 53,
    "label": "Transfer between accounts",
    "icon": "arrows-left-right",
    "labels": {
      "en": "Transfer between accounts",
      "es": "Traspaso entre cuentas propias",
      "ca": "Transferència entre comptes",
      "it": "Trasferimento tra conti",
      "fr": "Virement entre comptes",
      "de": "Übertrag zwischen Konten",
      "pt": "Transferência entre contas",
      "gl": "Transferencia entre contas",
      "eu": "Kontuen arteko transferentzia"
    }
  },
  {
    "key": "internal.cash",
    "group_key": "internal",
    "direction": "internal",
    "sort_order": 54,
    "label": "Cash withdrawal",
    "icon": "banknote",
    "labels": {
      "en": "Cash withdrawal",
      "es": "Retirada de efectivo",
      "ca": "Retirada d'efectiu",
      "it": "Prelievo di contante",
      "fr": "Retrait d'espèces",
      "de": "Bargeldabhebung",
      "pt": "Levantamento de numerário",
      "gl": "Retirada de efectivo",
      "eu": "Diru ateratzea"
    }
  },
  {
    "key": "internal.adjustment",
    "group_key": "internal",
    "direction": "internal",
    "sort_order": 55,
    "label": "Balance adjustment",
    "icon": "scale",
    "labels": {
      "en": "Balance adjustment",
      "es": "Ajuste de saldo",
      "ca": "Ajust de saldo",
      "it": "Rettifica del saldo",
      "fr": "Ajustement de solde",
      "de": "Saldoanpassung",
      "pt": "Ajuste de saldo",
      "gl": "Axuste de saldo",
      "eu": "Saldoaren doikuntza"
    }
  },
  {
    "key": "income.salary",
    "group_key": "income",
    "direction": "income",
    "sort_order": 56,
    "label": "Salary",
    "icon": "money-bag",
    "labels": {
      "en": "Salary",
      "es": "Nómina",
      "ca": "Nòmina",
      "it": "Stipendio",
      "fr": "Salaire",
      "de": "Gehalt",
      "pt": "Salário",
      "gl": "Nómina",
      "eu": "Soldata"
    }
  },
  {
    "key": "income.pension",
    "group_key": "income",
    "direction": "income",
    "sort_order": 57,
    "label": "Pension",
    "icon": "armchair",
    "labels": {
      "en": "Pension",
      "es": "Pensión",
      "ca": "Pensió",
      "it": "Pensione",
      "fr": "Pension",
      "de": "Rente",
      "pt": "Pensão",
      "gl": "Pensión",
      "eu": "Pentsioa"
    }
  },
  {
    "key": "income.benefits",
    "group_key": "income",
    "direction": "income",
    "sort_order": 58,
    "label": "Benefits",
    "icon": "life-buoy",
    "labels": {
      "en": "Benefits",
      "es": "Prestaciones",
      "ca": "Prestacions",
      "it": "Sussidi",
      "fr": "Prestations",
      "de": "Leistungen",
      "pt": "Prestações",
      "gl": "Prestacións",
      "eu": "Laguntzak"
    }
  },
  {
    "key": "income.refund",
    "group_key": "income",
    "direction": "income",
    "sort_order": 59,
    "label": "Refunds and reimbursements",
    "icon": "rotate-ccw",
    "labels": {
      "en": "Refunds and reimbursements",
      "es": "Devoluciones y reembolsos",
      "ca": "Devolucions i reemborsaments",
      "it": "Rimborsi",
      "fr": "Remboursements",
      "de": "Erstattungen",
      "pt": "Devoluções e reembolsos",
      "gl": "Devolucións e reembolsos",
      "eu": "Diru-itzultzeak"
    }
  },
  {
    "key": "otros.donaciones",
    "group_key": "otros",
    "direction": "expense",
    "sort_order": 60,
    "label": "Donations",
    "icon": "heart",
    "labels": {
      "en": "Donations",
      "es": "Donaciones",
      "ca": "Donacions",
      "it": "Donazioni",
      "fr": "Dons",
      "de": "Spenden",
      "pt": "Doações",
      "gl": "Doazóns",
      "eu": "Dohaintzak"
    }
  },
  {
    "key": "otros.varios",
    "group_key": "otros",
    "direction": "expense",
    "sort_order": 61,
    "label": "Various",
    "icon": "more-horizontal",
    "labels": {
      "en": "Various",
      "es": "Varios",
      "ca": "Varis",
      "it": "Vari",
      "fr": "Divers",
      "de": "Verschiedenes",
      "pt": "Vários",
      "gl": "Varios",
      "eu": "Askotarikoak"
    }
  },
  {
    "key": "otros.transferencias",
    "group_key": "otros",
    "direction": "expense",
    "sort_order": 62,
    "label": "Transfers",
    "icon": "arrows-left-right",
    "labels": {
      "en": "Transfers",
      "es": "Transferencias",
      "ca": "Transferències",
      "it": "Trasferimenti",
      "fr": "Virements",
      "de": "Überweisungen",
      "pt": "Transferências",
      "gl": "Transferencias",
      "eu": "Transferentziak"
    }
  },
  {
    "key": "trabajo.travel",
    "group_key": "trabajo",
    "direction": "expense",
    "sort_order": 63,
    "label": "Travel",
    "icon": "route",
    "labels": {
      "en": "Travel",
      "es": "Desplazamientos",
      "ca": "Desplaçaments",
      "it": "Trasferte",
      "fr": "Déplacements",
      "de": "Fahrten",
      "pt": "Deslocações",
      "gl": "Desprazamentos",
      "eu": "Joan-etorriak"
    }
  },
  {
    "key": "trabajo.trips",
    "group_key": "trabajo",
    "direction": "expense",
    "sort_order": 64,
    "label": "Business trips",
    "icon": "suitcase",
    "labels": {
      "en": "Business trips",
      "es": "Viajes de trabajo",
      "ca": "Viatges de feina",
      "it": "Viaggi di lavoro",
      "fr": "Voyages d'affaires",
      "de": "Geschäftsreisen",
      "pt": "Viagens de trabalho",
      "gl": "Viaxes de traballo",
      "eu": "Lan-bidaiak"
    }
  },
  {
    "key": "trabajo.meals",
    "group_key": "trabajo",
    "direction": "expense",
    "sort_order": 65,
    "label": "Meals",
    "icon": "bowl",
    "labels": {
      "en": "Meals",
      "es": "Comidas",
      "ca": "Àpats",
      "it": "Pasti",
      "fr": "Repas",
      "de": "Mahlzeiten",
      "pt": "Refeições",
      "gl": "Comidas",
      "eu": "Otorduak"
    }
  },
  {
    "key": "trabajo.equipment",
    "group_key": "trabajo",
    "direction": "expense",
    "sort_order": 66,
    "label": "Equipment",
    "icon": "toolbox",
    "labels": {
      "en": "Equipment",
      "es": "Equipamiento",
      "ca": "Equipament",
      "it": "Attrezzatura",
      "fr": "Équipement",
      "de": "Ausstattung",
      "pt": "Equipamento",
      "gl": "Equipamento",
      "eu": "Ekipamendua"
    }
  },
  {
    "key": "trabajo.training",
    "group_key": "trabajo",
    "direction": "expense",
    "sort_order": 67,
    "label": "Training",
    "icon": "book-open",
    "labels": {
      "en": "Training",
      "es": "Formación",
      "ca": "Formació",
      "it": "Formazione",
      "fr": "Formation",
      "de": "Weiterbildung",
      "pt": "Formação",
      "gl": "Formación",
      "eu": "Prestakuntza"
    }
  },
  {
    "key": "trabajo.software",
    "group_key": "trabajo",
    "direction": "expense",
    "sort_order": 68,
    "label": "Software",
    "icon": "code",
    "labels": {
      "en": "Software",
      "es": "Software",
      "ca": "Programari",
      "it": "Software",
      "fr": "Logiciel",
      "de": "Software",
      "pt": "Software",
      "gl": "Software",
      "eu": "Softwarea"
    }
  },
  {
    "key": "trabajo.other",
    "group_key": "trabajo",
    "direction": "expense",
    "sort_order": 69,
    "label": "Other work",
    "icon": "clipboard",
    "labels": {
      "en": "Other work",
      "es": "Otros gastos de trabajo",
      "ca": "Altres despeses de feina",
      "it": "Altre spese di lavoro",
      "fr": "Autres frais professionnels",
      "de": "Sonstige Arbeitskosten",
      "pt": "Outros gastos de trabalho",
      "gl": "Outros gastos de traballo",
      "eu": "Laneko beste gastu batzuk"
    }
  }
];
