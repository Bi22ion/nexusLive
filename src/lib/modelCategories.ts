import type { StripcashModel } from "@/lib/modelFilters";

export type ModelCategoryId =
  | "all"
  | "girls"
  | "couples"
  | "guys"
  | "trans"
  | "solo"
  | "vr"
  | "bdsm"
  | "new";

export type ModelCategoryKey = Exclude<ModelCategoryId, "all">;

export interface ModelCategory {
  id: ModelCategoryKey;
  label: string;
  description: string;
  matches: (model: StripcashModel) => boolean;
  apiParams?: Record<string, string>;
}

export const MODEL_FEED_VARIANTS: Record<string, string>[] = [
  {},
  { isVr: "true" },
  { isNew: "true" },
];

const BDSM_TAG = /bdsm|bondage|femdom|domin|fetish|kink|mistress|latex/i;

function compactText(value: unknown): string {
  return typeof value === "string" ? value.toLowerCase().replace(/[^a-z]/g, "") : "";
}

function modelTags(model: StripcashModel): string[] {
  return Array.isArray(model.tags)
    ? model.tags.filter((tag): tag is string => typeof tag === "string" && tag.trim().length > 0)
    : [];
}

export type GenderGroup = "girls" | "couples" | "guys" | "trans" | "unknown";

export function classifyModelGender(model: StripcashModel): GenderGroup {
  const gender = compactText(model.gender);
  const tagText = modelTags(model).join(" ").toLowerCase();

  if (!gender) {
    if (tagText.includes("couple")) return "couples";
    if (tagText.includes("trans") || tagText.includes("shemale")) return "trans";
    return "unknown";
  }

  if (
    gender.includes("malefemale") ||
    gender.includes("couple") ||
    gender.includes("maleandfemale") ||
    gender === "mf"
  ) {
    return "couples";
  }
  if (
    gender.includes("tranny") ||
    gender.includes("trans") ||
    gender.includes("shemale") ||
    gender.includes("ladyboy") ||
    gender === "ts"
  ) {
    return "trans";
  }
  if (gender.includes("female") || gender.includes("woman") || gender.includes("girl")) {
    return "girls";
  }
  if (
    gender === "male" ||
    gender === "maleonly" ||
    gender === "men" ||
    gender === "man" ||
    gender === "guys" ||
    gender === "guy" ||
    gender === "boys" ||
    gender === "boy"
  ) {
    return "guys";
  }
  return "unknown";
}

export const MODEL_CATEGORIES: ModelCategory[] = [
  {
    id: "girls",
    label: "Girls",
    description: "Female performers live on camera",
    matches: (model) => classifyModelGender(model) === "girls",
  },
  {
    id: "couples",
    label: "Couples",
    description: "Couples and duos broadcasting together",
    matches: (model) => classifyModelGender(model) === "couples",
  },
  {
    id: "guys",
    label: "Guys",
    description: "Male performers live on camera",
    matches: (model) => classifyModelGender(model) === "guys",
  },
  {
    id: "trans",
    label: "Trans",
    description: "Trans performers live on camera",
    matches: (model) => classifyModelGender(model) === "trans",
  },
  {
    id: "solo",
    label: "Solo",
    description: "Independent single-performer rooms",
    matches: (model) => classifyModelGender(model) !== "couples",
  },
  {
    id: "vr",
    label: "VR",
    description: "Immersive virtual-reality cams",
    matches: (model) =>
      Boolean(model.isVr) ||
      modelTags(model).some((tag) => tag.toLowerCase() === "vr" || tag.toLowerCase().includes("virtual reality")),
    apiParams: { isVr: "true" },
  },
  {
    id: "bdsm",
    label: "BDSM",
    description: "Kink and fetish-friendly rooms",
    matches: (model) =>
      Boolean(model.isBdsm) || modelTags(model).some((tag) => BDSM_TAG.test(tag)),
    apiParams: { tags: "bdsm" },
  },
  {
    id: "new",
    label: "New",
    description: "Fresh faces new to the feed",
    matches: (model) => Boolean(model.isNew),
    apiParams: { isNew: "true" },
  },
];

export function getModelCategory(id: ModelCategoryId): ModelCategory | null {
  return MODEL_CATEGORIES.find((category) => category.id === id) ?? null;
}

export function categoryCounts(models: StripcashModel[]): Record<ModelCategoryKey, number> {
  const counts: Record<ModelCategoryKey, number> = {
    girls: 0,
    couples: 0,
    guys: 0,
    trans: 0,
    solo: 0,
    vr: 0,
    bdsm: 0,
    new: 0,
  };

  for (const model of models) {
    for (const category of MODEL_CATEGORIES) {
      if (category.matches(model)) counts[category.id] += 1;
    }
  }
  return counts;
}

export function filterModelsByCategory(
  models: StripcashModel[],
  id: ModelCategoryId
): StripcashModel[] {
  if (id === "all") return models;
  const category = getModelCategory(id);
  return category ? models.filter(category.matches) : models;
}

export function resolveModelCategory(raw?: string | null): ModelCategoryId {
  const compact = (raw ?? "").trim().toLowerCase().replace(/[\s_-]+/g, "");
  if (!compact) return "all";

  switch (compact) {
    case "girls":
    case "girl":
    case "female":
    case "females":
    case "women":
      return "girls";
    case "couples":
    case "couple":
    case "duos":
    case "duo":
      return "couples";
    case "guys":
    case "guy":
    case "male":
    case "men":
      return "guys";
    case "trans":
    case "transgender":
    case "ts":
      return "trans";
    case "solo":
    case "singles":
      return "solo";
    case "vr":
    case "vrcams":
    case "vrcam":
      return "vr";
    case "bdsm":
    case "kink":
      return "bdsm";
    case "new":
    case "newmodels":
      return "new";
    default:
      return "all";
  }
}

export function mergeModelFeeds(feeds: StripcashModel[][]): StripcashModel[] {
  const merged: StripcashModel[] = [];
  const seen = new Set<string>();

  for (const feed of feeds) {
    for (const model of feed) {
      const key =
        String(model.username ?? "").trim().toLowerCase() ||
        String(model.id ?? "").trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      merged.push(model);
    }
  }
  return merged;
}
