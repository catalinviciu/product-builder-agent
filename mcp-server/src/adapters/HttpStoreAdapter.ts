import type {
  Block,
  Entity,
  Metric,
  ProductLine,
  ProductLineSettings,
  Story,
  StoryMap,
  StoryMapActivity,
  StoryMapStep,
  CreateEntityInput,
  EntityContext,
  EntityNode,
  ProductLineSummary,
  MetricTreeNode,
  MetricSummary,
  DeleteMetricResult,
  MovedEntity,
} from "../types.js";
import type {
  StoreAdapter,
  CreateMetricInput,
  UpdateMetricPatch,
  AttachOutcomeInput,
  AddStepInput,
  UpdateStepPatch,
  UpdateActivityPatch,
} from "./StoreAdapter.js";

/**
 * HTTP-backed adapter. Calls the Next.js app's /api/store/* endpoints.
 *
 * Today:    baseUrl = http://localhost:3000  (local dev server)
 * Tomorrow: baseUrl = https://productagent.cloud, plus an auth token.
 *
 * Identity rule: this adapter is the ONLY place a token is attached.
 * Tool handlers don't know about identity. See ARCHITECTURE.md.
 */
export interface HttpStoreAdapterConfig {
  baseUrl: string;
  authToken?: string;
}

interface ApiOk<T> {
  ok: true;
  data: T;
}
interface ApiErr {
  ok: false;
  error: string;
}

export class HttpStoreAdapter implements StoreAdapter {
  private readonly baseUrl: string;
  private readonly authToken?: string;

  constructor(config: HttpStoreAdapterConfig) {
    this.baseUrl = config.baseUrl.replace(/\/$/, "");
    this.authToken = config.authToken;
  }

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    const headers: Record<string, string> = {
      "content-type": "application/json",
      accept: "application/json",
      ...(init?.headers as Record<string, string> | undefined),
    };
    if (this.authToken) headers["authorization"] = `Bearer ${this.authToken}`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}${path}`, { ...init, headers, signal: controller.signal });
    } catch (err) {
      const isTimeout = err instanceof Error && err.name === "AbortError";
      throw new Error(`${path}: ${isTimeout ? "timed out (is the Product Agent app running?)" : String(err)}`);
    } finally {
      clearTimeout(timeout);
    }
    const body = (await res.json().catch(() => null)) as ApiOk<T> | ApiErr | null;
    if (!res.ok || !body || body.ok === false) {
      const msg = body && "error" in body ? body.error : `HTTP ${res.status}`;
      throw new Error(`${path}: ${msg}`);
    }
    return (body as ApiOk<T>).data;
  }

  // ── Reads ──────────────────────────────────────────────────────────

  listProductLines(): Promise<ProductLineSummary[]> {
    return this.request("/api/store/product-lines");
  }

  getProductLine(productLineId: string): Promise<ProductLine> {
    return this.request(`/api/store/product-line/${encodeURIComponent(productLineId)}`);
  }

  getEntity(entityId: string): Promise<Entity> {
    return this.request(`/api/store/entity/${encodeURIComponent(entityId)}`);
  }

  getAncestors(entityId: string): Promise<Entity[]> {
    return this.request(`/api/store/entity/${encodeURIComponent(entityId)}/ancestors`);
  }

  getSubtree(entityId: string, depth?: number): Promise<EntityNode> {
    const q = depth !== undefined ? `?depth=${depth}` : "";
    return this.request(`/api/store/subtree/${encodeURIComponent(entityId)}${q}`);
  }

  getContext(
    entityId: string,
    opts?: { ancestors?: boolean; descendantsDepth?: number; productLineMeta?: boolean }
  ): Promise<EntityContext> {
    const params = new URLSearchParams();
    if (opts?.ancestors !== undefined) params.set("ancestors", String(opts.ancestors));
    if (opts?.descendantsDepth !== undefined) params.set("descendantsDepth", String(opts.descendantsDepth));
    if (opts?.productLineMeta !== undefined) params.set("productLineMeta", String(opts.productLineMeta));
    const q = params.toString();
    return this.request(`/api/store/context/${encodeURIComponent(entityId)}${q ? `?${q}` : ""}`);
  }

  getStory(entityId: string, storyId: string): Promise<Story> {
    return this.request(`/api/store/entity/${encodeURIComponent(entityId)}/story/${encodeURIComponent(storyId)}`, {
      method: "GET",
    });
  }

  // ── Writes ─────────────────────────────────────────────────────────

  createEntity(input: CreateEntityInput): Promise<Entity> {
    return this.request("/api/store/entity", { method: "POST", body: JSON.stringify(input) });
  }

  updateEntity(entityId: string, patch: Partial<Entity>): Promise<Entity> {
    return this.request(`/api/store/entity/${encodeURIComponent(entityId)}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  }

  moveEntity(entityId: string, parentId: string | null): Promise<MovedEntity> {
    return this.request(`/api/store/entity/${encodeURIComponent(entityId)}/move`, {
      method: "POST",
      body: JSON.stringify({ parentId }),
    });
  }

  async deleteEntity(entityId: string): Promise<void> {
    await this.request<{ deleted: string }>(`/api/store/entity/${encodeURIComponent(entityId)}`, {
      method: "DELETE",
    });
  }

  addBlock(entityId: string, block: Block): Promise<Entity> {
    return this.request(`/api/store/entity/${encodeURIComponent(entityId)}/block`, {
      method: "POST",
      body: JSON.stringify(block),
    });
  }

  updateBlock(entityId: string, blockId: string, patch: Partial<Block>): Promise<Entity> {
    return this.request(`/api/store/entity/${encodeURIComponent(entityId)}/block/${encodeURIComponent(blockId)}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  }

  async deleteBlock(entityId: string, blockId: string): Promise<void> {
    await this.request<{ deleted: string }>(`/api/store/entity/${encodeURIComponent(entityId)}/block/${encodeURIComponent(blockId)}`, {
      method: "DELETE",
    });
  }

  // ── Metrics ─────────────────────────────────────────────────────────

  private metricPath(productLineId: string, metricId?: string): string {
    const base = `/api/store/product-line/${encodeURIComponent(productLineId)}/metric`;
    return metricId ? `${base}/${encodeURIComponent(metricId)}` : base;
  }

  listMetrics(productLineId: string): Promise<MetricSummary[]> {
    return this.request(this.metricPath(productLineId));
  }

  getMetric(productLineId: string, metricId: string): Promise<Metric> {
    return this.request(this.metricPath(productLineId, metricId));
  }

  getMetricTree(productLineId: string): Promise<MetricTreeNode[]> {
    return this.request(`/api/store/product-line/${encodeURIComponent(productLineId)}/metric-tree`);
  }

  createMetric(productLineId: string, input: CreateMetricInput): Promise<Metric> {
    return this.request(this.metricPath(productLineId), {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  updateMetric(productLineId: string, metricId: string, patch: UpdateMetricPatch): Promise<Metric> {
    return this.request(this.metricPath(productLineId, metricId), {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  }

  deleteMetric(productLineId: string, metricId: string): Promise<DeleteMetricResult> {
    return this.request(this.metricPath(productLineId, metricId), { method: "DELETE" });
  }

  recordMetricValue(productLineId: string, metricId: string, date: string, value: number): Promise<Metric> {
    return this.request(`${this.metricPath(productLineId, metricId)}/value`, {
      method: "POST",
      body: JSON.stringify({ date, value }),
    });
  }

  deleteMetricValue(productLineId: string, metricId: string, date: string): Promise<Metric> {
    return this.request(`${this.metricPath(productLineId, metricId)}/value?date=${encodeURIComponent(date)}`, {
      method: "DELETE",
    });
  }

  reorderMetrics(productLineId: string, parentMetricId: string | null, metricIds: string[]): Promise<MetricSummary[]> {
    return this.request(`${this.metricPath(productLineId)}/reorder`, {
      method: "POST",
      body: JSON.stringify({ parentMetricId, metricIds }),
    });
  }

  reparentMetric(productLineId: string, metricId: string, parentMetricId: string | null): Promise<Metric> {
    return this.request(`${this.metricPath(productLineId, metricId)}/reparent`, {
      method: "POST",
      body: JSON.stringify({ parentMetricId }),
    });
  }

  attachOutcome(productLineId: string, metricId: string, input: AttachOutcomeInput): Promise<Entity> {
    return this.request(`${this.metricPath(productLineId, metricId)}/outcome`, {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  detachOutcome(productLineId: string, metricId: string, entityId?: string): Promise<Metric> {
    const q = entityId ? `?entityId=${encodeURIComponent(entityId)}` : "";
    return this.request(`${this.metricPath(productLineId, metricId)}/outcome${q}`, { method: "DELETE" });
  }

  moveBlock(entityId: string, blockId: string, toIndex: number): Promise<Entity> {
    return this.request(`/api/store/entity/${encodeURIComponent(entityId)}/block/${encodeURIComponent(blockId)}/move`, {
      method: "POST",
      body: JSON.stringify({ toIndex }),
    });
  }

  updateStory(entityId: string, storyId: string, patch: Partial<Story>): Promise<Entity> {
    return this.request(`/api/store/entity/${encodeURIComponent(entityId)}/story/${encodeURIComponent(storyId)}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  }

  async deleteStory(entityId: string, storyId: string): Promise<void> {
    await this.request<{ deleted: string }>(`/api/store/entity/${encodeURIComponent(entityId)}/story/${encodeURIComponent(storyId)}`, {
      method: "DELETE",
    });
  }

  // ── Story map steps and activities ─────────────────────────────────

  getStoryMap(entityId: string): Promise<StoryMap> {
    return this.request(`/api/store/entity/${encodeURIComponent(entityId)}/story-map`, { method: "GET" });
  }

  addStep(entityId: string, input: AddStepInput): Promise<StoryMapStep> {
    return this.request(`/api/store/entity/${encodeURIComponent(entityId)}/step`, {
      method: "POST",
      body: JSON.stringify(input),
    });
  }

  updateStep(entityId: string, stepId: string, patch: UpdateStepPatch): Promise<StoryMapStep> {
    return this.request(`/api/store/entity/${encodeURIComponent(entityId)}/step/${encodeURIComponent(stepId)}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  }

  moveStep(entityId: string, stepId: string, toIndex: number): Promise<{ activities: StoryMapActivity[] }> {
    return this.request(`/api/store/entity/${encodeURIComponent(entityId)}/step/${encodeURIComponent(stepId)}/move`, {
      method: "POST",
      body: JSON.stringify({ toIndex }),
    });
  }

  deleteStep(entityId: string, stepId: string): Promise<{ deleted: string }> {
    return this.request(`/api/store/entity/${encodeURIComponent(entityId)}/step/${encodeURIComponent(stepId)}`, {
      method: "DELETE",
    });
  }

  updateActivity(entityId: string, activityId: string, patch: UpdateActivityPatch): Promise<StoryMapActivity> {
    return this.request(`/api/store/entity/${encodeURIComponent(entityId)}/activity/${encodeURIComponent(activityId)}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  }

  moveActivity(entityId: string, activityId: string, toIndex: number): Promise<{ activities: StoryMapActivity[] }> {
    return this.request(`/api/store/entity/${encodeURIComponent(entityId)}/activity/${encodeURIComponent(activityId)}/move`, {
      method: "POST",
      body: JSON.stringify({ toIndex }),
    });
  }

  updateProductLineSettings(productLineId: string, patch: Partial<ProductLineSettings>): Promise<ProductLineSettings> {
    return this.request(`/api/store/product-line/${encodeURIComponent(productLineId)}/settings`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
  }
}
