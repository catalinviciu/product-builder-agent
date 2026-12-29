export const DEFAULT_PRODUCT_LINE_ID = "freshcart";

// ── Entity levels ────────────────────────────────────────────────────────
export type EntityLevel =
  | "business_outcome"
  | "product_outcome"
  | "opportunity"
  | "solution"
  | "assumption"
  | "test";

export type EntityTier = "strategic" | "tactical" | "leaf";

export interface LevelMeta {
  label: string;
  description: string;
  childrenLabel: string;
  icon: string;
  tier: EntityTier;
  accentColor: string;
  bgTint: string;
  borderTint: string;
  iconBg: string;
}

export const LEVEL_META: Record<EntityLevel, LevelMeta> = {
  business_outcome: {
    label: "Business Outcome",
    description: "The measurable business result this product must drive",
    childrenLabel: "Product Outcomes",
    icon: "Target",
    tier: "strategic",
    accentColor: "text-blue-600 dark:text-blue-400",
    bgTint: "bg-blue-500/[0.06] dark:bg-blue-500/[0.04]",
    borderTint: "border-blue-500/25 dark:border-blue-500/20",
    iconBg: "bg-blue-500/15",
  },
  product_outcome: {
    label: "Product Outcome",
    description: "The user behavior change that creates business value",
    childrenLabel: "Opportunities",
    icon: "TrendingUp",
    tier: "strategic",
    accentColor: "text-violet-600 dark:text-violet-400",
    bgTint: "bg-violet-500/[0.06] dark:bg-violet-500/[0.04]",
    borderTint: "border-violet-500/25 dark:border-violet-500/20",
    iconBg: "bg-violet-500/15",
  },
  opportunity: {
    label: "Opportunity",
    description: "Persona's unmet need, pain point, or desire that drives the product outcome",
    childrenLabel: "Solutions",
    icon: "Lightbulb",
    tier: "tactical",
    accentColor: "text-amber-600 dark:text-amber-400",
    bgTint: "bg-amber-500/[0.06] dark:bg-amber-500/[0.04]",
    borderTint: "border-amber-500/25 dark:border-amber-500/20",
    iconBg: "bg-amber-500/15",
  },
  solution: {
    label: "Solution",
    description: "A specific way to address an opportunity",
    childrenLabel: "Assumptions",
    icon: "Puzzle",
    tier: "tactical",
    accentColor: "text-emerald-600 dark:text-emerald-400",
    bgTint: "bg-emerald-500/[0.06] dark:bg-emerald-500/[0.04]",
    borderTint: "border-emerald-500/25 dark:border-emerald-500/20",
    iconBg: "bg-emerald-500/15",
  },
  assumption: {
    label: "Assumption",
    description: "An assumption that must be true for a solution to work",
    childrenLabel: "Tests",
    icon: "HelpCircle",
    tier: "leaf",
    accentColor: "text-orange-600 dark:text-orange-400",
    bgTint: "bg-orange-500/[0.06] dark:bg-orange-500/[0.04]",
    borderTint: "border-orange-500/25 dark:border-orange-500/20",
    iconBg: "bg-orange-500/15",
  },
  test: {
    label: "Test",
    description: "An experiment to validate or invalidate an assumption",
    childrenLabel: "",
    icon: "FlaskConical",
    tier: "leaf",
    accentColor: "text-cyan-600 dark:text-cyan-400",
    bgTint: "bg-cyan-500/[0.06] dark:bg-cyan-500/[0.04]",
    borderTint: "border-cyan-500/25 dark:border-cyan-500/20",
    iconBg: "bg-cyan-500/15",
  },
};

// ── Status system ─────────────────────────────────────────────────────────

export type EntityStatus = "commit" | "explore" | "draft" | "done" | "archived" | "dropped";

export interface StatusHistoryEntry {
  status: EntityStatus;
  date: string;  // ISO YYYY-MM-DD
}
export type ProductLineStatus = "active" | "closed" | "archived";

export const ENTITY_STATUS_META: Record<EntityStatus, { label: string; meaning: string; color: string; dotColor: string }> = {
  draft:    { label: "Draft",    meaning: "Still being written", color: "text-zinc-600 dark:text-zinc-400 bg-zinc-400/10 border-zinc-400/25",         dotColor: "bg-zinc-500 dark:bg-zinc-400" },
  explore:  { label: "Explore",  meaning: "Looking into it", color: "text-blue-600 dark:text-blue-400 bg-blue-400/10 border-blue-400/25",         dotColor: "bg-blue-500 dark:bg-blue-400" },
  commit:   { label: "Commit",   meaning: "Decided to do it", color: "text-emerald-600 dark:text-emerald-400 bg-emerald-400/10 border-emerald-400/25", dotColor: "bg-emerald-500 dark:bg-emerald-400" },
  done:     { label: "Done",     meaning: "Finished, or live for users", color: "text-violet-600 dark:text-violet-400 bg-violet-400/10 border-violet-400/25",   dotColor: "bg-violet-500 dark:bg-violet-400" },
  archived: { label: "Archived", meaning: "Kept, but no longer in use", color: "text-zinc-500 bg-zinc-500/10 border-zinc-500/25",         dotColor: "bg-zinc-600" },
  dropped:  { label: "Dropped",  meaning: "Decided not to do it", color: "text-rose-600 dark:text-rose-400 bg-rose-400/10 border-rose-400/25",         dotColor: "bg-rose-500 dark:bg-rose-400" },
};

export const PRODUCT_LINE_STATUS_META: Record<ProductLineStatus, { label: string; color: string; dotColor: string }> = {
  active:   { label: "Active",   color: "text-emerald-600 dark:text-emerald-400 bg-emerald-400/10 border-emerald-400/25", dotColor: "bg-emerald-500 dark:bg-emerald-400" },
  closed:   { label: "Closed",   color: "text-amber-600 dark:text-amber-400 bg-amber-400/10 border-amber-400/25",      dotColor: "bg-amber-500 dark:bg-amber-400" },
  archived: { label: "Archived", color: "text-zinc-500 bg-zinc-500/10 border-zinc-500/25",          dotColor: "bg-zinc-600" },
};

export const ENTITY_STATUSES: EntityStatus[] = ["draft", "explore", "commit", "done", "archived", "dropped"];

/**
 * An outcome in one of these statuses is finished. Its metric goes back to being
 * a plain tracked metric that can take a new outcome, while the finished one
 * stays linked from the metric's card and keeps its place in the discovery tree.
 */
export const CLOSED_OUTCOME_STATUSES: Set<EntityStatus> = new Set(["done", "archived", "dropped"]);
export const PRODUCT_LINE_STATUSES: ProductLineStatus[] = ["active", "closed", "archived"];

// ── Block system ──────────────────────────────────────────────────────────

export type BlockType = "accordion" | "pills" | "quote";

interface BlockBase {
  id: string;
  type: BlockType;
}

export interface AccordionBlock extends BlockBase {
  type: "accordion";
  label: string;
  content: string;
  defaultOpen?: boolean;
}

export interface PillsBlock extends BlockBase {
  type: "pills";
  items: { label: string; value: string }[];
}

export interface QuoteBlock extends BlockBase {
  type: "quote";
  content: string;
  attribution?: string;
}

/** Fills in what a block needs to be shown. A coding agent can leave parts out, such as the text of a section. */
export function fillBlock(block: Block): Block {
  switch (block.type) {
    case "accordion":
      block.label ??= "New section";
      block.content ??= "";
      break;
    case "pills":
      block.items ??= [];
      break;
    case "quote":
      block.content ??= "";
      break;
  }
  return block;
}

// ── Metric tracking ─────────────────────────────────────────────────────

export type MetricFrequency = "daily" | "weekly" | "monthly" | "quarterly";

export interface MetricDataPoint {
  date: string;   // ISO date YYYY-MM-DD
  value: number;
}

export const METRIC_FREQUENCY_LABELS: Record<MetricFrequency, string> = {
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
  quarterly: "Quarterly",
};

/** Snaps a date to its period boundary based on frequency */
export function getPeriodDate(date: Date, frequency: MetricFrequency): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  switch (frequency) {
    case "daily":
      return `${y}-${m}-${d}`;
    case "weekly": {
      // Snap to Monday of the current week
      const day = date.getDay(); // 0=Sun, 1=Mon, ...
      const diff = day === 0 ? 6 : day - 1; // days since Monday
      const monday = new Date(date);
      monday.setDate(date.getDate() - diff);
      const wy = monday.getFullYear();
      const wm = String(monday.getMonth() + 1).padStart(2, "0");
      const wd = String(monday.getDate()).padStart(2, "0");
      return `${wy}-${wm}-${wd}`;
    }
    case "monthly":
      return `${y}-${m}-01`;
    case "quarterly": {
      // Snap to the first day of the quarter: Jan / Apr / Jul / Oct
      const quarterMonth = date.getMonth() - (date.getMonth() % 3);
      return `${y}-${String(quarterMonth + 1).padStart(2, "0")}-01`;
    }
  }
}

/** Today's date where the user is. `toISOString` gives the UTC date, which can be a day off. */
export function todayIso(): string {
  return getPeriodDate(new Date(), "daily");
}

/** A saved date for people to read, such as "Dec 10, 2026". Takes a day or a full timestamp. */
export function formatDay(iso: string): string {
  const date = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  return isNaN(date.getTime()) ? iso : date.toLocaleDateString("en", { month: "short", day: "numeric", year: "numeric" });
}

/** 1-4, from a date's month. */
export function getQuarter(date: Date): number {
  return Math.floor(date.getMonth() / 3) + 1;
}

export type MetricValueFormat = "number" | "currency_usd" | "currency_eur" | "currency_gbp" | "percentage";

export const METRIC_VALUE_FORMAT_LABELS: Record<MetricValueFormat, string> = {
  number: "Number",
  currency_usd: "USD ($)",
  currency_eur: "EUR (€)",
  currency_gbp: "GBP (£)",
  percentage: "Percentage (%)",
};

// ── Metrics ─────────────────────────────────────────────────────────────

/** Business metrics sit at the top of the tree; product metrics are what the product moves. */
export type MetricType = "business" | "product";
export type MetricStatus = "active" | "paused";

/**
 * A metric is a first-class object owned by the product line. It exists on its
 * own, forms the metric tree through `parentMetricId`, and may later have an
 * outcome attached to it (see `Entity.metricId`). An outcome is an extension of
 * a metric, never its container.
 */
export interface Metric {
  id: string;
  name: string;
  metricType: MetricType;
  status: MetricStatus;
  frequency: MetricFrequency;
  valueFormat: MetricValueFormat;
  dataSeries: MetricDataPoint[];
  createdAt: string;        // ISO YYYY-MM-DD
  /** Parent metric — the edge that builds the metric tree. Absent means a root metric. */
  parentMetricId?: string;

  // Target fields — only meaningful while an outcome is attached.
  initialValue?: number;
  numericTarget?: number;
  startDate?: string;       // ISO YYYY-MM-DD
  endDate?: string;         // ISO YYYY-MM-DD

  // Carried over from pre-v2 metric blocks that held unparseable strings
  // ("$1.2M", "<3%"). Display-only fallback; no numbers were invented.
  legacyCurrentValue?: string;
  legacyTargetValue?: string;
  legacyTimeframe?: string;
}

export const METRIC_TYPE_LABELS: Record<MetricType, string> = {
  business: "Business metric",
  product: "Product metric",
};

/** The metric type an outcome of this level attaches to. */
export function metricTypeForLevel(level: EntityLevel): MetricType {
  return level === "business_outcome" ? "business" : "product";
}

export function formatMetricValue(value: number, format?: MetricValueFormat): string {
  const f = format ?? "number";
  switch (f) {
    case "currency_usd": return `$${value.toLocaleString()}`;
    case "currency_eur": return `€${value.toLocaleString()}`;
    case "currency_gbp": return `£${value.toLocaleString()}`;
    case "percentage":   return `${value}%`;
    default:             return value.toLocaleString();
  }
}

// ── Period label helpers ──────────────────────────────────────────────

export function formatPeriodTrigger(dateStr: string, frequency: MetricFrequency): string {
  const d = new Date(dateStr + "T00:00:00");
  const month = d.toLocaleString("en", { month: "short" });
  const day = d.getDate();
  const year = d.getFullYear();
  if (frequency === "quarterly") return `Q${getQuarter(d)} ${year}`;
  if (frequency === "monthly") return `${month} ${year}`;
  if (frequency === "weekly") return `Week of ${month} ${day}`;
  return `${month} ${day}, ${year}`;
}

export function formatPeriodHint(dateStr: string, frequency: MetricFrequency): string {
  const d = new Date(dateStr + "T00:00:00");
  if (frequency === "quarterly") {
    const endOfQuarter = new Date(d.getFullYear(), d.getMonth() + 2, 1);
    const startLabel = d.toLocaleString("en", { month: "short" });
    const endLabel = endOfQuarter.toLocaleString("en", { month: "short" });
    return `Recording for Q${getQuarter(d)} ${d.getFullYear()} (${startLabel} - ${endLabel})`;
  }
  if (frequency === "monthly") {
    const monthFull = d.toLocaleString("en", { month: "long", year: "numeric" });
    return `Recording for ${monthFull}`;
  }
  if (frequency === "weekly") {
    const endOfWeek = new Date(d);
    endOfWeek.setDate(d.getDate() + 6);
    const startLabel = d.toLocaleString("en", { month: "short", day: "numeric" });
    const endLabel = endOfWeek.toLocaleString("en", { month: "short", day: "numeric" });
    return `Recording for ${startLabel} – ${endLabel}`;
  }
  return `Recording for ${d.toLocaleString("en", { month: "short", day: "numeric", year: "numeric" })}`;
}

export const CALENDAR_HEADER: Record<MetricFrequency, string> = {
  daily: "Select a day",
  weekly: "Select any day to pick its week",
  monthly: "Select any day to pick its month",
  quarterly: "Select any day to pick its quarter",
};

/**
 * @deprecated Pre-v2 shape. Metrics used to live as a block on a BO/PO entity.
 * They are now first-class `Metric` objects on the product line. This type
 * exists only so the hydrate() migration can read old `store.json` data.
 */
export interface LegacyMetricBlock {
  id: string;
  type: "metric";
  metric: string;
  currentValue: string;
  targetValue: string;
  timeframe?: string;
  frequency?: MetricFrequency;
  valueFormat?: MetricValueFormat;
  initialValue?: number;
  numericTarget?: number;
  startDate?: string;     // ISO date YYYY-MM-DD
  endDate?: string;       // ISO date YYYY-MM-DD
  dataSeries?: MetricDataPoint[];
}

/** @deprecated Pre-v2 shape, read only by the hydrate() migration. */
export interface LegacySignal {
  id: string;
  name: string;
  frequency: MetricFrequency;
  valueFormat: MetricValueFormat;
  status: MetricStatus;
  dataSeries: MetricDataPoint[];
  createdAt: string;
  parentSignalId?: string;
}

export type Block = AccordionBlock | PillsBlock | QuoteBlock;

// ── Personas ─────────────────────────────────────────────────────────────

export interface Persona {
  id: string;
  name: string;
  description: string;
}

export const PERSONA_LEVELS: Set<EntityLevel> = new Set(["opportunity", "product_outcome"]);
export const MULTI_PERSONA_LEVELS: Set<EntityLevel> = new Set(["product_outcome"]);

// ── Assumption Types ────────────────────────────────────────────────────
export type AssumptionType = "desirability" | "usability" | "feasibility" | "viability" | "ethical";

export interface AssumptionTypeMeta {
  label: string;
  description: string;
  color: string;
  dotColor: string;
}

export const ASSUMPTION_TYPE_META: Record<AssumptionType, AssumptionTypeMeta> = {
  desirability: { label: "Desirability", description: "Will customers want this?", color: "text-pink-600 dark:text-pink-400 bg-pink-500/10 border-pink-500/25", dotColor: "bg-pink-500 dark:bg-pink-400" },
  usability:    { label: "Usability",    description: "Can customers use it easily?", color: "text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/25", dotColor: "bg-amber-500 dark:bg-amber-400" },
  feasibility:  { label: "Feasibility",  description: "Can we build this?", color: "text-cyan-600 dark:text-cyan-400 bg-cyan-500/10 border-cyan-500/25", dotColor: "bg-cyan-500 dark:bg-cyan-400" },
  viability:    { label: "Viability",     description: "Is this good for our business?", color: "text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/25", dotColor: "bg-emerald-500 dark:bg-emerald-400" },
  ethical:      { label: "Ethical",       description: "Should we build this?", color: "text-violet-600 dark:text-violet-400 bg-violet-500/10 border-violet-500/25", dotColor: "bg-violet-500 dark:bg-violet-400" },
};

// ── Test Types ─────────────────────────────────────────────────────────
export type TestType = "prototype" | "survey" | "data_mining" | "research_spike";

export interface TestTypeMeta {
  label: string;
  description: string;
  color: string;
  dotColor: string;
}

export const TEST_TYPE_META: Record<TestType, TestTypeMeta> = {
  prototype:      { label: "Prototype Test",      description: "Simulating a specific moment to evaluate customer behavior", color: "text-rose-600 dark:text-rose-400 bg-rose-500/10 border-rose-500/25", dotColor: "bg-rose-500 dark:bg-rose-400" },
  survey:         { label: "One-Question Survey",  description: "Quickly evaluating past or current customer behavior", color: "text-sky-600 dark:text-sky-400 bg-sky-500/10 border-sky-500/25", dotColor: "bg-sky-500 dark:bg-sky-400" },
  data_mining:    { label: "Data Mining",           description: "Using existing system or product data to evaluate inherent risk", color: "text-orange-600 dark:text-orange-400 bg-orange-500/10 border-orange-500/25", dotColor: "bg-orange-500 dark:bg-orange-400" },
  research_spike: { label: "Research Spike",        description: "Time-boxed engineering activity to evaluate technical difficulty", color: "text-indigo-600 dark:text-indigo-400 bg-indigo-500/10 border-indigo-500/25", dotColor: "bg-indigo-500 dark:bg-indigo-400" },
};

// ── User Stories ──────────────────────────────────────────────────────────

export type StoryIterationKind = "ws" | "enh" | "ga";

export interface StoryIteration {
  kind: StoryIterationKind;
  label: string;
}

export interface AnalyticsEventDef {
  name: string;
  properties: Record<string, string>;
}

export interface Story {
  id: string;                              // "story-1", "story-2", ...
  title: string;
  persona: string;                         // resolved persona name
  activity: string;
  task: string;
  iteration: StoryIteration;
  narrative?: { role: string; action: string; benefit: string };
  context?: string;
  outOfScope?: string[];
  dependencies?: string[];
  humanVerification?: string;
  acceptanceCriteria?: string;             // gherkin block; populated by AC writer skill
  analyticsEvents?: AnalyticsEventDef[];   // populated by AC writer skill
  taskType?: "user" | "system";            // defaults to "user" when absent
  done?: boolean;
  doneAt?: string;                         // ISO timestamp; set when done flips true
}

/** What happens in a step that has no stories. Unset on steps that exist through their stories. */
export type StoryStepStatus = "in_product" | "manual" | "other_app";

export interface StoryMapStep {
  id: string;                              // "step-1", "step-2", ...
  name: string;                            // matches Story.task
  persona?: string;                        // whose map a step without stories shows on; every map when absent
  status?: StoryStepStatus;
  description?: string;                    // only for "manual" and "other_app"
}

export interface StoryMapActivity {
  id: string;                              // "activity-1", "activity-2", ...
  name: string;                            // matches Story.activity
  description?: string;                    // only while every step happens outside the product
  steps: StoryMapStep[];
}

export const STORY_STEP_STATUS_META: Record<StoryStepStatus, { label: string; short: string }> = {
  in_product: { label: "In product today", short: "In product" },
  manual:     { label: "Manual work",      short: "Manual" },
  other_app:  { label: "In another app",   short: "Other app" },
};

// ── Unified entity ────────────────────────────────────────────────────────

export interface Entity {
  id: string;
  level: EntityLevel;
  title: string;
  icon: string;
  description: string;
  status: EntityStatus;
  statusHistory?: StatusHistoryEntry[];
  parentId?: string;
  personaId?: string;
  secondaryPersonaIds?: string[];
  assumptionType?: AssumptionType;
  testType?: TestType;
  iceScore?: IceScore;
  children: string[];
  blocks: Block[];
  /** The metric this outcome extends. Only meaningful on business_outcome / product_outcome. */
  metricId?: string;
  stories?: Story[];                       // only meaningful when level === "solution"
  /**
   * Saved order of the story map's activities and steps, including steps that
   * have no stories. Read it through resolveBackbone(), which adds the steps
   * that only exist through a story.
   */
  backbone?: StoryMapActivity[];           // only meaningful when level === "solution"
}

export type EntityStore = Record<string, Entity>;

export const CHILD_LEVEL: Record<EntityLevel, EntityLevel | null> = {
  business_outcome: "product_outcome",
  product_outcome: "opportunity",
  opportunity: "solution",
  solution: "assumption",
  assumption: "test",
  test: null,
};

// ── ICE Scoring ─────────────────────────────────────────────────────────

export interface IceScore {
  i: number;
  c: number;
  e: number;
  rationale?: string;
}

export interface IceDimensionMeta {
  key: "i" | "c" | "e";
  label: string;
  description: string;
  color: string;
  dotColor: string;
  valueLabels: Record<number, string>;
}

export const ICE_DIMENSIONS: IceDimensionMeta[] = [
  {
    key: "i",
    label: "Impact",
    description: "How much it moves the outcome",
    color: "text-blue-600 dark:text-blue-400",
    dotColor: "bg-blue-500 dark:bg-blue-400",
    valueLabels: {
      1: "Negligible", 2: "Minimal", 3: "Low", 4: "Below Average", 5: "Moderate",
      6: "Meaningful", 7: "Significant", 8: "High", 9: "Very High", 10: "Transformative",
    },
  },
  {
    key: "c",
    label: "Confidence",
    description: "How strong the evidence is",
    color: "text-violet-600 dark:text-violet-400",
    dotColor: "bg-violet-500 dark:bg-violet-400",
    valueLabels: {
      1: "Pure guess", 2: "Gut feel", 3: "Anecdotal", 4: "Some signals", 5: "Moderate evidence",
      6: "Decent data", 7: "Strong signals", 8: "Well-supported", 9: "Very confident", 10: "Proven",
    },
  },
  {
    key: "e",
    label: "Ease",
    description: "How simple the problem is",
    color: "text-emerald-600 dark:text-emerald-400",
    dotColor: "bg-emerald-500 dark:bg-emerald-400",
    valueLabels: {
      1: "Mostly unknown", 2: "Very complex", 3: "Complex", 4: "Many unknowns", 5: "Some unknowns",
      6: "Few unknowns", 7: "Fairly simple", 8: "Simple", 9: "Very simple", 10: "Fully understood",
    },
  },
];

export function getIceScoreColor(score: number): { text: string; bg: string; border: string } {
  if (score >= 400) return {
    text: "text-emerald-600 dark:text-emerald-400",
    bg: "bg-emerald-500/10",
    border: "border-emerald-500/25",
  };
  if (score >= 100) return {
    text: "text-amber-600 dark:text-amber-400",
    bg: "bg-amber-500/10",
    border: "border-amber-500/25",
  };
  return {
    text: "text-red-600 dark:text-red-400",
    bg: "bg-red-500/10",
    border: "border-red-500/25",
  };
}

// ── Block templates ──────────────────────────────────────────────────────

/** Returns a placeholder description for new entities of the given level */
export function getDescriptionPlaceholder(level: EntityLevel): string {
  switch (level) {
    case "business_outcome": return "*What is the measurable business result this product must drive?*";
    case "product_outcome":  return "*What user behavior change will drive the business outcome?*";
    case "opportunity":      return "*What unmet need, pain point, or desire does this persona have?*";
    case "solution":         return "*What is this solution and how does it address the opportunity?*";
    case "assumption":       return "*What assumption are we making that needs to be true for this solution to work?*";
    case "test":             return "*What evaluative method will you use to validate or invalidate the parent assumption?*";
    default:                 return "";
  }
}

/** Returns pre-populated starter blocks for new entities of the given level */
export function createBlockTemplate(level: EntityLevel, entityId: string): Block[] {
  const ts = Date.now();
  switch (level) {
    case "business_outcome":
      return [
        { id: `${entityId}-b${ts}`, type: "accordion", label: "Strategic Alignment", content: "*How does this outcome connect to the company's strategy or OKRs?*" },
        { id: `${entityId}-b${ts + 1}`, type: "accordion", label: "Why Now", content: "*What makes this outcome urgent or timely?*" },
        { id: `${entityId}-b${ts + 2}`, type: "accordion", label: "Risk of Inaction", content: "*What happens if we don't pursue this outcome?*" },
      ];
    case "product_outcome":
      return [
        { id: `${entityId}-b${ts}`, type: "accordion", label: "Strategic Alignment", content: "*How does this product outcome map to the business outcome above?*" },
        { id: `${entityId}-b${ts + 1}`, type: "accordion", label: "Constraints", content: "*What technical, business, or resource constraints shape this outcome?*" },
        { id: `${entityId}-b${ts + 2}`, type: "accordion", label: "Trade-offs", content: "*What are we choosing not to do? What trade-offs are we accepting?*" },
      ];
    case "opportunity":
      return [
        { id: `${entityId}-b${ts}`, type: "accordion", label: "Trigger", content: "*When exactly does this problem occur? What is the context of the need?*" },
        { id: `${entityId}-b${ts + 1}`, type: "accordion", label: "Current Workaround", content: "*How are users solving this problem today without our product?*" },
        { id: `${entityId}-b${ts + 2}`, type: "accordion", label: "Competition View", content: "*How do competitors or alternatives address this opportunity?*" },
      ];
    case "solution":
      return [
        { id: `${entityId}-b${ts}`, type: "accordion", label: "Why It Works", content: "*How does this solution address the parent opportunity?*" },
        { id: `${entityId}-b${ts + 1}`, type: "accordion", label: "Trade-offs", content: "*What are the trade-offs of this approach? What are we giving up?*" },
        { id: `${entityId}-b${ts + 2}`, type: "accordion", label: "High-Level User Journey", content: "*What is the high-level user journey for this feature?*" },
      ];
    case "assumption":
      return [
        { id: `${entityId}-b${ts}`, type: "accordion", label: "Impact if True", content: "*What is the expected impact if this assumption turns out to be true? How does it affect the solution's success?*" },
        { id: `${entityId}-b${ts + 1}`, type: "accordion", label: "Evidence", content: "*What evidence do we have for or against this assumption today?*" },
      ];
    case "test":
      return [
        { id: `${entityId}-b${ts}`, type: "accordion", label: "Define Test", content: "*Describe the evaluative method you will use to validate or invalidate the assumption. This is not about generating new ideas — it's about designing a specific experiment or measurement to test what you already believe.*" },
        { id: `${entityId}-b${ts + 1}`, type: "accordion", label: "Pass / Fail Criteria", content: "*What specific, observable result would tell you this assumption is true (pass)? What result would tell you it's false (fail)? Define the threshold before running the test.*" },
      ];
    default:
      return [];
  }
}

const STARTER_HINTS = new Set(
  (Object.keys(LEVEL_META) as EntityLevel[]).flatMap((level) => [
    getDescriptionPlaceholder(level),
    ...createBlockTemplate(level, "").map((block) => (block.type === "accordion" ? block.content : "")),
  ]).filter(Boolean),
);

/** The question a new entity starts with, without its markdown. Null once somebody has written over it. */
export function starterHint(text: string): string | null {
  return STARTER_HINTS.has(text) ? text.slice(1, -1) : null;
}

// ── Tree / Product Line ───────────────────────────────────────────────────

export interface DiscoveryTree {
  title: string;
  description: string;
  rootChildren: string[];
}

export type DesignSystemSettings =
  | { mode: "designMd"; designMd: string; source: "detected" | "edited" | "template";
      confidence?: "high" | "medium" | "low"; reasoning?: string;
      library?: string | null; tokensHint?: string | null }
  | { mode: "skill";    skillName: string | null };

export type AnalyticsPlatform = "pendo" | "mixpanel" | "amplitude" | "google_analytics" | "other";
export type AnalyticsPlatformSettings =
  | { mode: "detected"; platform: AnalyticsPlatform | null; confidence?: "high" | "medium" | "low"; reasoning?: string }
  | { mode: "manual";   platform: AnalyticsPlatform | null; otherName?: string | null };

export interface StoryMapSettings { enabled: boolean; sourcePath?: string | null }

export interface ProductLineSettings {
  codebasePath: string | null;          // <-- the ONLY field story-1 writes
  designSystem: DesignSystemSettings;   // placeholder; Story 2+
  analyticsPlatform: AnalyticsPlatformSettings; // placeholder; Story 2+
  storyMap: StoryMapSettings;           // placeholder; Story 16
  detectionError?: string | null;
}

export const DEFAULT_PRODUCT_LINE_SETTINGS: ProductLineSettings = {
  codebasePath: null,
  designSystem: { mode: "skill", skillName: null },
  analyticsPlatform: { mode: "manual", platform: null, otherName: null },
  storyMap: { enabled: false, sourcePath: null },
  detectionError: null,
};

export interface ProductLine {
  id: string;
  name: string;
  description: string;
  status: ProductLineStatus;
  personas?: Persona[];
  codePath?: string;
  settings: ProductLineSettings;
  blocks?: Block[];
  tree: DiscoveryTree;
  entities: EntityStore;
  /** Flat, parent-linked metric registry. The metric tree renders from this. */
  metrics: Metric[];
  /** Bumped by hydrate() migrations. 2 = metrics are first-class. */
  schemaVersion?: number;
}

/**
 * Raise it whenever an older app would lose something of a product line: a new item level, block type or field.
 * Older apps then refuse to pull and push it, and ask for an update. When you raise it:
 * - `migrateProductLineToMetrics` runs for everything below this number, so limit it to data below version 2.
 * - `localHash` includes this number, so the hashes saved in links.json stop matching, and a product line that
 *   nobody edited looks edited. Work them out again.
 */
export const CURRENT_SCHEMA_VERSION = 2;
