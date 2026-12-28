/**
 * Web Push on the client and in the service worker.
 *
 * `pushTargetUrl`, `pushTitle` and `pushBody` are pure and self-contained: the
 * generated worker embeds them with `Function.prototype.toString()`, so the
 * tap target and the notification copy cannot drift from what the tests pin.
 * The subscribe/unsubscribe helpers take the browser surface as an argument so
 * permission and subscription rules are unit-tested without a browser.
 */

export type PushData = Record<string, string>;

export interface PushSubscriptionLike {
  endpoint: string;
  toJSON(): PushSubscriptionJSON;
  unsubscribe(): Promise<boolean>;
}

export interface PushManagerLike {
  getSubscription(): Promise<PushSubscriptionLike | null>;
  subscribe(options: PushSubscriptionOptionsInit): Promise<PushSubscriptionLike>;
}

export interface PushEnvironment {
  permission: NotificationPermission | "unsupported";
  requestPermission(): Promise<NotificationPermission>;
  pushManager: PushManagerLike | null;
}

interface PushCopy {
  fallback: string;
  requestedOne: string;
  requestedMany: string;
  requestedGeneric: string;
  approvedOne: string;
  approvedMany: string;
  approvedGeneric: string;
  rejected: string;
  inDayOne: string;
  inDays: string;
  inHourOne: string;
  inHours: string;
  missingStatement: string;
  routineDue: string;
  routineMarkedDone: string;
  routineMarkedNotDone: string;
  routineGeneric: string;
}

/**
 * Notification copy for the nine shipped languages, keyed by the English
 * catalog's short codes. Mirrors the Android PushText sentences so a reminder
 * reads the same on both clients.
 */


export function pushTitle(data: PushData): string {
  const titles: Record<string, string> = {
    "owe-no": "OweNo",
    todo: "NotNow",
    dates: "Dates",
    finances: "Finances",
    papers: "Papers",
  };
  const moduleKey = String(data.module ?? "");
  if (moduleKey === "routines") {
    const time =
      typeof data.time === "string" && /^\d{2}:\d{2}$/.test(data.time) ? data.time : "";
    return time ? `Routines · ${time}` : "Routines";
  }
  if (Object.prototype.hasOwnProperty.call(titles, moduleKey)) return titles[moduleKey]!;
  if (moduleKey && moduleKey !== "027apps") {
    return moduleKey.charAt(0).toUpperCase() + moduleKey.slice(1);
  }
  return "027Apps";
}

/**
 * The route a notification tap opens: the resource the payload names, never
 * the home screen unless the event names nothing at all. Ids are only placed
 * in a path when they are UUIDs.
 */
// One branch per notification family; the mapping stays readable as a switch.
// eslint-disable-next-line complexity
export function pushTargetUrl(data: PushData): string {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const id = (value: unknown): string | null =>
    typeof value === "string" && uuid.test(value) ? value : null;
  const key = String(data.key ?? "");
  const group = id(data.target);

  if (key.startsWith("push.invitation_")) return "/app/owe-no";
  if (key === "push.dates_reminder") {
    const event = id(data.resource_id);
    return event ? `/app/dates/${event}` : "/app/dates";
  }
  if (key.startsWith("push.todo_")) {
    if (key === "push.todo_request_created" || key === "push.todo_request_resolved") {
      return "/app/todo/requests";
    }
    if (key === "push.todo_season_closed") {
      return group ? `/app/todo/groups/${group}/seasons` : "/app/todo";
    }
    const task = id(data.task_id) ?? id(data.resource_id);
    if (task) return `/app/todo/${task}`;
    return group ? `/app/todo/groups/${group}` : "/app/todo";
  }
  if (key.startsWith("push.finances_")) {
    if (key === "push.finances_statement_missing") return "/app/finances/bank-accounts";
    return group ? `/app/finances` : "/app/finances";
  }
  if (key.startsWith("push.owe_no_") || String(data.module ?? "") === "owe-no") {
    return group ? `/app/owe-no/${group}` : "/app/owe-no";
  }
  const moduleKey = String(data.module ?? "");
  if (key.startsWith("push.routines_") || moduleKey === "routines") {
    const routine = id(data.routine_id) ?? id(data.resource_id);
    const date = typeof data.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(data.date)
      ? data.date
      : null;
    const params = new URLSearchParams();
    if (routine) params.set("routine", routine);
    if (date) params.set("date", date);
    const query = params.toString();
    return query ? `/app/routines?${query}` : "/app/routines";
  }
  if (moduleKey === "todo") return "/app/todo";
  if (moduleKey === "dates") return "/app/dates";
  if (moduleKey === "finances") return "/app/finances";
  if (moduleKey === "papers") return "/app/papers";
  return "/app";
}


// Every kind has its own sentence; keeping them in one formatter is cheaper
// than a table of callbacks and mirrors PushText on Android.
// eslint-disable-next-line complexity
export function pushBody(data: PushData, language = "en"): string {
  const copyTable: Record<string, PushCopy> = {
    en: {
      fallback: "New notification",
      requestedOne: "Request for {count} invitation",
      requestedMany: "Request for {count} invitations",
      requestedGeneric: "New invitation request",
      approvedOne: "Request approved · {count} seat",
      approvedMany: "Request approved · {count} seats",
      approvedGeneric: "Request approved",
      rejected: "Request rejected",
      inDayOne: "in 1 day",
      inDays: "in {n} days",
      inHourOne: "in 1 hour",
      inHours: "in {n} hours",
      missingStatement: "Missing {month} statement: {bank} · {group}",

      routineDue: "A routine is due",
      routineMarkedDone: "{name} marked it as done",
      routineMarkedNotDone: "{name} marked it as not done",
      routineGeneric: "Routine",
    },
    es: {
      fallback: "Nueva notificación",
      requestedOne: "Solicitud de {count} invitación",
      requestedMany: "Solicitud de {count} invitaciones",
      requestedGeneric: "Nueva solicitud de invitación",
      approvedOne: "Solicitud aprobada · {count} plaza",
      approvedMany: "Solicitud aprobada · {count} plazas",
      approvedGeneric: "Solicitud aprobada",
      rejected: "Solicitud rechazada",
      inDayOne: "dentro de 1 día",
      inDays: "dentro de {n} días",
      inHourOne: "dentro de 1 hora",
      inHours: "dentro de {n} horas",
      missingStatement: "Falta el extracto de {month}: {bank} · {group}",

      routineDue: "Una rutina toca",
      routineMarkedDone: "{name} la marc\u00f3 como hecha",
      routineMarkedNotDone: "{name} la marc\u00f3 como no hecha",
      routineGeneric: "Rutina",
    },
    ca: {
      fallback: "Nova notificació",
      requestedOne: "Sol·licitud de {count} invitació",
      requestedMany: "Sol·licitud de {count} invitacions",
      requestedGeneric: "Nova sol·licitud d'invitació",
      approvedOne: "Sol·licitud aprovada · {count} plaça",
      approvedMany: "Sol·licitud aprovada · {count} places",
      approvedGeneric: "Sol·licitud aprovada",
      rejected: "Sol·licitud rebutjada",
      inDayOne: "d'aquí a 1 dia",
      inDays: "d'aquí a {n} dies",
      inHourOne: "d'aquí a 1 hora",
      inHours: "d'aquí a {n} hores",
      missingStatement: "Falta l'extracte de {month}: {bank} · {group}",

      routineDue: "Una rutina toca",
      routineMarkedDone: "{name} l'ha marcat com a feta",
      routineMarkedNotDone: "{name} l'ha marcat com a no feta",
      routineGeneric: "Rutina",
    },
    it: {
      fallback: "Nuova notifica",
      requestedOne: "Richiesta di {count} invito",
      requestedMany: "Richiesta di {count} inviti",
      requestedGeneric: "Nuova richiesta di invito",
      approvedOne: "Richiesta approvata · {count} posto",
      approvedMany: "Richiesta approvata · {count} posti",
      approvedGeneric: "Richiesta approvata",
      rejected: "Richiesta rifiutata",
      inDayOne: "tra 1 giorno",
      inDays: "tra {n} giorni",
      inHourOne: "tra 1 ora",
      inHours: "tra {n} ore",
      missingStatement: "Manca l'estratto di {month}: {bank} · {group}",

      routineDue: "Una routine da fare",
      routineMarkedDone: "{name} l'ha segnata come fatta",
      routineMarkedNotDone: "{name} l'ha segnata come non fatta",
      routineGeneric: "Routine",
    },
    fr: {
      fallback: "Nouvelle notification",
      requestedOne: "Demande de {count} invitation",
      requestedMany: "Demande de {count} invitations",
      requestedGeneric: "Nouvelle demande d'invitation",
      approvedOne: "Demande approuvée · {count} place",
      approvedMany: "Demande approuvée · {count} places",
      approvedGeneric: "Demande approuvée",
      rejected: "Demande refusée",
      inDayOne: "dans 1 jour",
      inDays: "dans {n} jours",
      inHourOne: "dans 1 heure",
      inHours: "dans {n} heures",
      missingStatement: "Relevé de {month} manquant : {bank} · {group}",

      routineDue: "Une routine est \u00e0 faire",
      routineMarkedDone: "{name} l'a marqu\u00e9e comme faite",
      routineMarkedNotDone: "{name} l'a marqu\u00e9e comme non faite",
      routineGeneric: "Routine",
    },
    de: {
      fallback: "Neue Benachrichtigung",
      requestedOne: "Anfrage für {count} Einladung",
      requestedMany: "Anfrage für {count} Einladungen",
      requestedGeneric: "Neue Einladungsanfrage",
      approvedOne: "Anfrage genehmigt · {count} Platz",
      approvedMany: "Anfrage genehmigt · {count} Plätze",
      approvedGeneric: "Anfrage genehmigt",
      rejected: "Anfrage abgelehnt",
      inDayOne: "in 1 Tag",
      inDays: "in {n} Tagen",
      inHourOne: "in 1 Stunde",
      inHours: "in {n} Stunden",
      missingStatement: "Kontoauszug {month} fehlt: {bank} · {group}",

      routineDue: "Eine Routine ist f\u00e4llig",
      routineMarkedDone: "{name} hat sie als erledigt markiert",
      routineMarkedNotDone: "{name} hat sie als nicht erledigt markiert",
      routineGeneric: "Routine",
    },
    pt: {
      fallback: "Nova notificação",
      requestedOne: "Pedido de {count} convite",
      requestedMany: "Pedido de {count} convites",
      requestedGeneric: "Novo pedido de convite",
      approvedOne: "Pedido aprovado · {count} lugar",
      approvedMany: "Pedido aprovado · {count} lugares",
      approvedGeneric: "Pedido aprovado",
      rejected: "Pedido recusado",
      inDayOne: "daqui a 1 dia",
      inDays: "daqui a {n} dias",
      inHourOne: "daqui a 1 hora",
      inHours: "daqui a {n} horas",
      missingStatement: "Falta o extrato de {month}: {bank} · {group}",

      routineDue: "Uma rotina est\u00e1 pendente",
      routineMarkedDone: "{name} marcou-a como feita",
      routineMarkedNotDone: "{name} marcou-a como n\u00e3o feita",
      routineGeneric: "Rotina",
    },
    gl: {
      fallback: "Nova notificación",
      requestedOne: "Solicitude de {count} invitación",
      requestedMany: "Solicitude de {count} invitacións",
      requestedGeneric: "Nova solicitude de invitación",
      approvedOne: "Solicitude aprobada · {count} praza",
      approvedMany: "Solicitude aprobada · {count} prazas",
      approvedGeneric: "Solicitude aprobada",
      rejected: "Solicitude rexeitada",
      inDayOne: "dentro de 1 día",
      inDays: "dentro de {n} días",
      inHourOne: "dentro de 1 hora",
      inHours: "dentro de {n} horas",
      missingStatement: "Falta o extracto de {month}: {bank} · {group}",

      routineDue: "Unha rutina toca",
      routineMarkedDone: "{name} marcouna como feita",
      routineMarkedNotDone: "{name} marcouna como non feita",
      routineGeneric: "Rutina",
    },
    eu: {
      fallback: "Jakinarazpen berria",
      requestedOne: "{count} gonbidapen eskaera",
      requestedMany: "{count} gonbidapen eskaera",
      requestedGeneric: "Gonbidapen eskaera berria",
      approvedOne: "Eskaera onartua · {count} leku",
      approvedMany: "Eskaera onartua · {count} leku",
      approvedGeneric: "Eskaera onartua",
      rejected: "Eskaera baztertua",
      inDayOne: "1 egun barru",
      inDays: "{n} egun barru",
      inHourOne: "1 ordu barru",
      inHours: "{n} ordu barru",
      missingStatement: "{month} estraktua falta da: {bank} · {group}",

      routineDue: "Erroutina bat duzu orain",
      routineMarkedDone: "{name}(e)k eginda markatu du",
      routineMarkedNotDone: "{name}(e)k eginda ez bezala markatu du",
      routineGeneric: "Erroutina",
    },
  };
  function formatReminderMonth(raw: string, locale: string): string {
    if (!/^\d{4}-\d{2}$/.test(raw)) return raw;
    try {
      return new Intl.DateTimeFormat(locale, {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      }).format(new Date(Date.UTC(Number(raw.slice(0, 4)), Number(raw.slice(5, 7)) - 1, 1)));
    } catch {
      return raw;
    }
  }
  const code = String(language || "en").slice(0, 2).toLowerCase();
  const copy = copyTable[code] ?? copyTable.en!;
  const text = (value: unknown): string =>
    typeof value === "string" && value.trim() !== "" ? value.trim().slice(0, 80) : "";
  const key = String(data.key ?? "");
  const seats = (() => {
    const value = Number(data.seats);
    return Number.isInteger(value) && value >= 1 && value <= 100 ? value : null;
  })();

  if (key.startsWith("push.invitation_")) {
    if (key === "push.invitation_requested") {
      if (seats === null) return copy.requestedGeneric;
      return (seats === 1 ? copy.requestedOne : copy.requestedMany).replace("{count}", String(seats));
    }
    if (data.state === "rejected") return copy.rejected;
    if (seats === null) return copy.approvedGeneric;
    return (seats === 1 ? copy.approvedOne : copy.approvedMany).replace("{count}", String(seats));
  }

  if (key === "push.dates_reminder") {
    const title = text(data.title);
    const value = Number(data.value);
    const count = Number.isInteger(value) && value > 0 ? value : null;
    let when = "";
    if (count !== null && data.unit === "days") {
      when = (count === 1 ? copy.inDayOne : copy.inDays).replace("{n}", String(count));
    } else if (count !== null && data.unit === "hours") {
      when = (count === 1 ? copy.inHourOne : copy.inHours).replace("{n}", String(count));
    }
    const line = [title, when].filter((part) => part !== "").join(" — ");
    return line || copy.fallback;
  }

  if (key === "push.finances_statement_missing") {
    const month = formatReminderMonth(text(data.month), code);
    const line = copy.missingStatement
      .replace("{month}", month)
      .replace("{bank}", text(data.description))
      .replace("{group}", text(data.group))
      .replace(/ · $/, "")
      .replace(/^: /, "")
      .trim();
    return line || copy.fallback;
  }

  if (key === "push.routines_take" || key === "push.routines_courtesy") {
    const title = text(data.title);
    if (key === "push.routines_take") return title || copy.routineDue;
    const actor = text(data.actor) || text(data.actor_name);
    const template = data.state === "skipped" ? copy.routineMarkedNotDone : copy.routineMarkedDone;
    const line = actor ? template.replace("{name}", actor) : "";
    return [line, title].filter((part) => part !== "").join(" — ") || copy.routineGeneric;
  }

  const description = text(data.description) || text(data.title);
  const group = text(data.group);
  const actor = text(data.actor);
  // NotNow reads "{actor} did {task} · {list}"; every other place reads
  // "{what} · {where} · {who}". Amounts never go to a lock screen.
  const parts = key.startsWith("push.todo_")
    ? [actor, description, group]
    : [description, group, actor];
  const line = parts
    .filter((part) => part !== "")
    .join(" · ")
    .slice(0, 200);
  return line || copy.fallback;
}

/**
 * Requests notification permission when it is still undecided and subscribes
 * the browser only once permission is granted. Without permission nothing is
 * subscribed, so no device row is created and the server has nowhere to send.
 */
export async function subscribeWebPush(
  env: PushEnvironment,
  applicationServerKey: string,
): Promise<PushSubscriptionJSON | null> {
  if (!env.pushManager || env.permission === "unsupported") return null;
  let permission = env.permission;
  if (permission === "default") {
    permission = await env.requestPermission();
  }
  if (permission !== "granted") return null;
  const subscription = await env.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(applicationServerKey) as unknown as BufferSource,
  });
  return subscription.toJSON();
}

/** Drops this browser's subscription; returns its endpoint when there was one. */
export async function unsubscribeWebPush(env: PushEnvironment): Promise<string | null> {
  if (!env.pushManager) return null;
  const subscription = await env.pushManager.getSubscription();
  if (!subscription) return null;
  const endpoint = subscription.endpoint;
  await subscription.unsubscribe();
  return endpoint;
}

export async function currentWebPushEndpoint(env: PushEnvironment): Promise<string | null> {
  if (!env.pushManager) return null;
  const subscription = await env.pushManager.getSubscription();
  return subscription?.endpoint ?? null;
}

/** The VAPID key arrives base64url; `pushManager.subscribe` wants bytes. */
export function urlBase64ToUint8Array(value: string): Uint8Array {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let index = 0; index < raw.length; index += 1) {
    bytes[index] = raw.charCodeAt(index);
  }
  return bytes;
}
