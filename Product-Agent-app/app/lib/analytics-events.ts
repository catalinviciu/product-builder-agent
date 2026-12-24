type Listener<T> = (payload: T) => void;

export type AnalyticsEventMap = {
  "Entity Created": {
    entity_type: string;
    status: string;
    has_children: boolean;
    child_count: number;
    assumption_count?: number;
    tests_total_count?: number;
    tests_done_count?: number;
  };
  "Product Line Created": {
    status: string;
    has_personas: boolean;
    persona_count: number;
    is_shared: boolean;
  };
  ProductLinePushed: {
    host: "gitlab" | "github" | "other";
    is_first_push: boolean;
  };
  SharedProductLineOpened: {
    host: "gitlab" | "github" | "other";
    product_lines_found: number;
  };
  ProductLinePulled: {
    kept_changes: boolean;
    replaced_changes: boolean;
  };
  ProductLinePullClashed: {
    clash_count: number;
  };
  "Status Change": {
    entity_type: string;
    from_status: string;
    to_status: string;
    has_children: boolean;
    child_count: number;
    assumption_count?: number;
    tests_total_count?: number;
    tests_done_count?: number;
  };
  "Metric Created": {
    metric_type: string;
    is_root: boolean;
    frequency: string;
  };
  slicer_prompt_copied: {
    solution_id: string;
    persona_count: number;
  };
  story_map_rendered: {
    solution_id: string;
    story_count: number;
    activity_count: number;
  };
  story_detail_opened: {
    story_id: string;
    iteration_kind: "ws" | "enh" | "ga";
    has_ac: boolean;
  };
  story_marked_done: {
    solution_id: string;
    story_id: string;
    done: boolean;
    iteration_kind: "ws" | "enh" | "ga";
  };
  story_added_manually: {
    solution_id: string;
    iteration_kind: "ws" | "enh" | "ga";
  };
  story_step_added: {
    solution_id: string;
    status: "in_product" | "manual" | "other_app";
  };
  ac_writer_prompt_copied: {
    solution_id: string;
    stories_without_ac: number;
  };
  plan_implement_prompt_copied: {
    solution_id: string;
    scope: "story" | "iteration" | "whole-map";
    story_count: number;
  };
  story_map_ac_enriched: {
    solution_id: string;
    stories_with_ac: number;
    stories_total: number;
  };
  refine_story_prompt_copied: {
    solution_id: string;
    story_id: string;
  };
  write_ac_story_prompt_copied: {
    solution_id: string;
    story_id: string;
  };
  story_enriched: {
    solution_id: string;
    story_id: string;
  };
  SettingsPageOpened: {
    source: "creation" | "header-link";
    productLineId: string;
  };
  CodebasePicked: {
    productLineId: string;
  };
  CodebaseSkipped: {
    productLineId: string;
  };
  ManualSettingSaved: {
    Field: "designSystem" | "analyticsPlatform";
    Mode: "skill" | "manual";
    Source: "settings-page" | "redirect";
  };
  DetectionPromptCopied: {
    product_line_id: string;
  };
  DetectionCompleted: {
    DesignSystemConfidence: "high" | "medium" | "low" | "none-found";
    AnalyticsPlatformConfidence: "high" | "medium" | "low" | "none-found";
  };
  DetectionFieldEdited: {
    Field: "designSystem" | "analyticsPlatform";
    FromMode: "detected";
    ToMode: "skill" | "manual" | "edited";
  };
  StoryMapInfoExpanded: {
    productLineId: string;
  };
};

type ListenerMap = { [K in keyof AnalyticsEventMap]?: Array<Listener<AnalyticsEventMap[K]>> };
const _listeners: ListenerMap = {};

export const analyticsEmitter = {
  on<K extends keyof AnalyticsEventMap>(event: K, listener: Listener<AnalyticsEventMap[K]>): void {
    if (!_listeners[event]) _listeners[event] = [] as never;
    (_listeners[event] as Array<Listener<AnalyticsEventMap[K]>>).push(listener);
  },
  emit<K extends keyof AnalyticsEventMap>(event: K, payload: AnalyticsEventMap[K]): void {
    (_listeners[event] as Array<Listener<AnalyticsEventMap[K]>> | undefined)?.forEach(fn => fn(payload));
  },
};
