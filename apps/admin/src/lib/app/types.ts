/** `t()` bound to the request language, as the app pages use it. */
export type Translator = (
  text: string,
  params?: Record<string, string | number>,
) => string;

/** Lifecycle state the panel owns; the app only opens `active` modules. */
export type AppModuleState = "installed" | "active" | "disabled";

/** One entry of a module's `app_actions`, already bound to its module. */
export interface AppAction {
  key: string;
  label: string;
  icon: string;
  screen: string;
  moduleKey: string;
}

/** The subset of `ModuleView` the client reads; the server resolves the name. */
export interface AppModule {
  key: string;
  name: string;
  version: string;
  state: AppModuleState;
  actions: AppAction[];
  /** Manifest `branding.color` slot, painted through `--module-<color>`. */
  color: string;
  /**
   * The module's own monochrome SVG, already read server-side so a tile needs
   * no second request. Null when the module ships no icon: the tile then keeps
   * the module's initial.
   */
  iconSvg: string | null;
}

/** `data` of one dashboard widget: the module's own resolver output. */
export interface AppWidgetValue {
  value: string;
  label: string | null;
  detail: string | null;
  /** Currency code of a money widget, when the resolver reports it. */
  currency?: string | null;
  /** Money amount in minor units, when the resolver reports it. */
  amountMinor?: number | null;
  /** Count paired with a widget detail, when the resolver reports it. */
  count?: number | null;
  /** Scalar values the module's translated label and detail interpolate. */
  params?: Record<string, string | number>;
}

/** One `GET /api/v1/me/dashboard?surface=app` widget. */
export interface AppWidget {
  key: string;
  type: "summary" | "metric" | "list";
  title: string;
  icon: string;
  order: number;
  moduleKey: string;
  data: AppWidgetValue | null;
}
