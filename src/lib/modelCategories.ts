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

export const MODEL_CATEGORY_IDS: ModelCategoryKey[] = [
  "girls",
  "couples",
  "guys",
  "trans",
  "solo",
  "vr",
  "bdsm",
  "new",
];

const BDSM_TAG = /bdsm|bondage|femdom|domin|fetish|kink|mistress|latex|pegging/i;
const GUY_VALUES = new Set(["male", "males", "maleonly", "men", "man", "guys", "guy", "boys", "boy"]);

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
  const broadcast = compactText(model.broadcastGender);
  const tagText = modelTags(model).join(" ").toLowerCase();

  if (
    gender.includes("malefemale") ||
    gender.includes("maleandfemale") ||
    gender.includes("couple") ||
    gender === "mf" ||
    broadcast === "group" ||
    broadcast === "couple" ||
    broadcast === "couples" ||
    (!gender && !broadcast && tagText.includes("couple"))
  ) {
    return "couples";
  }

  if (
    gender.includes("trann") ||
    gender.includes("trans") ||
    gender.includes("shemale") ||
    gender.includes("ladyboy") ||
    gender === "ts" ||
    broadcast.includes("trann") ||
    broadcast.includes("trans")
  ) {
    return "trans";
  }

  if (GUY_VALUES.has(gender) || GUY_VALUES.has(broadcast)) {
    return "guys";
  }

  if (
    gender.includes("female") ||
    gender.includes("woman") ||
    gender.includes("girl") ||
    broadcast === "female" ||
    broadcast === "girl"
  ) {
    return "girls";
  }

  if (!gender && !broadcast) {
    if (tagText.includes("trans") || tagText.includes("shemale")) return "trans";
    if (tagText.includes("couple") || tagText.includes("duo")) return "couples";
  }

  return "unknown";
}

export const MODEL_CATEGORIES: ModelCategory[] = [
  {
    id: "girls",
    label: "Girls",
    description: "Female performers live on camera",
    matches: (model) => classifyModelGender(model) === "girls",
    apiParams: { gender: "female" },
  },
  {
    id: "couples",
    label: "Couples",
    description: "Couples, duos and group broadcasts",
    matches: (model) => classifyModelGender(model) === "couples",
    apiParams: { gender: "maleFemale" },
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
    description: "Single-performer rooms across every gender",
    matches: (model) => {
      const group = classifyModelGender(model);
      return group === "girls" || group === "guys" || group === "trans";
    },
  },
  {
    id: "vr",
    label: "VR",
    description: "Immersive virtual-reality cams",
    matches: (model) =>
      Boolean(model.isVr) ||
      Boolean(model.broadcastVR) ||
      modelTags(model).some((tag) => {
        const lower = tag.toLowerCase();
        return lower === "vr" || lower.startsWith("vr-") || lower.includes("virtual reality") || lower.includes("/vr");
      }),
    apiParams: { isVr: "true" },
  },
  {
    id: "bdsm",
    label: "BDSM",
    description: "Kink and fetish-friendly rooms",
    matches: (model) =>
      Boolean(model.isBdsm) || modelTags(model).some((tag) => BDSM_TAG.test(tag)),
    apiParams: { tag: "girls/latex-bdsm" },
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
    case "malefemale":
      return "couples";
    case "guys":
    case "guy":
    case "male":
    case "males":
    case "men":
      return "guys";
    case "trans":
    case "transgender":
    case "ts":
    case "tranny":
    case "trannies":
    case "femaletranny":
    case "maletranny":
    case "femaletrans":
    case "maletrans":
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
